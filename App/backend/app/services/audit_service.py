from typing import Optional
from sqlalchemy.orm import Session

from app.models.user import AdminAuditLog


def log_admin_action(
    db: Session,
    admin_id: str,
    action: str,
    target_type: str,
    target_id: str,
    reason: Optional[str] = None,
    details: Optional[str] = None,
) -> AdminAuditLog:
    """Enregistre une action d'administration ou de modération dans le journal d'audit."""
    entry = AdminAuditLog(
        admin_id=admin_id,
        action=action[:80],
        target_type=target_type[:50],
        target_id=str(target_id)[:36],
        reason=(reason[:1000] if reason else None),
        details=(details[:2000] if details else None),
    )
    db.add(entry)
    return entry
