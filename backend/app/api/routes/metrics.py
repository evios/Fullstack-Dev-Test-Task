from fastapi import APIRouter, Depends
from sqlmodel import SQLModel, col, func, select

from app.api.deps import SessionDep, require_permission
from app.models import Item, Permission, User, UserRole

router = APIRouter(
    prefix="/metrics",
    tags=["metrics"],
    dependencies=[Depends(require_permission(Permission.METRICS_READ))],
)


class MetricsPublic(SQLModel):
    total_users: int
    active_users: int
    users_by_role: dict[UserRole, int]
    total_items: int


@router.get("/")
def read_metrics(session: SessionDep) -> MetricsPublic:
    """
    Basic usage metrics.
    """
    total_users = session.exec(select(func.count()).select_from(User)).one()
    active_users = session.exec(
        select(func.count()).select_from(User).where(col(User.is_active))
    ).one()
    role_counts = session.exec(
        select(User.role, func.count()).group_by(User.role)
    ).all()
    users_by_role = dict.fromkeys(UserRole, 0)
    for role, count in role_counts:
        users_by_role[UserRole(role)] = count
    total_items = session.exec(select(func.count()).select_from(Item)).one()
    return MetricsPublic(
        total_users=total_users,
        active_users=active_users,
        users_by_role=users_by_role,
        total_items=total_items,
    )
