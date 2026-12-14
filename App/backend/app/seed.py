from sqlalchemy.orm import Session

from app.models.user import User, UserRole
from app.services.auth_service import get_password_hash


def ensure_default_admin(db: Session):
    """Crée uniquement le Super Administrateur par défaut si absent (aucune donnée fictive)."""
    if db.query(User).filter(User.email == "admin@cdar.ci").first():
        return
    admin = User(
        email="admin@cdar.ci",
        hashed_password=get_password_hash("Password123!"),
        role=UserRole.SUPER_ADMIN,
        display_name="Directeur CDAR",
        country="CI"
    )
    db.add(admin)
    db.commit()


if __name__ == "__main__":
    from app.database import SessionLocal, Base, engine
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        ensure_default_admin(session)
    finally:
        session.close()
