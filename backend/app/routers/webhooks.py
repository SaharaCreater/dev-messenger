from typing import Any, Dict, List
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.models import Channel, Message, MessageType
from app.routers.channels import _channel_recipients
from app.schemas import MessageOut
from app.ws_manager import manager

router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


def _parse_github_payload(event: str, payload: Dict[str, Any]) -> tuple[str, Dict[str, Any]]:
    repo_name = (payload.get("repository") or {}).get("full_name") or "unknown/repo"

    if event == "push":
        ref = payload.get("ref") or "refs/heads/main"
        branch = ref.replace("refs/heads/", "")
        sender = (payload.get("sender") or {}).get("login") or (payload.get("pusher") or {}).get("name") or "github"
        raw_commits = payload.get("commits") or []
        commits: List[Dict[str, str]] = [
            {
                "id": (c.get("id") or "")[:7],
                "message": (c.get("message") or "").partition("\n")[0],
                "url": c.get("url") or "",
            }
            for c in raw_commits[:8]
        ]
        summary = f"GitHub Push в `{branch}` ({repo_name}) от @{sender}"
        meta = {
            "event": "push",
            "repo": repo_name,
            "branch": branch,
            "author": sender,
            "compare_url": payload.get("compare") or "",
            "commits": commits,
        }
        return summary, meta

    if event == "pull_request":
        action = payload.get("action") or "opened"
        pr = payload.get("pull_request") or {}
        number = pr.get("number")
        title = pr.get("title") or "Pull Request"
        merged = bool(pr.get("merged"))
        state = "merged" if (action == "closed" and merged) else action
        author = (pr.get("user") or {}).get("login") or (payload.get("sender") or {}).get("login") or "github"
        branch = ((pr.get("head") or {}).get("ref")) or "branch"
        base_branch = ((pr.get("base") or {}).get("ref")) or "main"
        url = pr.get("html_url") or ""

        summary = f"GitHub PR #{number} ({state}) в {repo_name}: {title}"
        meta = {
            "event": "pull_request",
            "repo": repo_name,
            "number": number,
            "title": title,
            "action": state,
            "author": author,
            "branch": f"{branch} -> {base_branch}",
            "url": url,
        }
        return summary, meta

    raise HTTPException(status_code=400, detail=f"Unsupported X-GitHub-Event: {event}")


@router.post("/github/{webhook_token}", response_model=MessageOut, status_code=201)
async def github_webhook(
    webhook_token: str,
    request: Request,
    x_github_event: str = Header(default="push", alias="X-GitHub-Event"),
    db: Session = Depends(get_db),
):
    channel = (
        db.query(Channel)
        .filter(Channel.webhook_token == webhook_token, Channel.is_direct.is_(False))
        .first()
    )
    if not channel:
        raise HTTPException(status_code=404, detail="Invalid webhook token")

    if x_github_event == "ping":
        return JSONResponse({"status": "ok"})
    if x_github_event not in {"push", "pull_request"}:
        return Response(status_code=204)
    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ValueError("Expected an object")
        summary, meta = _parse_github_payload(x_github_event, payload)
    except (ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(status_code=400, detail="Invalid GitHub JSON payload") from exc

    msg = Message(
        channel_id=channel.id,
        user_id=None,
        content=summary,
        message_type=MessageType.github_event,
        metadata_json=meta,
    )
    db.add(msg)
    db.commit()

    full_msg = (
        db.query(Message)
        .options(joinedload(Message.user), joinedload(Message.reply_to).joinedload(Message.user))
        .filter(Message.id == msg.id)
        .first()
    )
    await manager.broadcast_to_users(
        list(_channel_recipients(db, channel)), {"type": "new_message", "data": MessageOut.model_validate(full_msg).model_dump(mode="json")}
    )
    return full_msg