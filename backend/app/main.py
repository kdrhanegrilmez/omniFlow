import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.api.projects import router as projects_router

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

#region API ROUTER

app.include_router(projects_router)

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