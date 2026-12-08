from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.models.models import Repository, User
from app.public_scanner import scanner
from app.public_schemas import RepositoryAnalysis, RepositoryRequest
from app.scanner.github_client import SafeGitHubClient
from app.schemas.schemas import (
    PaginatedRepositoriesResponse,
    RepositoryAnalysisSummary,
    RepositoryCreateRequest,
    RepositoryResponse,
    RepositoryValidateRequest,
    RepositoryValidateResponse,
)
from app.security.auth import get_current_user
from app.security.token_vault import get_user_github_token
from app.services.audit import record_audit_log
from app.services.repo_access import get_latest_analysis, get_owned_repository, get_readable_repository

router = APIRouter(prefix="/repositories", tags=["repositories"])


@router.post("/analyze", response_model=RepositoryAnalysis)
async def analyze_public_repository(payload: RepositoryRequest) -> dict:
    """Scan a public GitHub repository without requiring an account or persisting its contents."""
    return await scanner.analyze(payload.url)


@router.post("/validate", response_model=RepositoryValidateResponse)
async def validate_repository(
    payload: RepositoryValidateRequest,
    current_user: User = Depends(get_current_user),
) -> RepositoryValidateResponse:
    client = SafeGitHubClient(github_token=get_user_github_token(current_user))
    meta = await client.validate_repository(payload.github_url, branch_override=payload.branch)
    return RepositoryValidateResponse(**meta)


@router.post("", response_model=RepositoryResponse, status_code=status.HTTP_201_CREATED)
async def create_repository(
    payload: RepositoryCreateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RepositoryResponse:
    client = SafeGitHubClient(github_token=get_user_github_token(current_user))
    meta = await client.validate_repository(payload.github_url, branch_override=payload.branch)

    existing = (
        await db.execute(
            select(Repository).where(
                Repository.user_id == current_user.id,
                Repository.github_url == meta["canonical_url"],
            )
        )
    ).scalar_one_or_none()
    if existing:
        existing.is_private = bool(meta.get("is_private", False))
        await db.commit()
        latest = await get_latest_analysis(db, existing.id)
        resp = RepositoryResponse.model_validate(existing)
        resp.latest_analysis = RepositoryAnalysisSummary.model_validate(latest) if latest else None
        return resp

    repo = Repository(
        user_id=current_user.id,
        owner=meta["owner"],
        name=meta["repo"],
        full_name=meta["full_name"],
        github_url=meta["canonical_url"],
        default_branch=payload.branch or meta["branch"],
        description=meta["description"],
        primary_language=meta["primary_language"],
        is_private=bool(meta.get("is_private", False)),
        stars_count=meta["stars_count"],
        forks_count=meta["forks_count"],
    )
    db.add(repo)
    await db.commit()
    await db.refresh(repo)

    await record_audit_log(
        db,
        user_id=current_user.id,
        action="repository.create",
        resource_type="repository",
        resource_id=repo.id,
        request=request,
        metadata={"github_url": repo.github_url},
    )
    return RepositoryResponse.model_validate(repo)


@router.get("", response_model=PaginatedRepositoriesResponse)
async def list_repositories(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedRepositoriesResponse:
    total = (
        await db.execute(
            select(func.count()).select_from(Repository).where(Repository.user_id == current_user.id)
        )
    ).scalar_one()

    repos = (
        (
            await db.execute(
                select(Repository)
                .where(Repository.user_id == current_user.id)
                .order_by(Repository.updated_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        )
        .scalars()
        .all()
    )

    items: list[RepositoryResponse] = []
    for repo in repos:
        latest = await get_latest_analysis(db, repo.id)
        item = RepositoryResponse.model_validate(repo)
        item.latest_analysis = RepositoryAnalysisSummary.model_validate(latest) if latest else None
        items.append(item)

    return PaginatedRepositoriesResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/{repo_id}", response_model=RepositoryResponse)
async def get_repository(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RepositoryResponse:
    repo = await get_readable_repository(db, repo_id, current_user)
    latest = await get_latest_analysis(db, repo.id)
    resp = RepositoryResponse.model_validate(repo)
    resp.latest_analysis = RepositoryAnalysisSummary.model_validate(latest) if latest else None
    return resp


@router.delete("/{repo_id}", status_code=status.HTTP_200_OK)
async def delete_repository(
    repo_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    if not repo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    await db.delete(repo)
    await db.commit()
    await record_audit_log(
        db,
        user_id=current_user.id,
        action="repository.delete",
        resource_type="repository",
        resource_id=repo_id,
        request=request,
    )
    return {"deleted": True, "repository_id": repo_id}
