from typing import Dict, List
from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        # user_id -> list of active WebSocket connections
        self.active_connections: Dict[int, List[WebSocket]] = {}

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.setdefault(user_id, []).append(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        conns = self.active_connections.get(user_id, [])
        if websocket in conns:
            conns.remove(websocket)
        if not conns and user_id in self.active_connections:
            del self.active_connections[user_id]

    async def broadcast_all(self, payload: dict) -> None:
        dead: List[tuple[int, WebSocket]] = []
        for user_id, sockets in self.active_connections.items():
            for ws in sockets:
                try:
                    await ws.send_json(payload)
                except Exception:
                    dead.append((user_id, ws))
        for user_id, ws in dead:
            self.disconnect(user_id, ws)

    async def broadcast_to_users(self, user_ids: List[int], payload: dict) -> None:
        target_set = set(user_ids)
        dead: List[tuple[int, WebSocket]] = []
        for user_id in target_set:
            for ws in self.active_connections.get(user_id, []):
                try:
                    await ws.send_json(payload)
                except Exception:
                    dead.append((user_id, ws))
        for user_id, ws in dead:
            self.disconnect(user_id, ws)


manager = ConnectionManager()