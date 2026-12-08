from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import session as db_session
from app.main import app
from app.models.models import Base, Repository, User
from app.scanner.github_client import ScannedFile, ScannedRepositoryPayload
from app.scripts import promote_admin as admin_setup


@pytest.fixture
async def test_client(tmp_path: Path):
    db_file = tmp_path / "test_repopilot.db"
    test_engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file}", connect_args={"check_same_thread": False}
    )
    test_session_maker = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async def override_get_db():
        async with test_session_maker() as session:
            yield session

    with (
        patch.object(db_session, "engine", test_engine),
        patch.object(db_session, "AsyncSessionLocal", test_session_maker),
    ):
        from app.workers import analysis_worker

        with patch.object(analysis_worker, "AsyncSessionLocal", test_session_maker):
            app.dependency_overrides[db_session.get_db] = override_get_db
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                yield client
            app.dependency_overrides.clear()

    await test_engine.dispose()


@pytest.mark.asyncio
async def test_full_end_to_end_repository_workflow(test_client: AsyncClient):
    # 1. Health check
    health = await test_client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "healthy"

    # 2. Register user A
    reg = await test_client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice@repopilot.dev",
            "username": "alice_dev",
            "full_name": "Alice Developer",
            "password": "SecurePassword123!",
        },
    )
    assert reg.status_code == 201
    token_a = reg.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Register user B for tenant isolation check
    reg_b = await test_client.post(
        "/api/v1/auth/register",
        json={
            "email": "bob@repopilot.dev",
            "username": "bob_dev",
            "full_name": "Bob Developer",
            "password": "SecurePassword123!",
        },
    )
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    mock_meta = {
        "valid": True,
        "owner": "acme",
        "repo": "sample-service",
        "branch": "main",
        "canonical_url": "https://github.com/acme/sample-service",
        "full_name": "acme/sample-service",
        "description": "Sample Python microservice",
        "primary_language": "Python",
        "stars_count": 42,
        "forks_count": 5,
        "default_branch": "main",
        "is_private": False,
    }
    mock_scan = ScannedRepositoryPayload(
        owner="acme",
        repo="sample-service",
        full_name="acme/sample-service",
        branch="main",
        commit_sha="abc1234def5678",
        description="Sample Python microservice",
        primary_language="Python",
        stars_count=42,
        forks_count=5,
        files=[
            ScannedFile(
                path="app/main.py",
                language="python",
                size_bytes=180,
                line_count=10,
                sha="111",
                content=(
                    "from fastapi import FastAPI\n"
                    "from app.auth import verify_user\n"
                    "app = FastAPI()\n"
                    "@app.get('/login')\n"
                    "def login():\n"
                    "    return verify_user('alice')\n"
                ),
                is_test=False,
                is_entry_point=True,
            ),
            ScannedFile(
                path="app/auth.py",
                language="python",
                size_bytes=120,
                line_count=6,
                sha="222",
                content=(
                    "def verify_user(username: str) -> dict:\n"
                    '    """Verify user identity."""\n'
                    "    return {'user': username, 'authenticated': True}\n"
                ),
                is_test=False,
                is_entry_point=False,
            ),
            ScannedFile(
                path="tests/test_auth.py",
                language="python",
                size_bytes=90,
                line_count=5,
                sha="333",
                content="from app.auth import verify_user\ndef test_ok():\n    assert verify_user('a')['authenticated']\n",
                is_test=True,
                is_entry_point=False,
            ),
        ],
        manifests=["requirements.txt"],
        frameworks=["FastAPI"],
        entry_points=["app/main.py"],
        language_breakdown={"python": 3},
        readme_excerpt="# Sample Service",
    )

    with (
        patch(
            "app.api.v1.endpoints.repositories.SafeGitHubClient.validate_repository",
            new=AsyncMock(return_value=mock_meta),
        ),
        patch(
            "app.workers.analysis_worker.SafeGitHubClient.scan_repository",
            new=AsyncMock(return_value=mock_scan),
        ),
    ):
        created = await test_client.post(
            "/api/v1/repositories",
            json={"github_url": "https://github.com/acme/sample-service"},
            headers=headers_a,
        )
        assert created.status_code == 201
        repo_id = created.json()["id"]

        # Tenant isolation: User B cannot view User A's repository
        forbidden = await test_client.get(f"/api/v1/repositories/{repo_id}", headers=headers_b)
        assert forbidden.status_code == 404

        # Run synchronous analysis
        analyzed = await test_client.post(
            f"/api/v1/repositories/{repo_id}/analyze",
            json={"run_sync": True},
            headers=headers_a,
        )
        assert analyzed.status_code == 202
        assert analyzed.json()["status"] == "completed"
        assert analyzed.json()["file_count"] == 3

    # Architecture, dependencies & impact
    arch = await test_client.get(f"/api/v1/repositories/{repo_id}/architecture", headers=headers_a)
    assert arch.status_code == 200
    assert len(arch.json()["nodes"]) == 3

    deps = await test_client.get(f"/api/v1/repositories/{repo_id}/dependencies", headers=headers_a)
    assert deps.status_code == 200
    assert deps.json()["internal_edges"] >= 2

    impact = await test_client.post(
        f"/api/v1/repositories/{repo_id}/impact-analysis",
        json={"file_path": "app/auth.py"},
        headers=headers_a,
    )
    assert impact.status_code == 200
    assert "app/main.py" in impact.json()["direct_dependents"]
    assert any(t["test_file"] == "tests/test_auth.py" for t in impact.json()["potentially_affected_tests"])


    # Grounded RAG chat
    chat = await test_client.post(
        f"/api/v1/repositories/{repo_id}/chat",
        json={"question": "How does verify_user login work?"},
        headers=headers_a,
    )
    assert chat.status_code == 200
    assert chat.json()["grounded"] is True
    assert len(chat.json()["citations"]) >= 1

    # Code review, security, technical debt, tests, docs
    review = await test_client.post(f"/api/v1/repositories/{repo_id}/code-review", json={}, headers=headers_a)
    assert review.status_code == 200

    sec = await test_client.post(f"/api/v1/repositories/{repo_id}/security-analysis", headers=headers_a)
    assert sec.status_code == 200

    debt = await test_client.post(f"/api/v1/repositories/{repo_id}/technical-debt", headers=headers_a)
    assert debt.status_code == 200
    assert "maintainability_index" in debt.json()["summary"]

    tests_gen = await test_client.post(
        f"/api/v1/repositories/{repo_id}/test-suggestions",
        json={"framework": "pytest"},
        headers=headers_a,
    )
    assert tests_gen.status_code == 200
    assert len(tests_gen.json()["suggestions"]) >= 1

    doc = await test_client.post(
        f"/api/v1/repositories/{repo_id}/documentation",
        json={"doc_type": "architecture"},
        headers=headers_a,
    )
    assert doc.status_code == 200
    assert "Architecture Overview" in doc.json()["content"]

    # Profile details, modify, add & delete preference key, and delete account
    prof = await test_client.get("/api/v1/auth/profile", headers=headers_a)
    assert prof.status_code == 200
    assert prof.json()["stats"]["repositories_count"] == 1

    upd = await test_client.patch(
        "/api/v1/auth/me",
        json={"full_name": "Alice Updated", "preferences_json": {"job_title": "Staff Engineer", "skills": ["Python"]}},
        headers=headers_a,
    )
    assert upd.status_code == 200
    assert upd.json()["preferences_json"]["job_title"] == "Staff Engineer"

    del_key = await test_client.patch(
        "/api/v1/auth/me",
        json={"delete_preference_keys": ["job_title"]},
        headers=headers_a,
    )
    assert del_key.status_code == 200
    assert "job_title" not in del_key.json()["preferences_json"]

    del_user = await test_client.request(
        "DELETE",
        "/api/v1/auth/me",
        json={"password": "SecurePassword123!"},
        headers=headers_b,
    )
    assert del_user.status_code == 200
    assert del_user.json()["deleted"] is True


