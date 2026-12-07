from collections import deque
from secrets import compare_digest
from threading import Lock
from time import monotonic
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError

from app.api.admin_access import DB, require_admin, require_dashboard_origin, signed_in
from app.models.account import Account, AccountSession, ProjectMembership
from app.models.project import Project
from app.schemas.account import AccountResponse, ChangePassword, CreateAccount, Login, Setup, UpdateAccount
from app.services.account_service import COOKIE, issue_session, password_hash, setup_code, token_hash, verify_password


auth_router = APIRouter(prefix="/api/auth", tags=["Authentication"])
accounts_router = APIRouter(prefix="/api/accounts", tags=["Accounts"], dependencies=[Depends(require_admin)])
origin_required = [Depends(require_dashboard_origin)]
attempts = deque()
attempt_lock = Lock()


def limit_auth_attempts():
    now = monotonic()
    with attempt_lock:
        while attempts and attempts[0] <= now - 60:
            attempts.popleft()
        if len(attempts) >= 24:
            raise HTTPException(429, "Çok fazla deneme. Bir dakika sonra tekrar deneyin.", headers={"Retry-After": "60"})
        attempts.append(now)


@auth_router.get("/setup")
def setup_status(db: DB):
    required = db.scalar(select(Account.id).where(Account.role == "admin").limit(1)) is None
    return {"required": required, "code_configured": required and bool(setup_code())}


@auth_router.post("/setup", dependencies=origin_required, response_model=AccountResponse, status_code=201)
def create_admin(data: Setup, response: Response, db: DB):
    limit_auth_attempts()
    expected = setup_code()
    if not expected or not compare_digest(expected.encode(), data.code.strip().encode()):
        raise HTTPException(403, "Kurulum kodu geçersiz.")
    db.execute(select(func.pg_advisory_xact_lock(384271)))
    if db.scalar(select(Account.id).where(Account.role == "admin").limit(1)) is not None:
        raise HTTPException(409, "Yönetici hesabı zaten oluşturulmuş.")
    account = Account(username="admin", password_hash=password_hash(data.password), role="admin")
    db.add(account)
    db.flush()
    issue_session(db, account.id, response)
    db.commit()
    return account


@auth_router.post("/login", dependencies=origin_required, response_model=AccountResponse)
def login(data: Login, response: Response, db: DB):
    limit_auth_attempts()
    account = db.scalar(select(Account).where(Account.username == data.username).with_for_update())
    valid = verify_password(data.password, account.password_hash if account else None)
    if not (valid and account and account.is_active):
        raise HTTPException(401, "Kullanıcı adı veya parola hatalı.")
    issue_session(db, account.id, response)
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return account


@auth_router.post("/logout", dependencies=origin_required)
def logout(response: Response, db: DB, token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if token:
        db.execute(delete(AccountSession).where(AccountSession.token_hash == token_hash(token)))
        db.commit()
    response.delete_cookie(COOKIE, path="/api", httponly=True, samesite="strict")
    return {"signed_out": True}


@auth_router.get("/me", response_model=AccountResponse)
def me(response: Response, account: Annotated[Account, Depends(signed_in)]):
    response.headers["Cache-Control"] = "no-store"
    return account


@auth_router.post("/password", dependencies=origin_required, response_model=AccountResponse)
def change_password(
    data: ChangePassword, response: Response, db: DB, current: Annotated[Account, Depends(signed_in)],
):
    limit_auth_attempts()
    account = db.get(Account, current.id, populate_existing=True, with_for_update=True)
    if not account.is_active or not verify_password(data.current_password, account.password_hash):
        raise HTTPException(403, "Mevcut parola hatalı.")
    if data.current_password == data.password:
        raise HTTPException(422, "Yeni parola mevcut paroladan farklı olmalıdır.")
    account.password_hash = password_hash(data.password)
    account.must_change_password = False
    db.execute(delete(AccountSession).where(AccountSession.account_id == account.id))
    issue_session(db, account.id, response)
    db.commit()
    return account


def set_projects(db, account_id, project_ids):
    projects = set(project_ids)
    if projects != set(db.scalars(select(Project.id).where(Project.id.in_(projects)))):
        raise HTTPException(422, "Seçilen projelerden biri bulunamadı.")
    db.execute(delete(ProjectMembership).where(ProjectMembership.account_id == account_id))
    db.add_all(ProjectMembership(account_id=account_id, project_id=project_id) for project_id in projects)


def serialize(account, project_ids):
    return {**AccountResponse.model_validate(account).model_dump(), "project_ids": project_ids}


@accounts_router.get("")
def list_accounts(db: DB):
    assigned = {}
    for account_id, project_id in db.execute(select(ProjectMembership.account_id, ProjectMembership.project_id)):
        assigned.setdefault(account_id, []).append(project_id)
    return [
        serialize(account, assigned.get(account.id, []))
        for account in db.scalars(select(Account).order_by(Account.role, Account.username))
    ]


@accounts_router.post("", dependencies=origin_required, status_code=201)
def create_account(data: CreateAccount, db: DB):
    account = Account(
        username=data.username, password_hash=password_hash(data.password),
        role="owner", must_change_password=True,
    )
    db.add(account)
    try:
        db.flush()
        set_projects(db, account.id, data.project_ids)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Kullanıcı adı zaten kullanılıyor.") from error
    return serialize(account, list(dict.fromkeys(data.project_ids)))


@accounts_router.patch("/{account_id}", dependencies=origin_required)
def update_account(account_id: UUID, data: UpdateAccount, db: DB):
    account = db.get(Account, account_id, with_for_update=True)
    if account is None:
        raise HTTPException(404, "Kullanıcı bulunamadı.")
    if account.role == "admin":
        raise HTTPException(403, "Yönetici parolasını kendi hesap ekranından güncelleyebilir.")
    if data.project_ids is not None:
        set_projects(db, account.id, data.project_ids)
    if data.is_active is not None:
        account.is_active = data.is_active
    if data.password is not None:
        account.password_hash = password_hash(data.password)
        account.must_change_password = True
    if data.password is not None or not account.is_active:
        db.execute(delete(AccountSession).where(AccountSession.account_id == account.id))
    db.commit()
    ids = list(db.scalars(select(ProjectMembership.project_id).where(ProjectMembership.account_id == account.id)))
    return serialize(account, ids)
