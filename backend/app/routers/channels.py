import os
import shutil
import uuid
from typing import List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload
from app.auth import get_current_user
from app.database import get_db
from app.models import Channel, ChannelMember, Message, MessageType, User, UserRole
from app.schemas import ChannelCreate, ChannelMembersUpdate, ChannelOut, DirectMessageCreate, MessageOut
from app.ws_manager import manager

router = APIRouter(prefix="/api/channels", tags=["channels & messages"])

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)


def _serialize_channel(channel: Channel) -> ChannelOut:
    return ChannelOut(
        id=channel.id,
        name=channel.name,
        is_direct=channel.is_direct,
        webhook_token=None if channel.is_direct else channel.webhook_token,
        member_ids=[m.user_id for m in channel.members],
    )


def _teamlead_only(user: User) -> None:
    if user.role != UserRole.TeamLead:
        raise HTTPException(status_code=403, detail="Only TeamLead can manage channels")


def _can_access_channel(db: Session, channel: Channel, user: User) -> bool:
    return (
        (not channel.is_direct and user.role == UserRole.TeamLead)
        or db.get(ChannelMember, (channel.id, user.id)) is not None
    )


def _channel_recipients(db: Session, channel: Channel) -> set[int]:
    users = {user_id for (user_id,) in db.query(ChannelMember.user_id).filter_by(channel_id=channel.id)}
    if not channel.is_direct:
        users.update(user_id for (user_id,) in db.query(User.id).filter_by(role=UserRole.TeamLead))
    return users


def _ensure_member(db: Session, channel_id: int, user: User) -> Channel:
    channel = db.get(Channel, channel_id)
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    if not _can_access_channel(db, channel, user):
        raise HTTPException(status_code=403, detail="Access denied to channel")
    return channel


@router.get("", response_model=List[ChannelOut])
def get_channels(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    public_query = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .filter(Channel.is_direct.is_(False))
        .order_by(Channel.id.asc())
    )
    if current_user.role != UserRole.TeamLead:
        public_query = public_query.filter(Channel.members.any(ChannelMember.user_id == current_user.id))
    public_channels = public_query.all()
    dm_channels = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .join(ChannelMember)
        .filter(Channel.is_direct.is_(True), ChannelMember.user_id == current_user.id, Channel.messages.any())
        .all()
    )
    return [_serialize_channel(c) for c in (public_channels + dm_channels)]


