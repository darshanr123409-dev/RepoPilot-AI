from collections import Counter
from typing import Any

from openai import AsyncOpenAI

from app.ai.prompts.templates import DOC_GENERATOR_SYSTEM_PROMPT
from app.config.settings import get_settings
from app.core.logging import get_logger
from app.models.models import Repository, RepositoryAnalysis
from app.security.prompt_guard import wrap_untrusted_context

logger = get_logger("repopilot.docs_gen")


class DocumentationGenerator:
    """Generates evidence-grounded repository documentation with optional LLM enhancement."""

    def __init__(self) -> None:
        self.settings = get_settings()

    async def generate(
        self,
        *,
        repository: Repository,
        analysis: RepositoryAnalysis | None,
        files: list[dict[str, Any]],
        symbols: list[dict[str, Any]],
        dependencies: list[dict[str, Any]],
        doc_type: str,
        target_file: str | None = None,
    ) -> dict[str, str]:
        lang_counts = Counter(f["language"] for f in files)
        endpoints = [s for s in symbols if s["symbol_type"] == "api_endpoint"]
        models = [s for s in symbols if s["symbol_type"] == "database_model"]
        entry_points = repository.entry_points_json or []
        frameworks = repository.frameworks_json or []
        manifests = repository.manifests_json or []

        titles = {
            "readme": f"{repository.name} — README.md",
            "architecture": f"{repository.name} — Architecture Overview",
            "api": f"{repository.name} — API Documentation",
            "onboarding": f"{repository.name} — Developer Onboarding Guide",
            "agents": f"{repository.name} — AGENTS.md",
            "module": f"Module Docs — {target_file or repository.name}",
        }
        title = titles.get(doc_type, f"{repository.name} Documentation")

        if self.settings.has_openai_key and files:
            sample_blocks = [
                wrap_untrusted_context(
                    f["path"],
                    1,
                    min(80, max(1, f["line_count"])),
                    "\n".join(f.get("content", "").splitlines()[:80]),
                )
                for f in files[:6]
            ]
            facts = (
                f"Repository: {repository.full_name}\n"
                f"Languages: {dict(lang_counts)}\n"
                f"Frameworks: {frameworks}\n"
                f"Manifests: {manifests}\n"
                f"Entry Points: {entry_points}\n"
                f"API Endpoints ({len(endpoints)}): {[e['name'] for e in endpoints[:15]]}\n"
                f"Models ({len(models)}): {[m['name'] for m in models[:15]]}\n"
            )
            prompt = (
                f"Generate `{doc_type}` markdown documentation.\n\nFacts:\n{facts}\n\nSamples:\n"
                + "\n\n".join(sample_blocks)
            )
            try:
                client = AsyncOpenAI(
                    api_key=self.settings.openai_api_key, timeout=self.settings.ai_request_timeout_seconds
                )
                resp = await client.chat.completions.create(
                    model=self.settings.openai_chat_model,
                    messages=[
                        {"role": "system", "content": DOC_GENERATOR_SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                    max_tokens=1500,
                    temperature=0.2,
                )
                content = resp.choices[0].message.content or ""
                if content.strip():
                    return {
                        "title": title,
                        "content": content,
                        "provenance_notes": f"Generated with {self.settings.openai_chat_model} grounded in {len(files)} scanned files.",
                    }
            except Exception as exc:
                logger.warning("LLM doc generation fallback engaged: %s", exc)

        content = self._deterministic_doc(
            repository=repository,
            analysis=analysis,
            files=files,
            symbols=symbols,
            dependencies=dependencies,
            doc_type=doc_type,
            target_file=target_file,
            lang_counts=lang_counts,
            endpoints=endpoints,
            models=models,
        )
        return {
            "title": title,
            "content": content,
            "provenance_notes": f"Deterministic evidence-based generation from {len(files)} scanned files and {len(symbols)} parsed symbols.",
        }

    def _deterministic_doc(
        self,
        *,
        repository: Repository,
        analysis: RepositoryAnalysis | None,
        files: list[dict[str, Any]],
        symbols: list[dict[str, Any]],
        dependencies: list[dict[str, Any]],
        doc_type: str,
        target_file: str | None,
        lang_counts: Counter,
        endpoints: list[dict[str, Any]],
        models: list[dict[str, Any]],
    ) -> str:
        fw_list = ", ".join(repository.frameworks_json) or "None detected"
        manifest_list = "\n".join(f"- `{m}`" for m in (repository.manifests_json or [])) or "- None detected"
        entry_list = (
            "\n".join(f"- `{e}`" for e in (repository.entry_points_json or []))
            or "- None explicitly detected"
        )
        lang_table = "\n".join(f"| `{lang}` | {cnt} |" for lang, cnt in lang_counts.most_common())

        if doc_type == "api":
            ep_rows = (
                "\n".join(
                    f"| `{ep['name']}` | `{(ep.get('metadata_json') or {}).get('route', '-')}` | `{ep['file_path']}:{ep['start_line']}` |"
                    for ep in endpoints[:40]
                )
                or "| _No HTTP decorator endpoints statically detected_ | - | - |"
            )
            return (
                f"# API Documentation — {repository.full_name}\n\n"
                f"## Detected Endpoints ({len(endpoints)})\n\n"
                "| Symbol | Route | Source Location |\n| --- | --- | --- |\n"
                f"{ep_rows}\n\n"
                "> Note: Derived from static AST/Tree-sitter route inspection.\n"
            )

        if doc_type == "architecture":
            model_list = (
                "\n".join(f"- `{m['name']}` (`{m['file_path']}:{m['start_line']}`)" for m in models[:25])
                or "- None detected"
            )
            return (
                f"# Architecture Overview — {repository.full_name}\n\n"
                f"- **Primary Language**: `{repository.primary_language or 'Mixed'}`\n"
                f"- **Detected Frameworks**: {fw_list}\n"
                f"- **Files Analyzed**: {analysis.file_count if analysis else len(files)}\n"
                f"- **Parsed Symbols**: {len(symbols)}\n"
                f"- **Resolved Dependency Edges**: {sum(1 for d in dependencies if d.get('resolved_file'))}\n\n"
                "## Entry Points\n"
                f"{entry_list}\n\n"
                "## Data Models / Entities\n"
                f"{model_list}\n\n"
                "## Language Distribution\n"
                "| Language | File Count |\n| --- | --- |\n"
                f"{lang_table}\n"
            )

        if doc_type == "onboarding":
            return (
                f"# Developer Onboarding Guide — {repository.full_name}\n\n"
                "## 1. Repository Setup\n"
                f"Clone branch `{repository.default_branch}`:\n\n"
                "```bash\n"
                f"git clone {repository.github_url}.git\n"
                f"cd {repository.name}\n"
                "```\n\n"
                "## 2. Manifests & Dependencies\n"
                f"{manifest_list}\n\n"
                "## 3. Where to Start Reading\n"
                f"{entry_list}\n"
            )

        if doc_type == "agents":
            return (
                f"# AGENTS.md — {repository.full_name}\n\n"
                "## Observed Stack\n"
                f"- Frameworks: {fw_list}\n"
                f"- Manifests: {', '.join(repository.manifests_json or []) or 'None'}\n\n"
                "## Key Entry Points\n"
                f"{entry_list}\n\n"
                "## Guardrails\n"
                "- Preserve existing interfaces and add regression tests for modified modules.\n"
            )

        if doc_type == "module" and target_file:
            mod_syms = [s for s in symbols if s["file_path"] == target_file]
            sym_lines = (
                "\n".join(
                    f"- `{s['symbol_type']}` **{s['qualified_name']}** (lines {s['start_line']}-{s['end_line']}): `{s['signature']}`"
                    for s in mod_syms
                )
                or "- No top-level symbols extracted."
            )
            return f"# Module Documentation: `{target_file}`\n\n## Extracted Symbols\n{sym_lines}\n"

        # Default: README
        return (
            f"# {repository.name}\n\n"
            f"{repository.description or 'Repository analyzed by RepoPilot AI.'}\n\n"
            "## Stack & Frameworks\n"
            f"- **Frameworks**: {fw_list}\n"
            f"- **Files Scanned**: {len(files)}\n\n"
            "## Entry Points\n"
            f"{entry_list}\n\n"
            "## Manifests\n"
            f"{manifest_list}\n\n"
            "## Language Breakdown\n"
            "| Language | Files |\n| --- | --- |\n"
            f"{lang_table}\n"
        )
