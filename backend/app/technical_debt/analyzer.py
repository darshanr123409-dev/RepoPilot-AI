from collections import defaultdict
from typing import Any

from app.parser.types import FileParseResult


class TechnicalDebtAnalyzer:
    """Computes measurable maintainability, complexity, nesting, documentation, and duplication indicators."""

    @staticmethod
    def analyze(
        files: list[dict[str, Any]],
        parse_results: list[FileParseResult],
        coupling_metrics: dict[str, dict[str, int]] | None = None,
        orphaned_symbols: list[dict[str, Any]] | None = None,
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        parse_map = {pr.file_path: pr for pr in parse_results}
        shingle_locations: dict[str, list[tuple[str, int]]] = defaultdict(list)

        total_complexity = 0
        analyzed_files = 0

        for f in files:
            path = f["path"]
            content = f.get("content", "")
            lines = content.splitlines()
            line_count = len(lines)
            pr = parse_map.get(path)

            if pr and pr.language in {"python", "javascript", "typescript", "java", "c", "cpp", "go"}:
                analyzed_files += 1
                fn_count = max(
                    1,
                    sum(
                        1
                        for s in pr.symbols
                        if s.symbol_type in {"function", "method", "api_endpoint", "component"}
                    ),
                )
                per_fn_complexity = round(pr.cyclomatic_complexity / fn_count, 2)
                total_complexity += per_fn_complexity

                if per_fn_complexity >= 10 or pr.cyclomatic_complexity >= 65:
                    findings.append(
                        {
                            "metric_name": "cyclomatic_complexity",
                            "metric_value": float(per_fn_complexity if per_fn_complexity >= 10 else pr.cyclomatic_complexity),
                            "severity": "high" if (per_fn_complexity >= 18 or pr.cyclomatic_complexity >= 90) else "medium",
                            "file_path": path,
                            "line_start": 1,
                            "line_end": max(1, line_count),
                            "explanation": (
                                f"Average complexity per function is {per_fn_complexity} "
                                f"(file total: {pr.cyclomatic_complexity} across {fn_count} function(s))."
                            ),
                            "suggestion": "Decompose branching logic into smaller single-responsibility functions.",
                        }
                    )

                if pr.max_nesting_depth >= 5:
                    findings.append(
                        {
                            "metric_name": "excessive_nesting",
                            "metric_value": float(pr.max_nesting_depth),
                            "severity": "medium",
                            "file_path": path,
                            "line_start": 1,
                            "line_end": max(1, line_count),
                            "explanation": f"Maximum control-flow nesting depth reached {pr.max_nesting_depth} levels (threshold: 5).",
                            "suggestion": "Use early returns and guard clauses to flatten nested conditionals.",
                        }
                    )

                for sym in pr.symbols:
                    span = sym.end_line - sym.start_line + 1
                    if sym.symbol_type in {"function", "method", "api_endpoint"} and span > 60:
                        findings.append(
                            {
                                "metric_name": "long_function",
                                "metric_value": float(span),
                                "severity": "medium" if span <= 120 else "high",
                                "file_path": path,
                                "line_start": sym.start_line,
                                "line_end": sym.end_line,
                                "explanation": f"Function '{sym.qualified_name}' spans {span} lines (threshold: 60).",
                                "suggestion": "Extract cohesive helper functions so each routine stays concise.",
                            }
                        )
                    elif sym.symbol_type in {"class", "database_model"} and span > 250:
                        findings.append(
                            {
                                "metric_name": "large_class",
                                "metric_value": float(span),
                                "severity": "medium",
                                "file_path": path,
                                "line_start": sym.start_line,
                                "line_end": sym.end_line,
                                "explanation": f"Class '{sym.name}' spans {span} lines (threshold: 250).",
                                "suggestion": "Consider splitting responsibilities into smaller collaborator classes.",
                            }
                        )
                    if (
                        pr.language == "python"
                        and sym.symbol_type in {"class", "function"}
                        and not sym.name.startswith("_")
                        and not sym.docstring
                        and not f.get("is_test")
                    ):
                        findings.append(
                            {
                                "metric_name": "missing_documentation",
                                "metric_value": 1.0,
                                "severity": "low",
                                "file_path": path,
                                "line_start": sym.start_line,
                                "line_end": sym.start_line,
                                "explanation": f"Public {sym.symbol_type} '{sym.name}' has no docstring.",
                                "suggestion": "Add a concise docstring explaining parameters, return value, and edge cases.",
                            }
                        )

                # Normalized 5-line shingle hashing for duplicate code indicator
                normalized = [
                    ln.strip() for ln in lines if ln.strip() and not ln.strip().startswith(("#", "//"))
                ]
                if len(normalized) >= 12:
                    for i in range(0, len(normalized) - 5, 3):
                        block = "\n".join(normalized[i : i + 5])
                        if len(block) > 90:
                            shingle_locations[block].append((path, i + 1))

        # Flag repeated 5-line non-trivial blocks
        seen_dup_files: set[tuple[str, str]] = set()
        for _block, locs in shingle_locations.items():
            unique_files = sorted({loc[0] for loc in locs})
            if len(unique_files) >= 2:
                pair = (unique_files[0], unique_files[1])
                if pair not in seen_dup_files:
                    seen_dup_files.add(pair)
                    findings.append(
                        {
                            "metric_name": "code_duplication",
                            "metric_value": float(len(locs)),
                            "severity": "medium",
                            "file_path": unique_files[0],
                            "line_start": locs[0][1],
                            "line_end": locs[0][1] + 5,
                            "explanation": f"Similar multi-line logic block detected in both '{unique_files[0]}' and '{unique_files[1]}'.",
                            "suggestion": "Extract shared logic into a reusable helper module.",
                        }
                    )

        hotspots: list[dict[str, Any]] = []
        if coupling_metrics:
            for pr in parse_results:
                cm = coupling_metrics.get(pr.file_path, {})
                total_coup = cm.get("total_coupling", 0)
                if pr.cyclomatic_complexity >= 10 and total_coup >= 3:
                    hotspot_score = round(pr.cyclomatic_complexity * (1 + total_coup * 0.25), 1)
                    hotspots.append(
                        {
                            "file_path": pr.file_path,
                            "complexity": pr.cyclomatic_complexity,
                            "coupling": total_coup,
                            "hotspot_score": hotspot_score,
                        }
                    )
                    findings.append(
                        {
                            "metric_name": "coupling_hotspot",
                            "metric_value": float(hotspot_score),
                            "severity": "high" if hotspot_score >= 30 else "medium",
                            "file_path": pr.file_path,
                            "line_start": 1,
                            "line_end": 1,
                            "explanation": f"High-change-risk hotspot: complexity {pr.cyclomatic_complexity} combined with {total_coup} module coupling edges.",
                            "suggestion": "Isolate core business logic behind a smaller interface and add unit tests.",
                        }
                    )

        for orph in (orphaned_symbols or [])[:15]:
            findings.append(
                {
                    "metric_name": "dead_code_candidate",
                    "metric_value": float(orph.get("confidence", 0.65)),
                    "severity": "low",
                    "file_path": orph["file_path"],
                    "line_start": int(orph.get("start_line", 1)),
                    "line_end": int(orph.get("start_line", 1)),
                    "explanation": f"Symbol '{orph['symbol']}' has no statically resolved cross-file callers or importers.",
                    "suggestion": "Verify whether it is dynamically invoked or safe to remove.",
                }
            )

        hotspots.sort(key=lambda h: h["hotspot_score"], reverse=True)
        avg_complexity = round(total_complexity / max(1, analyzed_files), 2)
        high_count = sum(1 for item in findings if item["severity"] == "high")
        med_count = sum(1 for item in findings if item["severity"] == "medium")
        denom = max(1, analyzed_files)
        high_density = high_count / denom
        med_density = med_count / denom
        # Transparent density-normalized maintainability formula so larger repos are scored fairly
        maintainability_index = max(
            10.0,
            min(
                100.0,
                round(100.0 - (avg_complexity * 0.8) - (high_density * 35.0) - (med_density * 15.0), 1),
            ),
        )

        summary = {
            "analyzed_code_files": analyzed_files,
            "average_cyclomatic_complexity": avg_complexity,
            "maintainability_index": maintainability_index,
            "hotspots": hotspots[:10],
            "formula_explanation": "100 - (0.8 * avg_complexity) - (35.0 * high_per_file) - (15.0 * medium_per_file), clamped to [10, 100]",
            "finding_counts": {
                "high": high_count,
                "medium": med_count,
                "low": sum(1 for item in findings if item["severity"] == "low"),
            },
        }
        return findings[:120], summary
