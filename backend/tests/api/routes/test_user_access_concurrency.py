import pytest
from fastapi import HTTPException
from sqlalchemy import text
from sqlmodel import Session

from app import crud
from app.api.deps import (
    ACCESS_CONTROL_LOCK_KEY,
    lock_and_refresh_actor,
    require_fresh_admin,
)
from app.core.db import engine
from app.models import User, UserCreate, UserRole
from tests.utils.utils import random_email, random_lower_string


def test_concurrent_deactivation_respects_lock_and_fresh_read(db: Session) -> None:
    """
    A deactivates B while B's request is mid-flight. B's own process must
    not act on the data it read before A's commit: the shared advisory lock
    serializes the two, and populate_existing=True forces a fresh read once
    the lock is granted.
    """
    password = random_lower_string()
    admin_a_in = UserCreate(email=random_email(), password=password, role=UserRole.ADMIN)
    admin_b_in = UserCreate(email=random_email(), password=password, role=UserRole.ADMIN)
    admin_a = crud.create_user(session=db, user_create=admin_a_in)
    admin_b = crud.create_user(session=db, user_create=admin_b_in)
    admin_a_id = admin_a.id
    admin_b_id = admin_b.id

    session_1 = Session(engine)
    session_2 = Session(engine)
    try:
        actor_a = session_1.get(User, admin_a_id)
        assert actor_a is not None

        # Session 2 loads B while B is still active.
        actor_b = session_2.get(User, admin_b_id)
        assert actor_b is not None
        assert actor_b.is_active is True

        # 1) Session 1 takes the production lock for A.
        fresh_a = lock_and_refresh_actor(session=session_1, actor=actor_a)
        assert fresh_a.is_active is True

        # 2) Session 2 cannot acquire the same advisory lock while session 1
        # holds it for the rest of its transaction.
        got_lock = session_2.execute(
            text("SELECT pg_try_advisory_xact_lock(:key)"),
            {"key": ACCESS_CONTROL_LOCK_KEY},
        ).scalar_one()
        assert got_lock is False

        # 3) Session 1 deactivates B and commits, releasing its lock.
        b_in_session_1 = session_1.get(User, admin_b_id)
        assert b_in_session_1 is not None
        b_in_session_1.is_active = False
        session_1.add(b_in_session_1)
        session_1.commit()

        # Session 2 retries using the object it loaded before A's commit.
        with pytest.raises(HTTPException) as exc_info:
            require_fresh_admin(session=session_2, current_user=actor_b)
        assert exc_info.value.status_code == 401
    finally:
        session_1.close()
        session_2.close()

    with Session(engine) as verify_session:
        refreshed_a = verify_session.get(User, admin_a_id)
        refreshed_b = verify_session.get(User, admin_b_id)
        assert refreshed_a is not None
        assert refreshed_a.role == UserRole.ADMIN
        assert refreshed_a.is_active is True
        assert refreshed_b is not None
        assert refreshed_b.is_active is False
