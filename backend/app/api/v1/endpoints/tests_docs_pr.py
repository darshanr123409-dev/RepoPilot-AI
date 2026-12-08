from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.generators.doc_generator import DocumentationGenerator
from app.generators.pr_analyzer import PullRequestAnalyzer
from app.generators.test_generator import TestIntelligenceGenerator
from app.models.models import (
    CodeSymbol,
    Dependency,
    GeneratedDocumentation,
    PullRequestRecord,
    RepositoryFile,
    TestSuggestion,
    User,
)
from app.scanner.github_client import SafeGitHubClient
from app.schemas.schemas import (
    DocumentationGenerateRequest,
    DocumentationResponse,
    PullRequestAnalyzeRequest,
    PullRequestResponse,
    TestSuggestionRequest,
    TestSuggestionResponse,
)
from app.security.auth import get_current_user
from app.security.token_vault import get_user_github_token
from app.services.audit import record_audit_log
from app.services.repo_access import (
    get_latest_completed_analysis,
    get_owned_repository,
    get_readable_repository,
)

router = APIRouter(prefix="/repositories/{repo_id}", tags=["tests-docs-prs"])


@router.post("/test-suggestions")
async def generate_test_suggestions(
    repo_id: str,
    payload: TestSuggestionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Complete repository analysis first."
        )

    files = (
        (await db.execute(select(RepositoryFile).where(RepositoryFile.analysis_id == analysis.id)))
        .scalars()
        .all()
    )
    syms = (await db.execute(select(CodeSymbol).where(CodeSymbol.analysis_id == analysis.id))).scalars().all()
    deps = (await db.execute(select(Dependency).where(Dependency.analysis_id == analysis.id))).scalars().all()

    items = TestIntelligenceGenerator.generate(
        files=[{"path": f.path, "language": f.language, "is_test": f.is_test} for f in files],
        symbols=[
            {
                "file_path": s.file_path,
                "symbol_type": s.symbol_type,
                "name": s.name,
                "metadata_json": s.metadata_json,
            }
            for s in syms
        ],
        dependencies=[{"source_file": d.source_file, "resolved_file": d.resolved_file} for d in deps],
        target_file=payload.file_path,
        framework=payload.framework,
    )

    if not payload.file_path:
        await db.execute(delete(TestSuggestion).where(TestSuggestion.repository_id == repo.id))
    else:
        await db.execute(
            delete(TestSuggestion).where(
                TestSuggestion.repository_id == repo.id,
                TestSuggestion.target_file == payload.file_path,
            )
        )

    records = [TestSuggestion(repository_id=repo.id, analysis_id=analysis.id, **item) for item in items]
    for rec in records:
        db.add(rec)
    await db.commit()
    for rec in records:
        await db.refresh(rec)

    existing_tests = [f.path for f in files if f.is_test]
    return {
        "repository_id": repo.id,
        "existing_tests": existing_tests,
        "execution_notice": "Generated test code is never automatically executed on the server. Review and download for local or isolated CI execution.",
        "suggestions": [TestSuggestionResponse.model_validate(r) for r in records],
    }


