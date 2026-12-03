from collections.abc import Generator
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jwt.exceptions import InvalidTokenError
from pydantic import ValidationError
from sqlalchemy import text
from sqlmodel import Session

from app.core import security
from app.core.config import settings
from app.core.db import engine
from app.models import TokenPayload, User, UserRole

reusable_oauth2 = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/login/access-token"
)


def get_db() -> Generator[Session]:
    with Session(engine) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_db)]
TokenDep = Annotated[str, Depends(reusable_oauth2)]


def get_current_user(session: SessionDep, token: TokenDep) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[security.ALGORITHM]
        )
        token_data = TokenPayload(**payload)
    except (InvalidTokenError, ValidationError):
        raise credentials_exception
    user = session.get(User, token_data.sub)
    if not user or not user.is_active:
        raise credentials_exception
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_admin_or_manager(current_user: CurrentUser) -> User:
    if current_user.role not in {UserRole.ADMIN, UserRole.MANAGER}:
        raise HTTPException(
            status_code=403, detail="The user doesn't have enough privileges"
        )
    return current_user


def require_admin(current_user: CurrentUser) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=403, detail="The user doesn't have enough privileges"
        )
    return current_user

# Fixed key shared by every access-changing write (role, is_active, delete) so
# they serialize against each other for the lifetime of the transaction.
ACCESS_CONTROL_LOCK_KEY = 72179


def lock_and_refresh_actor(*, session: Session, actor: User) -> User:
    """
    Take the shared advisory lock, then re-read the actor in the same
    session. A plain session.get() could still return the object as it was
    loaded before this request started waiting for the lock, which would let
    a privilege check pass on data another admin's committed change already
    invalidated. populate_existing=True forces SQLAlchemy to refresh it from
    the row PostgreSQL now shows under READ COMMITTED.
    """
    session.execute(
        text("SELECT pg_advisory_xact_lock(:key)"), {"key": ACCESS_CONTROL_LOCK_KEY}
    )
    fresh_actor = session.get(User, actor.id, populate_existing=True)
    if fresh_actor is None or not fresh_actor.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return fresh_actor


def require_fresh_admin(session: SessionDep, current_user: CurrentUser) -> User:
    """
    Depends()-ready gate for routes that mutate access: locks, re-reads the
    caller, and enforces Admin on that fresh record. Returns the refreshed
    actor so the route can reuse it (e.g. for a self-id check) without
    issuing another query.
    """
    actor = lock_and_refresh_actor(session=session, actor=current_user)
    if actor.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=403, detail="The user doesn't have enough privileges"
        )
    return actor


def require_fresh_non_admin_self(session: SessionDep, current_user: CurrentUser) -> User:
    """
    Depends()-ready gate for self-deletion: locks, re-reads the caller, and
    rejects Admins. Catches the case where the caller was promoted to Admin
    while this request was waiting for the lock.
    """
    actor = lock_and_refresh_actor(session=session, actor=current_user)
    if actor.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=403, detail="Super users are not allowed to delete themselves"
        )
    return actor
