import os
from typing import Annotated
from uuid import UUID

from fastapi import Cookie, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.account import Account, AccountSession, ProjectMembership
from app.services.account_service import COOKIE, token_hash, utc_now

DB = Annotated[Session, Depends(get_db)]


def signed_in(db: DB, token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if token and len(token) == 43:
        account = db.scalar(
            select(Account)
            .join(AccountSession, AccountSession.account_id == Account.id)
            .where(
                AccountSession.token_hash == token_hash(token),
                AccountSession.expires_at > utc_now(),
                Account.is_active.is_(True),
            )
        )
        if account:
            return account
    raise HTTPException(401, "Oturum açmanız gerekiyor.")


def workspace_user(account: Annotated[Account, Depends(signed_in)]):
    if account.must_change_password:
        raise HTTPException(403, "Devam etmek için geçici parolanızı değiştirin.")
    return account


WorkspaceUser = Annotated[Account, Depends(workspace_user)]


def require_admin(account: WorkspaceUser):
    if account.role != "admin":
        raise HTTPException(403, "Yönetici yetkisi gerekiyor.")
    return account


def project_scope(account):
    return select(ProjectMembership.project_id).where(ProjectMembership.account_id == account.id)


def require_project_access(project_id: UUID, account: WorkspaceUser, db: DB):
    if account.role != "admin" and db.get(ProjectMembership, (account.id, project_id)) is None:
        raise HTTPException(404, "Proje bulunamadı.")
    return project_id


def require_dashboard_origin(request: Request):
    expected = os.getenv("OMNIFLOW_DASHBOARD_ORIGIN") or f"{request.url.scheme}://{request.headers.get('host', '')}"
    if request.headers.get("origin") != expected:
        raise HTTPException(403, "İstek panelin adresinden gelmelidir.")
