"""Sample Python fixture module for parser testing."""

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class ItemModel(BaseModel):
    name: str
    price: float


@router.get("/items")
async def list_items() -> list[ItemModel]:
    """Return all available items."""
    return []


def compute_total(values: list[float]) -> float:
    total = 0.0
    for val in values:
        if val > 0:
            total += val
    return total
