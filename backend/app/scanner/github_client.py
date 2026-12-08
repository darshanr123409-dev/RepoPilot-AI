import asyncio
import json
from dataclasses import dataclass, field
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import quote

import httpx

from app.config.settings import get_settings
from app.core.exceptions import AppError
from app.core.logging import get_logger
from app.security.ssrf import parse_github_repository_url, validate_outbound_github_url

logger = get_logger("repopilot.scanner")

SKIP_DIRS = frozenset(
    {
        ".git",
        "node_modules",
        "dist",
        "build",
        ".next",
        ".nuxt",
        ".vite",
        ".venv",
        "venv",
        "env",
        "__pycache__",
        ".pytest_cache",
        ".ruff_cache",
        ".mypy_cache",
        "coverage",
        "target",
        "vendor",
        "out",
        ".idea",
        ".vscode",
    }
)

SKIP_FILENAMES = frozenset(
    {
        "package-lock.json",
        "yarn.lock",
        "pnpm-lock.yaml",
        "poetry.lock",
        "uv.lock",
        "Cargo.lock",
        "go.sum",
    }
)

BINARY_EXTENSIONS = frozenset(
    {
        ".png",
        ".jpg",
        ".jpeg",
        ".gif",
        ".webp",
        ".ico",
        ".svg",
        ".pdf",
        ".zip",
        ".tar",
        ".gz",
        ".7z",
        ".exe",
        ".dll",
        ".so",
        ".dylib",
        ".woff",
        ".woff2",
        ".ttf",
        ".eot",
        ".mp3",
        ".mp4",
        ".wav",
        ".pyc",
        ".pyo",
        ".class",
        ".o",
        ".a",
        ".db",
        ".sqlite",
        ".sqlite3",
    }
)

EXTENSION_TO_LANGUAGE = {
    ".py": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".java": "java",
    ".c": "c",
    ".h": "c",
    ".cpp": "cpp",
    ".hpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".go": "go",
    ".html": "html",
    ".htm": "html",
    ".css": "css",
    ".scss": "css",
    ".json": "json",
    ".toml": "toml",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".md": "markdown",
    ".sql": "sql",
    ".sh": "shell",
}

MANIFEST_NAMES = frozenset(
    {
        "package.json",
        "pyproject.toml",
        "requirements.txt",
        "setup.py",
        "go.mod",
        "pom.xml",
        "build.gradle",
        "Cargo.toml",
        "CMakeLists.txt",
        "Dockerfile",
        "docker-compose.yml",
    }
)

ENTRY_POINT_NAMES = frozenset(
    {
        "main.py",
        "app.py",
        "server.py",
        "manage.py",
        "wsgi.py",
        "asgi.py",
        "index.js",
        "index.ts",
        "server.js",
        "server.ts",
        "app.tsx",
        "main.tsx",
        "main.go",
        "Main.java",
        "Application.java",
        "main.c",
        "main.cpp",
    }
)


@dataclass
class ScannedFile:
    path: str
    language: str
    size_bytes: int
    line_count: int
    sha: str
    content: str
    is_test: bool
    is_entry_point: bool


@dataclass
class ScannedRepositoryPayload:
    owner: str
    repo: str
    full_name: str
    branch: str
    commit_sha: str | None
    description: str
    primary_language: str | None
    stars_count: int
    forks_count: int
    files: list[ScannedFile] = field(default_factory=list)
    manifests: list[str] = field(default_factory=list)
    frameworks: list[str] = field(default_factory=list)
    entry_points: list[str] = field(default_factory=list)
    language_breakdown: dict[str, int] = field(default_factory=dict)
    readme_excerpt: str = ""
    skipped_files_count: int = 0


def detect_language(path: str) -> str:
    lower = path.lower()
    for ext, lang in EXTENSION_TO_LANGUAGE.items():
        if lower.endswith(ext):
            return lang
    if lower.endswith("dockerfile"):
        return "dockerfile"
    return "text"


def is_test_path(path: str) -> bool:
    parts = [p.lower() for p in PurePosixPath(path).parts]
    name = parts[-1] if parts else ""
    if any(p in {"test", "tests", "__tests__", "spec", "specs"} for p in parts[:-1]):
        return True
    return (
        name.startswith("test_")
        or name.endswith("_test.py")
        or name.endswith("_test.go")
        or ".test." in name
        or ".spec." in name
        or name.endswith("Test.java")
    )


def should_skip_path(path: str, size: int, max_file_bytes: int) -> bool:
    parts = PurePosixPath(path).parts
    if any(part in SKIP_DIRS for part in parts):
        return True
    filename = parts[-1] if parts else ""
    if filename in SKIP_FILENAMES or filename.endswith(".min.js") or filename.endswith(".min.css"):
        return True
    lower = filename.lower()
    if any(lower.endswith(ext) for ext in BINARY_EXTENSIONS):
        return True
    if size > max_file_bytes:
        return True
    return False


