from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.embeddings.service import EmbeddingProvider, chunk_repository_file
from app.core.logging import get_logger
from app.database.session import AsyncSessionLocal
from app.dependency_engine.graph import DependencyGraphEngine
from app.generators.code_review import CodeReviewEngine
from app.generators.test_generator import TestIntelligenceGenerator
from app.models.models import (
    ArchitectureEdge,
    ArchitectureNode,
    CodeChunk,
    CodeReviewFinding,
    CodeSymbol,
    Dependency,
    Embedding,
    Repository,
    RepositoryAnalysis,
    RepositoryFile,
    SecurityFinding,
    TechnicalDebtFinding,
    TestSuggestion,
    User,
)
from app.parser.registry import ParserRegistry
from app.scanner.github_client import SafeGitHubClient, ScannedRepositoryPayload
from app.security.token_vault import get_user_github_token
from app.security_engine.scanner import StaticSecurityScanner
from app.technical_debt.analyzer import TechnicalDebtAnalyzer

logger = get_logger("repopilot.worker")


async def run_repository_analysis_pipeline(
    *,
    repository_id: str,
    analysis_id: str,
    branch: str | None = None,
    scanned_override: ScannedRepositoryPayload | None = None,
) -> None:
    """Execute end-to-end repository scan, AST/Tree-sitter parsing, graph, security, debt, and RAG indexing."""
    async with AsyncSessionLocal() as db:
        await execute_analysis_with_session(
            db,
            repository_id=repository_id,
            analysis_id=analysis_id,
            branch=branch,
            scanned_override=scanned_override,
        )


