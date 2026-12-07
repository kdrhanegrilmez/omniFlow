import hashlib
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from secrets import compare_digest, token_bytes, token_urlsafe

from sqlalchemy import delete

from app.models.account import AccountSession


COOKIE = "omniflow_session"
SESSION_AGE = timedelta(hours=24)
SETUP_FILE = Path(__file__).resolve().parents[2] / ".omniflow-setup"
SCRYPT = {"n": 2**15, "r": 8, "p": 1, "maxmem": 64 * 1024**2}
EMPTY_HASH = "0" * 32 + ":" + "0" * 128


def utc_now():
    return datetime.now(timezone.utc)


def password_hash(password):
    salt = token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **SCRYPT)
    return f"{salt.hex()}:{digest.hex()}"


def verify_password(password, stored):
    salt, digest = (stored or EMPTY_HASH).split(":")
    actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), **SCRYPT)
    return compare_digest(actual, bytes.fromhex(digest))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def setup_code():
    configured = os.getenv("OMNIFLOW_SETUP_TOKEN")
    if configured:
        return configured
    try:
        return SETUP_FILE.read_text(encoding="ascii").strip()
    except FileNotFoundError:
        return None


def issue_session(db, account_id, response):
    now = utc_now()
    db.execute(delete(AccountSession).where(AccountSession.expires_at <= now))
    token = token_urlsafe(32)
    db.add(AccountSession(token_hash=token_hash(token), account_id=account_id, expires_at=now + SESSION_AGE))
    response.set_cookie(
        COOKIE, token, max_age=int(SESSION_AGE.total_seconds()), httponly=True, samesite="strict", path="/api",
        secure=os.getenv("OMNIFLOW_SECURE_COOKIES") == "1",
    )
