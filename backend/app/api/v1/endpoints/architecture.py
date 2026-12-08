from collections import defaultdict

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.dependency_engine.graph import GRAPH_LIMITATIONS, DependencyGraphEngine
from app.models.models import ArchitectureEdge, ArchitectureNode, Dependency, User
from app.schemas.schemas import (
    ArchitectureEdgeResponse,
    ArchitectureGraphResponse,
    ArchitectureNodeResponse,
    DependencyGraphResponse,
)
from app.security.auth import get_current_user
from app.services.repo_access import get_latest_completed_analysis, get_readable_repository

router = APIRouter(prefix="/repositories/{repo_id}", tags=["architecture"])


@router.get("/architecture", response_model=ArchitectureGraphResponse)
async def get_architecture_graph(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ArchitectureGraphResponse:
    repo = await get_readable_repository(db, repo_id, current_user)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        return ArchitectureGraphResponse(
            repository_id=repo.id,
            analysis_id=None,
            nodes=[],
            edges=[],
            limitations=list(GRAPH_LIMITATIONS),
        )

    nodes = (
        (await db.execute(select(ArchitectureNode).where(ArchitectureNode.analysis_id == analysis.id)))
        .scalars()
        .all()
    )
    edges = (
        (await db.execute(select(ArchitectureEdge).where(ArchitectureEdge.analysis_id == analysis.id)))
        .scalars()
        .all()
    )

    return ArchitectureGraphResponse(
        repository_id=repo.id,
        analysis_id=analysis.id,
        nodes=[
            ArchitectureNodeResponse(
                id=n.id,
                node_key=n.node_key,
                label=n.label,
                node_type=n.node_type,
                layer=n.layer,
                file_path=n.file_path,
                provenance=n.provenance,
                confidence=n.confidence,
                metadata_json=n.metadata_json,
            )
            for n in nodes
        ],
        edges=[
            ArchitectureEdgeResponse(
                id=e.id,
                source_node_key=e.source_node_key,
                target_node_key=e.target_node_key,
                edge_type=e.edge_type,
                provenance=e.provenance,
                confidence=e.confidence,
                evidence=e.evidence,
            )
            for e in edges
        ],
        limitations=list(GRAPH_LIMITATIONS),
    )


@router.get("/dependencies", response_model=DependencyGraphResponse)
async def get_dependency_graph(
    repo_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DependencyGraphResponse:
    repo = await get_readable_repository(db, repo_id, current_user)
    analysis = await get_latest_completed_analysis(db, repo.id)
    if not analysis:
        return DependencyGraphResponse(
            repository_id=repo.id,
            analysis_id=None,
            total_edges=0,
            internal_edges=0,
            external_edges=0,
            cycles=[],
            topological_order=[],
            has_cycles=False,
            nodes=[],
            edges=[],
            limitations=list(GRAPH_LIMITATIONS),
        )

    deps = (await db.execute(select(Dependency).where(Dependency.analysis_id == analysis.id))).scalars().all()

    adj: dict[str, set[str]] = defaultdict(set)
    nodes_set: set[str] = set()
    internal_count = 0
    edge_items = []
    for d in deps:
        nodes_set.add(d.source_file)
        if d.resolved_file and d.resolved_file != d.source_file:
            nodes_set.add(d.resolved_file)
            adj[d.source_file].add(d.resolved_file)
            internal_count += 1
        edge_items.append(
            {
                "source_file": d.source_file,
                "target_module": d.target_module,
                "resolved_file": d.resolved_file,
                "dependency_type": d.dependency_type,
                "is_external": d.is_external,
                "provenance": d.provenance,
                "confidence": d.confidence,
                "line_number": d.line_number,
            }
        )

    nodes = sorted(nodes_set)
    cycles = DependencyGraphEngine.detect_cycles(nodes, adj)
    topo = DependencyGraphEngine.topological_sort(nodes, adj)
    return DependencyGraphResponse(
        repository_id=repo.id,
        analysis_id=analysis.id,
        total_edges=len(deps),
        internal_edges=internal_count,
        external_edges=len(deps) - internal_count,
        cycles=cycles,
        topological_order=topo,
        has_cycles=len(cycles) > 0,
        nodes=nodes,
        edges=edge_items,
        limitations=list(GRAPH_LIMITATIONS),
    )
