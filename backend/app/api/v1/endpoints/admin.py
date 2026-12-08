from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.models.models import (
    ArchitectureEdge,
    ArchitectureNode,
    AuditLog,
    CodeReviewFinding,
    CodeSymbol,
    Conversation,
    Dependency,
    GeneratedDocumentation,
    PullRequestRecord,
    Repository,
    RepositoryAnalysis,
    RepositoryFile,
    SecurityFinding,
    TechnicalDebtFinding,
    TestSuggestion,
    User,
)
from app.schemas.schemas import (
    AdminActivityItem,
    AdminAnalysisSummary,
    AdminOverviewResponse,
    AdminUserItem,
    AdminUserProfileResponse,
    AdminUsersResponse,
    AdminUserStatusUpdate,
    AdminWorkspaceDetailResponse,
    AdminWorkspaceItem,
    AdminWorkspaceListResponse,
    UserResponse,
)
from app.security.auth import get_current_user
from app.services.audit import record_audit_log

router = APIRouter(prefix="/admin", tags=["administration"])

FEATURE_ARTIFACT_MODELS = {
    "files": RepositoryFile,
    "symbols": CodeSymbol,
    "dependencies": Dependency,
    "architecture_nodes": ArchitectureNode,
    "architecture_edges": ArchitectureEdge,
    "security_findings": SecurityFinding,
    "code_review_findings": CodeReviewFinding,
    "technical_debt_findings": TechnicalDebtFinding,
    "test_suggestions": TestSuggestion,
    "documentation_items": GeneratedDocumentation,
    "conversations": Conversation,
    "pull_requests": PullRequestRecord,
}


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required.")
    return current_user


def _analysis_summary(analysis: RepositoryAnalysis | None) -> AdminAnalysisSummary | None:
    if analysis is None:
        return None
    return AdminAnalysisSummary(
        id=analysis.id,
        status=analysis.status,
        progress_pct=analysis.progress_pct,
        file_count=analysis.file_count,
        total_lines=analysis.total_lines,
        branch=analysis.branch,
        commit_sha=analysis.commit_sha,
        language_breakdown_json=analysis.language_breakdown_json or {},
        created_at=analysis.created_at,
    )


def _workspace_item(
    repository: Repository,
    owner: User,
    latest_analysis: RepositoryAnalysis | None,
) -> AdminWorkspaceItem:
    return AdminWorkspaceItem(
        id=repository.id,
        user_id=owner.id,
        owner_username=owner.username,
        owner_email=owner.email,
        owner_full_name=owner.full_name,
        full_name=repository.full_name,
        github_url=repository.github_url,
        description=repository.description,
        default_branch=repository.default_branch,
        primary_language=repository.primary_language,
        is_private=repository.is_private,
        created_at=repository.created_at,
        updated_at=repository.updated_at,
        latest_analysis=_analysis_summary(latest_analysis),
    )


async def _list_user_workspaces(db: AsyncSession, user_id: str) -> list[AdminWorkspaceItem]:
    rows = (
        await db.execute(
            select(Repository, User)
            .join(User, Repository.user_id == User.id)
            .where(Repository.user_id == user_id)
            .order_by(Repository.updated_at.desc())
            .limit(100)
        )
    ).all()
    repository_ids = [repository.id for repository, _owner in rows]
    latest_by_repository: dict[str, RepositoryAnalysis] = {}
    if repository_ids:
        analyses = (
            await db.execute(
                select(RepositoryAnalysis)
                .where(RepositoryAnalysis.repository_id.in_(repository_ids))
                .order_by(RepositoryAnalysis.created_at.desc())
            )
        ).scalars().all()
        for analysis in analyses:
            latest_by_repository.setdefault(analysis.repository_id, analysis)
    return [
        _workspace_item(repository, owner, latest_by_repository.get(repository.id))
        for repository, owner in rows
    ]


