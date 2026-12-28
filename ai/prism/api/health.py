from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from prism.store.database import ping

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["ok", "down"]


@router.get("/internal/health")
def get_health() -> Health:
    database_up = ping()
    return Health(
        status="ok" if database_up else "degraded",
        database="ok" if database_up else "down",
    )
