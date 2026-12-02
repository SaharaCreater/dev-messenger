from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from app.auth import get_current_user
from app.database import get_db
from app.models import Channel, Task, User
from app.schemas import TaskCreate, TaskOut, TaskUpdate
from app.ws_manager import manager

router = APIRouter(prefix="/api", tags=["tasks"])


@router.get("/channels/{channel_id}/tasks", response_model=List[TaskOut])
def get_channel_tasks(
    channel_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = db.query(Channel).filter(Channel.id == channel_id).first()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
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
    channel = db.query(Channel).filter(Channel.id == channel_id).first()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")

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
    await manager.broadcast_all(
        {"type": "task_updated", "data": TaskOut.model_validate(full_task).model_dump(mode="json")}
    )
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
    await manager.broadcast_all(
        {"type": "task_updated", "data": TaskOut.model_validate(full_task).model_dump(mode="json")}
    )
    return full_task