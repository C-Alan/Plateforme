from pydantic import BaseModel, ConfigDict, computed_field, field_validator
from typing import Optional, List
import json
from datetime import datetime
from app.models.user import UserRole, KYCStatus


class UserRegisterFan(BaseModel):
    phone_number: Optional[str] = None
    email: Optional[str] = None
    password: str
    display_name: str
    country: str = "CI"


class UserRegisterArtist(BaseModel):
    phone_number: Optional[str] = None
    email: Optional[str] = None
    password: str
    stage_name: str
    display_name: Optional[str] = None
    category: str
    bio: Optional[str] = None
    country: str = "CI"
    payout_momo_number: str
    payout_operator: str  # orange, mtn, wave
    avatar_url: Optional[str] = None  # Photo de profil du créateur de contenu
    kyc_id_type: Optional[str] = "cni"  # CNI, Passeport, Permis, etc.
    kyc_id_document_recto_url: Optional[str] = None  # Photo Recto de la pièce légale
    kyc_id_document_verso_url: Optional[str] = None  # Photo Verso de la pièce légale
    kyc_id_document_url: Optional[str] = None


class UserLogin(BaseModel):
    login: str  # email ou numéro de téléphone
    password: str
    replace_oldest: bool = False


class FanBecomeArtistRequest(BaseModel):
    stage_name: str
    display_name: Optional[str] = None
    category: str
    bio: Optional[str] = None
    country: Optional[str] = None
    payout_momo_number: str
    payout_operator: str = "orange_money"
    avatar_url: Optional[str] = None
    kyc_id_type: Optional[str] = "cni"
    kyc_id_document_recto_url: Optional[str] = None
    kyc_id_document_verso_url: Optional[str] = None
    kyc_id_document_url: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    role: UserRole
    display_or_stage_name: Optional[str] = None
    session_id: Optional[str] = None
    active_sessions_count: Optional[int] = 1


class UserProfileUpdate(BaseModel):
    display_name: Optional[str] = None
    email: Optional[str] = None
    phone_number: Optional[str] = None
    country: Optional[str] = None
    avatar_url: Optional[str] = None
    # Spécifique Créateur de Contenu
    stage_name: Optional[str] = None
    bio: Optional[str] = None
    category: Optional[str] = None
    banner_url: Optional[str] = None
    payout_momo_number: Optional[str] = None
    payout_operator: Optional[str] = None
    # Mise à jour KYC / Pièce légale
    kyc_id_type: Optional[str] = None
    kyc_id_document_recto_url: Optional[str] = None
    kyc_id_document_verso_url: Optional[str] = None
    kyc_id_document_url: Optional[str] = None
    resubmit_kyc: Optional[bool] = False
    has_completed_onboarding: Optional[bool] = None
    preferred_styles: Optional[List[str]] = None
    followed_artist_ids: Optional[List[str]] = None
    # Mot de passe éventuel
    current_password: Optional[str] = None
    new_password: Optional[str] = None


class UserProfileResponse(BaseModel):
    id: str
    email: Optional[str] = None
    phone_number: Optional[str] = None
    role: UserRole
    country: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    stage_name: Optional[str] = None
    bio: Optional[str] = None
    category: Optional[str] = None
    banner_url: Optional[str] = None
    kyc_status: KYCStatus
    kyc_rejection_reason: Optional[str] = None
    suspension_reason: Optional[str] = None
    is_active: bool = True
    kyc_id_type: Optional[str] = None
    kyc_id_document_recto_url: Optional[str] = None
    kyc_id_document_verso_url: Optional[str] = None
    kyc_id_document_url: Optional[str] = None
    payout_momo_number: Optional[str] = None
    payout_operator: Optional[str] = None
    has_completed_onboarding: Optional[bool] = False
    preferred_styles: List[str] = []
    followed_artist_ids: List[str] = []
    created_at: datetime

    @field_validator("preferred_styles", "followed_artist_ids", mode="before")
    @classmethod
    def parse_json_str_list(cls, v):
        if v is None:
            return []
        if isinstance(v, list):
            return [str(item) for item in v if item]
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return []
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    return [str(item) for item in parsed if item]
            except Exception:
                return [s.strip() for s in raw.split(",") if s.strip()]
        return []

    @computed_field
    @property
    def is_verified(self) -> bool:
        return self.role == UserRole.ARTIST and self.kyc_status == KYCStatus.VERIFIED

    model_config = ConfigDict(from_attributes=True)


class ArtistPublicResponse(BaseModel):
    id: str
    stage_name: str
    category: Optional[str] = None
    bio: Optional[str] = None
    country: Optional[str] = "CI"
    avatar_url: Optional[str] = None
    kyc_status: KYCStatus
    post_count: int = 0
    followers_count: int = 0
    min_tier_price_cfa: Optional[float] = None
    created_at: datetime

    @computed_field
    @property
    def is_verified(self) -> bool:
        return self.kyc_status == KYCStatus.VERIFIED

    model_config = ConfigDict(from_attributes=True)