@pytest.mark.asyncio
async def test_admin_portal_authorization_and_user_management(test_client: AsyncClient):
    admin_registration = await test_client.post(
        "/api/v1/auth/register",
        json={
            "email": "portal-admin@example.com",
            "username": "portal_admin",
            "full_name": "Portal Admin",
            "password": "SecurePassword123!",
        },
    )
    member_registration = await test_client.post(
        "/api/v1/auth/register",
        json={
            "email": "portal-member@example.com",
            "username": "portal_member",
            "full_name": "Portal Member",
            "password": "SecurePassword123!",
        },
    )
    assert admin_registration.status_code == 201
    assert member_registration.status_code == 201
    admin_id = admin_registration.json()["user"]["id"]
    member_id = member_registration.json()["user"]["id"]
    member_headers = {"Authorization": f"Bearer {member_registration.json()['access_token']}"}

    forbidden = await test_client.get("/api/v1/admin/overview", headers=member_headers)
    assert forbidden.status_code == 403
    workspace_forbidden = await test_client.get(
        "/api/v1/admin/workspaces",
        headers=member_headers,
    )
    assert workspace_forbidden.status_code == 403

    async with db_session.AsyncSessionLocal() as db:
        admin = (await db.execute(select(User).where(User.id == admin_id))).scalar_one()
        admin.role = "admin"
        member = (await db.execute(select(User).where(User.id == member_id))).scalar_one()
        member.preferences_json = {
            "github_token_encrypted": "not-a-real-token",
            "has_github_token": True,
        }
        db.add(
            Repository(
                user_id=member_id,
                owner="sample-owner",
                name="sample-repo",
                full_name="sample-owner/sample-repo",
                github_url="https://github.com/sample-owner/sample-repo",
                is_private=True,
            )
        )
        await db.commit()

    login = await test_client.post(
        "/api/v1/auth/login",
        json={"email": "portal_admin", "password": "SecurePassword123!"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "admin"
    admin_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    overview = await test_client.get("/api/v1/admin/overview", headers=admin_headers)
    assert overview.status_code == 200
    assert overview.json()["users_total"] == 2
    assert overview.json()["active_users"] == 2

    users = await test_client.get(
        "/api/v1/admin/users",
        params={"search": "portal_member"},
        headers=admin_headers,
    )
    assert users.status_code == 200
    assert users.json()["total"] == 1
    assert users.json()["users"][0]["id"] == member_id

    user_profile = await test_client.get(
        f"/api/v1/admin/users/{member_id}",
        headers=admin_headers,
    )
    assert user_profile.status_code == 200
    assert len(user_profile.json()["workspaces"]) == 1
    assert "github_token_encrypted" not in user_profile.json()["user"]["preferences_json"]

    workspace_list = await test_client.get(
        "/api/v1/admin/workspaces",
        params={"search": "sample-owner/sample-repo"},
        headers=admin_headers,
    )
    assert workspace_list.status_code == 200
    assert workspace_list.json()["total"] == 1
    workspace_id = workspace_list.json()["workspaces"][0]["id"]
    assert workspace_list.json()["workspaces"][0]["owner_username"] == "portal_member"

    workspace_detail = await test_client.get(
        f"/api/v1/admin/workspaces/{workspace_id}",
        headers=admin_headers,
    )
    assert workspace_detail.status_code == 200
    assert workspace_detail.json()["feature_counts"]["files"] == 0

    repository_read = await test_client.get(
        f"/api/v1/repositories/{workspace_id}",
        headers=admin_headers,
    )
    assert repository_read.status_code == 200
    for portal in (
        "analysis",
        "structure",
        "files",
        "architecture",
        "dependencies",
        "chat",
        "code-review",
        "security-analysis",
        "technical-debt",
        "test-suggestions",
        "documentation",
        "pull-requests",
    ):
        response = await test_client.get(
            f"/api/v1/repositories/{workspace_id}/{portal}",
            headers=admin_headers,
        )
        assert response.status_code == 200, portal

    denied_source = await test_client.get(
        f"/api/v1/repositories/{workspace_id}/files",
        params={"path": "src/main.py"},
        headers=admin_headers,
    )
    assert denied_source.status_code == 403
    denied_write = await test_client.post(
        f"/api/v1/repositories/{workspace_id}/analyze",
        json={"run_sync": False},
        headers=admin_headers,
    )
    assert denied_write.status_code == 404

    disabled = await test_client.patch(
        f"/api/v1/admin/users/{member_id}/status",
        json={"is_active": False},
        headers=admin_headers,
    )
    assert disabled.status_code == 200
    assert disabled.json()["is_active"] is False
    member_me = await test_client.get("/api/v1/auth/me", headers=member_headers)
    assert member_me.status_code == 401

    self_disable = await test_client.patch(
        f"/api/v1/admin/users/{admin_id}/status",
        json={"is_active": False},
        headers=admin_headers,
    )
    assert self_disable.status_code == 400


@pytest.mark.asyncio
async def test_admin_setup_creates_account_with_hidden_password(monkeypatch, test_client: AsyncClient):
    monkeypatch.setattr(admin_setup, "AsyncSessionLocal", db_session.AsyncSessionLocal)
    values = iter(["bootstrap-admin@example.com", "Bootstrap Admin"])
    passwords = iter(["SecureBootstrap123!", "SecureBootstrap123!"])
    monkeypatch.setattr("builtins.input", lambda _prompt: next(values))
    monkeypatch.setattr(admin_setup, "getpass", lambda _prompt: next(passwords))

    result = await admin_setup.setup_admin("bootstrap_admin")
    assert result == "Administrator account created for bootstrap_admin."

    login = await test_client.post(
        "/api/v1/auth/login",
        json={"email": "bootstrap_admin", "password": "SecureBootstrap123!"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "admin"
