from collections import OrderedDict
import re
from time import monotonic

from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import exists, or_, select
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool
from starlette.requests import ClientDisconnect, Request
from starlette.responses import JSONResponse

from app.database import SessionLocal
from app.models.project import Project
from app.services.origins import origin_candidates


ORIGIN_PATTERN = r"https?://[^\s/@?#\\]{1,2040}"


def registered_origin(origin):
    with SessionLocal() as db:
        candidates = sorted(origin_candidates(origin))
        return db.scalar(select(exists().where(
            or_(Project.website_url.in_(candidates), Project.allowed_origins.overlap(candidates)),
            Project.is_active.is_(True),
        )))


class TrackingBoundary:
    """Apply browser and payload limits to ingestion routes only."""

    limits = {"/api/track/events": 16 * 1024, "/api/track/batch": 128 * 1024}
    burst = 120
    tokens_per_second = 10

    def __init__(self, app):
        self.app = app
        self.buckets = OrderedDict()
        self.cors = CORSMiddleware(
            self.collect, allow_origin_regex=ORIGIN_PATTERN, allow_methods=["POST"], allow_headers=["Content-Type"],
        )

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"] in self.limits:
            if scope["method"] == "OPTIONS":
                request = Request(scope)
                origin = request.headers.get("origin", "")
                if request.headers.get("access-control-request-method"):
                    if not re.fullmatch(ORIGIN_PATTERN, origin):
                        return await self.reject(scope, receive, send, 403, "Tracking origin is invalid")
                    if not self.take_token("preflight"):
                        return await self.reject(scope, receive, send, 429, "Tracking rate limit exceeded")
                    try:
                        if not await run_in_threadpool(registered_origin, origin):
                            return await self.reject(scope, receive, send, 403, "Tracking origin has no active project")
                    except SQLAlchemyError:
                        return await self.reject(scope, receive, send, 503, "Tracking is temporarily unavailable")
            await self.cors(scope, receive, send)
        else:
            await self.app(scope, receive, send)

    def take_token(self, origin):
        now = monotonic()
        tokens, previous = self.buckets.get(origin, (self.burst, now))
        tokens = min(self.burst, tokens + (now - previous) * self.tokens_per_second)
        if tokens < 1:
            return False
        self.buckets[origin] = (tokens - 1, now)
        self.buckets.move_to_end(origin)
        if len(self.buckets) > 4096:
            self.buckets.popitem(last=False)
        return True

    async def reject(self, scope, receive, send, status, detail):
        response = JSONResponse({"detail": detail}, status_code=status)
        await response(scope, receive, send)

    async def collect(self, scope, receive, send):
        if scope["method"] != "POST":
            await self.app(scope, receive, send)
            return

        request = Request(scope, receive)
        origin = request.headers.get("origin", "")
        if not re.fullmatch(ORIGIN_PATTERN, origin):
            return await self.reject(scope, receive, send, 403, "Tracking origin is invalid")
        if not self.take_token(origin):
            response = JSONResponse(
                {"detail": "Tracking rate limit exceeded"}, status_code=429, headers={"Retry-After": "1"},
            )
            await response(scope, receive, send)
            return
        content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        if scope["path"] == "/api/track/batch" and content_type != "application/json":
            response = JSONResponse({"detail": "Expected application/json"}, status_code=415)
            await response(scope, receive, send)
            return
        limit = self.limits[scope["path"]]
        body = bytearray()
        try:
            async for chunk in request.stream():
                if len(body) + len(chunk) > limit:
                    response = JSONResponse({"detail": "Tracking body exceeds size limit"}, status_code=413)
                    await response(scope, receive, send)
                    return
                body.extend(chunk)
        except ClientDisconnect:
            return

        pending = True

        async def replay():
            nonlocal pending
            if pending:
                pending = False
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(scope, replay, send)
