import os
import shutil
import uuid
from typing import List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session, joinedload
from app.auth import get_current_user
from app.database import get_db
from app.models import Channel, ChannelMember, Message, MessageType, User
from app.schemas import ChannelCreate, ChannelOut, MessageOut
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


def _ensure_member(db: Session, channel_id: int, user_id: int) -> Channel:
    channel = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .filter(Channel.id == channel_id)
        .first()
    )
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    member_ids = {m.user_id for m in channel.members}
    if channel.is_direct and user_id not in member_ids:
        raise HTTPException(status_code=403, detail="Access denied to direct channel")
    if not channel.is_direct and user_id not in member_ids:
        db.add(ChannelMember(channel_id=channel.id, user_id=user_id))
        db.commit()
        db.refresh(channel)
    return channel


@router.get("", response_model=List[ChannelOut])
def get_channels(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    public_channels = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .filter(Channel.is_direct.is_(False))
        .order_by(Channel.id.asc())
        .all()
    )
    dm_channels = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .join(ChannelMember)
        .filter(Channel.is_direct.is_(True), ChannelMember.user_id == current_user.id)
        .all()
    )
    return [_serialize_channel(c) for c in (public_channels + dm_channels)]


@router.post("", response_model=ChannelOut, status_code=201)
def create_channel(
    body: ChannelCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_name = body.name.strip().lstrip("#").lower().replace(" ", "-")
    if not clean_name:
        raise HTTPException(status_code=400, detail="Invalid channel name")
    if db.query(Channel).filter(Channel.name == clean_name, Channel.is_direct.is_(False)).first():
        raise HTTPException(status_code=400, detail="Channel already exists")

    all_users = db.query(User).all()
    channel = Channel(name=clean_name, is_direct=False, webhook_token=uuid.uuid4().hex)
    db.add(channel)
    db.flush()

    for u in all_users:
        db.add(ChannelMember(channel_id=channel.id, user_id=u.id))
    db.commit()
    db.refresh(channel)
    return _serialize_channel(channel)


@router.post("/direct/{target_user_id}", response_model=ChannelOut)
def get_or_create_dm(
    target_user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == target_user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target user not found")

    existing = (
        db.query(Channel)
        .options(joinedload(Channel.members))
        .filter(Channel.is_direct.is_(True))
        .all()
    )
    pair = {current_user.id, target_user_id}
    for ch in existing:
        if {m.user_id for m in ch.members} == pair:
            return _serialize_channel(ch)

    dm = Channel(name=None, is_direct=True, webhook_token=None)
    db.add(dm)
    db.flush()
    for uid in pair:
        db.add(ChannelMember(channel_id=dm.id, user_id=uid))
    db.commit()
    db.refresh(dm)
    return _serialize_channel(dm)


@router.get("/{channel_id}/messages", response_model=List[MessageOut])
def get_messages(
    channel_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_member(db, channel_id, current_user.id)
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
    channel = _ensure_member(db, channel_id, current_user.id)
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

    if channel.is_direct:
        await manager.broadcast_to_users([m.user_id for m in channel.members], payload)
    else:
        await manager.broadcast_all(payload)

    return full_msg