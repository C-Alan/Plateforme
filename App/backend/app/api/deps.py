from datetime import datetime
from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.auth_service import decode_access_token
from app.models.user import User, UserSession, UserRole, KYCStatus

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def get_current_user_optional(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> Optional[User]:
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    user_id = payload.get("sub")
    sid = payload.get("sid")
    if not user_id or not sid:
        return None

    now = datetime.utcnow()
    session = db.query(UserSession).filter(
        UserSession.id == sid,
        UserSession.user_id == user_id,
        UserSession.is_active == True,
        UserSession.expires_at > now
    ).first()
    if not session:
        return None

    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if not user:
        return None

    if not session.last_seen_at or (now - session.last_seen_at).total_seconds() > 60:
        session.last_seen_at = now
        db.commit()

    user._current_session_id = session.id
    return user


def get_current_user(
    current_user: Optional[User] = Depends(get_current_user_optional)
) -> User:
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session non authentifiée ou expirée",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return current_user


def require_artist(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role not in [UserRole.ARTIST, UserRole.SUPER_ADMIN]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Réservé aux comptes créateurs de contenu vérifiés"
        )
    if current_user.role == UserRole.ARTIST and current_user.kyc_status != KYCStatus.VERIFIED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Compte créateur de contenu en attente de validation KYC par l'administrateur"
        )
    return current_user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role not in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé aux administrateurs et modérateurs"
        )
    return current_user


def require_super_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.SUPER_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Action critique réservée au Super Administrateur"
        )
    return current_user

