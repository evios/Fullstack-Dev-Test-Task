from fastapi.testclient import TestClient
from sqlmodel import Session

from app import crud
from app.core.config import settings
from app.models import User, UserCreate, UserRole
from tests.utils.item import create_random_item
from tests.utils.user import user_authentication_headers
from tests.utils.utils import random_email, random_lower_string

USERS_URL = f"{settings.API_V1_STR}/users/"
METRICS_URL = f"{settings.API_V1_STR}/metrics/"


def create_user_with_role(
    client: TestClient, db: Session, role: UserRole
) -> tuple[User, dict[str, str]]:
    email = random_email()
    password = random_lower_string()
    user = crud.create_user(
        session=db, user_create=UserCreate(email=email, password=password, role=role)
    )
    headers = user_authentication_headers(client=client, email=email, password=password)
    return user, headers


def test_manager_can_view_users_and_metrics(client: TestClient, db: Session) -> None:
    _, headers = create_user_with_role(client, db, UserRole.MANAGER)
    other_user, _ = create_user_with_role(client, db, UserRole.MEMBER)

    assert client.get(USERS_URL, headers=headers).status_code == 200
    r = client.get(f"{USERS_URL}{other_user.id}", headers=headers)
    assert r.status_code == 200
    assert r.json()["email"] == other_user.email

    r = client.get(METRICS_URL, headers=headers)
    assert r.status_code == 200
    assert set(r.json()["users_by_role"]) == {"admin", "manager", "member"}


def test_manager_cannot_change_users(client: TestClient, db: Session) -> None:
    _, headers = create_user_with_role(client, db, UserRole.MANAGER)
    target, _ = create_user_with_role(client, db, UserRole.MEMBER)

    r = client.post(
        USERS_URL,
        headers=headers,
        json={"email": random_email(), "password": random_lower_string()},
    )
    assert r.status_code == 403
    r = client.patch(f"{USERS_URL}{target.id}", headers=headers, json={"role": "admin"})
    assert r.status_code == 403
    r = client.patch(
        f"{USERS_URL}{target.id}", headers=headers, json={"is_active": False}
    )
    assert r.status_code == 403
    assert client.delete(f"{USERS_URL}{target.id}", headers=headers).status_code == 403

    db.refresh(target)
    assert target.role == UserRole.MEMBER
    assert target.is_active


def test_manager_only_sees_own_items(client: TestClient, db: Session) -> None:
    _, headers = create_user_with_role(client, db, UserRole.MANAGER)
    foreign_item = create_random_item(db)

    r = client.get(f"{settings.API_V1_STR}/items/", headers=headers)
    assert r.status_code == 200
    assert r.json()["count"] == 0
    r = client.get(f"{settings.API_V1_STR}/items/{foreign_item.id}", headers=headers)
    assert r.status_code == 403


def test_member_cannot_view_users_or_metrics(client: TestClient, db: Session) -> None:
    _, headers = create_user_with_role(client, db, UserRole.MEMBER)
    other_user, _ = create_user_with_role(client, db, UserRole.MEMBER)

    assert client.get(USERS_URL, headers=headers).status_code == 403
    assert client.get(f"{USERS_URL}{other_user.id}", headers=headers).status_code == 403
    assert client.get(METRICS_URL, headers=headers).status_code == 403


def test_member_can_update_profile_but_not_own_role(
    client: TestClient, db: Session
) -> None:
    user, headers = create_user_with_role(client, db, UserRole.MEMBER)

    r = client.patch(
        f"{USERS_URL}me",
        headers=headers,
        json={"full_name": "New Name", "role": "admin"},
    )
    assert r.status_code == 200
    assert r.json()["full_name"] == "New Name"
    assert r.json()["role"] == "member"
    db.refresh(user)
    assert user.role == UserRole.MEMBER


def test_signup_cannot_choose_role(client: TestClient) -> None:
    r = client.post(
        f"{USERS_URL}signup",
        json={
            "email": random_email(),
            "password": random_lower_string(),
            "role": "admin",
        },
    )
    assert r.status_code == 200
    assert r.json()["role"] == "member"


def test_me_exposes_role_permissions(client: TestClient, db: Session) -> None:
    _, headers = create_user_with_role(client, db, UserRole.MANAGER)
    r = client.get(f"{USERS_URL}me", headers=headers)
    assert r.status_code == 200
    assert r.json()["role"] == "manager"
    assert r.json()["permissions"] == ["metrics:read", "users:read"]


def test_admin_can_change_role(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    target, _ = create_user_with_role(client, db, UserRole.MEMBER)
    r = client.patch(
        f"{USERS_URL}{target.id}",
        headers=superuser_token_headers,
        json={"role": "manager"},
    )
    assert r.status_code == 200
    assert r.json()["role"] == "manager"


def test_role_change_applies_to_existing_session(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    manager, headers = create_user_with_role(client, db, UserRole.MANAGER)
    assert client.get(USERS_URL, headers=headers).status_code == 200

    r = client.patch(
        f"{USERS_URL}{manager.id}",
        headers=superuser_token_headers,
        json={"role": "member"},
    )
    assert r.status_code == 200
    assert client.get(USERS_URL, headers=headers).status_code == 403


def test_deactivation_revokes_existing_session(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    user, headers = create_user_with_role(client, db, UserRole.MANAGER)
    assert client.get(f"{USERS_URL}me", headers=headers).status_code == 200

    r = client.patch(
        f"{USERS_URL}{user.id}",
        headers=superuser_token_headers,
        json={"is_active": False},
    )
    assert r.status_code == 200
    r = client.get(f"{USERS_URL}me", headers=headers)
    assert r.status_code == 401
    assert r.json()["detail"] == "Inactive user"


def test_deleted_user_session_is_unauthorized(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    user, headers = create_user_with_role(client, db, UserRole.MEMBER)
    r = client.delete(f"{USERS_URL}{user.id}", headers=superuser_token_headers)
    assert r.status_code == 200
    assert client.get(f"{USERS_URL}me", headers=headers).status_code == 401


def test_invalid_token_is_unauthorized(client: TestClient) -> None:
    r = client.get(f"{USERS_URL}me", headers={"Authorization": "Bearer invalid"})
    assert r.status_code == 401


def test_admin_cannot_demote_or_deactivate_self(
    client: TestClient, db: Session
) -> None:
    admin, headers = create_user_with_role(client, db, UserRole.ADMIN)

    r = client.patch(f"{USERS_URL}{admin.id}", headers=headers, json={"role": "member"})
    assert r.status_code == 403
    r = client.patch(
        f"{USERS_URL}{admin.id}", headers=headers, json={"is_active": False}
    )
    assert r.status_code == 403
    db.refresh(admin)
    assert admin.role == UserRole.ADMIN
    assert admin.is_active
