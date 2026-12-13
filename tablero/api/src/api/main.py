import threading
from datetime import date
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.concurrency import run_in_threadpool
from sqlmodel import Session, col, func, select, tuple_

from . import auth, events
from .auth import CurrentUser
from .db import engine, get_session
from .events import hub
from .models import (
    STATUSES,
    Stats,
    Status,
    Task,
    TaskCreate,
    TaskMove,
    TaskPage,
    TaskRead,
    User,
)

SessionDep = Annotated[Session, Depends(get_session)]

# Las escrituras de tareas se hacen de una en una: así dos movimientos simultáneos
# no se pisan al renumerar posiciones y el último en llegar es el que gana.
_writes = threading.Lock()

app = FastAPI(title="Tablero")
app.include_router(auth.router)


def _ordered():
    return select(Task).order_by(Task.column, Task.position, Task.id)


def _next_position(session: Session, column: str) -> int:
    current = session.exec(select(func.max(Task.position)).where(Task.column == column)).one()
    return (current or 0) + 1


def _get_task(session: Session, task_id: int) -> Task:
    task = session.get(Task, task_id)
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tarea no encontrada")
    return task


@app.get("/tasks", response_model=list[TaskRead])
def list_tasks(session: SessionDep, _user: CurrentUser):
    # Todas las tareas de golpe: la web ya no la usa (pide las columnas por páginas).
    return session.exec(_ordered()).all()


@app.get("/columns/{column}/tasks", response_model=TaskPage)
def column_tasks(
    column: Status,
    session: SessionDep,
    _user: CurrentUser,
    limit: Annotated[int, Query(ge=0, le=1000)] = 50,
    assignee: str | None = None,
    after_position: int | None = None,
    after_id: int | None = None,
):
    """Una página de la columna, en orden. La siguiente página empieza después de
    la última tarea recibida: se pasan su `position` y su `id` (paginación por clave,
    no por desplazamiento, así que no se salta ni repite tareas al cambiar las de antes)."""
    if (after_position is None) != (after_id is None):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "after_position y after_id van juntos"
        )
    where = [Task.column == column]
    if assignee is not None:
        where.append(Task.assignee == assignee)
    total = session.exec(select(func.count()).select_from(Task).where(*where)).one()
    query = select(Task).where(*where)
    if after_id is not None:
        query = query.where(tuple_(Task.position, Task.id) > tuple_(after_position, after_id))
    tasks = session.exec(query.order_by(Task.position, Task.id).limit(limit)).all() if limit else []
    return TaskPage(tasks=tasks, total=total)


@app.post("/tasks", status_code=status.HTTP_201_CREATED, response_model=TaskRead)
def create_task(data: TaskCreate, session: SessionDep, user: CurrentUser, background: BackgroundTasks):
    # La tarea pertenece a quien la crea (queda asignada a su usuario).
    with _writes:
        task = Task(
            **data.model_dump(),
            assignee=user.username,
            position=_next_position(session, data.column),
            completed_at=date.today() if data.column == "done" else None,
        )
        session.add(task)
        session.commit()
        session.refresh(task)
    background.add_task(hub.broadcast, events.upserted([task]))
    return task


def _touch(task: Task) -> None:
    task.version += 1


def _set_column(task: Task, column: str) -> None:
    task.column = column
    task.completed_at = date.today() if column == "done" else None


def _move(session: Session, task: Task, data: TaskMove) -> list[Task]:
    """Aplica el movimiento y devuelve las tareas que han cambiado."""
    changes_column = task.column != data.column
    after = "after_id" in data.model_fields_set
    if not after and "before_id" not in data.model_fields_set:
        if not changes_column:
            return []
        task.position = _next_position(session, data.column)
        _set_column(task, data.column)
        return [task]

    reference = data.after_id if after else data.before_id
    if reference == task.id and not changes_column:
        return []
    siblings = list(
        session.exec(
            select(Task)
            .where(Task.column == data.column, Task.id != task.id)
            .order_by(Task.position, Task.id)
        )
    )
    if reference is None:
        index = len(siblings)
    else:
        index = next((i for i, t in enumerate(siblings) if t.id == reference), None)
        if index is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "La tarea de referencia no está en esa columna"
            )
        if after:
            index += 1
    siblings.insert(index, task)
    if changes_column:
        _set_column(task, data.column)

    changed = []
    for position, t in enumerate(siblings, start=1):
        if t.position != position or (t is task and changes_column):
            t.position = position
            changed.append(t)
    return changed


@app.patch("/tasks/{task_id}", response_model=TaskRead)
def move_task(
    task_id: int, data: TaskMove, session: SessionDep, _user: CurrentUser, background: BackgroundTasks
):
    with _writes:
        task = _get_task(session, task_id)
        changed = _move(session, task, data)
        for t in changed:
            _touch(t)
            session.add(t)
        if changed:
            session.commit()
            for t in changed:
                session.refresh(t)
    if changed:
        background.add_task(hub.broadcast, events.upserted(changed))
    return task


@app.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, session: SessionDep, user: CurrentUser, background: BackgroundTasks):
    with _writes:
        task = _get_task(session, task_id)
        if task.assignee != user.username:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo puedes borrar tus propias tareas")
        event = events.deleted(task)
        session.delete(task)
        session.commit()
    background.add_task(hub.broadcast, event)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _ws_user(token: str | None):
    with Session(engine) as session:
        return auth.user_from_token(session, token)


def _same_origin(ws: WebSocket) -> bool:
    # Los navegadores siempre envían Origin; si falta, no es un navegador.
    origin = ws.headers.get("origin")
    return origin is None or urlsplit(origin).netloc == ws.headers.get("host")


@app.websocket("/ws")
async def task_events(ws: WebSocket):
    if not _same_origin(ws):
        await ws.close(code=status.WS_1008_POLICY_VIOLATION)  # rechaza el handshake (403)
        return
    user = await run_in_threadpool(_ws_user, ws.cookies.get(auth.COOKIE_NAME))
    await ws.accept()
    # Se acepta antes de cerrar para que el navegador reciba el código 1008 y sepa
    # que la sesión no es válida (si se rechaza el handshake solo ve 1006).
    if user is None:
        await ws.close(code=status.WS_1008_POLICY_VIOLATION, reason="Inicia sesión para continuar")
        return
    # Se registra nada más aceptar, sin esperas por medio: al abrirse, el navegador pide
    # la lista y no debe perderse ningún aviso de lo que cambie mientras tanto.
    hub.connect(ws)
    try:
        while True:
            await ws.receive_text()  # el cliente no envía nada; solo se espera al cierre
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(ws)


@app.get("/users/{name}/tasks", response_model=list[TaskRead])
def user_tasks(name: str, session: SessionDep, _user: CurrentUser):
    if session.exec(select(User).where(User.username == name)).first() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    return session.exec(_ordered().where(Task.assignee == name)).all()


@app.get("/stats", response_model=Stats)
def stats(session: SessionDep, _user: CurrentUser):
    by_status = dict.fromkeys(STATUSES, 0)
    for column, n in session.exec(select(Task.column, func.count()).group_by(Task.column)):
        by_status[column] = n

    by_user = {u: 0 for u in session.exec(select(User.username).order_by(User.username))}
    unassigned = 0
    for assignee, n in session.exec(select(Task.assignee, func.count()).group_by(col(Task.assignee))):
        if assignee is None:
            unassigned = n
        else:
            by_user[assignee] = n
    return Stats(by_status=by_status, by_user=by_user, unassigned=unassigned)
