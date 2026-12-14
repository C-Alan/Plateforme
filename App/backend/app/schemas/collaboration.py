from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime
from app.models.collaboration import CollaborationStatus


class CollaborationCreate(BaseModel):
    recipient_artist_id: str
    reference_post_id: Optional[str] = None
    collab_type: str = "Featuring / Duo"
    title: str
    message: str
    proposed_split: Optional[str] = None


class CollaborationRespond(BaseModel):
    status: CollaborationStatus
    response_note: Optional[str] = None


class CollaborationMessageCreate(BaseModel):
    content: str


class CollaborationMessageResponse(BaseModel):
    id: str
    collaboration_id: str
    sender_id: str
    sender_name: str
    sender_avatar: Optional[str] = None
    content: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CollaborationResponse(BaseModel):
    id: str
    reference: str
    sender_artist_id: str
    sender_name: str
    sender_category: Optional[str] = None
    sender_avatar: Optional[str] = None
    recipient_artist_id: str
    recipient_name: str
    recipient_category: Optional[str] = None
    recipient_avatar: Optional[str] = None
    reference_post_id: Optional[str] = None
    reference_post_title: Optional[str] = None
    collab_type: str
    title: str
    message: str
    proposed_split: Optional[str] = None
    status: CollaborationStatus
    response_note: Optional[str] = None
    responded_at: Optional[datetime] = None
    created_at: datetime
    messages: List[CollaborationMessageResponse] = []

    model_config = ConfigDict(from_attributes=True)
