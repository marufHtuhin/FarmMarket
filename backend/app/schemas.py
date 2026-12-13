from datetime import date
from typing import Literal
from pydantic import AliasChoices, BaseModel, EmailStr, Field, field_validator, model_validator

class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(default="", max_length=30)
    # Minimum length 6, no letter/digit complexity rule: any 6+ character
    # password is accepted (user decision, 18 Nov 2026). The 72-byte cap
    # below is a bcrypt limit, not a complexity rule.
    password: str = Field(min_length=6, max_length=72)

    @field_validator("password")
    @classmethod
    def bcrypt_password_length(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value

    role: str
    district: str = Field(default="", max_length=100)
    upazila: str = Field(default="", max_length=100)
    business_name: str = Field(default="", max_length=150)

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class ProductIn(BaseModel):
    name: str = Field(max_length=150)
    quantity: float = Field(gt=0)
    unit: str = Field(default="kg", pattern="^(kg|quintal|ton|piece)$")
    price_per_unit: float = Field(gt=0)
    district: str = Field(max_length=100)
    harvest_date: date | None = None
    available_until: date | None = None
    description: str = Field(default="", max_length=5000)
    image_url: str = Field(default="", max_length=2048)
    farm_id: int | None = None
    # v7.29: which category the listing belongs to (admin-managed
    # categories, GET /api/v1/categories). Optional: omitted means
    # "auto" — the UI falls back to the name-based bucket (cropCat).
    category_id: int | None = None


class CategoryIn(BaseModel):
    """v7.29: admin-created category (Bangla name, e.g. মসলা)."""
    name: str = Field(min_length=1, max_length=80)

    @field_validator("name", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v


class CategoryOut(BaseModel):
    id: int
    name: str


class ModerationIn(BaseModel):
    """v7.31: admin moderation decision on a farmer's post. `status` is
    the new products.status value; `note` is the feedback/reason shown
    to the farmer (required for rejected/restricted — the farmer must
    know why; optional for hidden/removed; cleared on approve)."""
    status: str = Field(pattern="^(available|rejected|hidden|restricted|removed)$")
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v


class DemandIn(BaseModel):
    product_name: str = Field(max_length=150)
    required_quantity: float = Field(gt=0)
    unit: str = Field(default="kg", pattern="^(kg|quintal|ton|piece)$")
    target_price: float = Field(gt=0)
    district: str = Field(max_length=100)
    required_date: date | None = None
    notes: str = Field(default="", max_length=2000)

class OrderIn(BaseModel):
    product_id: int
    quantity: float = Field(gt=0)
    # A delivery address is REQUIRED: a blank address used to create an
    # order the courier could never deliver (audit P0-1, order #3). No
    # default: pydantic v2 does not validate defaults, so a default of
    # "" would slip through min_length. The validator strips whitespace
    # first, so "   " is rejected too.
    delivery_address: str = Field(min_length=5, max_length=500)

    @field_validator("delivery_address")
    @classmethod
    def address_must_be_real(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 5:
            raise ValueError("Delivery address is required (at least 5 characters)")
        return stripped
    # Recorded on the order only — no payment gateway is involved. Cash on
    # Delivery is the ONLY accepted method for new orders; anything else
    # is a 422 (Literal validation). Older rows may still hold "bkash" /
    # "nagad" — those are display-only history, never rewritten.
    payment_method: Literal["cod"] | None = None
    # Buyer mobile, stored so a guest can look the order up later
    # (GET /orders/track needs order id + phone). Optional here so the
    # single-order path stays compatible; the cart checkout requires it.
    phone: str | None = Field(default=None, max_length=30)

    @field_validator("phone")
    @classmethod
    def phone_must_be_mobile(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        from app.services.delivery_fee import valid_phone

        normalized = valid_phone(value)
        if normalized is None:
            raise ValueError("Enter a valid Bangladeshi mobile number (01XXXXXXXXX)")
        return normalized


class CheckoutLineIn(BaseModel):
    product_id: int
    quantity: float = Field(gt=0)


class CheckoutIn(BaseModel):
    """One cart checkout: several lines, one delivery fee.

    The fee is computed server-side from delivery_zone + the live cart
    weight — the client never sends a fee. One checkout creates one
    order per line; all share a checkout_id and the fee is stored on
    the FIRST order only (never per line), so the customer-facing
    total is subtotal + one fee.
    """

    lines: list[CheckoutLineIn] = Field(min_length=1, max_length=50)
    delivery_address: str = Field(min_length=5, max_length=500)
    delivery_zone: Literal["dhaka", "outside"]
    phone: str = Field(max_length=30)
    # Required for guest checkout (no JWT); ignored for signed-in buyers.
    guest_name: str | None = Field(default=None, max_length=120)

    @field_validator("delivery_address")
    @classmethod
    def address_must_be_real(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 5:
            raise ValueError("Delivery address is required (at least 5 characters)")
        return stripped

    @field_validator("phone")
    @classmethod
    def phone_must_be_mobile(cls, value: str) -> str:
        from app.services.delivery_fee import valid_phone

        normalized = valid_phone(value)
        if normalized is None:
            raise ValueError("Enter a valid Bangladeshi mobile number (01XXXXXXXXX)")
        return normalized

class StatusIn(BaseModel):
    status: str


# --- Auth: refresh tokens + password reset (Phases 1-2) ---
class RefreshIn(BaseModel):
    refresh_token: str


class LogoutIn(BaseModel):
    refresh_token: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class VerifyResetOtpIn(BaseModel):
    email: EmailStr
    # Exactly 6 digits; anything else is a validation error (422), not a
    # failed attempt — only a well-formed code can consume an attempt.
    otp: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class VerifyEmailIn(BaseModel):
    token: str


class ResetPasswordIn(BaseModel):
    token: str
    # Same policy as registration: minimum 6 characters, no complexity rule.
    new_password: str = Field(min_length=6, max_length=72)

    @field_validator("new_password")
    @classmethod
    def bcrypt_password_length(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value


# --- Farms ---
class FarmIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    district: str = ""
    upazila: str = ""
    area_acres: float | None = Field(default=None, gt=0)
    country_code: str = "BD"


class FarmUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    district: str | None = None
    upazila: str | None = None
    area_acres: float | None = Field(default=None, gt=0)
    country_code: str | None = None


# --- Offers ---
class OfferIn(BaseModel):
    product_id: int
    quantity: float = Field(gt=0)
    offered_price: float = Field(gt=0)
    message: str = Field(default="", max_length=2000)


class OfferStatusIn(BaseModel):
    status: str  # accepted | rejected | cancelled


# --- Farmer-buyer messaging ---
class ConversationIn(BaseModel):
    other_user_id: int
    listing_id: int | None = None
    offer_id: int | None = None
    # v7.21: transporter threads are anchored to a delivery order.
    order_id: int | None = None


class ChatMessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


# --- Vehicles ---
class VehicleIn(BaseModel):
    vehicle_type: str = Field(min_length=1, max_length=80)
    capacity_kg: float = Field(gt=0)
    refrigerated: bool = False
    plate_number: str = Field(default="", max_length=30)


# --- Deliveries ---
class AssignIn(BaseModel):
    # Exactly one of transporter_id / partner_id must be present (enforced
    # by the validator below -> 422). Assigning one clears the other.
    transporter_id: int | None = None
    partner_id: int | None = None
    # Only used with partner_id: overrides the partner's base_fee when set.
    delivery_fee: float | None = Field(default=None, ge=0)
    tracking_id: str | None = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def exactly_one_target(self):
        if bool(self.transporter_id) == bool(self.partner_id):
            raise ValueError("Exactly one of transporter_id or partner_id must be provided")
        return self


class DeliveryPartnerIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    slug: str = Field(min_length=1, max_length=80)
    website: str | None = Field(default=None, max_length=200)
    coverage: str = Field(default="সারাদেশ", max_length=200)
    base_fee: float | None = Field(default=None, ge=0)
    per_kg_fee: float | None = Field(default=None, ge=0)
    cod_fee: float | None = Field(default=None, ge=0)
    cod_supported: bool = True
    is_active: bool = True

    @field_validator("slug")
    @classmethod
    def normalize_slug(cls, value: str) -> str:
        return value.strip().lower()


class DeliveryPartnerPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    slug: str | None = Field(default=None, min_length=1, max_length=80)
    website: str | None = Field(default=None, max_length=200)
    coverage: str | None = Field(default=None, max_length=200)
    base_fee: float | None = Field(default=None, ge=0)
    per_kg_fee: float | None = Field(default=None, ge=0)
    cod_fee: float | None = Field(default=None, ge=0)
    cod_supported: bool | None = None
    is_active: bool | None = None

    @field_validator("slug")
    @classmethod
    def normalize_slug(cls, value: str | None) -> str | None:
        return value.strip().lower() if value is not None else None


class DeliveryUpdateIn(BaseModel):
    delivery_status: str  # picked_up | in_transit | delivered
    proof_note: str | None = Field(default=None, max_length=1000)


# --- Admin ---
class VerifyIn(BaseModel):
    is_verified: bool


# --- Manual price entry (admin) ---
class ManualPriceIn(BaseModel):
    crop: str
    hub: str
    price: float = Field(gt=0)
    # The market day the price applies to. Accepted under the key "date"
    # (or "observed_on"); defaults to today. Named observed_on here because
    # a field named `date` would shadow the imported date type.
    observed_on: date | None = Field(default=None,
                                     validation_alias=AliasChoices("date", "observed_on"))
    # Optional source note, e.g. "DAM Dhaka retail report". Stored verbatim
    # on the observation; the source column itself is always "manual".
    note: str | None = Field(default=None, max_length=200,
                             validation_alias=AliasChoices("note", "source_note"))