async def execute_analysis_with_session(
    db: AsyncSession,
    *,
    repository_id: str,
    analysis_id: str,
    branch: str | None = None,
    scanned_override: ScannedRepositoryPayload | None = None,
) -> RepositoryAnalysis:
    repo = (await db.execute(select(Repository).where(Repository.id == repository_id))).scalar_one()
    analysis = (
        await db.execute(select(RepositoryAnalysis).where(RepositoryAnalysis.id == analysis_id))
    ).scalar_one()

    async def update_stage(status_val: str, pct: int, stage: str) -> None:
        analysis.status = status_val
        analysis.progress_pct = pct
        analysis.current_stage = stage
        await db.commit()

    try:
        analysis.started_at = datetime.now(UTC)
        await update_stage("running", 10, "scanning_github")

        if scanned_override is not None:
            scanned = scanned_override
        else:
            owner_user = (await db.execute(select(User).where(User.id == repo.user_id))).scalar_one_or_none()
            client = SafeGitHubClient(github_token=get_user_github_token(owner_user))
            scanned = await client.scan_repository(repo.github_url, branch_override=branch or analysis.branch)

        # Update repository metadata
        repo.default_branch = scanned.branch
        repo.last_commit_sha = scanned.commit_sha
        repo.description = scanned.description
        repo.primary_language = scanned.primary_language
        repo.stars_count = scanned.stars_count
        repo.forks_count = scanned.forks_count
        repo.frameworks_json = scanned.frameworks
        repo.manifests_json = scanned.manifests
        repo.entry_points_json = scanned.entry_points
        repo.readme_excerpt = scanned.readme_excerpt

        analysis.branch = scanned.branch
        analysis.commit_sha = scanned.commit_sha
        analysis.file_count = len(scanned.files)
        analysis.total_lines = sum(f.line_count for f in scanned.files)
        analysis.total_bytes = sum(f.size_bytes for f in scanned.files)
        analysis.language_breakdown_json = scanned.language_breakdown

        await update_stage("running", 35, "parsing_code_intelligence")

        # Snapshot existing (file_path, sha) -> cached chunk embeddings for incremental reuse
        cached_embeddings: dict[tuple[str, str], list[tuple[str, int, int, str, int, str, list[float]]]] = {}
        prev_files = (
            await db.execute(select(RepositoryFile).where(RepositoryFile.repository_id == repo.id))
        ).scalars().all()
        prev_sha_by_file_id = {f.id: (f.path, f.sha) for f in prev_files if f.sha}
        if prev_sha_by_file_id:
            prev_chunk_rows = (
                await db.execute(
                    select(CodeChunk, Embedding)
                    .join(Embedding, Embedding.chunk_id == CodeChunk.id)
                    .where(CodeChunk.repository_id == repo.id)
                )
            ).all()
            for ch, emb in prev_chunk_rows:
                key = prev_sha_by_file_id.get(ch.file_id)
                if key:
                    cached_embeddings.setdefault(key, []).append(
                        (
                            ch.symbol_name or "",
                            ch.start_line,
                            ch.end_line,
                            ch.content,
                            ch.token_estimate,
                            emb.model_name,
                            list(emb.embedding),
                        )
                    )

        # Clear older snapshot data for this repository to keep queries crisp & bounded
        await db.execute(delete(Embedding).where(Embedding.repository_id == repo.id))
        await db.execute(delete(RepositoryFile).where(RepositoryFile.repository_id == repo.id))
        await db.execute(delete(ArchitectureNode).where(ArchitectureNode.repository_id == repo.id))
        await db.execute(delete(ArchitectureEdge).where(ArchitectureEdge.repository_id == repo.id))
        await db.execute(delete(Dependency).where(Dependency.repository_id == repo.id))
        await db.execute(delete(SecurityFinding).where(SecurityFinding.repository_id == repo.id))
        await db.execute(delete(CodeReviewFinding).where(CodeReviewFinding.repository_id == repo.id))
        await db.execute(delete(TechnicalDebtFinding).where(TechnicalDebtFinding.repository_id == repo.id))
        await db.execute(delete(TestSuggestion).where(TestSuggestion.repository_id == repo.id))
        await db.flush()

        parser = ParserRegistry()
        parse_results = []
        file_models: dict[str, RepositoryFile] = {}
        file_dicts: list[dict[str, Any]] = []
        file_meta_map: dict[str, dict[str, Any]] = {}

        for sf in scanned.files:
            rf = RepositoryFile(
                repository_id=repo.id,
                analysis_id=analysis.id,
                path=sf.path,
                language=sf.language,
                size_bytes=sf.size_bytes,
                line_count=sf.line_count,
                sha=sf.sha,
                content=sf.content,
                is_test=sf.is_test,
                is_entry_point=sf.is_entry_point,
            )
            db.add(rf)
            file_models[sf.path] = rf
            fdict = {
                "path": sf.path,
                "language": sf.language,
                "line_count": sf.line_count,
                "content": sf.content,
                "is_test": sf.is_test,
                "is_entry_point": sf.is_entry_point,
            }
            file_dicts.append(fdict)
            file_meta_map[sf.path] = fdict
            parse_results.append(parser.parse_file(sf.path, sf.content, sf.language))

        await db.flush()

        symbol_dicts: list[dict[str, Any]] = []
        for pr in parse_results:
            rf = file_models[pr.file_path]
            for sym in pr.symbols:
                db.add(
                    CodeSymbol(
                        repository_id=repo.id,
                        analysis_id=analysis.id,
                        file_id=rf.id,
                        file_path=pr.file_path,
                        symbol_type=sym.symbol_type,
                        name=sym.name,
                        qualified_name=sym.qualified_name,
                        language=pr.language,
                        start_line=sym.start_line,
                        end_line=sym.end_line,
                        signature=sym.signature,
                        docstring=sym.docstring,
                        provenance=sym.provenance,
                        confidence=sym.confidence,
                        metadata_json=sym.metadata,
                    )
                )
                symbol_dicts.append(
                    {
                        "file_path": pr.file_path,
                        "symbol_type": sym.symbol_type,
                        "name": sym.name,
                        "qualified_name": sym.qualified_name,
                        "start_line": sym.start_line,
                        "end_line": sym.end_line,
                        "signature": sym.signature,
                        "metadata_json": sym.metadata,
                    }
                )

        await update_stage("running", 55, "building_dependency_graph")

        graph_engine = DependencyGraphEngine()
        graph = graph_engine.build_graph(file_meta_map, parse_results)

        dep_dicts: list[dict[str, Any]] = []
        for edge in graph.edges:
            db.add(
                Dependency(
                    repository_id=repo.id,
                    analysis_id=analysis.id,
                    source_file=edge.source_file,
                    target_module=edge.target_module,
                    resolved_file=edge.resolved_file,
                    dependency_type=edge.dependency_type,
                    is_external=edge.is_external,
                    provenance=edge.provenance,
                    confidence=edge.confidence,
                    line_number=edge.line_number,
                )
            )
            dep_dicts.append(
                {
                    "source_file": edge.source_file,
                    "target_module": edge.target_module,
                    "resolved_file": edge.resolved_file,
                    "line_number": edge.line_number,
                }
            )

        for anode in graph.architecture_nodes:
            db.add(ArchitectureNode(repository_id=repo.id, analysis_id=analysis.id, **anode))
        for aedge in graph.architecture_edges:
            db.add(ArchitectureEdge(repository_id=repo.id, analysis_id=analysis.id, **aedge))

        await update_stage("running", 72, "security_and_debt_analysis")

        sec_findings = StaticSecurityScanner().scan_files(file_dicts)
        for sf_item in sec_findings:
            db.add(SecurityFinding(repository_id=repo.id, analysis_id=analysis.id, **sf_item))

        review_findings = await CodeReviewEngine().review(files=file_dicts)
        for rf_item in review_findings:
            db.add(CodeReviewFinding(repository_id=repo.id, analysis_id=analysis.id, **rf_item))

        orphaned_syms = graph.symbol_index.orphaned_symbols if graph.symbol_index else []
        debt_findings, debt_summary = TechnicalDebtAnalyzer.analyze(
            file_dicts,
            parse_results,
            coupling_metrics=graph.coupling_metrics,
            orphaned_symbols=orphaned_syms,
        )
        for df_item in debt_findings:
            db.add(TechnicalDebtFinding(repository_id=repo.id, analysis_id=analysis.id, **df_item))

        test_items = TestIntelligenceGenerator.generate(
            files=file_dicts,
            symbols=symbol_dicts,
            dependencies=dep_dicts,
        )
        for t_item in test_items:
            db.add(TestSuggestion(repository_id=repo.id, analysis_id=analysis.id, **t_item))

        await update_stage("running", 88, "indexing_rag_embeddings")

        # Incremental chunk & embedding indexing (reuse cached vectors when file SHA is unchanged)
        parse_by_path = {pr.file_path: pr for pr in parse_results}
        chunk_records: list[tuple[CodeChunk, str]] = []
        reused_chunks: list[tuple[CodeChunk, str, list[float]]] = []
        changed_files_count = 0

        for sf in scanned.files:
            rf = file_models[sf.path]
            cache_key = (sf.path, sf.sha) if sf.sha else None
            if cache_key and cache_key in cached_embeddings:
                for sym_name, sline, eline, ctext, tok_est, mname, vec in cached_embeddings[cache_key]:
                    chunk_model = CodeChunk(
                        repository_id=repo.id,
                        analysis_id=analysis.id,
                        file_id=rf.id,
                        file_path=sf.path,
                        language=sf.language,
                        symbol_name=sym_name or None,
                        start_line=sline,
                        end_line=eline,
                        content=ctext,
                        token_estimate=tok_est,
                    )
                    db.add(chunk_model)
                    reused_chunks.append((chunk_model, mname, vec))
                continue

            changed_files_count += 1
            chunks = chunk_repository_file(sf.path, sf.language, sf.content, parse_by_path.get(sf.path))
            for ch in chunks:
                chunk_model = CodeChunk(
                    repository_id=repo.id,
                    analysis_id=analysis.id,
                    file_id=rf.id,
                    file_path=ch.file_path,
                    language=ch.language,
                    symbol_name=ch.symbol_name,
                    start_line=ch.start_line,
                    end_line=ch.end_line,
                    content=ch.content,
                    token_estimate=ch.token_estimate,
                )
                db.add(chunk_model)
                embed_text = f"File: {ch.file_path}\nSymbol: {ch.symbol_name or 'module'}\n{ch.content}"
                chunk_records.append((chunk_model, embed_text))

        await db.flush()
        for chunk_model, mname, vec in reused_chunks:
            db.add(
                Embedding(
                    chunk_id=chunk_model.id,
                    repository_id=repo.id,
                    model_name=mname,
                    dimensions=len(vec),
                    embedding=vec,
                )
            )
        if chunk_records:
            embedder = EmbeddingProvider()
            vectors, model_name = await embedder.embed_texts([txt for _, txt in chunk_records])
            for (chunk_model, _), vec in zip(chunk_records, vectors, strict=False):
                db.add(
                    Embedding(
                        chunk_id=chunk_model.id,
                        repository_id=repo.id,
                        model_name=model_name,
                        dimensions=len(vec),
                        embedding=vec,
                    )
                )

        analysis.summary_json = {
            "symbols_count": len(symbol_dicts),
            "dependency_edges_count": len(dep_dicts),
            "knowledge_graph_edges_count": len(graph.architecture_edges),
            "cycles_count": len(graph.cycles),
            "security_findings_count": len(sec_findings),
            "technical_debt": debt_summary,
            "symbol_resolution": graph.symbol_index.resolution_stats if graph.symbol_index else {},
            "orphaned_symbols": orphaned_syms[:20],
            "chunks_indexed": len(chunk_records) + len(reused_chunks),
            "reused_chunks_count": len(reused_chunks),
            "changed_files_count": changed_files_count,
            "skipped_files_count": scanned.skipped_files_count,
        }
        analysis.status = "completed"
        analysis.progress_pct = 100
        analysis.current_stage = "completed"
        analysis.completed_at = datetime.now(UTC)
        await db.commit()
        return analysis

    except Exception as exc:
        logger.exception("Analysis failed for repository=%s", repository_id, exc_info=exc)
        analysis.status = "failed"
        analysis.current_stage = "failed"
        analysis.error_message = str(exc)[:500]
        analysis.completed_at = datetime.now(UTC)
        await db.commit()
        return analysis
