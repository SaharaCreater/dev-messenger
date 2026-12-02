from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from app.auth import get_current_user
from app.database import get_db
from app.models import Channel, Message, Task, User
from app.routers.channels import _channel_recipients, _ensure_member, _teamlead_only
from app.schemas import TaskCreate, TaskOut, TaskUpdate
from app.ws_manager import manager

router = APIRouter(prefix="/api", tags=["tasks"])


@router.get("/channels/{channel_id}/tasks", response_model=List[TaskOut])
def get_channel_tasks(
    channel_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_member(db, channel_id, current_user)
    return (
        db.query(Task)
        .options(joinedload(Task.assignee))
        .filter(Task.channel_id == channel_id)
        .order_by(Task.created_at.desc(), Task.id.desc())
        .all()
    )


@router.post("/channels/{channel_id}/tasks", response_model=TaskOut, status_code=201)
async def create_task(
    channel_id: int,
    body: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = _ensure_member(db, channel_id, current_user)
    if not channel.is_direct:
        _teamlead_only(current_user)
    if body.source_message_id is not None and not db.query(Message.id).filter_by(
        id=body.source_message_id, channel_id=channel_id
    ).first():
        raise HTTPException(status_code=404, detail="Source message not found")

    if body.assignee_id is not None:
        if not db.query(User).filter(User.id == body.assignee_id).first():
            raise HTTPException(status_code=404, detail="Assignee not found")

    task = Task(
        channel_id=channel_id,
        title=body.title.strip(),
        priority=body.priority,
        assignee_id=body.assignee_id,
        source_message_id=body.source_message_id,
    )
    db.add(task)
    db.commit()

    full_task = db.query(Task).options(joinedload(Task.assignee)).filter(Task.id == task.id).first()
    await _broadcast_task(db, channel, {
        "type": "task_updated", "data": TaskOut.model_validate(full_task).model_dump(mode="json"),
    })
    return full_task


@router.patch("/tasks/{task_id}", response_model=TaskOut)
async def update_task(
    task_id: int,
    body: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    channel = _ensure_member(db, task.channel_id, current_user)

    if body.title is not None:
        task.title = body.title.strip()
    if body.status is not None:
        task.status = body.status
    if body.priority is not None:
        task.priority = body.priority
    if body.assignee_id is not None:
        if not db.query(User).filter(User.id == body.assignee_id).first():
            raise HTTPException(status_code=404, detail="Assignee not found")
        task.assignee_id = body.assignee_id

    db.commit()
    full_task = db.query(Task).options(joinedload(Task.assignee)).filter(Task.id == task.id).first()
    await _broadcast_task(db, channel, {
        "type": "task_updated", "data": TaskOut.model_validate(full_task).model_dump(mode="json"),
    })
    return full_task


async def _broadcast_task(db: Session, channel: Channel, payload: dict):
    await manager.broadcast_to_users(list(_channel_recipients(db, channel)), payload)


@router.delete("/tasks/{task_id}", status_code=204)
async def delete_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    channel_id = task.channel_id
    channel = _ensure_member(db, channel_id, current_user)
    db.delete(task)
    db.commit()
    await _broadcast_task(db, channel, {
        "type": "task_deleted", "data": {"id": task_id, "channel_id": channel_id},
    })
