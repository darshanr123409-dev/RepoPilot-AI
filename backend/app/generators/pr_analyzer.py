from typing import Any

from app.impact_engine.predictor import ImpactPredictor
from app.security_engine.scanner import SECURITY_RULES


class PullRequestAnalyzer:
    """Analyzes public GitHub Pull Requests without ever posting comments automatically."""

    def __init__(self) -> None:
        self.impact = ImpactPredictor()

    def analyze_pr(
        self,
        *,
        pr_payload: dict[str, Any],
        all_files: list[dict[str, Any]],
        dependencies: list[dict[str, Any]],
        symbols: list[dict[str, Any]],
    ) -> dict[str, Any]:
        pr = pr_payload["pr"]
        changed_files = pr_payload["files"]

        changed_paths = [cf.get("filename", "") for cf in changed_files]
        total_additions = sum(int(cf.get("additions", 0)) for cf in changed_files)
        total_deletions = sum(int(cf.get("deletions", 0)) for cf in changed_files)

        impacted_modules: set[str] = set()
        affected_tests: dict[str, dict[str, str]] = {}
        review_comments: list[dict[str, Any]] = []
        risk_flags: list[str] = []

        manifest_names = (
            "package.json",
            "requirements.txt",
            "pyproject.toml",
            "go.mod",
            "pom.xml",
            "Cargo.toml",
        )
        has_test_changes = any("test" in p.lower() or ".spec." in p.lower() for p in changed_paths)

        for cf in changed_files:
            filename = cf.get("filename", "")
            patch = cf.get("patch") or ""
            status = cf.get("status", "modified")

            # Dependency impact on known repository files
            imp = self.impact.analyze_impact(
                target_file=filename,
                symbol_name=None,
                all_files=all_files,
                dependencies=dependencies,
                symbols=symbols,
            )
            for dep in imp["direct_dependents"] + imp["transitive_dependents"]:
                impacted_modules.add(dep)
            for tst in imp["potentially_affected_tests"]:
                affected_tests[tst["test_file"]] = tst

            if filename.endswith(manifest_names):
                risk_flags.append(f"Dependency manifest modified: `{filename}` ({status}).")
                review_comments.append(
                    {
                        "file_path": filename,
                        "severity": "medium",
                        "category": "dependency_change",
                        "comment": f"Manifest `{filename}` changed. Verify lockfile consistency and vulnerability advisories.",
                    }
                )

            if status == "removed" and imp["direct_dependents"]:
                risk_flags.append(
                    f"Removed file `{filename}` still has {len(imp['direct_dependents'])} static dependent(s)."
                )
                review_comments.append(
                    {
                        "file_path": filename,
                        "severity": "high",
                        "category": "breaking_change",
                        "comment": f"Potential breaking change: `{', '.join(imp['direct_dependents'][:5])}` imported `{filename}`.",
                    }
                )

            # Inspect added lines in patch for security rules
            for line in patch.splitlines():
                if line.startswith("+") and not line.startswith("+++"):
                    added_code = line[1:]
                    for rule in SECURITY_RULES:
                        if rule.pattern.search(added_code):
                            risk_flags.append(f"{rule.rule_id} triggered in added diff of `{filename}`.")
                            review_comments.append(
                                {
                                    "file_path": filename,
                                    "severity": rule.severity,
                                    "category": "security",
                                    "comment": f"[{rule.rule_id}] {rule.explanation} Remediation: {rule.remediation}",
                                }
                            )

        if changed_paths and not has_test_changes:
            risk_flags.append("No test files appear in this pull request's changed file list.")
            review_comments.append(
                {
                    "file_path": changed_paths[0],
                    "severity": "medium",
                    "category": "missing_tests",
                    "comment": "No test files were modified alongside source changes. Consider adding regression coverage.",
                }
            )

        return {
            "pr_number": pr.get("number"),
            "title": pr.get("title", ""),
            "author": (pr.get("user") or {}).get("login", "unknown"),
            "state": pr.get("state", "open"),
            "head_branch": (pr.get("head") or {}).get("ref", ""),
            "base_branch": (pr.get("base") or {}).get("ref", ""),
            "changed_files_count": len(changed_files),
            "additions": total_additions,
            "deletions": total_deletions,
            "changed_files": [
                {
                    "filename": cf.get("filename"),
                    "status": cf.get("status"),
                    "additions": cf.get("additions", 0),
                    "deletions": cf.get("deletions", 0),
                    "patch_preview": (cf.get("patch") or "")[:1200],
                }
                for cf in changed_files[:40]
            ],
            "impacted_modules": sorted(impacted_modules)[:30],
            "potentially_affected_tests": list(affected_tests.values())[:20],
            "risk_flags": risk_flags,
            "review_comments": review_comments,
            "external_write_notice": "Draft review only. RepoPilot never submits comments to GitHub without explicit user approval.",
        }
