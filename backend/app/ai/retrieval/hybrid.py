import math
import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.embeddings.service import EmbeddingProvider
from app.config.settings import get_settings
from app.models.models import CodeChunk, CodeSymbol, Embedding


@dataclass
class RetrievedChunk:
    chunk_id: str
    file_path: str
    language: str
    symbol_name: str | None
    start_line: int
    end_line: int
    content: str
    token_estimate: int
    vector_score: float
    lexical_score: float
    symbol_score: float
    combined_score: float


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=False))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def _lexical_overlap_score(query: str, file_path: str, symbol_name: str | None, content: str) -> float:
    q_terms = {t for t in re.findall(r"[A-Za-z0-9_]{2,}", query.lower())}
    if not q_terms:
        return 0.0
    haystack = f"{file_path} {symbol_name or ''} {content}".lower()
    matches = sum(1 for term in q_terms if term in haystack)
    path_bonus = 0.25 if any(term in file_path.lower() for term in q_terms) else 0.0
    return min(1.0, (matches / len(q_terms)) * 0.75 + path_bonus)


class HybridRetriever:
    """Symbol-aware hybrid retriever with metadata filtering and multi-signal reranking."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.embedder = EmbeddingProvider()

    async def retrieve(
        self,
        db: AsyncSession,
        *,
        repository_id: str,
        analysis_id: str,
        query: str,
        top_k: int | None = None,
        language: str | None = None,
        path_prefix: str | None = None,
    ) -> list[RetrievedChunk]:
        limit = top_k or self.settings.ai_retrieval_top_k
        query_vecs, _model = await self.embedder.embed_texts([query])
        query_vec = query_vecs[0] if query_vecs else []

        # Symbol-aware matching against CodeSymbol index
        q_tokens = {t.lower() for t in re.findall(r"[A-Za-z_][A-Za-z0-9_]{1,}", query)}
        sym_rows = (
            await db.execute(
                select(CodeSymbol.file_path, CodeSymbol.name, CodeSymbol.qualified_name).where(
                    CodeSymbol.repository_id == repository_id,
                    CodeSymbol.analysis_id == analysis_id,
                )
            )
        ).all()
        matched_sym_files: set[str] = set()
        matched_sym_names: set[str] = set()
        for fpath, sname, qname in sym_rows:
            if sname.lower() in q_tokens or qname.lower() in q_tokens:
                matched_sym_files.add(fpath)
                matched_sym_names.add(sname.lower())
                matched_sym_names.add(qname.lower())

        stmt = (
            select(CodeChunk, Embedding)
            .join(Embedding, Embedding.chunk_id == CodeChunk.id)
            .where(CodeChunk.repository_id == repository_id, CodeChunk.analysis_id == analysis_id)
        )
        if language:
            stmt = stmt.where(CodeChunk.language == language)
        if path_prefix:
            stmt = stmt.where(CodeChunk.file_path.startswith(path_prefix))
        if self.settings.is_postgres and query_vec:
            stmt = stmt.order_by(Embedding.embedding.cosine_distance(query_vec)).limit(max(limit * 4, 24))

        rows = (await db.execute(stmt)).all()

        scored: list[RetrievedChunk] = []
        for chunk, emb in rows:
            vec_score = max(0.0, _cosine_similarity(query_vec, emb.embedding))
            lex_score = _lexical_overlap_score(query, chunk.file_path, chunk.symbol_name, chunk.content)
            sym_score = 0.0
            if chunk.symbol_name and chunk.symbol_name.lower() in matched_sym_names:
                sym_score = 1.0
            elif chunk.file_path in matched_sym_files:
                sym_score = 0.55

            combined = round((vec_score * 0.45) + (lex_score * 0.35) + (sym_score * 0.20), 4)
            if combined >= self.settings.ai_similarity_threshold or lex_score >= 0.25 or sym_score >= 0.5:
                scored.append(
                    RetrievedChunk(
                        chunk_id=chunk.id,
                        file_path=chunk.file_path,
                        language=chunk.language,
                        symbol_name=chunk.symbol_name,
                        start_line=chunk.start_line,
                        end_line=chunk.end_line,
                        content=chunk.content,
                        token_estimate=chunk.token_estimate,
                        vector_score=round(vec_score, 4),
                        lexical_score=round(lex_score, 4),
                        symbol_score=round(sym_score, 4),
                        combined_score=combined,
                    )
                )

        scored.sort(key=lambda c: c.combined_score, reverse=True)

        budget = self.settings.ai_max_context_tokens
        selected: list[RetrievedChunk] = []
        used_tokens = 0
        for item in scored:
            if len(selected) >= limit:
                break
            if used_tokens + item.token_estimate > budget and selected:
                continue
            selected.append(item)
            used_tokens += item.token_estimate
        return selected
