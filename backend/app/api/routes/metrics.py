from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import require_admin_or_manager
from app.models import Message

router = APIRouter(prefix="/metrics", tags=["metrics"])


@router.get(
    "/",
    dependencies=[Depends(require_admin_or_manager)],
    response_model=Message,
)
def read_metrics() -> Any:
    """
    Retrieve metrics.
    """
    return Message(message="Metrics are not configured yet")
