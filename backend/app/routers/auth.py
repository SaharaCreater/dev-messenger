from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import User, UserRole, UserStatus
from app.schemas import StatusUpdate, TokenResponse, UserBase as UserSchema, UserCreate, UserLogin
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
    await manager.broadcast_all({"type": "user_status", "data": {"user_id": user.id, "status": user.status.value}})
    return TokenResponse(access_token=token, user=UserSchema.model_validate(user))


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