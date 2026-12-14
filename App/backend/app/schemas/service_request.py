from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime
from app.models.service_request import ServiceRequestStatus


class ServiceRequestCreate(BaseModel):
    artist_id: str
    service_type: str
    title: str
    description: str
    proposed_budget_cfa: Optional[float] = 0.0
    event_date: Optional[str] = None
    event_location: Optional[str] = None
    terms_conditions: Optional[str] = None


class ServiceRequestRespond(BaseModel):
    status: ServiceRequestStatus
    artist_response_note: Optional[str] = None
    proposed_budget_cfa: Optional[float] = None
    terms_conditions: Optional[str] = None


class ServiceRequestMessageCreate(BaseModel):
    content: str
    proposed_budget_cfa: Optional[float] = None


class ServiceRequestAdminRegulate(BaseModel):
    action: str  # approve_compliance | warn | block | force_release | force_refund
    admin_note: Optional[str] = None


class ServiceDisputeCreate(BaseModel):
    reason: str


class ServiceEscrowPayRequest(BaseModel):
    payment_method: str = "orange_money"


class ServiceDeliverRequest(BaseModel):
    delivery_note: Optional[str] = None
    delivery_media_url: Optional[str] = None


class ServiceRequestMessageResponse(BaseModel):
    id: str
    service_request_id: str
    sender_id: str
    sender_name: str
    sender_role: str
    sender_avatar: Optional[str] = None
    content: str
    proposed_budget_cfa: Optional[float] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ServiceRequestResponse(BaseModel):
    id: str
    reference: str
    fan_id: str
    fan_name: str
    fan_avatar: Optional[str] = None
    fan_country: Optional[str] = None
    artist_id: str
    artist_name: str
    artist_category: Optional[str] = None
    artist_avatar: Optional[str] = None
    artist_verified: bool = False
    service_type: str
    title: str
    description: str
    proposed_budget_cfa: Optional[float] = 0.0
    event_date: Optional[str] = None
    event_location: Optional[str] = None
    terms_conditions: Optional[str] = None
    status: ServiceRequestStatus
    artist_response_note: Optional[str] = None
    admin_note: Optional[str] = None
    admin_reviewed: bool = False
    payment_status: Optional[str] = "unpaid"
    payment_method: Optional[str] = None
    escrow_amount_cfa: Optional[float] = 0.0
    delivery_note: Optional[str] = None
    delivery_media_url: Optional[str] = None
    dispute_reason: Optional[str] = None
    disputed_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    responded_at: Optional[datetime] = None
    created_at: datetime
    messages: List[ServiceRequestMessageResponse] = []

    model_config = ConfigDict(from_attributes=True)
