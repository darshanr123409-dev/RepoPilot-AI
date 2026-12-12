import json
import re
from typing import Any

from openai import AsyncOpenAI

from app.ai.prompts.templates import CODE_REVIEW_SYSTEM_PROMPT
from app.config.settings import get_settings
from app.core.logging import get_logger
from app.security.prompt_guard import wrap_untrusted_context
from app.security_engine.scanner import StaticSecurityScanner

logger = get_logger("repopilot.code_review")


class CodeReviewEngine:
    """Produces structured, evidence-grounded bug, quality, and security review findings."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.security_scanner = StaticSecurityScanner()

    async def review(
        self,
        *,
        files: list[dict[str, Any]],
        target_file_path: str | None = None,
        diff_text: str | None = None,
    ) -> list[dict[str, Any]]:
        if target_file_path:
            candidates = [f for f in files if f["path"] == target_file_path]
        else:
            code_langs = {"python", "javascript", "typescript", "java", "c", "cpp", "go", "html", "css"}
            candidates = sorted(
                files,
                key=lambda f: (0 if f.get("language") in code_langs else 1, f["path"]),
            )[:80]

        findings: list[dict[str, Any]] = []

        # 1. Static security & reliability heuristics
        for sec in self.security_scanner.scan_files(candidates):
            findings.append(
                {
                    "severity": sec["severity"],
                    "category": "security",
                    "file_path": sec["file_path"],
                    "line_start": sec["line_start"],
                    "line_end": sec["line_end"],
                    "evidence": sec["evidence"],
                    "explanation": sec["explanation"],
                    "suggested_fix": sec["remediation"],
                    "provenance": "verified",
                }
            )

        for f in candidates:
            path = f["path"]
            lang = f.get("language", "text")
            content = f.get("content", "")
            lines = content.splitlines()
            is_test = bool(f.get("is_test"))

            # File-level HTML checks
            if lang == "html":
                lower_html = content.lower()
                if "<html" in lower_html and "lang=" not in lower_html:
                    findings.append(
                        {
                            "severity": "low",
                            "category": "accessibility",
                            "file_path": path,
                            "line_start": 1,
                            "line_end": 1,
                            "evidence": "<html> element missing lang attribute",
                            "explanation": "Missing lang attribute on <html> impairs screen-reader pronunciation and SEO.",
                            "suggested_fix": 'Add lang="en" (or the page language) to the <html> tag.',
                            "provenance": "verified",
                        }
                    )
                if "<input" in lower_html and "aria-label" not in lower_html and "<label" not in lower_html:
                    findings.append(
                        {
                            "severity": "medium",
                            "category": "accessibility",
                            "file_path": path,
                            "line_start": 1,
                            "line_end": min(len(lines), 10),
                            "evidence": "<input> elements found without <label> or aria-label",
                            "explanation": "Unlabeled form inputs reduce accessibility for keyboard and assistive technology users.",
                            "suggested_fix": "Associate each <input> with a <label for=...> or an aria-label attribute.",
                            "provenance": "statically_inferred",
                        }
                    )

            for idx, line in enumerate(lines, start=1):
                stripped = line.strip()
                if not stripped:
                    continue

                if re.search(r"except\s*:\s*$", stripped) or re.search(r"except\s+Exception\s*:\s*pass", stripped):
                    findings.append(
                        {
                            "severity": "medium",
                            "category": "error_handling",
                            "file_path": path,
                            "line_start": idx,
                            "line_end": idx,
                            "evidence": stripped[:180],
                            "explanation": "Broad or silent exception catch can mask unexpected runtime failures.",
                            "suggested_fix": "Catch specific exception types and log or propagate context explicitly.",
                            "provenance": "verified",
                        }
                    )

                if lang == "python" and re.search(r"^\s*(?:async\s+)?def\s+\w+\([^)]*=\s*(?:\[\]|\{\})\s*[,)]", line):
                    findings.append(
                        {
                            "severity": "high",
                            "category": "bug",
                            "file_path": path,
                            "line_start": idx,
                            "line_end": idx,
                            "evidence": stripped[:180],
                            "explanation": "Mutable default argument ([] or {}) is shared across calls in Python.",
                            "suggested_fix": "Default to None and initialize a fresh list/dict inside the function body.",
                            "provenance": "verified",
                        }
                    )

                if lang in {"javascript", "typescript"}:
                    if re.search(r"catch\s*(?:\([^)]*\))?\s*\{\s*\}", stripped):
                        findings.append(
                            {
                                "severity": "medium",
                                "category": "error_handling",
                                "file_path": path,
                                "line_start": idx,
                                "line_end": idx,
                                "evidence": stripped[:180],
                                "explanation": "Empty catch block silently swallows errors and makes debugging failures difficult.",
                                "suggested_fix": "Log the error or return/rethrow a structured failure response.",
                                "provenance": "verified",
                            }
                        )
                    if re.search(r"(?<![=!])={2}(?!=)", stripped) and not stripped.startswith(("//", "/*")):
                        findings.append(
                            {
                                "severity": "low",
                                "category": "bug",
                                "file_path": path,
                                "line_start": idx,
                                "line_end": idx,
                                "evidence": stripped[:180],
                                "explanation": "Loose equality (==) performs implicit type coercion and can cause subtle bugs.",
                                "suggested_fix": "Replace == with strict equality (===) unless nullish coercion is intentional.",
                                "provenance": "verified",
                            }
                        )
                    if re.match(r"^var\s+\w+", stripped):
                        findings.append(
                            {
                                "severity": "low",
                                "category": "code_quality",
                                "file_path": path,
                                "line_start": idx,
                                "line_end": idx,
                                "evidence": stripped[:180],
                                "explanation": "Function-scoped `var` can cause hoisting and accidental re-assignment bugs.",
                                "suggested_fix": "Use block-scoped `const` or `let` instead of `var`.",
                                "provenance": "verified",
                            }
                        )
                    if "console.log(" in stripped and not is_test:
                        findings.append(
                            {
                                "severity": "low",
                                "category": "code_quality",
                                "file_path": path,
                                "line_start": idx,
                                "line_end": idx,
                                "evidence": stripped[:180],
                                "explanation": "Debug console.log statement left in non-test source file.",
                                "suggested_fix": "Remove debug logging or route through a structured logger.",
                                "provenance": "verified",
                            }
                        )

                is_review_rule_file = path.replace("\\", "/").endswith("generators/code_review.py")
                if not is_review_rule_file and re.search(r"\b(?:TODO|FIXME|XXX|HACK)\b", stripped):
                    findings.append(
                        {
                            "severity": "low",
                            "category": "maintainability",
                            "file_path": path,
                            "line_start": idx,
                            "line_end": idx,
                            "evidence": stripped[:180],
                            "explanation": "Unresolved TODO/FIXME marker indicates deferred implementation or edge-case handling.",
                            "suggested_fix": "Resolve the marker or track it in an issue before production release.",
                            "provenance": "verified",
                        }
                    )

        # 2. Optional LLM deep review on single target file or diff
        if self.settings.has_openai_key and (target_file_path or diff_text):
            llm_findings = await self._llm_review(candidates=candidates[:3], diff_text=diff_text)
            findings.extend(llm_findings)

        if not findings and candidates:
            first = candidates[0]
            findings.append(
                {
                    "severity": "info",
                    "category": "code_quality",
                    "file_path": first["path"],
                    "line_start": 1,
                    "line_end": min(5, max(1, first.get("line_count", 1))),
                    "evidence": f"Inspected {len(candidates)} file(s) with static review rules.",
                    "explanation": "No automated high-risk anti-patterns matched. AI/static review does not guarantee correctness or security.",
                    "suggested_fix": "Pair static checks with unit tests covering boundary and error cases.",
                    "provenance": "statically_inferred",
                }
            )

        # Deduplicate identical (file_path, line_start, category, evidence)
        seen_keys: set[tuple[str, int, str, str]] = set()
        unique: list[dict[str, Any]] = []
        for item in findings:
            key = (item["file_path"], item["line_start"], item["category"], item["evidence"])
            if key not in seen_keys:
                seen_keys.add(key)
                unique.append(item)
        return unique[:100]

    async def _llm_review(self, *, candidates: list[dict[str, Any]], diff_text: str | None) -> list[dict[str, Any]]:
        blocks = [
            wrap_untrusted_context(f["path"], 1, min(160, max(1, f.get("line_count", 1))), "\n".join(f.get("content", "").splitlines()[:160]))
            for f in candidates
        ]
        if diff_text:
            blocks.append(wrap_untrusted_context("provided.diff", 1, len(diff_text.splitlines()), diff_text[:6000]))

        prompt = (
            "Return a JSON object {\"findings\": [...]} where each item has keys: "
            "severity (critical|high|medium|low), category (bug|security|performance|error_handling|maintainability|testability), "
            "file_path, line_start (int), line_end (int), evidence, explanation, suggested_fix.\n\n"
            + "\n\n".join(blocks)
        )
        try:
            client = AsyncOpenAI(api_key=self.settings.openai_api_key, timeout=self.settings.ai_request_timeout_seconds)
            resp = await client.chat.completions.create(
                model=self.settings.openai_chat_model,
                messages=[
                    {"role": "system", "content": CODE_REVIEW_SYSTEM_PROMPT},
                    {"role": "user", "content": prompt},
                ],
                response_format={"type": "json_object"},
                max_tokens=1000,
                temperature=0.1,
            )
            parsed = json.loads(resp.choices[0].message.content or "{}")
            out: list[dict[str, Any]] = []
            for item in parsed.get("findings", [])[:10]:
                out.append(
                    {
                        "severity": str(item.get("severity", "medium")).lower(),
                        "category": str(item.get("category", "code_quality")),
                        "file_path": str(item.get("file_path", candidates[0]["path"] if candidates else "unknown")),
                        "line_start": int(item.get("line_start", 1)),
                        "line_end": int(item.get("line_end", 1)),
                        "evidence": str(item.get("evidence", ""))[:240],
                        "explanation": str(item.get("explanation", "")),
                        "suggested_fix": str(item.get("suggested_fix", "")),
                        "provenance": "ai_hypothesized",
                    }
                )
            return out
        except Exception as exc:
            logger.warning("LLM code review skipped: %s", exc)
            return []
