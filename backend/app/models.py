import enum
import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    LargeBinary,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import deferred, relationship
from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, enum.Enum):
    TeamLead = "TeamLead"
    Developer = "Developer"
    QA = "QA"


class UserStatus(str, enum.Enum):
    Online = "Online"
    Coding = "Coding"
    Offline = "Offline"


class MessageType(str, enum.Enum):
    text = "text"
    file = "file"
    github_event = "github_event"


class TaskStatus(str, enum.Enum):
    TODO = "To Do"
    IN_PROGRESS = "In Progress"
    DONE = "Done"


class TaskPriority(str, enum.Enum):
    Low = "Low"
    Medium = "Medium"
    High = "High"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), default=UserRole.Developer, nullable=False)
    status = Column(Enum(UserStatus), default=UserStatus.Online, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    profile = relationship("UserProfile", uselist=False, lazy="selectin", cascade="all, delete-orphan")
    memberships = relationship("ChannelMember", back_populates="user", cascade="all, delete-orphan")
    messages = relationship("Message", back_populates="user")
    assigned_tasks = relationship("Task", back_populates="assignee")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    display_name = Column(String(64), nullable=False)
    avatar = Column(String(16), nullable=False, default="spark")
    contacts = Column(Text, nullable=False, default="")
    photo_key = Column(String(32), unique=True, nullable=True)
    photo_type = Column(String(32), nullable=True)
    photo = deferred(Column(LargeBinary, nullable=True))


class Channel(Base):
    __tablename__ = "channels"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(80), nullable=True, index=True)
    is_direct = Column(Boolean, default=False, nullable=False)
    webhook_token = Column(
        String(64),
        unique=True,
        index=True,
        nullable=True,
        default=lambda: uuid.uuid4().hex,
    )
    created_at = Column(DateTime, default=utc_now, nullable=False)

    members = relationship("ChannelMember", back_populates="channel", cascade="all, delete-orphan")
    messages = relationship("Message", back_populates="channel", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="channel", cascade="all, delete-orphan")


class ChannelMember(Base):
    __tablename__ = "channel_members"
    __table_args__ = (UniqueConstraint("channel_id", "user_id", name="uq_channel_user"),)

    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    joined_at = Column(DateTime, default=utc_now, nullable=False)

    channel = relationship("Channel", back_populates="members")
    user = relationship("User", back_populates="memberships")


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    content = Column(Text, nullable=False)
    message_type = Column(Enum(MessageType), default=MessageType.text, nullable=False)
    metadata_json = Column(JSON, nullable=True)
    reply_to_id = Column(Integer, ForeignKey("messages.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    channel = relationship("Channel", back_populates="messages")
    user = relationship("User", back_populates="messages")
    reply_to = relationship("Message", remote_side=[id], uselist=False)


class Task(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), index=True, nullable=False)
    source_message_id = Column(Integer, ForeignKey("messages.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(255), nullable=False)
    status = Column(Enum(TaskStatus), default=TaskStatus.TODO, nullable=False)
    priority = Column(Enum(TaskPriority), default=TaskPriority.Medium, nullable=False)
    assignee_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    channel = relationship("Channel", back_populates="tasks")
    assignee = relationship("User", back_populates="assigned_tasks")
    source_message = relationship("Message")