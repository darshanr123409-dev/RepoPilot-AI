from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.impact_engine.predictor import ImpactPredictor
from app.models.models import ArchitectureEdge, CodeSymbol, Dependency, RepositoryFile, User
from app.schemas.schemas import ImpactAnalysisRequest, ImpactAnalysisResponse
from app.security.auth import get_current_user
from app.services.repo_access import get_latest_completed_analysis, get_owned_repository

router = APIRouter(prefix="/repositories/{repo_id}", tags=["impact-analysis"])


@router.post("/impact-analysis", response_model=ImpactAnalysisResponse)
async def analyze_change_impact(
    repo_id: str,
    payload: ImpactAnalysisRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ImpactAnalysisResponse:
    repo = await get_owned_repository(db, repo_id, current_user.id)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Complete repository analysis first.")

    files = (
        await db.execute(select(RepositoryFile).where(RepositoryFile.analysis_id == analysis.id))
    ).scalars().all()
    if not any(f.path == payload.file_path for f in files):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target file not found in repository.")

    deps = (await db.execute(select(Dependency).where(Dependency.analysis_id == analysis.id))).scalars().all()
    syms = (await db.execute(select(CodeSymbol).where(CodeSymbol.analysis_id == analysis.id))).scalars().all()
    arch_edges = (
        await db.execute(select(ArchitectureEdge).where(ArchitectureEdge.analysis_id == analysis.id))
    ).scalars().all()

    result = ImpactPredictor().analyze_impact(
        target_file=payload.file_path,
        symbol_name=payload.symbol_name,
        all_files=[{"path": f.path, "is_test": f.is_test} for f in files],
        dependencies=[
            {
                "source_file": d.source_file,
                "target_module": d.target_module,
                "resolved_file": d.resolved_file,
                "line_number": d.line_number,
            }
            for d in deps
        ],
        symbols=[
            {
                "file_path": s.file_path,
                "symbol_type": s.symbol_type,
                "name": s.name,
                "start_line": s.start_line,
            }
            for s in syms
        ],
        architecture_edges=[
            {
                "source_node_key": e.source_node_key,
                "target_node_key": e.target_node_key,
                "edge_type": e.edge_type,
                "evidence": e.evidence,
            }
            for e in arch_edges
        ],
    )
    return ImpactAnalysisResponse(**result)