def detect_frameworks_from_files(files: list[ScannedFile]) -> list[str]:
    frameworks: set[str] = set()
    for f in files:
        lower_name = PurePosixPath(f.path).name.lower()
        content_lower = f.content.lower()
        if lower_name == "package.json":
            try:
                pkg = json.loads(f.content)
                deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
                for key, label in [
                    ("react", "React"),
                    ("next", "Next.js"),
                    ("vite", "Vite"),
                    ("express", "Express"),
                    ("@nestjs/core", "NestJS"),
                    ("tailwindcss", "Tailwind CSS"),
                    ("@xyflow/react", "React Flow"),
                    ("prisma", "Prisma"),
                ]:
                    if key in deps:
                        frameworks.add(label)
            except json.JSONDecodeError:
                pass
        elif lower_name in {"requirements.txt", "pyproject.toml"}:
            for key, label in [
                ("fastapi", "FastAPI"),
                ("django", "Django"),
                ("flask", "Flask"),
                ("sqlalchemy", "SQLAlchemy"),
                ("pydantic", "Pydantic"),
                ("pytest", "Pytest"),
            ]:
                if key in content_lower:
                    frameworks.add(label)
        elif lower_name == "go.mod":
            if "gin-gonic/gin" in content_lower:
                frameworks.add("Gin")
            if "gofiber/fiber" in content_lower:
                frameworks.add("Fiber")
        elif lower_name in {"pom.xml", "build.gradle"} and "spring-boot" in content_lower:
            frameworks.add("Spring Boot")
    return sorted(frameworks)