@router.post("", response_model=ChannelOut, status_code=201)
def create_channel(
    body: ChannelCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _teamlead_only(current_user)
    clean_name = body.name.strip().lstrip("#").lower().replace(" ", "-")
    if not clean_name:
        raise HTTPException(status_code=400, detail="Invalid channel name")
    if db.query(Channel).filter(Channel.name == clean_name, Channel.is_direct.is_(False)).first():
        raise HTTPException(status_code=400, detail="Channel already exists")

    channel = Channel(name=clean_name, is_direct=False, webhook_token=uuid.uuid4().hex)
    db.add(channel)
    db.flush()

    db.add(ChannelMember(channel_id=channel.id, user_id=current_user.id))
    db.commit()
    db.refresh(channel)
    return _serialize_channel(channel)


@router.put("/{channel_id}/members", response_model=ChannelOut)
async def update_channel_members(
    channel_id: int,
    body: ChannelMembersUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _teamlead_only(current_user)
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    channel = _ensure_member(db, channel_id, current_user)
    if channel.is_direct:
        raise HTTPException(status_code=400, detail="Direct chat membership cannot be changed")

    requested = set(body.member_ids)
    known = {user_id for (user_id,) in db.query(User.id).filter(User.id.in_(requested))}
    if requested != known:
        raise HTTPException(status_code=404, detail="Unknown channel member")
    old_recipients = _channel_recipients(db, channel)
    existing = {member.user_id: member for member in channel.members}
    for user_id in existing.keys() - requested:
        db.delete(existing[user_id])
    for user_id in requested - existing.keys():
        db.add(ChannelMember(channel_id=channel.id, user_id=user_id))
    db.commit()

    recipients = _channel_recipients(db, channel)
    await manager.broadcast_to_users(list(old_recipients - recipients), {
        "type": "channel_deleted", "data": {"id": channel_id},
    })
    await manager.broadcast_to_users(list(recipients), {"type": "channels_changed"})
    return _serialize_channel(channel)


@router.post("/direct/{target_user_id}", response_model=ChannelOut)
async def send_direct_message(
    target_user_id: int,
    body: DirectMessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    content = body.content.strip()
    sender_id = current_user.id
    if not content or sender_id == target_user_id:
        raise HTTPException(status_code=400, detail="Invalid direct message")
    pair = {sender_id, target_user_id}

    # Serialize chat creation when both users send their first message at once.
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    participants = (
        db.query(User.id).filter(User.id.in_(pair)).order_by(User.id).with_for_update().all()
    )
    if len(participants) != 2:
        raise HTTPException(status_code=404, detail="Target user not found")

    candidates = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .filter(Channel.is_direct.is_(True))
        .filter(Channel.members.any(ChannelMember.user_id == sender_id))
        .filter(Channel.members.any(ChannelMember.user_id == target_user_id))
        .order_by(Channel.id)
        .all()
    )
    dm = next((channel for channel in candidates if len(channel.members) == 2), None)
    if dm is None:
        dm = Channel(name=None, is_direct=True, webhook_token=None)
        db.add(dm)
        db.flush()
        for user_id in pair:
            db.add(ChannelMember(channel_id=dm.id, user_id=user_id))

    message = Message(channel_id=dm.id, user_id=sender_id, content=content, message_type=MessageType.text)
    db.add(message)
    db.commit()

    out = _serialize_channel(dm)
    await manager.broadcast_to_users(list(pair), {
        "type": "new_message",
        "data": MessageOut.model_validate(message).model_dump(mode="json"),
    })
    return out


@router.get("/{channel_id}/messages", response_model=List[MessageOut])
def get_messages(
    channel_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_member(db, channel_id, current_user)
    messages = (
        db.query(Message)
        .options(
            joinedload(Message.user),
            joinedload(Message.reply_to).joinedload(Message.user),
        )
        .filter(Message.channel_id == channel_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    return messages


@router.post("/{channel_id}/upload", response_model=MessageOut, status_code=201)
async def upload_file(
    channel_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = _ensure_member(db, channel_id, current_user)
    safe_name = os.path.basename(file.filename or "file.bin")
    stored_name = f"{uuid.uuid4().hex}_{safe_name}"
    dest_path = os.path.join(UPLOADS_DIR, stored_name)

    with open(dest_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    file_url = f"/uploads/{stored_name}"
    msg = Message(
        channel_id=channel.id,
        user_id=current_user.id,
        content=f"Прикрепил файл: {safe_name}",
        message_type=MessageType.file,
        metadata_json={
            "file_url": file_url,
            "file_name": safe_name,
            "content_type": file.content_type or "application/octet-stream",
        },
    )
    db.add(msg)
    db.commit()

    full_msg = (
        db.query(Message)
        .options(joinedload(Message.user), joinedload(Message.reply_to).joinedload(Message.user))
        .filter(Message.id == msg.id)
        .first()
    )
    payload = {"type": "new_message", "data": MessageOut.model_validate(full_msg).model_dump(mode="json")}

    await manager.broadcast_to_users(list(_channel_recipients(db, channel)), payload)

    return full_msg


@router.get("/{channel_id}/messages/{message_id}/attachment")
def download_attachment(
    channel_id: int,
    message_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_member(db, channel_id, current_user)
    message = db.query(Message).filter_by(
        id=message_id, channel_id=channel_id, message_type=MessageType.file
    ).first()
    metadata = (message.metadata_json or {}) if message else {}
    stored_name = metadata.get("file_url", "").removeprefix("/uploads/")
    path = os.path.join(UPLOADS_DIR, stored_name)
    if not stored_name or os.path.basename(stored_name) != stored_name or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Attachment not found")
    return FileResponse(
        path, filename=metadata.get("file_name") or "file.bin",
        media_type="application/octet-stream", headers={"X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{channel_id}", status_code=204)
async def delete_channel(
    channel_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = _ensure_member(db, channel_id, current_user)
    if not channel.is_direct and current_user.role != UserRole.TeamLead:
        raise HTTPException(status_code=403, detail="Only TeamLead can delete public channels")
    member_ids = _channel_recipients(db, channel)
    db.delete(channel)
    db.commit()
    event = {"type": "channel_deleted", "data": {"id": channel_id}}
    await manager.broadcast_to_users(list(member_ids), event)
