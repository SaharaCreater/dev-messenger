import base64
import binascii
import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import User, UserProfile, UserRole, UserStatus
from app.schemas import ProfileUpdate, StatusUpdate, TokenResponse, UserBase as UserSchema, UserCreate, UserLogin
from app.ws_manager import manager

router = APIRouter(prefix="/api", tags=["auth & users"])


@router.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(data: UserCreate, db: Session = Depends(get_db)):
    clean_name = data.username.strip()
    if db.query(User).filter(User.username == clean_name).first():
        raise HTTPException(status_code=400, detail="Username already exists")

    if data.role == UserRole.TeamLead:
        if db.get_bind().dialect.name == "sqlite":
            db.execute(text("BEGIN IMMEDIATE"))
        if db.query(User.id).first():
            raise HTTPException(status_code=403, detail="Роль TeamLead доступна при создании первого аккаунта")

    user = User(
        username=clean_name,
        password_hash=hash_password(data.password),
        role=data.role,
        status=UserStatus.Online,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.username)
    registered = UserSchema.model_validate(user)
    await manager.broadcast_all({"type": "user_profile", "data": registered.model_dump(mode="json")})
    return TokenResponse(access_token=token, user=registered)


@router.post("/auth/login", response_model=TokenResponse)
async def login(data: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == data.username.strip()).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if user.status == UserStatus.Offline:
        user.status = UserStatus.Online
        db.commit()
        db.refresh(user)
        await manager.broadcast_all({"type": "user_status", "data": {"user_id": user.id, "status": user.status.value}})

    token = create_access_token(user.id, user.username)
    return TokenResponse(access_token=token, user=UserSchema.model_validate(user))


@router.get("/users/me", response_model=UserSchema)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/users/me/status", response_model=UserSchema)
async def update_status(
    body: StatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.status = body.status
    db.commit()
    db.refresh(current_user)
    await manager.broadcast_all(
        {"type": "user_status", "data": {"user_id": current_user.id, "status": current_user.status.value}}
    )
    return current_user


@router.get("/users", response_model=List[UserSchema])
def list_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.username.asc()).all()


def _decode_profile_photo(value: str) -> tuple[str, bytes]:
    prefix, _, encoded = value.partition(",")
    mime_types = {
        "data:image/png;base64": "image/png",
        "data:image/jpeg;base64": "image/jpeg",
        "data:image/webp;base64": "image/webp",
    }
    media_type = mime_types.get(prefix)
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise HTTPException(status_code=400, detail="Некорректное изображение") from exc
    if len(data) > 250 * 1024:
        raise HTTPException(status_code=413, detail="Фото должно занимать до 250 КБ")
    valid = {
        "image/png": data.startswith(bytes.fromhex("89504e470d0a1a0a")),
        "image/jpeg": data.startswith(bytes.fromhex("ffd8ff")),
        "image/webp": data.startswith(b"RIFF") and data[8:12] == b"WEBP",
    }
    if not media_type or not valid[media_type]:
        raise HTTPException(status_code=400, detail="Выберите фото PNG, JPEG или WebP")
    return media_type, data


@router.patch("/users/me/profile", response_model=UserSchema)
async def update_profile(
    body: ProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    display_name = body.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=400, detail="Введите имя")
    profile = current_user.profile
    if profile is None:
        profile = UserProfile()
        current_user.profile = profile

    if body.avatar == "photo":
        if body.photo:
            profile.photo_type, profile.photo = _decode_profile_photo(body.photo)
            profile.photo_key = uuid.uuid4().hex
        elif not profile.photo_key:
            raise HTTPException(status_code=400, detail="Загрузите фото")
    else:
        profile.photo_key = None
        profile.photo_type = None
        profile.photo = None

    profile.display_name = display_name
    profile.avatar = body.avatar
    profile.contacts = body.contacts.strip()
    db.commit()

    updated = UserSchema.model_validate(current_user)
    await manager.broadcast_all({"type": "user_profile", "data": updated.model_dump(mode="json")})
    return updated


@router.get("/users/avatars/{photo_key}", response_class=Response)
def get_avatar_photo(photo_key: str, db: Session = Depends(get_db)):
    profile = db.query(UserProfile).filter_by(photo_key=photo_key).first()
    if not profile or not profile.photo or not profile.photo_type:
        raise HTTPException(status_code=404, detail="Photo not found")
    return Response(
        content=profile.photo,
        media_type=profile.photo_type,
        headers={"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"},
    )
