import base64
import hashlib
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from app.config.settings import get_settings

ENCRYPTED_TOKEN_KEY = "github_token_encrypted"
GITHUB_LOGIN_KEY = "github_connected_login"


def _get_fernet() -> Fernet:
    secret = get_settings().secret_key.encode("utf-8")
    digest = hashlib.sha256(secret).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str) -> str:
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str | None:
    if not ciphertext:
        return None
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        return None


def get_user_github_token(user: Any) -> str | None:
    prefs = getattr(user, "preferences_json", None) or {}
    enc = prefs.get(ENCRYPTED_TOKEN_KEY)
    if not isinstance(enc, str) or not enc:
        return None
    return decrypt_secret(enc)


def sanitize_user_preferences(prefs: dict[str, Any] | None) -> dict[str, Any]:
    """Strip sensitive encrypted tokens before returning preferences to API clients."""
    clean = dict(prefs or {})
    has_token = bool(clean.pop(ENCRYPTED_TOKEN_KEY, None))
    clean["has_github_token"] = has_token
    return clean
