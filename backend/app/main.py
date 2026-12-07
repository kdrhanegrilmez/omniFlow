import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.api.projects import router as projects_router
from app.api.tracking import router as tracking_router
from app.api.analytics import router as analytics_router
from app.api.heatmaps import router as heatmaps_router
from app.api.accounts import accounts_router, auth_router
from app.api.tracking_boundary import TrackingBoundary

# region Server Banner

BANNER = """
═══════════════════════════════════════════════════════════════════════════════

  ██████╗ ███╗   ███╗███╗   ██╗██╗███████╗██╗      ██████╗ ██╗    ██╗
 ██╔═══██╗████╗ ████║████╗  ██║██║██╔════╝██║     ██╔═══██╗██║    ██║
 ██║   ██║██╔████╔██║██╔██╗ ██║██║█████╗  ██║     ██║   ██║██║ █╗ ██║
 ██║   ██║██║╚██╔╝██║██║╚██╗██║██║██╔══╝  ██║     ██║   ██║██║███╗██║
 ╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║██║     ███████╗╚██████╔╝╚███╔███╔╝
  ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝╚═╝     ╚══════╝ ╚═════╝  ╚══╝╚══╝

                       O M N I F L O W   S E R V E R

                     Web Tracking & Heatmap Platform

═══════════════════════════════════════════════════════════════════════════════

    Version      : 0.1.0
    Environment  : Development
    Backend      : FastAPI
    Database     : PostgreSQL
    Local API    : http://localhost:8001
    Health Check : http://localhost:8001/health
    DB Check     : http://localhost:8001/health/db

═══════════════════════════════════════════════════════════════════════════════
"""

# endregion Server Banner


# region Application Lifecycle

@asynccontextmanager
async def lifespan(app: FastAPI):
    sys.stderr.write(BANNER + "\n")
    sys.stderr.flush()

    yield

    sys.stderr.write("[OmniFlow] Server shutting down...\n")
    sys.stderr.flush()

# endregion Application Lifecycle


# region Application Configuration

app = FastAPI(
    title="OmniFlow API",
    description="Web Tracking and Heatmap Platform",
    version="0.1.0",
    lifespan=lifespan,
)

# endregion Application Configuration

#region CORS Configuration
app.add_middleware(TrackingBoundary)

#endregion CORS Configuration


@app.exception_handler(RequestValidationError)
async def validation_error(_request, error):
    return JSONResponse(status_code=422, content={"detail": [
        {"loc": issue["loc"], "msg": issue["msg"], "type": issue["type"]}
        for issue in error.errors()
    ]})


#region API ROUTER

app.include_router(auth_router)
app.include_router(accounts_router)
app.include_router(projects_router)
app.include_router(tracking_router)
app.include_router(analytics_router)
app.include_router(heatmaps_router)

#endregion API ROUTER


# region Root Endpoint

@app.get("/")
def root():
    return {
        "application": "OmniFlow",
        "version": "0.1.0",
        "status": "running",
    }

# endregion Root Endpoint


# region Health Check

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
    }

# endregion Health Check


# region Database Health Check

@app.get("/health/db")
def database_health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))

        return {
            "status": "healthy",
            "database": "connected",
        }

    except SQLAlchemyError:
        raise HTTPException(
            status_code=503,
            detail="Database connection failed",
        )

# endregion Database Health Check