@router.get("/test-suggestions")
async def list_test_suggestions(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    analysis = await get_latest_completed_analysis(db, repo.id)
    rows = (
        (await db.execute(select(TestSuggestion).where(TestSuggestion.repository_id == repo.id)))
        .scalars()
        .all()
    )
    existing_tests: list[str] = []
    if analysis:
        files = (
            (
                await db.execute(
                    select(RepositoryFile).where(
                        RepositoryFile.analysis_id == analysis.id,
                        RepositoryFile.is_test.is_(True),
                    )
                )
            )
            .scalars()
            .all()
        )
        existing_tests = [f.path for f in files]
    return {
        "repository_id": repo.id,
        "existing_tests": existing_tests,
        "execution_notice": "Generated test code is never automatically executed on the server. Review and download for local or isolated CI execution.",
        "suggestions": [TestSuggestionResponse.model_validate(r) for r in rows],
    }


@router.post("/documentation", response_model=DocumentationResponse)
async def generate_documentation(
    repo_id: str,
    payload: DocumentationGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentationResponse:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Complete repository analysis first."
        )

    files = (
        (await db.execute(select(RepositoryFile).where(RepositoryFile.analysis_id == analysis.id)))
        .scalars()
        .all()
    )
    syms = (await db.execute(select(CodeSymbol).where(CodeSymbol.analysis_id == analysis.id))).scalars().all()
    deps = (await db.execute(select(Dependency).where(Dependency.analysis_id == analysis.id))).scalars().all()

    doc_data = await DocumentationGenerator().generate(
        repository=repo,
        analysis=analysis,
        files=[
            {"path": f.path, "language": f.language, "line_count": f.line_count, "content": f.content}
            for f in files
        ],
        symbols=[
            {
                "file_path": s.file_path,
                "symbol_type": s.symbol_type,
                "name": s.name,
                "qualified_name": s.qualified_name,
                "start_line": s.start_line,
                "end_line": s.end_line,
                "signature": s.signature,
                "metadata_json": s.metadata_json,
            }
            for s in syms
        ],
        dependencies=[{"source_file": d.source_file, "resolved_file": d.resolved_file} for d in deps],
        doc_type=payload.doc_type,
        target_file=payload.target_file,
    )

    max_ver = (
        await db.execute(
            select(func.coalesce(func.max(GeneratedDocumentation.version), 0)).where(
                GeneratedDocumentation.repository_id == repo.id,
                GeneratedDocumentation.doc_type == payload.doc_type,
            )
        )
    ).scalar_one()

    record = GeneratedDocumentation(
        repository_id=repo.id,
        user_id=current_user.id,
        doc_type=payload.doc_type,
        title=doc_data["title"],
        content=doc_data["content"],
        version=int(max_ver) + 1,
        provenance_notes=doc_data["provenance_notes"],
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return DocumentationResponse.model_validate(record)


@router.get("/documentation", response_model=list[DocumentationResponse])
async def list_documentation(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DocumentationResponse]:
    repo = await get_readable_repository(db, repo_id, current_user)
    rows = (
        (
            await db.execute(
                select(GeneratedDocumentation)
                .where(GeneratedDocumentation.repository_id == repo.id)
                .order_by(GeneratedDocumentation.created_at.desc())
                .limit(30)
            )
        )
        .scalars()
        .all()
    )
    return [DocumentationResponse.model_validate(r) for r in rows]


@router.get("/pull-requests")
async def list_pull_requests(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    stored = (
        (
            await db.execute(
                select(PullRequestRecord)
                .where(PullRequestRecord.repository_id == repo.id)
                .order_by(PullRequestRecord.pr_number.desc())
            )
        )
        .scalars()
        .all()
    )

    github_prs: list[dict[str, Any]] = []
    fetch_error: str | None = None
    if current_user.role != "admin":
        try:
            raw_prs = await SafeGitHubClient(
                github_token=get_user_github_token(current_user)
            ).fetch_pull_requests(repo.owner, repo.name)
            github_prs = [
                {
                    "pr_number": item.get("number"),
                    "title": item.get("title", ""),
                    "author": (item.get("user") or {}).get("login", "unknown"),
                    "state": item.get("state", "open"),
                    "head_branch": (item.get("head") or {}).get("ref", ""),
                    "base_branch": (item.get("base") or {}).get("ref", ""),
                    "html_url": item.get("html_url", ""),
                    "created_at": item.get("created_at"),
                }
                for item in raw_prs
            ]
        except Exception as exc:
            fetch_error = str(exc)

    return {
        "repository_id": repo.id,
        "github_pull_requests": github_prs,
        "analyzed_pull_requests": [PullRequestResponse.model_validate(r) for r in stored],
        "fetch_error": fetch_error,
    }


@router.post("/pull-requests/analyze", response_model=PullRequestResponse)
async def analyze_pull_request(
    repo_id: str,
    payload: PullRequestAnalyzeRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PullRequestResponse:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    analysis = await get_latest_completed_analysis(db, repo.id)

    pr_payload = await SafeGitHubClient(github_token=get_user_github_token(current_user)).fetch_pull_request_detail(
        repo.owner, repo.name, payload.pr_number
    )

    all_files: list[dict[str, Any]] = []
    deps: list[dict[str, Any]] = []
    syms: list[dict[str, Any]] = []
    if analysis:
        f_rows = (
            (await db.execute(select(RepositoryFile).where(RepositoryFile.analysis_id == analysis.id)))
            .scalars()
            .all()
        )
        d_rows = (
            (await db.execute(select(Dependency).where(Dependency.analysis_id == analysis.id)))
            .scalars()
            .all()
        )
        s_rows = (
            (await db.execute(select(CodeSymbol).where(CodeSymbol.analysis_id == analysis.id)))
            .scalars()
            .all()
        )
        all_files = [{"path": f.path, "is_test": f.is_test} for f in f_rows]
        deps = [
            {
                "source_file": d.source_file,
                "target_module": d.target_module,
                "resolved_file": d.resolved_file,
                "line_number": d.line_number,
            }
            for d in d_rows
        ]
        syms = [
            {
                "file_path": s.file_path,
                "symbol_type": s.symbol_type,
                "name": s.name,
                "start_line": s.start_line,
            }
            for s in s_rows
        ]

    report = PullRequestAnalyzer().analyze_pr(
        pr_payload=pr_payload,
        all_files=all_files,
        dependencies=deps,
        symbols=syms,
    )

    existing = (
        await db.execute(
            select(PullRequestRecord).where(
                PullRequestRecord.repository_id == repo.id,
                PullRequestRecord.pr_number == payload.pr_number,
            )
        )
    ).scalar_one_or_none()

    if existing:
        existing.title = report["title"]
        existing.author = report["author"]
        existing.state = report["state"]
        existing.head_branch = report["head_branch"]
        existing.base_branch = report["base_branch"]
        existing.changed_files_count = report["changed_files_count"]
        existing.additions = report["additions"]
        existing.deletions = report["deletions"]
        existing.analysis_report_json = report
        existing.analyzed_at = datetime.now(UTC)
        rec = existing
    else:
        rec = PullRequestRecord(
            repository_id=repo.id,
            pr_number=payload.pr_number,
            title=report["title"],
            author=report["author"],
            state=report["state"],
            head_branch=report["head_branch"],
            base_branch=report["base_branch"],
            changed_files_count=report["changed_files_count"],
            additions=report["additions"],
            deletions=report["deletions"],
            analysis_report_json=report,
            analyzed_at=datetime.now(UTC),
        )
        db.add(rec)

    await db.commit()
    await db.refresh(rec)

    await record_audit_log(
        db,
        user_id=current_user.id,
        action="pull_request.analyze",
        resource_type="pull_request",
        resource_id=rec.id,
        request=request,
        metadata={"pr_number": payload.pr_number},
    )
    return PullRequestResponse.model_validate(rec)
