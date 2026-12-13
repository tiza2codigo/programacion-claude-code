import os
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from pwdlib import PasswordHash
from sqlmodel import Session, delete, select

from .db import get_session
from .models import AuthSession, Login, Register, User, UserRead, utcnow

COOKIE_NAME = "sesion"
SESSION_TTL = timedelta(days=7)
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"

password_hash = PasswordHash.recommended()  # Argon2
_DUMMY_HASH = password_hash.hash("contraseña-ficticia")

SessionDep = Annotated[Session, Depends(get_session)]

router = APIRouter(prefix="/auth", tags=["auth"])


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def _start_session(session: Session, response: Response, user: User) -> None:
    token = secrets.token_urlsafe(32)
    session.add(AuthSession(token=token, user_id=user.id, expires_at=utcnow() + SESSION_TTL))
    session.commit()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        path="/",
    )


def user_from_token(session: Session, token: str | None) -> User | None:
    if token:
        auth = session.get(AuthSession, token)
        if auth and auth.expires_at > utcnow():
            return session.get(User, auth.user_id)
    return None


def current_user(
    session: SessionDep,
    token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
) -> User:
    if user := user_from_token(session, token):
        return user
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inicia sesión para continuar")


CurrentUser = Annotated[User, Depends(current_user)]


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=UserRead)
def register(data: Register, response: Response, session: SessionDep):
    if session.exec(select(User).where(User.username == data.username)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese nombre de usuario ya existe")
    user = User(
        username=data.username,
        display_name=data.display_name or data.username,
        password_hash=hash_password(data.password),
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    _start_session(session, response, user)
    return user


@router.post("/login", response_model=UserRead)
def login(data: Login, response: Response, session: SessionDep):
    user = session.exec(select(User).where(User.username == data.username)).first()
    # Se verifica siempre un hash para no revelar si el usuario existe.
    valid = password_hash.verify(data.password, user.password_hash if user and user.password_hash else _DUMMY_HASH)
    if not user or not user.password_hash or not valid:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario o contraseña incorrectos")
    session.exec(delete(AuthSession).where(AuthSession.expires_at <= utcnow()))
    _start_session(session, response, user)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    session: SessionDep,
    token: Annotated[str | None, Cookie(alias=COOKIE_NAME)] = None,
):
    if token:
        session.exec(delete(AuthSession).where(AuthSession.token == token))
        session.commit()
    response.delete_cookie(COOKIE_NAME, path="/")


@router.get("/me", response_model=UserRead)
def me(user: CurrentUser):
    return user
