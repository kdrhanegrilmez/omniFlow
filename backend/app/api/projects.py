from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.project import (
    ProjectCreate,
    ProjectUpdate,
    ProjectResponse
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
    status_code=status.HTTP_201_CREATED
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
    db: Session = Depends(get_db)
):
    return project_service.get_projects(db)

# endregion List Projects


# region Get Project By ID

@router.get(
    "/{project_id}",
    response_model=ProjectResponse
)
def get_project(
    project_id: UUID,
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
    response_model=ProjectResponse
)
def update_project(
    project_id: UUID,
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
            detail="Project not found"
        )

    return project_service.update_project(
        db,
        project,
        data
    )

# endregion Update Project