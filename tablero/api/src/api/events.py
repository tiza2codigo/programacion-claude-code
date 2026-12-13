"""Avisos en tiempo real a los navegadores conectados por WebSocket.

Las conexiones se guardan en memoria, así que solo funciona con un único proceso
de la API (como arrancan `fastapi dev` y `fastapi run`).

Eventos:
  {"type": "tasks.upserted", "tasks": [TaskRead, ...]}  alta o movimiento
  {"type": "task.deleted", "id": 12, "version": 3}       borrado
"""

from collections.abc import Iterable

from fastapi import WebSocket

from .models import Task, TaskRead


class Hub:
    def __init__(self) -> None:
        self._sockets: set[WebSocket] = set()

    def connect(self, ws: WebSocket) -> None:
        self._sockets.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self._sockets.discard(ws)

    @property
    def size(self) -> int:
        return len(self._sockets)

    async def broadcast(self, event: dict) -> None:
        for ws in list(self._sockets):
            try:
                await ws.send_json(event)
            # Conexión cerrada a medias. Se captura cualquier error a propósito:
            # un socket roto no debe cortar el aviso al resto.
            except Exception:  # noqa: BLE001
                self.disconnect(ws)


hub = Hub()


def upserted(tasks: Iterable[Task]) -> dict:
    return {
        "type": "tasks.upserted",
        "tasks": [TaskRead.model_validate(t).model_dump(mode="json") for t in tasks],
    }


def deleted(task: Task) -> dict:
    return {"type": "task.deleted", "id": task.id, "version": task.version + 1}
