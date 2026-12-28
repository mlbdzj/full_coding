"""单密码门禁与会话签名。"""

import base64
import binascii
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from pathlib import Path

from fastapi import Response
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")

COOKIE_NAME = "personal_tool_session"
APP_PASSWORD = os.environ.get("APP_PASSWORD", "")
SESSION_SECRET = os.environ.get("SESSION_SECRET", "")
SESSION_TTL_HOURS = max(1, int(os.environ.get("SESSION_TTL_HOURS", "168")))
SESSION_TTL_SECONDS = SESSION_TTL_HOURS * 3600
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "false").lower() in {
    "1",
    "true",
    "yes",
    "on",
}
MAX_FAILURES = max(1, int(os.environ.get("LOGIN_MAX_FAILURES", "5")))
FAILURE_WINDOW_SECONDS = max(
    1, int(os.environ.get("LOGIN_FAILURE_WINDOW_SECONDS", "900"))
)

PUBLIC_PATHS = {
    "/api/auth/login",
    "/api/auth/status",
    "/api/auth/logout",
}

_failures: dict[str, list[float]] = {}
_failures_lock = threading.Lock()


def ensure_configured() -> None:
    missing = [
        name
        for name, value in (
            ("APP_PASSWORD", APP_PASSWORD),
            ("SESSION_SECRET", SESSION_SECRET),
        )
        if not value
    ]
    if missing:
        raise RuntimeError(
            "缺少登录配置："
            + "、".join(missing)
            + "。请在 backend/.env 中填写后重启后端"
        )
    if len(SESSION_SECRET) < 32:
        raise RuntimeError("SESSION_SECRET 至少需要 32 个字符")


def is_public_path(path: str) -> bool:
    return path in PUBLIC_PATHS


def password_matches(password: str) -> bool:
    provided = hashlib.sha256(password.encode("utf-8")).digest()
    expected = hashlib.sha256(APP_PASSWORD.encode("utf-8")).digest()
    return hmac.compare_digest(provided, expected)


def _base64_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _base64_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def _signing_key() -> bytes:
    # 修改 APP_PASSWORD 后，旧会话签名也会随之失效。
    material = b"personal-tool-session:" + APP_PASSWORD.encode("utf-8")
    return hmac.new(
        SESSION_SECRET.encode("utf-8"), material, hashlib.sha256
    ).digest()


def create_session_token(now: float | None = None) -> str:
    current = int(time.time() if now is None else now)
    payload = {
        "iat": current,
        "exp": current + SESSION_TTL_SECONDS,
        "nonce": secrets.token_urlsafe(12),
    }
    encoded = _base64_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signature = _base64_encode(
        hmac.new(_signing_key(), encoded.encode("ascii"), hashlib.sha256).digest()
    )
    return f"{encoded}.{signature}"


def verify_session_token(token: str | None) -> bool:
    if not token or token.count(".") != 1:
        return False
    encoded, signature = token.split(".", 1)
    expected = _base64_encode(
        hmac.new(_signing_key(), encoded.encode("ascii"), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(signature, expected):
        return False
    try:
        payload = json.loads(_base64_decode(encoded))
        expires_at = payload["exp"]
        return isinstance(expires_at, int) and expires_at > int(time.time())
    except (binascii.Error, json.JSONDecodeError, KeyError, TypeError, ValueError):
        return False


def set_session_cookie(response: Response) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=create_session_token(),
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        key=COOKIE_NAME,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        path="/",
    )


def retry_after_seconds(client_id: str, now: float | None = None) -> int:
    current = time.time() if now is None else now
    with _failures_lock:
        attempts = [
            timestamp
            for timestamp in _failures.get(client_id, [])
            if current - timestamp < FAILURE_WINDOW_SECONDS
        ]
        if attempts:
            _failures[client_id] = attempts
        else:
            _failures.pop(client_id, None)
        if len(attempts) < MAX_FAILURES:
            return 0
        return max(
            1,
            int(FAILURE_WINDOW_SECONDS - (current - attempts[0])) + 1,
        )


def record_failure(client_id: str, now: float | None = None) -> None:
    current = time.time() if now is None else now
    with _failures_lock:
        attempts = [
            timestamp
            for timestamp in _failures.get(client_id, [])
            if current - timestamp < FAILURE_WINDOW_SECONDS
        ]
        attempts.append(current)
        _failures[client_id] = attempts


def clear_failures(client_id: str) -> None:
    with _failures_lock:
        _failures.pop(client_id, None)
