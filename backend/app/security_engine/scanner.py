import re
from dataclasses import dataclass


@dataclass
class SecurityRule:
    rule_id: str
    severity: str
    finding_status: str  # confirmed_pattern | potential_risk
    pattern: re.Pattern[str]
    explanation: str
    remediation: str
    confidence: float
    skip_tests: bool = True


SECURITY_RULES: list[SecurityRule] = [
    SecurityRule(
        rule_id="SEC-001",
        severity="critical",
        finding_status="confirmed_pattern",
        pattern=re.compile(
            r"""(?:AWS_SECRET_ACCESS_KEY|PRIVATE_KEY|BEGIN RSA PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,})"""
        ),
        explanation="Potential hardcoded secret or private token pattern detected in source code.",
        remediation="Remove the secret immediately, rotate the credential, and load it from environment variables.",
        confidence=0.92,
    ),
    SecurityRule(
        rule_id="SEC-002",
        severity="high",
        finding_status="potential_risk",
        pattern=re.compile(r"""(?i)(?:password|api_key|secret_key|token)\s*=\s*['"][^'"]{8,}['"]"""),
        explanation="String literal assigned to a sensitive credential identifier.",
        remediation="Move sensitive configuration values to environment variables or a secret manager.",
        confidence=0.72,
    ),
    SecurityRule(
        rule_id="SEC-003",
        severity="high",
        finding_status="confirmed_pattern",
        pattern=re.compile(r"""\b(?:pickle\.loads|pickle\.load|yaml\.load\s*\([^)]*\)|marshal\.loads)\b"""),
        explanation="Unsafe deserialization API can execute arbitrary code on untrusted input.",
        remediation="Use JSON or yaml.safe_load() instead of unsafe deserialization primitives.",
        confidence=0.88,
    ),
    SecurityRule(
        rule_id="SEC-004",
        severity="critical",
        finding_status="confirmed_pattern",
        pattern=re.compile(
            r"""(?:subprocess\.\w+\([^)]*shell\s*=\s*True|os\.system\s*\(|child_process\.exec\s*\()"""
        ),
        explanation="Shell command execution indicator increases command injection risk if inputs are not strictly validated.",
        remediation="Pass argument arrays with shell=False (or execFile) and validate all inputs.",
        confidence=0.86,
    ),
    SecurityRule(
        rule_id="SEC-005",
        severity="high",
        finding_status="potential_risk",
        pattern=re.compile(r"""\.execute\(\s*(?:f['"]|['"][^'"]*%\s|['"][^'"]*\.format\(|['"][^'"]*\+)"""),
        explanation="Dynamic string formatting inside database execute() may permit SQL injection.",
        remediation="Use parameterized SQL queries or ORM bind parameters exclusively.",
        confidence=0.82,
    ),
    SecurityRule(
        rule_id="SEC-006",
        severity="high",
        finding_status="potential_risk",
        pattern=re.compile(r"""\b(?:eval|exec)\s*\("""),
        explanation="Dynamic code evaluation (eval/exec) poses severe code injection risks.",
        remediation="Replace dynamic evaluation with explicit parsers, AST literal_eval, or dispatch tables.",
        confidence=0.78,
    ),
    SecurityRule(
        rule_id="SEC-007",
        severity="medium",
        finding_status="confirmed_pattern",
        pattern=re.compile(r"""(?:hashlib\.md5|hashlib\.sha1|createHash\(\s*['"](?:md5|sha1)['"]\s*\))"""),
        explanation="Weak cryptographic hash (MD5/SHA-1) is unsuitable for passwords or security signatures.",
        remediation="Use bcrypt/Argon2 for passwords and SHA-256 or stronger for integrity checks.",
        confidence=0.85,
    ),
    SecurityRule(
        rule_id="SEC-008",
        severity="medium",
        finding_status="confirmed_pattern",
        pattern=re.compile(
            r"""(?:verify\s*=\s*False|rejectUnauthorized\s*:\s*false|allow_origins\s*=\s*\[\s*['"]\*['"]\s*\])"""
        ),
        explanation="Dangerous TLS verification disablement or wildcard CORS configuration detected.",
        remediation="Enable TLS certificate verification and restrict CORS origins to trusted domains.",
        confidence=0.86,
    ),
    SecurityRule(
        rule_id="SEC-009",
        severity="high",
        finding_status="confirmed_pattern",
        pattern=re.compile(
            r"""(?i)(?:console\.log|logger\.\w+|print)\s*\([^)]*(?:password|resetToken|reset_token|secret|apiKey|api_key|privateKey|jwt)[^)]*\)"""
        ),
        explanation="Sensitive token, password, or secret identifier is written to application logs.",
        remediation="Remove credentials and reset tokens from log statements or redact sensitive fields.",
        confidence=0.88,
    ),
    SecurityRule(
        rule_id="SEC-010",
        severity="high",
        finding_status="potential_risk",
        pattern=re.compile(r"""(?:dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\()"""),
        explanation="Direct HTML/DOM sink increases Cross-Site Scripting (XSS) risk if input is not sanitized.",
        remediation="Prefer framework text interpolation or sanitize HTML via DOMPurify before rendering.",
        confidence=0.84,
    ),
    SecurityRule(
        rule_id="SEC-011",
        severity="high",
        finding_status="potential_risk",
        pattern=re.compile(r"""(?i)(?:jwt\.sign|jwt\.verify|jwt\.encode|jwt\.decode)\([^)]*\|\|\s*['"][^'"]+['"]"""),
        explanation="Hardcoded fallback secret in JWT signing/verification permits token forgery when env var is missing.",
        remediation="Fail fast at startup if JWT_SECRET is unset instead of using a fallback literal.",
        confidence=0.90,
    ),
    SecurityRule(
        rule_id="SEC-012",
        severity="medium",
        finding_status="confirmed_pattern",
        pattern=re.compile(r"""target\s*=\s*['"]_blank['"](?![^>]*noopener)"""),
        explanation="External link with target='_blank' without rel='noopener noreferrer' exposes window.opener.",
        remediation="Add rel=\"noopener noreferrer\" alongside target=\"_blank\".",
        confidence=0.90,
    ),
]

