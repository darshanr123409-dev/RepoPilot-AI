import hashlib
import math
import re
from collections.abc import Sequence
from dataclasses import dataclass

from openai import AsyncOpenAI

from app.config.settings import get_settings
from app.core.logging import get_logger
from app.parser.types import FileParseResult

logger = get_logger("repopilot.embeddings")


@dataclass
class ChunkPayload:
    file_path: str
    language: str
    symbol_name: str | None
    start_line: int
    end_line: int
    content: str
    token_estimate: int


def chunk_repository_file(
    file_path: str,
    language: str,
    content: str,
    parse_result: FileParseResult | None,
    max_lines_per_chunk: int = 80,
) -> list[ChunkPayload]:
    """Split a source file into line-preserving chunks aligned with parsed symbols when possible."""
    lines = content.splitlines()
    if not lines:
        return []

    chunks: list[ChunkPayload] = []
    covered_ranges: list[tuple[int, int]] = []

    if parse_result and parse_result.symbols:
        for sym in parse_result.symbols:
            if sym.symbol_type in {
                "class",
                "function",
                "method",
                "component",
                "api_endpoint",
                "database_model",
            }:
                start = max(1, sym.start_line)
                end = min(len(lines), max(start, sym.end_line))
                # Split oversized symbol spans cleanly
                cursor = start
                while cursor <= end:
                    seg_end = min(end, cursor + max_lines_per_chunk - 1)
                    snippet = "\n".join(lines[cursor - 1 : seg_end])
                    if snippet.strip():
                        chunks.append(
                            ChunkPayload(
                                file_path=file_path,
                                language=language,
                                symbol_name=sym.qualified_name,
                                start_line=cursor,
                                end_line=seg_end,
                                content=snippet,
                                token_estimate=max(1, len(snippet) // 4),
                            )
                        )
                        covered_ranges.append((cursor, seg_end))
                    cursor = seg_end + 1

    # Always include file header/imports or uncovered files via sliding line windows
    if not chunks:
        step = max_lines_per_chunk - 10
        idx = 1
        while idx <= len(lines):
            end = min(len(lines), idx + max_lines_per_chunk - 1)
            snippet = "\n".join(lines[idx - 1 : end])
            if snippet.strip():
                chunks.append(
                    ChunkPayload(
                        file_path=file_path,
                        language=language,
                        symbol_name=None,
                        start_line=idx,
                        end_line=end,
                        content=snippet,
                        token_estimate=max(1, len(snippet) // 4),
                    )
                )
            if end == len(lines):
                break
            idx += step
    else:
        # Ensure top-of-file imports (lines 1..min(35, first_symbol-1)) are searchable
        first_covered = min(r[0] for r in covered_ranges)
        if first_covered > 3:
            header_end = min(len(lines), first_covered - 1, 45)
            header = "\n".join(lines[0:header_end])
            if header.strip():
                chunks.insert(
                    0,
                    ChunkPayload(
                        file_path=file_path,
                        language=language,
                        symbol_name="__imports__",
                        start_line=1,
                        end_line=header_end,
                        content=header,
                        token_estimate=max(1, len(header) // 4),
                    ),
                )
    return chunks


def deterministic_hash_embedding(text: str, dimensions: int = 1536) -> list[float]:
    """Deterministic L2-normalized feature-hash vector used when OpenAI API key is absent."""
    vec = [0.0] * dimensions
    tokens = re.findall(r"[A-Za-z_][A-Za-z0-9_]{1,}", text.lower())
    if not tokens:
        vec[0] = 1.0
        return vec
    for tok in tokens:
        digest = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % dimensions
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


class EmbeddingProvider:
    """Generates embeddings using OpenAI API when configured, or deterministic fallback vectors."""

    def __init__(self) -> None:
        self.settings = get_settings()

    async def embed_texts(self, texts: Sequence[str]) -> tuple[list[list[float]], str]:
        if not texts:
            return [], "none"

        if self.settings.has_openai_key:
            try:
                client = AsyncOpenAI(
                    api_key=self.settings.openai_api_key,
                    base_url=self.settings.openai_base_url or None,
                    timeout=self.settings.ai_request_timeout_seconds,
                )
                vectors: list[list[float]] = []
                batch_size = 64
                for i in range(0, len(texts), batch_size):
                    batch = [t[:8000] for t in texts[i : i + batch_size]]
                    resp = await client.embeddings.create(
                        model=self.settings.openai_embedding_model,
                        input=batch,
                    )
                    vectors.extend([item.embedding for item in resp.data])
                return vectors, self.settings.openai_embedding_model
            except Exception as exc:
                logger.warning("OpenAI embedding fallback engaged: %s", exc)

        dims = self.settings.openai_embedding_dimensions
        return [deterministic_hash_embedding(t, dims) for t in texts], "local-hash-1536"
