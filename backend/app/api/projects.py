from uuid import UUID
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.api.admin_access import WorkspaceUser, project_scope, require_admin, require_dashboard_origin, require_project_access
from app.schemas.project import (
    ProjectCreate,
    ProjectUpdate,
    ProjectResponse,
    ProjectStatus,
)
from app.services import project_service


router = APIRouter(
    prefix="/api/projects",
    tags=["Projects"]
)


# region Create Project

@router.post(
    "",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin), Depends(require_dashboard_origin)],
)
def create_project(
    data: ProjectCreate,
    db: Session = Depends(get_db)
):
    return project_service.create_project(db, data)

# endregion Create Project


# region List Projects

@router.get(
    "",
    response_model=list[ProjectResponse]
)
def list_projects(
    account: WorkspaceUser,
    db: Session = Depends(get_db)
):
    return project_service.get_projects(db, None if account.role == "admin" else project_scope(account))

# endregion List Projects


# region Get Project By ID

@router.get(
    "/{project_id}",
    response_model=ProjectResponse
)
def get_project(
    project_id: Annotated[UUID, Depends(require_project_access)],
    db: Session = Depends(get_db)
):
    project = project_service.get_project(
        db,
        project_id
    )

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found"
        )

    return project

# endregion Get Project By ID


# region Update Project

@router.patch(
    "/{project_id}",
    response_model=ProjectResponse,
    dependencies=[Depends(require_dashboard_origin)],
)
def update_project(
    project_id: Annotated[UUID, Depends(require_project_access)],
    data: ProjectUpdate,
    db: Session = Depends(get_db)
):
    project = project_service.get_project(
        db,
        project_id
    )

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proje bulunamadı."
        )

    return project_service.update_project(
        db,
        project,
        data
    )

# endregion Update Project



# region Project Connection Status

@router.get(
    "/{project_id}/status",
    response_model=ProjectStatus,
)
def project_status(
    project_id: Annotated[UUID, Depends(require_project_access)],
    db: Session = Depends(get_db)
):
    if project_service.get_project(db, project_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proje bulunamadı."
        )

    return project_service.connection_status(db, project_id)

# endregion Project Connection Status