class SafeGitHubClient:
    """SSRF-safe, rate-limit-aware GitHub public & authenticated private repository client."""

    def __init__(self, github_token: str | None = None) -> None:
        self.settings = get_settings()
        self._user_token = (github_token or "").strip()

    @property
    def has_user_token(self) -> bool:
        return bool(self._user_token)

    def _headers(self) -> dict[str, str]:
        headers = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "RepoPilot-AI/1.0",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        token = self._user_token or self.settings.github_token.strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return headers

    async def verify_token(self) -> dict[str, Any]:
        """Verify a user-provided GitHub PAT or OAuth token against /user."""
        if not self._user_token:
            raise AppError("GitHub token is required.", status_code=400, code="empty_github_token")
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=self.settings.github_request_timeout_seconds,
        ) as client:
            resp = await self._request_with_retry(client, "https://api.github.com/user")
            if resp.status_code == 401:
                raise AppError("Invalid or expired GitHub token.", status_code=401, code="invalid_github_token")
            if resp.status_code != 200:
                raise AppError("Failed to verify GitHub token.", status_code=502, code="github_token_verify_failed")
            data = resp.json()
            return {"login": data.get("login", ""), "name": data.get("name") or ""}

    async def _request_with_retry(
        self,
        client: httpx.AsyncClient,
        url: str,
        *,
        max_retries: int = 2,
    ) -> httpx.Response:
        validate_outbound_github_url(url)
        current_url = url
        for attempt in range(max_retries + 1):
            try:
                response = await client.get(current_url, headers=self._headers())
            except httpx.TimeoutException as exc:
                if attempt < max_retries:
                    await asyncio.sleep(0.8 * (2**attempt))
                    continue
                raise AppError(
                    "GitHub API request timed out.", status_code=504, code="github_timeout"
                ) from exc
            except httpx.HTTPError as exc:
                raise AppError(
                    f"Failed to contact GitHub: {exc}", status_code=502, code="github_network_error"
                ) from exc

            # Validate redirects explicitly against allowlist
            if response.is_redirect:
                location = response.headers.get("location", "")
                if not location:
                    raise AppError("Empty redirect from GitHub.", status_code=502, code="invalid_redirect")
                validate_outbound_github_url(location)
                current_url = location
                continue

            if response.status_code in (429, 502, 503, 504) and attempt < max_retries:
                retry_after = response.headers.get("Retry-After")
                delay = float(retry_after) if (retry_after and retry_after.isdigit()) else 1.0 * (2**attempt)
                await asyncio.sleep(min(delay, 5.0))
                continue

            if response.status_code == 403 and response.headers.get("X-RateLimit-Remaining") == "0":
                raise AppError(
                    "GitHub public API rate limit exceeded. Configure GITHUB_TOKEN or retry later.",
                    status_code=429,
                    code="github_rate_limited",
                )
            return response

        raise AppError("GitHub request failed after retries.", status_code=502, code="github_retry_exhausted")

    async def validate_repository(self, github_url: str, branch_override: str | None = None) -> dict[str, Any]:
        parsed = parse_github_repository_url(github_url)
        api_url = f"https://api.github.com/repos/{parsed.owner}/{parsed.repo}"
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=self.settings.github_request_timeout_seconds,
        ) as client:
            resp = await self._request_with_retry(client, api_url)
            if resp.status_code == 404:
                raise AppError(
                    "GitHub repository not found or inaccessible. If private, connect your GitHub token in Settings.",
                    status_code=404,
                    code="repo_not_found",
                )
            if resp.status_code != 200:
                raise AppError(
                    f"GitHub returned status {resp.status_code} while validating repository.",
                    status_code=502,
                    code="github_api_error",
                )
            data = resp.json()
            if data.get("private") and not (self._user_token or self.settings.github_token.strip()):
                raise AppError(
                    "Private repository detected. Connect a GitHub token or GitHub OAuth in Settings to scan it.",
                    status_code=403,
                    code="private_repo_requires_token",
                )
            default_branch = data.get("default_branch") or "main"
            target_branch = branch_override or parsed.branch or default_branch
            reported_size = int(data.get("size") or 0)

            # Verify requested branch exists and repository has files before accepting it
            branch_url = f"https://api.github.com/repos/{parsed.owner}/{parsed.repo}/branches/{quote(target_branch, safe='')}"
            branch_resp = await self._request_with_retry(client, branch_url)
            if branch_resp.status_code == 404:
                if reported_size == 0 and target_branch == default_branch:
                    raise AppError(
                        "This GitHub repository is empty and contains no scannable source files.",
                        status_code=400,
                        code="empty_repository",
                    )
                raise AppError(
                    f"Branch '{target_branch}' does not exist in {parsed.owner}/{parsed.repo}.",
                    status_code=404,
                    code="branch_not_found",
                )
            if branch_resp.status_code != 200:
                raise AppError(
                    f"Unable to verify branch '{target_branch}' on GitHub (status {branch_resp.status_code}).",
                    status_code=502,
                    code="branch_check_failed",
                )

            # GitHub's cached repo `size` can lag at 0 on newly pushed repos; verify the actual tree if size == 0.
            if reported_size == 0:
                commit_sha = (branch_resp.json().get("commit") or {}).get("sha")
                if not commit_sha:
                    raise AppError(
                        "This GitHub repository is empty and contains no scannable source files.",
                        status_code=400,
                        code="empty_repository",
                    )
                tree_url = f"https://api.github.com/repos/{parsed.owner}/{parsed.repo}/git/trees/{quote(commit_sha, safe='')}"
                tree_resp = await self._request_with_retry(client, tree_url)
                if tree_resp.status_code == 200:
                    has_blobs = any(
                        item.get("type") == "blob"
                        for item in (tree_resp.json().get("tree") or [])
                    )
                    if not has_blobs:
                        raise AppError(
                            "This GitHub repository is empty and contains no scannable source files.",
                            status_code=400,
                            code="empty_repository",
                        )

            return {
                "valid": True,
                "owner": parsed.owner,
                "repo": parsed.repo,
                "branch": target_branch,
                "canonical_url": parsed.canonical_url,
                "full_name": data.get("full_name", f"{parsed.owner}/{parsed.repo}"),
                "description": data.get("description") or "",
                "primary_language": data.get("language"),
                "stars_count": data.get("stargazers_count", 0),
                "forks_count": data.get("forks_count", 0),
                "default_branch": default_branch,
                "is_private": bool(data.get("private", False)),
            }

    async def scan_repository(
        self, github_url: str, branch_override: str | None = None
    ) -> ScannedRepositoryPayload:
        meta = await self.validate_repository(github_url)
        owner = meta["owner"]
        repo = meta["repo"]
        branch = branch_override or meta["branch"]

        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=self.settings.github_request_timeout_seconds,
        ) as client:
            branch_url = f"https://api.github.com/repos/{owner}/{repo}/branches/{quote(branch, safe='')}"
            branch_resp = await self._request_with_retry(client, branch_url)
            commit_sha: str | None = None
            if branch_resp.status_code == 200:
                commit_sha = branch_resp.json().get("commit", {}).get("sha")
            elif branch_resp.status_code == 404:
                raise AppError(
                    f"Branch '{branch}' not found on repository.", status_code=404, code="branch_not_found"
                )

            tree_ref = commit_sha or branch
            tree_url = f"https://api.github.com/repos/{owner}/{repo}/git/trees/{quote(tree_ref, safe='')}?recursive=1"
            tree_resp = await self._request_with_retry(client, tree_url)
            if tree_resp.status_code != 200:
                raise AppError(
                    "Failed to retrieve repository file tree from GitHub.",
                    status_code=502,
                    code="tree_fetch_failed",
                )

            tree_items = [item for item in tree_resp.json().get("tree", []) if item.get("type") == "blob"]

            eligible: list[dict[str, Any]] = []
            skipped_count = 0
            for item in tree_items:
                path = item.get("path", "")
                size = int(item.get("size") or 0)
                if should_skip_path(path, size, self.settings.scanner_max_file_size_bytes):
                    skipped_count += 1
                    continue
                eligible.append(item)

            # Prioritize source & manifest files within max_files budget
            eligible.sort(
                key=lambda i: (
                    0 if PurePosixPath(i["path"]).name in MANIFEST_NAMES else 1,
                    0
                    if detect_language(i["path"])
                    in {"python", "typescript", "javascript", "java", "go", "c", "cpp", "html", "css"}
                    else 1,
                    i["path"],
                )
            )
            if len(eligible) > self.settings.scanner_max_files:
                skipped_count += len(eligible) - self.settings.scanner_max_files
                eligible = eligible[: self.settings.scanner_max_files]

            semaphore = asyncio.Semaphore(8)
            total_bytes = 0
            byte_lock = asyncio.Lock()

            async def fetch_blob(item: dict[str, Any]) -> ScannedFile | None:
                nonlocal total_bytes
                path = item["path"]
                raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{quote(tree_ref, safe='')}/{quote(path, safe='/')}"
                async with semaphore:
                    resp = await self._request_with_retry(client, raw_url)
                    if resp.status_code != 200:
                        return None
                    raw_bytes = resp.content
                    if b"\x00" in raw_bytes:
                        return None
                    async with byte_lock:
                        if total_bytes + len(raw_bytes) > self.settings.scanner_max_total_bytes:
                            return None
                        total_bytes += len(raw_bytes)
                    try:
                        text = raw_bytes.decode("utf-8")
                    except UnicodeDecodeError:
                        text = raw_bytes.decode("latin-1", errors="replace")

                    language = detect_language(path)
                    filename = PurePosixPath(path).name
                    return ScannedFile(
                        path=path,
                        language=language,
                        size_bytes=len(raw_bytes),
                        line_count=max(1, text.count("\n") + (1 if text and not text.endswith("\n") else 0)),
                        sha=item.get("sha", ""),
                        content=text,
                        is_test=is_test_path(path),
                        is_entry_point=filename in ENTRY_POINT_NAMES,
                    )

            fetched = await asyncio.gather(*(fetch_blob(item) for item in eligible))
            files = [f for f in fetched if f is not None]

        manifests = sorted([f.path for f in files if PurePosixPath(f.path).name in MANIFEST_NAMES])
        entry_points = sorted([f.path for f in files if f.is_entry_point])
        frameworks = detect_frameworks_from_files(files)

        lang_counts: dict[str, int] = {}
        readme_excerpt = ""
        for f in files:
            lang_counts[f.language] = lang_counts.get(f.language, 0) + 1
            if not readme_excerpt and PurePosixPath(f.path).name.lower().startswith("readme"):
                readme_excerpt = f.content[:1500]

        return ScannedRepositoryPayload(
            owner=owner,
            repo=repo,
            full_name=meta["full_name"],
            branch=branch,
            commit_sha=commit_sha,
            description=meta["description"],
            primary_language=meta["primary_language"],
            stars_count=meta["stars_count"],
            forks_count=meta["forks_count"],
            files=files,
            manifests=manifests,
            frameworks=frameworks,
            entry_points=entry_points,
            language_breakdown=lang_counts,
            readme_excerpt=readme_excerpt,
            skipped_files_count=skipped_count,
        )

    async def fetch_pull_requests(self, owner: str, repo: str, limit: int = 15) -> list[dict[str, Any]]:
        url = f"https://api.github.com/repos/{owner}/{repo}/pulls?state=all&per_page={min(limit, 30)}"
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=self.settings.github_request_timeout_seconds,
        ) as client:
            resp = await self._request_with_retry(client, url)
            if resp.status_code != 200:
                raise AppError(
                    "Unable to retrieve pull requests from GitHub.", status_code=502, code="pr_fetch_failed"
                )
            return resp.json()

    async def fetch_pull_request_detail(self, owner: str, repo: str, pr_number: int) -> dict[str, Any]:
        pr_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_number}"
        files_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_number}/files?per_page=100"
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=self.settings.github_request_timeout_seconds,
        ) as client:
            pr_resp, files_resp = await asyncio.gather(
                self._request_with_retry(client, pr_url),
                self._request_with_retry(client, files_url),
            )
            if pr_resp.status_code == 404:
                raise AppError(f"Pull request #{pr_number} not found.", status_code=404, code="pr_not_found")
            if pr_resp.status_code != 200 or files_resp.status_code != 200:
                raise AppError(
                    "Failed to fetch pull request details from GitHub.",
                    status_code=502,
                    code="pr_detail_failed",
                )
            return {"pr": pr_resp.json(), "files": files_resp.json()}
