from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import Repository, RepositoryAnalysis, User


async def get_owned_repository(db: AsyncSession, repo_id: str, user_id: str) -> Repository:
    res = await db.execute(select(Repository).where(Repository.id == repo_id, Repository.user_id == user_id))
    repo = res.scalar_one_or_none()
    if not repo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    return repo


async def get_readable_repository(db: AsyncSession, repo_id: str, user: User) -> Repository:
    if user.role != "admin":
        return await get_owned_repository(db, repo_id, user.id)
    result = await db.execute(select(Repository).where(Repository.id == repo_id))
    repo = result.scalar_one_or_none()
    if not repo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    return repo


async def get_latest_analysis(db: AsyncSession, repository_id: str) -> RepositoryAnalysis | None:
    res = await db.execute(
        select(RepositoryAnalysis)
        .where(RepositoryAnalysis.repository_id == repository_id)
        .order_by(RepositoryAnalysis.created_at.desc())
        .limit(1)
    )
    return res.scalar_one_or_none()


async def get_latest_completed_analysis(db: AsyncSession, repository_id: str) -> RepositoryAnalysis | None:
    res = await db.execute(
        select(RepositoryAnalysis)
        .where(
            RepositoryAnalysis.repository_id == repository_id,
            RepositoryAnalysis.status == "completed",
        )
        .order_by(RepositoryAnalysis.created_at.desc())
        .limit(1)
    )
    return res.scalar_one_or_none()
