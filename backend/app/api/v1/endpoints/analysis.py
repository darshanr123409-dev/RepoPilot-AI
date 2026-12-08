from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.models.models import CodeSymbol, RepositoryAnalysis, RepositoryFile, User
from app.schemas.schemas import (
    AnalyzeRequest,
    FileDetailResponse,
    FileListItem,
    RepositoryAnalysisSummary,
    SymbolResponse,
)
from app.security.auth import get_current_user
from app.services.audit import record_audit_log
from app.services.repo_access import (
    get_latest_completed_analysis,
    get_owned_repository,
    get_readable_repository,
)
from app.workers.analysis_worker import execute_analysis_with_session, run_repository_analysis_pipeline

router = APIRouter(prefix="/repositories/{repo_id}", tags=["analysis"])


@router.post("/analyze", response_model=RepositoryAnalysisSummary, status_code=status.HTTP_202_ACCEPTED)
async def trigger_analysis(
    repo_id: str,
    payload: AnalyzeRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RepositoryAnalysisSummary:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    analysis = RepositoryAnalysis(
        repository_id=repo.id,
        user_id=current_user.id,
        branch=payload.branch or repo.default_branch,
        status="pending",
        progress_pct=0,
        current_stage="queued",
    )
    db.add(analysis)
    await db.commit()
    await db.refresh(analysis)

    await record_audit_log(
        db,
        user_id=current_user.id,
        action="repository.analyze",
        resource_type="repository_analysis",
        resource_id=analysis.id,
        request=request,
    )

    if payload.run_sync:
        completed = await execute_analysis_with_session(
            db,
            repository_id=repo.id,
            analysis_id=analysis.id,
            branch=payload.branch,
        )
        return RepositoryAnalysisSummary.model_validate(completed)

    background_tasks.add_task(
        run_repository_analysis_pipeline,
        repository_id=repo.id,
        analysis_id=analysis.id,
        branch=payload.branch,
    )
    return RepositoryAnalysisSummary.model_validate(analysis)


@router.get("/analysis")
async def get_analysis_status(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    runs = (
        (
            await db.execute(
                select(RepositoryAnalysis)
                .where(RepositoryAnalysis.repository_id == repo.id)
                .order_by(RepositoryAnalysis.created_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )
    latest = RepositoryAnalysisSummary.model_validate(runs[0]) if runs else None
    history = [RepositoryAnalysisSummary.model_validate(r) for r in runs]
    return {"repository_id": repo.id, "latest": latest, "history": history}


@router.get("/structure")
async def get_repository_structure(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        return {
            "repository_id": repo.id,
            "analyzed": False,
            "tree": [],
            "languages": {},
            "frameworks": repo.frameworks_json,
            "manifests": repo.manifests_json,
            "entry_points": repo.entry_points_json,
        }

    files = (
        (
            await db.execute(
                select(RepositoryFile)
                .where(RepositoryFile.analysis_id == analysis.id)
                .order_by(RepositoryFile.path.asc())
            )
        )
        .scalars()
        .all()
    )

    root: dict[str, Any] = {"name": repo.name, "path": "", "type": "dir", "children": {}}
    for f in files:
        parts = f.path.split("/")
        curr = root
        for idx, part in enumerate(parts):
            is_last = idx == len(parts) - 1
            if is_last:
                curr["children"][part] = {
                    "name": part,
                    "path": f.path,
                    "type": "file",
                    "language": f.language,
                    "line_count": f.line_count,
                    "is_test": f.is_test,
                    "is_entry_point": f.is_entry_point,
                }
            else:
                if part not in curr["children"]:
                    sub_path = "/".join(parts[: idx + 1])
                    curr["children"][part] = {
                        "name": part,
                        "path": sub_path,
                        "type": "dir",
                        "children": {},
                    }
                curr = curr["children"][part]

    def serialize_tree(node: dict[str, Any]) -> list[dict[str, Any]]:
        children = list(node["children"].values())
        children.sort(key=lambda c: (0 if c["type"] == "dir" else 1, c["name"].lower()))
        out = []
        for ch in children:
            if ch["type"] == "dir":
                out.append(
                    {
                        "name": ch["name"],
                        "path": ch["path"],
                        "type": "dir",
                        "children": serialize_tree(ch),
                    }
                )
            else:
                out.append(ch)
        return out

    return {
        "repository_id": repo.id,
        "analysis_id": analysis.id,
        "analyzed": True,
        "tree": serialize_tree(root),
        "languages": analysis.language_breakdown_json,
        "frameworks": repo.frameworks_json,
        "manifests": repo.manifests_json,
        "entry_points": repo.entry_points_json,
        "summary": analysis.summary_json,
    }


@router.get("/files")
async def list_or_get_files(
    repo_id: str,
    path: str | None = Query(default=None),
    language: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    if current_user.role == "admin" and path:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Repository source files are not available in the admin read-only view.",
        )
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        return {"items": [], "total": 0, "file": None}

    if path:
        file_obj = (
            await db.execute(
                select(RepositoryFile).where(
                    RepositoryFile.analysis_id == analysis.id,
                    RepositoryFile.path == path,
                )
            )
        ).scalar_one_or_none()
        if not file_obj:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="File not found in latest analysis."
            )
        symbols = (
            (
                await db.execute(
                    select(CodeSymbol)
                    .where(CodeSymbol.file_id == file_obj.id)
                    .order_by(CodeSymbol.start_line.asc())
                )
            )
            .scalars()
            .all()
        )
        detail = FileDetailResponse(
            id=file_obj.id,
            path=file_obj.path,
            language=file_obj.language,
            size_bytes=file_obj.size_bytes,
            line_count=file_obj.line_count,
            is_test=file_obj.is_test,
            is_entry_point=file_obj.is_entry_point,
            content=file_obj.content,
            symbols=[SymbolResponse.model_validate(s) for s in symbols],
        )
        return {"file": detail}

    stmt = select(RepositoryFile).where(RepositoryFile.analysis_id == analysis.id)
    if language:
        stmt = stmt.where(RepositoryFile.language == language)
    if search:
        stmt = stmt.where(RepositoryFile.path.ilike(f"%{search}%"))
    all_rows = (await db.execute(stmt.order_by(RepositoryFile.path.asc()))).scalars().all()
    total = len(all_rows)
    sliced = all_rows[(page - 1) * page_size : page * page_size]
    return {
        "items": [FileListItem.model_validate(f) for f in sliced],
        "total": total,
        "page": page,
        "page_size": page_size,
    }
