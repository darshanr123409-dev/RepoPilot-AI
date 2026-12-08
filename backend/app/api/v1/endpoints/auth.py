from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.database.session import get_db
from app.models.models import (
    AuditLog,
    Conversation,
    GeneratedDocumentation,
    Repository,
    RepositoryAnalysis,
    User,
)
from app.scanner.github_client import SafeGitHubClient
from app.schemas.schemas import (
    AuthResponse,
    GithubTokenRequest,
    UserDeleteRequest,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
    UserUpdateRequest,
)
from app.security.auth import create_access_token, get_current_user, hash_password, verify_password
from app.security.token_vault import ENCRYPTED_TOKEN_KEY, GITHUB_LOGIN_KEY, encrypt_secret
from app.services.audit import record_audit_log

router = APIRouter(prefix="/auth", tags=["authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: UserRegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    existing = (
        await db.execute(
            select(User).where(
                or_(User.email == payload.email.lower(), User.username == payload.username.lower())
            )
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email or username already exists.",
        )

    user = User(
        email=payload.email.lower(),
        username=payload.username.lower(),
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    await record_audit_log(
        db,
        user_id=user.id,
        action="auth.register",
        resource_type="user",
        resource_id=user.id,
        request=request,
    )

    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: UserLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    identifier = payload.email.strip().lower()
    identity_column = User.email if "@" in identifier else User.username
    user = (await db.execute(select(User).where(identity_column == identifier))).scalar_one_or_none()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email, username, or password.",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    await record_audit_log(
        db,
        user_id=user.id,
        action="auth.login",
        resource_type="user",
        resource_id=user.id,
        request=request,
    )
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/logout")
async def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await record_audit_log(
        db,
        user_id=current_user.id,
        action="auth.logout",
        resource_type="user",
        resource_id=current_user.id,
        request=request,
    )
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.get("/profile")
async def get_full_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    repos_count = (
        await db.execute(select(func.count()).select_from(Repository).where(Repository.user_id == current_user.id))
    ).scalar_one()
    analyses_count = (
        await db.execute(
            select(func.count()).select_from(RepositoryAnalysis).where(RepositoryAnalysis.user_id == current_user.id)
        )
    ).scalar_one()
    conversations_count = (
        await db.execute(select(func.count()).select_from(Conversation).where(Conversation.user_id == current_user.id))
    ).scalar_one()
    docs_count = (
        await db.execute(
            select(func.count())
            .select_from(GeneratedDocumentation)
            .where(GeneratedDocumentation.user_id == current_user.id)
        )
    ).scalar_one()
    logs = (
        await db.execute(
            select(AuditLog)
            .where(AuditLog.user_id == current_user.id)
            .order_by(AuditLog.created_at.desc())
            .limit(12)
        )
    ).scalars().all()

    return {
        "user": UserResponse.model_validate(current_user),
        "stats": {
            "repositories_count": repos_count,
            "analyses_count": analyses_count,
            "conversations_count": conversations_count,
            "docs_count": docs_count,
        },
        "recent_activity": [
            {
                "id": log.id,
                "action": log.action,
                "resource_type": log.resource_type,
                "resource_id": log.resource_id,
                "created_at": log.created_at.isoformat(),
            }
            for log in logs
        ],
    }


@router.patch("/me", response_model=UserResponse)
async def update_me(
    payload: UserUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()

    if payload.username is not None:
        new_username = payload.username.strip().lower()
        if new_username != current_user.username:
            dup = (
                await db.execute(select(User).where(User.username == new_username, User.id != current_user.id))
            ).scalar_one_or_none()
            if dup:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username is already taken.")
            current_user.username = new_username

    merged = dict(current_user.preferences_json or {})
    if payload.preferences_json is not None:
        merged.update(payload.preferences_json)
    if payload.delete_preference_keys:
        for k in payload.delete_preference_keys:
            merged.pop(k, None)
    current_user.preferences_json = merged

    if payload.new_password:
        if not payload.current_password or not verify_password(
            payload.current_password, current_user.hashed_password
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect."
            )
        current_user.hashed_password = hash_password(payload.new_password)

    await db.commit()
    await db.refresh(current_user)
    await record_audit_log(
        db,
        user_id=current_user.id,
        action="auth.profile_update",
        resource_type="user",
        resource_id=current_user.id,
        request=request,
    )
    return UserResponse.model_validate(current_user)


@router.delete("/me", status_code=status.HTTP_200_OK)
async def delete_me(
    payload: UserDeleteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not verify_password(payload.password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Incorrect password confirmation.")
    user_id = current_user.id
    await db.delete(current_user)
    await db.commit()
    return {"deleted": True, "user_id": user_id}


@router.post("/github-token", response_model=UserResponse)
async def connect_github_token(
    payload: GithubTokenRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    gh_user = await SafeGitHubClient(github_token=payload.token).verify_token()
    prefs = dict(current_user.preferences_json or {})
    prefs[ENCRYPTED_TOKEN_KEY] = encrypt_secret(payload.token.strip())
    prefs[GITHUB_LOGIN_KEY] = gh_user.get("login", "")
    current_user.preferences_json = prefs
    await db.commit()
    await db.refresh(current_user)
    await record_audit_log(
        db,
        user_id=current_user.id,
        action="auth.github_token_connected",
        resource_type="user",
        resource_id=current_user.id,
        request=request,
        metadata={"github_login": gh_user.get("login", "")},
    )
    return UserResponse.model_validate(current_user)


@router.delete("/github-token", response_model=UserResponse)
async def disconnect_github_token(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    prefs = dict(current_user.preferences_json or {})
    prefs.pop(ENCRYPTED_TOKEN_KEY, None)
    prefs.pop(GITHUB_LOGIN_KEY, None)
    current_user.preferences_json = prefs
    await db.commit()
    await db.refresh(current_user)
    await record_audit_log(
        db,
        user_id=current_user.id,
        action="auth.github_token_disconnected",
        resource_type="user",
        resource_id=current_user.id,
        request=request,
    )
    return UserResponse.model_validate(current_user)


@router.get("/github/oauth-url")
async def get_github_oauth_url(current_user: User = Depends(get_current_user)) -> dict[str, Any]:
    settings = get_settings()
    if not settings.has_github_oauth:
        return {"configured": False, "url": None}
    params = urlencode(
        {
            "client_id": settings.github_oauth_client_id,
            "redirect_uri": settings.github_oauth_redirect_uri,
            "scope": "repo read:user",
            "state": current_user.id,
        }
    )
    return {"configured": True, "url": f"https://github.com/login/oauth/authorize?{params}"}


@router.post("/github/oauth-exchange", response_model=UserResponse)
async def exchange_github_oauth_code(
    code: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    settings = get_settings()
    if not settings.has_github_oauth:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="GitHub OAuth is not configured on the server; connect a personal access token instead.",
        )
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": settings.github_oauth_client_id,
                "client_secret": settings.github_oauth_client_secret,
                "code": code,
                "redirect_uri": settings.github_oauth_redirect_uri,
            },
        )
    if resp.status_code != 200 or not resp.json().get("access_token"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="GitHub OAuth code exchange failed.")
    token = resp.json()["access_token"]
    gh_user = await SafeGitHubClient(github_token=token).verify_token()
    prefs = dict(current_user.preferences_json or {})
    prefs[ENCRYPTED_TOKEN_KEY] = encrypt_secret(token)
    prefs[GITHUB_LOGIN_KEY] = gh_user.get("login", "")
    current_user.preferences_json = prefs
    await db.commit()
    await db.refresh(current_user)
    return UserResponse.model_validate(current_user)
