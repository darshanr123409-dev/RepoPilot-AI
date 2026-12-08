import ipaddress
import re
import socket
from dataclasses import dataclass
from urllib.parse import urlparse

from app.core.exceptions import AppError

ALLOWED_GITHUB_HOSTS = frozenset({"github.com", "api.github.com", "raw.githubusercontent.com"})
OWNER_REPO_PATTERN = re.compile(r"^[A-Za-z0-9._-]+$")
BRANCH_PATTERN = re.compile(r"^[A-Za-z0-9._/-]+$")


@dataclass(frozen=True)
class ParsedGitHubRepo:
    owner: str
    repo: str
    branch: str | None
    canonical_url: str


def _is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_outbound_github_url(url: str, resolve_dns: bool = False) -> str:
    """Validate that an outbound URL strictly targets an allowed GitHub HTTPS host."""
    parsed = urlparse(url.strip())
    if parsed.scheme != "https":
        raise AppError("Only HTTPS GitHub URLs are permitted.", status_code=400, code="invalid_scheme")
    if parsed.username or parsed.password:
        raise AppError("Embedded credentials in URLs are not permitted.", status_code=400, code="invalid_url")

    hostname = (parsed.hostname or "").lower()
    if hostname not in ALLOWED_GITHUB_HOSTS:
        raise AppError(
            f"Host '{hostname or 'unknown'}' is not in the GitHub allowlist.",
            status_code=400,
            code="host_not_allowed",
        )
    if parsed.port not in (None, 443):
        raise AppError("Non-standard ports are not permitted.", status_code=400, code="invalid_port")

    if resolve_dns:
        try:
            infos = socket.getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise AppError("Failed to resolve GitHub hostname.", status_code=502, code="dns_error") from exc
        for info in infos:
            ip_addr = info[4][0]
            if _is_forbidden_ip(ip_addr):
                raise AppError("Resolved target IP is not permitted.", status_code=400, code="ssrf_blocked")

    return url


def parse_github_repository_url(raw_url: str) -> ParsedGitHubRepo:
    """Parse and strictly validate a public GitHub repository URL."""
    url = raw_url.strip()
    if not url:
        raise AppError("GitHub repository URL is required.", status_code=400, code="empty_url")

    parsed = urlparse(url)
    if parsed.scheme != "https":
        raise AppError("Repository URL must use HTTPS.", status_code=400, code="invalid_scheme")
    if (parsed.hostname or "").lower() != "github.com":
        raise AppError(
            "Only github.com repository URLs are supported.", status_code=400, code="host_not_allowed"
        )
    if parsed.username or parsed.password or parsed.port not in (None, 443):
        raise AppError("Malformed GitHub URL authority.", status_code=400, code="invalid_url")

    segments = [seg for seg in parsed.path.split("/") if seg]
    if len(segments) < 2:
        raise AppError(
            "URL must include both owner and repository name (e.g. https://github.com/owner/repo).",
            status_code=400,
            code="invalid_repo_path",
        )

    owner = segments[0]
    repo = segments[1].removesuffix(".git")
    if not OWNER_REPO_PATTERN.match(owner) or not OWNER_REPO_PATTERN.match(repo):
        raise AppError("Invalid GitHub owner or repository name.", status_code=400, code="invalid_repo_name")
    if owner in (".", "..") or repo in (".", ".."):
        raise AppError("Path traversal segments are not allowed.", status_code=400, code="invalid_repo_name")

    branch: str | None = None
    if len(segments) >= 4 and segments[2] == "tree":
        candidate = "/".join(segments[3:])
        if not BRANCH_PATTERN.match(candidate) or ".." in candidate:
            raise AppError("Invalid branch reference in URL.", status_code=400, code="invalid_branch")
        branch = candidate
    elif len(segments) > 2:
        raise AppError(
            "Unsupported GitHub sub-path. Provide https://github.com/owner/repo or .../tree/<branch>.",
            status_code=400,
            code="unsupported_subpath",
        )

    canonical_url = f"https://github.com/{owner}/{repo}"
    return ParsedGitHubRepo(owner=owner, repo=repo, branch=branch, canonical_url=canonical_url)
