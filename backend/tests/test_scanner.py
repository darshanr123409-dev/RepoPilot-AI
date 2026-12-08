import pytest
from fastapi import HTTPException

from app.public_scanner import GitHubScanner, parse_repo_url
from app.public_schemas import RepositoryAnalysis


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://github.com/fastapi/fastapi", ("fastapi", "fastapi", None)),
        ("https://github.com/owner/repo/tree/feature/api", ("owner", "repo", "feature/api")),
        ("https://github.com/owner/repo.git", ("owner", "repo", None)),
    ],
)
def test_parse_repo_url(url: str, expected: tuple[str, str, str | None]) -> None:
    assert parse_repo_url(url) == expected


@pytest.mark.parametrize(
    "url",
    [
        "http://github.com/owner/repo",
        "https://github.com.evil.example/owner/repo",
        "https://user@github.com/owner/repo",
        "https://github.com:444/owner/repo",
        "https://example.com/owner/repo",
        "https://github.com/owner",
    ],
)
def test_parse_repo_url_rejects_untrusted_urls(url: str) -> None:
    with pytest.raises(HTTPException):
        parse_repo_url(url)


def test_eligible_paths_excludes_generated_and_binary_files() -> None:
    eligible = GitHubScanner._eligible
    assert eligible("src/main.py")
    assert eligible(".github/workflows/ci.yml")
    assert not eligible("node_modules/pkg/index.js")
    assert not eligible("dist/app.js")
    assert not eligible("assets/logo.png")


def test_python_symbols_are_extracted_with_line_numbers() -> None:
    symbols = GitHubScanner._python_symbols(
        "app.py", "class Service:\n    def run(self):\n        return 1\n"
    )
    assert [(symbol["name"], symbol["kind"], symbol["line"]) for symbol in symbols] == [
        ("Service", "class", 1),
        ("run", "function", 2),
    ]


def test_invalid_python_is_skipped() -> None:
    assert GitHubScanner._python_symbols("broken.py", "def :\n") == []


def test_report_matches_api_contract_and_normalizes_github_owner() -> None:
    metadata = {
        "owner": {"login": "octocat"},
        "name": "hello-world",
        "full_name": "octocat/hello-world",
        "description": "A sample repository",
        "html_url": "https://github.com/octocat/hello-world",
        "default_branch": "main",
        "stargazers_count": 7,
        "forks_count": 2,
        "language": "Python",
        "updated_at": "2026-01-01T00:00:00Z",
    }

    report = GitHubScanner()._build_report(metadata, "abc123", [], {})

    assert RepositoryAnalysis.model_validate(report).repository.owner == "octocat"
