from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.project import Project
from app.schemas.project import ProjectCreate, ProjectUpdate


# region Create Project

def create_project(
    db: Session,
    data: ProjectCreate
) -> Project:

    project = Project(
        name=data.name,
        website_url=str(data.website_url).rstrip("/")
    )

    try:
        db.add(project)
        db.commit()
        db.refresh(project)

    except SQLAlchemyError:
        db.rollback()
        raise

    return project

# endregion Create Project


# region Get All Projects

def get_projects(db: Session, project_ids=None) -> list[Project]:

    statement = select(Project).order_by(
        Project.created_at.desc()
    )
    if project_ids is not None:
        statement = statement.where(Project.id.in_(project_ids))

    return list(db.scalars(statement).all())

# endregion Get All Projects


# region Get Project By ID

def get_project(
    db: Session,
    project_id: UUID
) -> Project | None:

    return db.get(Project, project_id)

# endregion Get Project By ID


# region Update Project

def update_project(
    db: Session,
    project: Project,
    data: ProjectUpdate
) -> Project:

    update_data = data.model_dump(exclude_unset=True)

    for field, value in update_data.items():
        setattr(project, field, value)

    try:
        db.commit()
        db.refresh(project)

    except SQLAlchemyError:
        db.rollback()
        raise

    return project

# endregion Update Project
