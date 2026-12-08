import ast
import asyncio
import base64
import re
from collections import Counter
from datetime import UTC, datetime
from urllib.parse import quote, urlparse
from uuid import uuid4

import httpx
from fastapi import HTTPException

from app.core.config import settings

EXCLUDED_PARTS = {
    ".git",
    "node_modules",
    "dist",
    "build",
    "coverage",
    ".next",
    ".venv",
    "venv",
    "vendor",
    "__pycache__",
    "target",
    "out",
    "generated",
}
SOURCE_EXTENSIONS = {
    ".py",
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".java",
    ".c",
    ".h",
    ".cpp",
    ".hpp",
    ".go",
    ".rs",
    ".rb",
    ".php",
    ".cs",
    ".kt",
    ".swift",
    ".vue",
    ".svelte",
    ".html",
    ".css",
    ".sql",
    ".sh",
    ".yml",
    ".yaml",
    ".toml",
    ".json",
    ".md",
}
SKIP_NAMES = {"package-lock.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock", "Cargo.lock"}
MANIFESTS = {
    "package.json": "Node.js",
    "pyproject.toml": "Python",
    "requirements.txt": "Python",
    "go.mod": "Go",
    "Cargo.toml": "Rust",
    "pom.xml": "Java",
    "build.gradle": "Java",
    "Gemfile": "Ruby",
    "composer.json": "PHP",
    "Dockerfile": "Docker",
    "next.config.js": "Next.js",
    "next.config.ts": "Next.js",
    "vite.config.ts": "Vite",
    "vite.config.js": "Vite",
    "angular.json": "Angular",
    "manage.py": "Django",
    "artisan": "Laravel",
}


def parse_repo_url(raw_url: str) -> tuple[str, str, str | None]:
    try:
        parsed = urlparse(raw_url.strip())
    except ValueError as exc:
        raise HTTPException(422, "Enter a valid GitHub repository URL.") from exc
    if (
        parsed.scheme != "https"
        or parsed.hostname != "github.com"
        or parsed.port
        or parsed.username
        or parsed.password
    ):
        raise HTTPException(422, "Only HTTPS URLs on github.com are supported.")
    parts = [part for part in parsed.path.strip("/").split("/") if part]
    if len(parts) < 2:
        raise HTTPException(422, "Use a repository URL such as https://github.com/owner/repo.")
    owner, repo = parts[:2]
    repo = repo.removesuffix(".git")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", owner) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", repo):
        raise HTTPException(422, "The owner or repository name is invalid.")
    branch = None
    if len(parts) >= 4 and parts[2] == "tree":
        branch = "/".join(parts[3:])
    return owner, repo, branch


