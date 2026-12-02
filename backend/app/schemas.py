from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field
from app.models import MessageType, TaskPriority, TaskStatus, UserRole, UserStatus


Avatar = Literal["spark", "cat", "robot", "planet", "leaf", "fox", "photo"]


class ProfileOut(BaseModel):
    display_name: str
    avatar: Avatar
    contacts: str
    photo_key: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)


class ProfileUpdate(BaseModel):
    display_name: str = Field(..., min_length=1, max_length=64)
    avatar: Avatar
    contacts: str = Field(default="", max_length=500)
    photo: Optional[str] = Field(default=None, max_length=350_000)
    model_config = ConfigDict(extra="forbid")


class UserBase(BaseModel):
    id: int
    username: str
    role: UserRole
    status: UserStatus
    profile: Optional[ProfileOut] = None
    model_config = ConfigDict(from_attributes=True)


class UserCreate(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)
    role: UserRole = UserRole.Developer


class UserLogin(BaseModel):
    username: str
    password: str


class StatusUpdate(BaseModel):
    status: UserStatus


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserBase


class ChannelCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)


class ChannelMembersUpdate(BaseModel):
    member_ids: List[int]


class DirectMessageCreate(BaseModel):
    content: str = Field(..., min_length=1)


class ChannelOut(BaseModel):
    id: int
    name: Optional[str] = None
    is_direct: bool
    webhook_token: Optional[str] = None
    member_ids: List[int] = []
    model_config = ConfigDict(from_attributes=True)


class ReplyPreview(BaseModel):
    id: int
    content: str
    message_type: MessageType
    user: Optional[UserBase] = None
    model_config = ConfigDict(from_attributes=True)


class MessageOut(BaseModel):
    id: int
    channel_id: int
    user_id: Optional[int] = None
    user: Optional[UserBase] = None
    content: str
    message_type: MessageType
    metadata_json: Optional[Dict[str, Any]] = None
    reply_to_id: Optional[int] = None
    reply_to: Optional[ReplyPreview] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    priority: TaskPriority = TaskPriority.Medium
    assignee_id: Optional[int] = None
    source_message_id: Optional[int] = None


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    assignee_id: Optional[int] = None


class TaskOut(BaseModel):
    id: int
    channel_id: int
    source_message_id: Optional[int] = None
    title: str
    status: TaskStatus
    priority: TaskPriority
    assignee_id: Optional[int] = None
    assignee: Optional[UserBase] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)