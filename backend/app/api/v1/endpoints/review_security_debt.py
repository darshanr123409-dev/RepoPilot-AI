from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.generators.code_review import CodeReviewEngine
from app.models.models import (
    CodeReviewFinding,
    RepositoryFile,
    SecurityFinding,
    TechnicalDebtFinding,
    User,
)
from app.parser.registry import ParserRegistry
from app.schemas.schemas import (
    CodeReviewFindingResponse,
    CodeReviewRequest,
    SecurityFindingResponse,
    TechnicalDebtFindingResponse,
)
from app.security.auth import get_current_user
from app.security_engine.scanner import StaticSecurityScanner
from app.services.repo_access import (
    get_latest_completed_analysis,
    get_owned_repository,
    get_readable_repository,
)
from app.technical_debt.analyzer import TechnicalDebtAnalyzer

router = APIRouter(prefix="/repositories/{repo_id}", tags=["quality-and-security"])


@router.post("/code-review")
async def run_code_review(
    repo_id: str,
    payload: CodeReviewRequest,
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
    file_dicts = [
        {"path": f.path, "content": f.content, "line_count": f.line_count, "is_test": f.is_test}
        for f in files
    ]

    findings = await CodeReviewEngine().review(
        files=file_dicts,
        target_file_path=payload.file_path,
        diff_text=payload.diff_text,
    )

    if not payload.file_path:
        await db.execute(delete(CodeReviewFinding).where(CodeReviewFinding.repository_id == repo.id))
    else:
        await db.execute(
            delete(CodeReviewFinding).where(
                CodeReviewFinding.repository_id == repo.id,
                CodeReviewFinding.file_path == payload.file_path,
            )
        )

    records: list[CodeReviewFinding] = []
    for item in findings:
        rec = CodeReviewFinding(repository_id=repo.id, analysis_id=analysis.id, **item)
        db.add(rec)
        records.append(rec)
    await db.commit()
    for rec in records:
        await db.refresh(rec)

    return {
        "repository_id": repo.id,
        "disclaimer": "Automated code review assists engineering judgment and does not guarantee security or correctness.",
        "findings": [CodeReviewFindingResponse.model_validate(r) for r in records],
    }


@router.get("/code-review")
async def list_code_review(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    rows = (
        (await db.execute(select(CodeReviewFinding).where(CodeReviewFinding.repository_id == repo.id)))
        .scalars()
        .all()
    )
    return {
        "repository_id": repo.id,
        "disclaimer": "Automated code review assists engineering judgment and does not guarantee security or correctness.",
        "findings": [CodeReviewFindingResponse.model_validate(r) for r in rows],
    }


@router.post("/security-analysis")
async def run_security_analysis(
    repo_id: str,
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
    findings = StaticSecurityScanner().scan_files(
        [{"path": f.path, "content": f.content, "is_test": f.is_test} for f in files]
    )

    await db.execute(delete(SecurityFinding).where(SecurityFinding.repository_id == repo.id))
    records = [SecurityFinding(repository_id=repo.id, analysis_id=analysis.id, **item) for item in findings]
    for rec in records:
        db.add(rec)
    await db.commit()
    for rec in records:
        await db.refresh(rec)

    return {
        "repository_id": repo.id,
        "disclaimer": "Static pattern analysis highlights confirmed rule matches and potential risks; it is not a complete security audit.",
        "confirmed_count": sum(1 for r in records if r.finding_status == "confirmed_pattern"),
        "potential_risk_count": sum(1 for r in records if r.finding_status == "potential_risk"),
        "findings": [SecurityFindingResponse.model_validate(r) for r in records],
    }


@router.get("/security-analysis")
async def get_security_analysis(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    rows = (
        (await db.execute(select(SecurityFinding).where(SecurityFinding.repository_id == repo.id)))
        .scalars()
        .all()
    )
    return {
        "repository_id": repo.id,
        "disclaimer": "Static pattern analysis highlights confirmed rule matches and potential risks; it is not a complete security audit.",
        "confirmed_count": sum(1 for r in rows if r.finding_status == "confirmed_pattern"),
        "potential_risk_count": sum(1 for r in rows if r.finding_status == "potential_risk"),
        "findings": [SecurityFindingResponse.model_validate(r) for r in rows],
    }


@router.get("/security-analysis/sarif")
async def export_security_sarif(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    rows = (
        (await db.execute(select(SecurityFinding).where(SecurityFinding.repository_id == repo.id)))
        .scalars()
        .all()
    )
    findings_dicts = [
        {
            "rule_id": r.rule_id,
            "severity": r.severity,
            "finding_status": r.finding_status,
            "file_path": r.file_path,
            "line_start": r.line_start,
            "line_end": r.line_end,
            "explanation": r.explanation,
            "remediation": r.remediation,
            "confidence": r.confidence,
        }
        for r in rows
    ]
    return StaticSecurityScanner.to_sarif(findings_dicts, repository_name=repo.full_name)


@router.post("/technical-debt")
async def run_technical_debt(
    repo_id: str,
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
    parser = ParserRegistry()
    file_dicts = [{"path": f.path, "content": f.content, "is_test": f.is_test} for f in files]
    parse_results = [parser.parse_file(f.path, f.content, f.language) for f in files]
    findings, summary = TechnicalDebtAnalyzer.analyze(file_dicts, parse_results)

    await db.execute(delete(TechnicalDebtFinding).where(TechnicalDebtFinding.repository_id == repo.id))
    records = [
        TechnicalDebtFinding(repository_id=repo.id, analysis_id=analysis.id, **item) for item in findings
    ]
    for rec in records:
        db.add(rec)
    await db.commit()
    for rec in records:
        await db.refresh(rec)

    return {
        "repository_id": repo.id,
        "summary": summary,
        "findings": [TechnicalDebtFindingResponse.model_validate(r) for r in records],
    }


@router.get("/technical-debt")
async def get_technical_debt(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repo = await get_readable_repository(db, repo_id, current_user)
    analysis = await get_latest_completed_analysis(db, repo.id)
    rows = (
        (await db.execute(select(TechnicalDebtFinding).where(TechnicalDebtFinding.repository_id == repo.id)))
        .scalars()
        .all()
    )
    summary = (analysis.summary_json or {}).get("technical_debt", {}) if analysis else {}
    return {
        "repository_id": repo.id,
        "summary": summary,
        "findings": [TechnicalDebtFindingResponse.model_validate(r) for r in rows],
    }
