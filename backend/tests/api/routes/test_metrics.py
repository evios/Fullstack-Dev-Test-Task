import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app import crud
from app.core.config import settings
from app.models import UserCreate, UserRole
from tests.utils.user import user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


@pytest.mark.parametrize(
    "role, expected_status",
    [
        ("admin", 200),
        ("manager", 200),
        ("member", 403),
        ("anonymous", 401),
    ],
)
def test_read_metrics_access(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    db: Session,
    role: str,
    expected_status: int,
) -> None:
    if role == "admin":
        headers = superuser_token_headers
    elif role == "manager":
        email = random_email()
        password = random_lower_string()
        user_in = UserCreate(email=email, password=password, role=UserRole.MANAGER)
        crud.create_user(session=db, user_create=user_in)
        headers = user_authentication_headers(
            client=client, email=email, password=password
        )
    elif role == "member":
        headers = normal_user_token_headers
    else:
        headers = {}

    r = client.get(f"{settings.API_V1_STR}/metrics/", headers=headers)
    assert r.status_code == expected_status
    if expected_status == 401:
        assert r.headers["www-authenticate"] == "Bearer"