@router.get("/overview", response_model=AdminOverviewResponse)
async def get_admin_overview(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminOverviewResponse:
    users_total = (await db.execute(select(func.count()).select_from(User))).scalar_one()
    active_users = (
        await db.execute(select(func.count()).select_from(User).where(User.is_active.is_(True)))
    ).scalar_one()
    repositories_total = (await db.execute(select(func.count()).select_from(Repository))).scalar_one()
    analyses_total = (await db.execute(select(func.count()).select_from(RepositoryAnalysis))).scalar_one()
    activity_rows = (
        await db.execute(
            select(AuditLog, User.username)
            .outerjoin(User, AuditLog.user_id == User.id)
            .order_by(AuditLog.created_at.desc())
            .limit(10)
        )
    ).all()

    return AdminOverviewResponse(
        users_total=users_total,
        active_users=active_users,
        disabled_users=users_total - active_users,
        repositories_total=repositories_total,
        analyses_total=analyses_total,
        recent_activity=[
            AdminActivityItem(
                id=log.id,
                username=username,
                action=log.action,
                resource_type=log.resource_type,
                resource_id=log.resource_id,
                created_at=log.created_at,
            )
            for log, username in activity_rows
        ],
    )


@router.get("/users/{user_id}", response_model=AdminUserProfileResponse)
async def get_admin_user_profile(
    user_id: str,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserProfileResponse:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    repositories_count = (
        await db.execute(select(func.count()).select_from(Repository).where(Repository.user_id == user.id))
    ).scalar_one()
    analyses_count = (
        await db.execute(
            select(func.count()).select_from(RepositoryAnalysis).where(RepositoryAnalysis.user_id == user.id)
        )
    ).scalar_one()
    conversations_count = (
        await db.execute(select(func.count()).select_from(Conversation).where(Conversation.user_id == user.id))
    ).scalar_one()
    docs_count = (
        await db.execute(
            select(func.count())
            .select_from(GeneratedDocumentation)
            .where(GeneratedDocumentation.user_id == user.id)
        )
    ).scalar_one()
    activity_rows = (
        await db.execute(
            select(AuditLog, User.username)
            .outerjoin(User, AuditLog.user_id == User.id)
            .where(AuditLog.user_id == user.id)
            .order_by(AuditLog.created_at.desc())
            .limit(20)
        )
    ).all()
    return AdminUserProfileResponse(
        user=UserResponse.model_validate(user),
        stats={
            "repositories_count": repositories_count,
            "analyses_count": analyses_count,
            "conversations_count": conversations_count,
            "docs_count": docs_count,
        },
        workspaces=await _list_user_workspaces(db, user.id),
        recent_activity=[
            AdminActivityItem(
                id=log.id,
                username=username,
                action=log.action,
                resource_type=log.resource_type,
                resource_id=log.resource_id,
                created_at=log.created_at,
            )
            for log, username in activity_rows
        ],
    )


@router.get("/users", response_model=AdminUsersResponse)
async def list_admin_users(
    search: str | None = Query(default=None, max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUsersResponse:
    statement = select(User)
    count_statement = select(func.count()).select_from(User)
    if search and search.strip():
        term = f"%{search.strip()}%"
        condition = or_(
            User.username.ilike(term),
            User.email.ilike(term),
            User.full_name.ilike(term),
        )
        statement = statement.where(condition)
        count_statement = count_statement.where(condition)

    total = (await db.execute(count_statement)).scalar_one()
    users = (
        await db.execute(
            statement.order_by(User.created_at.desc(), User.username.asc()).offset(offset).limit(limit)
        )
    ).scalars().all()
    return AdminUsersResponse(
        users=[AdminUserItem.model_validate(user) for user in users],
        total=total,
        offset=offset,
        limit=limit,
    )


@router.get("/workspaces", response_model=AdminWorkspaceListResponse)
async def list_admin_workspaces(
    search: str | None = Query(default=None, max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminWorkspaceListResponse:
    statement = select(Repository, User).join(User, Repository.user_id == User.id)
    count_statement = select(func.count()).select_from(Repository).join(User, Repository.user_id == User.id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        condition = or_(
            Repository.full_name.ilike(term),
            Repository.github_url.ilike(term),
            User.username.ilike(term),
            User.email.ilike(term),
            User.full_name.ilike(term),
        )
        statement = statement.where(condition)
        count_statement = count_statement.where(condition)

    total = (await db.execute(count_statement)).scalar_one()
    rows = (
        await db.execute(
            statement.order_by(Repository.updated_at.desc()).offset(offset).limit(limit)
        )
    ).all()
    repository_ids = [repository.id for repository, _owner in rows]
    latest_by_repository: dict[str, RepositoryAnalysis] = {}
    if repository_ids:
        analyses = (
            await db.execute(
                select(RepositoryAnalysis)
                .where(RepositoryAnalysis.repository_id.in_(repository_ids))
                .order_by(RepositoryAnalysis.created_at.desc())
            )
        ).scalars().all()
        for analysis in analyses:
            latest_by_repository.setdefault(analysis.repository_id, analysis)
    return AdminWorkspaceListResponse(
        workspaces=[
            _workspace_item(repository, owner, latest_by_repository.get(repository.id))
            for repository, owner in rows
        ],
        total=total,
        offset=offset,
        limit=limit,
    )


@router.get("/workspaces/{repository_id}", response_model=AdminWorkspaceDetailResponse)
async def get_admin_workspace(
    repository_id: str,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminWorkspaceDetailResponse:
    row = (
        await db.execute(
            select(Repository, User)
            .join(User, Repository.user_id == User.id)
            .where(Repository.id == repository_id)
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")

    repository, owner = row
    analyses = (
        await db.execute(
            select(RepositoryAnalysis)
            .where(RepositoryAnalysis.repository_id == repository.id)
            .order_by(RepositoryAnalysis.created_at.desc())
            .limit(100)
        )
    ).scalars().all()
    latest = analyses[0] if analyses else None
    feature_counts: dict[str, int] = {}
    for feature, model in FEATURE_ARTIFACT_MODELS.items():
        feature_counts[feature] = (
            await db.execute(
                select(func.count()).select_from(model).where(model.repository_id == repository.id)
            )
        ).scalar_one()

    return AdminWorkspaceDetailResponse(
        workspace=_workspace_item(repository, owner, latest),
        analyses=[_analysis_summary(analysis) for analysis in analyses if analysis is not None],
        feature_counts=feature_counts,
    )


@router.patch("/users/{user_id}/status", response_model=AdminUserItem)
async def set_user_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserItem:
    if user_id == admin.id and not payload.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot disable your own account.")

    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.role == "admin" and target.is_active and not payload.is_active:
        active_admins = (
            await db.execute(
                select(func.count())
                .select_from(User)
                .where(User.role == "admin", User.is_active.is_(True))
            )
        ).scalar_one()
        if active_admins <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The last active administrator cannot be disabled.",
            )

    target.is_active = payload.is_active
    await db.commit()
    await db.refresh(target)
    await record_audit_log(
        db,
        user_id=admin.id,
        action="admin.user_enabled" if payload.is_active else "admin.user_disabled",
        resource_type="user",
        resource_id=target.id,
        request=request,
        metadata={"target_username": target.username},
    )
    return AdminUserItem.model_validate(target)