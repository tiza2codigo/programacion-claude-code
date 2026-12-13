from datetime import UTC, date, datetime
from typing import Annotated, Literal

from pydantic import StringConstraints, model_validator
from sqlalchemy import JSON, Index
from sqlalchemy import Column as SAColumn
from sqlmodel import Field, SQLModel

Status = Literal["todo", "doing", "done"]
Priority = Literal["low", "medium", "high"]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Username = Annotated[
    str, StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[a-z0-9_]{3,30}$")
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
STATUSES: tuple[Status, ...] = ("todo", "doing", "done")


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True)
    display_name: str
    email: str | None = None
    role: str = "member"
    password_hash: str = ""


class AuthSession(SQLModel, table=True):
    __tablename__ = "session"

    token: str = Field(primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True, ondelete="CASCADE")
    expires_at: datetime


class UserRead(SQLModel):
    username: str
    display_name: str


class Register(SQLModel):
    username: Username
    password: Password
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""


class Login(SQLModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True)]
    password: str


class Task(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    title: str
    column: str = Field(default="todo", index=True)
    priority: str = "medium"
    labels: list[str] = Field(default_factory=list, sa_column=SAColumn(JSON, nullable=False))
    assignee: str | None = Field(default=None, index=True)
    position: int = 0
    # Sube con cada cambio; los clientes descartan los eventos con una versión anterior.
    version: int = 1
    created_at: date = Field(default_factory=date.today)
    completed_at: date | None = None
    due_date: date | None = None

    __table_args__ = (
        # Páginas de una columna en orden (y lo mismo filtrando por usuario)
        Index("ix_task_column_position", "column", "position", "id"),
        Index("ix_task_assignee_column_position", "assignee", "column", "position", "id"),
    )


# Esquemas de entrada y salida de la API


class TaskCreate(SQLModel):
    title: Title
    column: Status = "todo"
    priority: Priority = "medium"
    labels: list[str] = []
    due_date: date | None = None


class TaskMove(SQLModel):
    column: Status
    # Si se envía, la tarea se coloca justo antes de esta (None = al final de la columna).
    # Si no se envía, solo se cambia de columna (al final) y no se reordena.
    before_id: int | None = None
    # Alternativa a before_id: justo después de esta tarea. La web la usa al soltar
    # debajo de la última tarjeta cargada de una columna que tiene más páginas.
    after_id: int | None = None

    @model_validator(mode="after")
    def _one_reference(self):
        if {"before_id", "after_id"} <= self.model_fields_set:
            raise ValueError("Envía before_id o after_id, no los dos")
        if "after_id" in self.model_fields_set and self.after_id is None:
            raise ValueError("after_id no puede ser null")
        return self


class TaskRead(SQLModel):
    id: int
    title: str
    column: Status
    priority: Priority
    labels: list[str]
    assignee: str | None
    position: int
    version: int
    created_at: date
    completed_at: date | None
    due_date: date | None


class TaskPage(SQLModel):
    tasks: list[TaskRead]
    # Tareas de la columna (con el filtro aplicado), no solo las de esta página
    total: int


class Stats(SQLModel):
    by_status: dict[str, int]
    by_user: dict[str, int]
    unassigned: int
