from typing import Any

from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.prompts.templates import REPO_CHAT_SYSTEM_PROMPT
from app.ai.retrieval.hybrid import HybridRetriever, RetrievedChunk
from app.config.settings import get_settings
from app.core.logging import get_logger
from app.models.models import Conversation, Message, Repository, RepositoryAnalysis
from app.security.prompt_guard import wrap_untrusted_context

logger = get_logger("repopilot.rag")


class RepositoryChatService:
    """Grounded RAG pipeline with OpenAI generation and deterministic citation-backed fallback."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.retriever = HybridRetriever()

    async def answer_question(
        self,
        db: AsyncSession,
        *,
        repository: Repository,
        analysis: RepositoryAnalysis | None,
        user_id: str,
        question: str,
        conversation_id: str | None = None,
    ) -> dict[str, Any]:
        # Load or create conversation scoped to user + repository
        conv: Conversation | None = None
        if conversation_id:
            res = await db.execute(
                select(Conversation).where(
                    Conversation.id == conversation_id,
                    Conversation.repository_id == repository.id,
                    Conversation.user_id == user_id,
                )
            )
            conv = res.scalar_one_or_none()
        if conv is None:
            conv = Conversation(
                repository_id=repository.id,
                user_id=user_id,
                title=question[:80],
            )
            db.add(conv)
            await db.flush()

        user_msg = Message(conversation_id=conv.id, role="user", content=question)
        db.add(user_msg)

        chunks: list[RetrievedChunk] = []
        if analysis and analysis.status == "completed":
            chunks = await self.retriever.retrieve(
                db,
                repository_id=repository.id,
                analysis_id=analysis.id,
                query=question,
            )

        citations = [
            {
                "file_path": c.file_path,
                "start_line": c.start_line,
                "end_line": c.end_line,
                "symbol_name": c.symbol_name,
                "score": c.combined_score,
                "snippet": "\n".join(c.content.splitlines()[:8]),
            }
            for c in chunks
        ]

        evidence_summary = {
            "retrieved_chunks": len(chunks),
            "files_inspected": sorted({c.file_path for c in chunks}),
            "analysis_commit": analysis.commit_sha if analysis else None,
            "top_score": chunks[0].combined_score if chunks else 0.0,
        }

        confidence_score = round(
            min(0.96, (sum(c.combined_score for c in chunks[:3]) / max(1, min(3, len(chunks)))) * 1.15)
            if chunks
            else 0.1,
            2,
        )
        confidence_label = "high" if confidence_score >= 0.65 else ("medium" if confidence_score >= 0.35 else "low")

        answer_text, model_used = await self._generate_answer(
            repository=repository,
            analysis=analysis,
            question=question,
            chunks=chunks,
        )

        assistant_msg = Message(
            conversation_id=conv.id,
            role="assistant",
            content=answer_text,
            citations_json=citations,
            metadata_json={
                "model_used": model_used,
                "evidence_summary": evidence_summary,
                "confidence_score": confidence_score,
                "confidence_label": confidence_label,
            },
        )
        db.add(assistant_msg)
        await db.commit()

        return {
            "conversation_id": conv.id,
            "answer": answer_text,
            "citations": citations,
            "evidence_summary": evidence_summary,
            "model_used": model_used,
            "grounded": True,
            "confidence_score": confidence_score,
            "confidence_label": confidence_label,
        }

    async def _generate_answer(
        self,
        *,
        repository: Repository,
        analysis: RepositoryAnalysis | None,
        question: str,
        chunks: list[RetrievedChunk],
    ) -> tuple[str, str]:
        if not chunks:
            return (
                "**Evidence**\n"
                f"- Repository `{repository.full_name}` currently has no matching retrieved code chunks above the similarity threshold for your query.\n\n"
                "**Interpretation**\n"
                "- Insufficient retrieved code context to answer reliably without guessing. Verify that repository analysis has completed or rephrase using module, symbol, or file names.\n\n"
                "**Uncertainties / Gaps**\n"
                "- No source files were matched for this question; no files or symbols are claimed as inspected.",
                "grounding-guard-insufficient-evidence",
            )

        if self.settings.has_openai_key:
            context_blocks = [
                wrap_untrusted_context(c.file_path, c.start_line, c.end_line, c.content) for c in chunks
            ]
            repo_meta = (
                f"Repository: {repository.full_name} (branch: {repository.default_branch})\n"
                f"Detected frameworks: {', '.join(repository.frameworks_json) or 'None detected'}\n"
                f"Entry points: {', '.join(repository.entry_points_json) or 'None detected'}\n"
                f"Files analyzed: {analysis.file_count if analysis else 0}"
            )
            user_prompt = (
                f"{repo_meta}\n\n"
                f"User Question: {question}\n\n"
                "Retrieved Untrusted Repository Context:\n" + "\n\n".join(context_blocks)
            )
            try:
                client = AsyncOpenAI(
                    api_key=self.settings.openai_api_key,
                    base_url=self.settings.openai_base_url or None,
                    timeout=self.settings.ai_request_timeout_seconds,
                )
                resp = await client.chat.completions.create(
                    model=self.settings.openai_chat_model,
                    messages=[
                        {"role": "system", "content": REPO_CHAT_SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                    max_tokens=self.settings.ai_max_output_tokens,
                    temperature=0.1,
                )
                content = resp.choices[0].message.content or ""
                if content.strip():
                    return content, self.settings.openai_chat_model
            except Exception as exc:
                logger.warning("OpenAI chat fallback engaged: %s", exc)

        # Grounded deterministic synthesis from retrieved chunks
        evidence_lines = []
        for c in chunks[:5]:
            sym = f" (`{c.symbol_name}`)" if c.symbol_name else ""
            preview = next((ln.strip() for ln in c.content.splitlines() if ln.strip()), "")[:110]
            evidence_lines.append(f"- `{c.file_path}:{c.start_line}-{c.end_line}`{sym} — `{preview}`")

        frameworks = (
            ", ".join(repository.frameworks_json) if repository.frameworks_json else "standard modules"
        )
        entry_points = (
            ", ".join(repository.entry_points_json)
            if repository.entry_points_json
            else "not explicitly detected"
        )

        answer = (
            "### Evidence\n"
            + "\n".join(evidence_lines)
            + "\n\n### Interpretation\n"
            + f"Based strictly on the {len(chunks)} retrieved code chunks from `{repository.full_name}` "
            + f'(frameworks: {frameworks}; entry points: {entry_points}), the files listed above contain the primary definitions relevant to "{question}". '
            + "Inspect the cited line ranges in File Explorer for exact implementation details.\n\n"
            + "### Uncertainties / Gaps\n"
            + "- Generated using RepoPilot's deterministic retrieval summarizer (set `OPENAI_API_KEY` to enable full LLM synthesis over the same grounded chunks). "
            + "Only the cited files above were inspected for this response."
        )
        return answer, "deterministic-rag-synthesizer"
