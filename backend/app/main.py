import os
import uuid
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session, joinedload

from app.auth import decode_token
from app.database import Base, SessionLocal, engine
from app.models import Channel, ChannelMember, Message, MessageType, User, UserStatus
from app.routers import auth, channels, tasks, webhooks
from app.schemas import MessageOut
from app.ws_manager import manager

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)

app = FastAPI(title="Dev Messenger MVP", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

app.include_router(auth.router)
app.include_router(channels.router)
app.include_router(tasks.router)
app.include_router(webhooks.router)


def seed_default_channels(db: Session) -> None:
    defaults = ["general", "dev", "bugs"]
    existing_names = {
        c.name for c in db.query(Channel).filter(Channel.is_direct.is_(False)).all() if c.name
    }
    created = False
    for name in defaults:
        if name not in existing_names:
            db.add(Channel(name=name, is_direct=False, webhook_token=uuid.uuid4().hex))
            created = True
    if created:
        db.commit()


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_default_channels(db)
    finally:
        db.close()


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, token: str):
    payload = decode_token(token)
    if not payload or "sub" not in payload:
        await websocket.close(code=1008)
        return

    user_id = int(payload["sub"])
    db = SessionLocal()
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        db.close()
        await websocket.close(code=1008)
        return

    await manager.connect(user_id, websocket)
    if user.status == UserStatus.Offline:
        user.status = UserStatus.Online
        db.commit()
        await manager.broadcast_all({"type": "user_status", "data": {"user_id": user_id, "status": "Online"}})

    try:
        while True:
            event = await websocket.receive_json()
            if event.get("type") == "send_message":
                channel_id = event.get("channel_id")
                content = (event.get("content") or "").strip()
                reply_to_id = event.get("reply_to_id")

                if not channel_id or not content:
                    continue

                channel = (
                    db.query(Channel)
                    .options(joinedload(Channel.members))
                    .filter(Channel.id == channel_id)
                    .first()
                )
                if not channel:
                    continue

                msg = Message(
                    channel_id=channel.id,
                    user_id=user_id,
                    content=content,
                    message_type=MessageType.text,
                    reply_to_id=reply_to_id,
                )
                db.add(msg)
                db.commit()

                full_msg = (
                    db.query(Message)
                    .options(joinedload(Message.user), joinedload(Message.reply_to).joinedload(Message.user))
                    .filter(Message.id == msg.id)
                    .first()
                )
                out_payload = {
                    "type": "new_message",
                    "data": MessageOut.model_validate(full_msg).model_dump(mode="json"),
                }
                if channel.is_direct:
                    await manager.broadcast_to_users([m.user_id for m in channel.members], out_payload)
                else:
                    await manager.broadcast_all(out_payload)
    except WebSocketDisconnect:
        manager.disconnect(user_id, websocket)
        if user_id not in manager.active_connections:
            fresh_user = db.query(User).filter(User.id == user_id).first()
            if fresh_user:
                fresh_user.status = UserStatus.Offline
                db.commit()
                await manager.broadcast_all(
                    {"type": "user_status", "data": {"user_id": user_id, "status": "Offline"}}
                )
    finally:
        db.close()