KNOWN_VULNERABLE_PINS = {
    "pyyaml<5.4": (
        "high",
        "PyYAML versions prior to 5.4 have arbitrary code execution issues with FullLoader.",
    ),
    "django<3.2": ("high", "End-of-life Django versions lack security patches."),
    "lodash<4.17.21": ("high", "Lodash < 4.17.21 is affected by prototype pollution CVEs."),
    "axios<1.6.0": ("medium", "Older Axios versions contain CSRF/SSRF advisory fixes in >=1.6.0."),
}


class StaticSecurityScanner:
    """Static pattern-based security scanner. Does not replace a full security audit."""

    def scan_files(self, files: list[dict]) -> list[dict]:
        findings: list[dict] = []
        for f in files:
            path = f["path"]
            content = f.get("content", "")
            is_test = bool(f.get("is_test", False))
            lines = content.splitlines()

            is_scanner_rule_file = path.replace("\\", "/").endswith("security_engine/scanner.py")

            for idx, line in enumerate(lines, start=1):
                stripped = line.strip()
                if not stripped or stripped.startswith(("#", "//", "/*")):
                    continue
                if is_scanner_rule_file and (
                    "re.compile(" in line or stripped.startswith('r"""') or "pattern=" in line
                ):
                    continue
                for rule in SECURITY_RULES:
                    if rule.skip_tests and is_test:
                        continue
                    if rule.rule_id == "SEC-003" and "yaml.load" in line and "SafeLoader" in line:
                        continue
                    if rule.rule_id in {"SEC-001", "SEC-002"} and any(
                        ph in line.lower() for ph in ("placeholder", "example", "replace-with", "your-")
                    ):
                        continue
                    if rule.rule_id == "SEC-012":
                        window = " ".join(lines[max(0, idx - 2) : min(len(lines), idx + 2)])
                        if "noopener" in window and "noreferrer" in window:
                            continue
                    if rule.pattern.search(line):
                        findings.append(
                            {
                                "rule_id": rule.rule_id,
                                "severity": rule.severity,
                                "finding_status": rule.finding_status,
                                "file_path": path,
                                "line_start": idx,
                                "line_end": idx,
                                "evidence": stripped[:220],
                                "explanation": rule.explanation,
                                "remediation": rule.remediation,
                                "confidence": rule.confidence,
                            }
                        )

            # Basic dependency pin advisory check on manifest files
            lower_path = path.lower()
            if lower_path.endswith(("requirements.txt", "package.json")):
                content_lower = content.lower()
                for pin, (sev, msg) in KNOWN_VULNERABLE_PINS.items():
                    pkg_name = pin.split("<")[0]
                    if pkg_name in content_lower and ("==" in content_lower or '"' in content_lower):
                        # Only flag explicit old versions if clearly pinned below safe baseline
                        if (pkg_name == "pyyaml" and "5.3" in content_lower) or (
                            pkg_name == "lodash" and "4.17.1" in content_lower
                        ):
                            findings.append(
                                {
                                    "rule_id": "SEC-DEP-001",
                                    "severity": sev,
                                    "finding_status": "potential_risk",
                                    "file_path": path,
                                    "line_start": 1,
                                    "line_end": 1,
                                    "evidence": f"Manifest references {pkg_name} near known legacy version ({pin}).",
                                    "explanation": msg,
                                    "remediation": f"Upgrade {pkg_name} to the latest maintained release and verify via pip-audit / npm audit.",
                                    "confidence": 0.7,
                                }
                            )
        # Deduplicate identical (rule_id, file_path, line_start)
        deduped: list[dict] = []
        seen: set[tuple[str, str, int]] = set()
        for f in findings:
            key = (f["rule_id"], f["file_path"], f["line_start"])
            if key not in seen:
                seen.add(key)
                deduped.append(f)
        return deduped

    @staticmethod
    def to_sarif(findings: list[dict], repository_name: str = "repository") -> dict:
        """Export security findings in SARIF 2.1.0 format for CI/CD integration."""
        level_map = {"critical": "error", "high": "error", "medium": "warning", "low": "note"}
        rules = {}
        results = []
        for item in findings:
            rid = item["rule_id"]
            if rid not in rules:
                rules[rid] = {
                    "id": rid,
                    "shortDescription": {"text": item["explanation"][:120]},
                    "help": {"text": item["remediation"]},
                }
            results.append(
                {
                    "ruleId": rid,
                    "level": level_map.get(str(item["severity"]).lower(), "warning"),
                    "message": {"text": f"{item['explanation']} Remediation: {item['remediation']}"},
                    "locations": [
                        {
                            "physicalLocation": {
                                "artifactLocation": {"uri": item["file_path"]},
                                "region": {
                                    "startLine": max(1, int(item["line_start"])),
                                    "endLine": max(1, int(item["line_end"])),
                                },
                            }
                        }
                    ],
                    "properties": {
                        "finding_status": item.get("finding_status", "potential_risk"),
                        "confidence": item.get("confidence", 0.8),
                        "repository": repository_name,
                    },
                }
            )
        return {
            "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
            "version": "2.1.0",
            "runs": [
                {
                    "tool": {
                        "driver": {
                            "name": "RepoPilot AI Static Security Scanner",
                            "version": "1.0.0",
                            "rules": list(rules.values()),
                        }
                    },
                    "results": results,
                }
            ],
        }