class GitHubScanner:
    def __init__(self) -> None:
        base = settings.github_api_base.rstrip("/")
        if urlparse(base).scheme != "https" or urlparse(base).hostname not in {
            "api.github.com",
            "github.com",
        }:
            raise RuntimeError("GITHUB_API_BASE must use the HTTPS GitHub API host.")
        self.base = base
        self.headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
        if settings.github_token:
            self.headers["Authorization"] = f"Bearer {settings.github_token}"

    async def get_json(self, client: httpx.AsyncClient, endpoint: str) -> dict:
        response = await client.get(f"{self.base}{endpoint}", headers=self.headers)
        if response.status_code == 404:
            raise HTTPException(404, "Repository or branch was not found, or it is private.")
        if response.status_code == 403 and response.headers.get("X-RateLimit-Remaining") == "0":
            raise HTTPException(429, "GitHub API rate limit reached. Try again later or configure a token.")
        if response.status_code >= 400:
            raise HTTPException(502, "GitHub could not complete the repository request.")
        return response.json()

    async def analyze(self, url: str) -> dict:
        owner, repo, requested_branch = parse_repo_url(url)
        timeout = httpx.Timeout(12.0, connect=5.0)
        limits = httpx.Limits(max_connections=8, max_keepalive_connections=4)
        async with httpx.AsyncClient(timeout=timeout, limits=limits, follow_redirects=False) as client:
            metadata = await self.get_json(client, f"/repos/{owner}/{repo}")
            branch = requested_branch or metadata.get("default_branch", "main")
            branch_data = await self.get_json(
                client, f"/repos/{owner}/{repo}/branches/{quote(branch, safe='')}"
            )
            commit_sha = branch_data.get("commit", {}).get("sha", "")
            tree = await self.get_json(client, f"/repos/{owner}/{repo}/git/trees/{commit_sha}?recursive=1")
            if tree.get("truncated"):
                raise HTTPException(413, "Repository tree is too large to analyze safely.")
            files = [
                item
                for item in tree.get("tree", [])
                if item.get("type") == "blob" and self._eligible(item.get("path", ""))
            ][: settings.max_files]
            contents = await self._read_files(client, owner, repo, files)
        return self._build_report(metadata, commit_sha, files, contents)

    async def _read_files(
        self, client: httpx.AsyncClient, owner: str, repo: str, files: list[dict]
    ) -> dict[str, str]:
        semaphore = asyncio.Semaphore(8)
        total = 0
        results: dict[str, str] = {}

        async def read(item: dict) -> tuple[str, str, int] | None:
            nonlocal total
            path = item["path"]
            size = int(item.get("size") or 0)
            if size > settings.max_file_bytes:
                return None
            async with semaphore:
                response = await client.get(
                    f"{self.base}/repos/{owner}/{repo}/contents/{quote(path, safe='/')}",
                    params={"ref": item.get("sha", "")},
                    headers=self.headers,
                )
            if response.status_code != 200:
                return None
            payload = response.json()
            if payload.get("encoding") != "base64" or not payload.get("content"):
                return None
            try:
                content = base64.b64decode(payload["content"], validate=False).decode("utf-8")
            except (ValueError, UnicodeDecodeError):
                return None
            return path, content, len(content.encode("utf-8"))

        for batch_start in range(0, len(files), 40):
            batch = files[batch_start : batch_start + 40]
            for item_result in await asyncio.gather(*(read(item) for item in batch)):
                if item_result is None:
                    continue
                path, content, size = item_result
                if total + size > settings.max_total_bytes:
                    return results
                total += size
                results[path] = content
        return results

    @staticmethod
    def _eligible(path: str) -> bool:
        parts = path.split("/")
        if any(
            part.lower() in EXCLUDED_PARTS or part.startswith(".") and part != ".github" for part in parts
        ):
            return False
        name = parts[-1]
        suffix = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
        return name not in SKIP_NAMES and (
            suffix in SOURCE_EXTENSIONS or name in MANIFESTS or name in {"Makefile", "Dockerfile"}
        )

    def _build_report(
        self, metadata: dict, commit_sha: str, files: list[dict], contents: dict[str, str]
    ) -> dict:
        languages: Counter[str] = Counter()
        frameworks: set[str] = set()
        symbols: list[dict] = []
        findings: list[dict] = []
        dependencies: dict[str, list[str]] = {}
        entry_points: list[str] = []
        readme = None
        total_bytes = 0
        for path, text in contents.items():
            total_bytes += len(text.encode("utf-8"))
            suffix = "." + path.rsplit(".", 1)[-1].lower() if "." in path else ""
            language = {
                ".py": "Python",
                ".js": "JavaScript",
                ".jsx": "JavaScript",
                ".ts": "TypeScript",
                ".tsx": "TypeScript",
                ".java": "Java",
                ".go": "Go",
                ".rs": "Rust",
                ".c": "C",
                ".cpp": "C++",
            }.get(suffix)
            if language:
                languages[language] += 1
            name = path.rsplit("/", 1)[-1]
            if name in MANIFESTS:
                frameworks.add(MANIFESTS[name])
            if name.lower().startswith("readme") and readme is None:
                readme = text[:1200]
            if name in {"main.py", "app.py", "main.ts", "index.ts", "index.js", "main.go", "Main.java"}:
                entry_points.append(path)
            if name in {
                "package.json",
                "requirements.txt",
                "pyproject.toml",
                "go.mod",
                "Cargo.toml",
                "pom.xml",
            }:
                dependencies[path] = self._dependencies(name, text)
            if suffix == ".py":
                symbols.extend(self._python_symbols(path, text))
            findings.extend(self._security_findings(path, text))
            findings.extend(self._debt_findings(path, text))
        if not languages and metadata.get("language"):
            languages[metadata["language"]] += 0
        file_tree = sorted(item["path"] for item in files)
        repository_details = {
            key: metadata.get(source)
            for key, source in {
                "owner": "owner",
                "name": "name",
                "full_name": "full_name",
                "description": "description",
                "html_url": "html_url",
                "default_branch": "default_branch",
                "stars": "stargazers_count",
                "forks": "forks_count",
                "language": "language",
                "updated_at": "updated_at",
            }.items()
        }
        owner_data = metadata.get("owner")
        repository_details["owner"] = (
            owner_data.get("login", "") if isinstance(owner_data, dict) else owner_data
        )
        return {
            "id": str(uuid4()),
            "repository": repository_details,
            "commit_sha": commit_sha,
            "scanned_at": datetime.now(UTC).isoformat(),
            "total_files": len(files),
            "analyzed_files": len(contents),
            "total_bytes": total_bytes,
            "languages": dict(languages),
            "frameworks": sorted(frameworks),
            "entry_points": entry_points[:20],
            "readme_excerpt": readme,
            "file_tree": file_tree[:500],
            "symbols": symbols[:300],
            "dependencies": dependencies,
            "findings": findings[:300],
            "limitations": [
                "Static indicators may miss issues or report false positives.",
                "Only eligible files on one branch were inspected.",
                "No repository code was executed.",
                "Call relationships and runtime behavior are not inferred.",
            ],
        }

    @staticmethod
    def _python_symbols(path: str, text: str) -> list[dict]:
        try:
            tree = ast.parse(text)
        except SyntaxError:
            return []
        return [
            {
                "name": node.name,
                "kind": "class" if isinstance(node, ast.ClassDef) else "function",
                "path": path,
                "line": node.lineno,
            }
            for node in ast.walk(tree)
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
        ]

    @staticmethod
    def _dependencies(name: str, text: str) -> list[str]:
        if name == "package.json":
            import json

            try:
                data = json.loads(text)
                return sorted({*data.get("dependencies", {}), *data.get("devDependencies", {})})[:100]
            except (ValueError, TypeError):
                return []
        if name == "requirements.txt":
            return [
                line.split(";")[0].split(">=")[0].split("==")[0].split("<")[0].strip()
                for line in text.splitlines()
                if line.strip() and not line.lstrip().startswith("#")
            ][:100]
        return []

    @staticmethod
    def _security_findings(path: str, text: str) -> list[dict]:
        rules = [
            (
                r"(?i)(api[_-]?key|secret|password)\s*[=:]\s*['\"][^'\"]{8,}['\"]",
                "Possible hardcoded secret",
                "high",
                "Review whether this value is a credential and move secrets to a managed "
                "environment variable.",
            ),
            (
                r"(?i)\beval\s*\(",
                "Dynamic eval usage",
                "medium",
                "Avoid evaluating dynamic input; use a constrained parser or explicit dispatch.",
            ),
            (
                r"(?i)\b(subprocess\.(?:run|call|Popen)|os\.system)\s*\(",
                "Process execution usage",
                "medium",
                "Validate arguments and avoid shell interpretation of untrusted input.",
            ),
        ]
        found = []
        for line_no, line in enumerate(text.splitlines(), 1):
            for pattern, title, severity, recommendation in rules:
                if re.search(pattern, line):
                    found.append(
                        {
                            "title": title,
                            "category": "security",
                            "severity": severity,
                            "path": path,
                            "line": line_no,
                            "evidence": line.strip()[:220],
                            "recommendation": recommendation,
                        }
                    )
        return found

    @staticmethod
    def _debt_findings(path: str, text: str) -> list[dict]:
        lines = text.splitlines()
        findings = []
        if len(lines) > 500:
            findings.append(
                {
                    "title": "Large source file",
                    "category": "maintainability",
                    "severity": "low",
                    "path": path,
                    "line": 1,
                    "evidence": f"File contains {len(lines)} lines.",
                    "recommendation": "Consider splitting cohesive responsibilities into smaller modules.",
                }
            )
        for number, line in enumerate(lines, 1):
            if len(line) > 160:
                findings.append(
                    {
                        "title": "Long source line",
                        "category": "maintainability",
                        "severity": "info",
                        "path": path,
                        "line": number,
                        "evidence": f"Line contains {len(line)} characters.",
                        "recommendation": "Break the expression into named, readable steps.",
                    }
                )
                if len(findings) >= 10:
                    break
        return findings


scanner = GitHubScanner()
