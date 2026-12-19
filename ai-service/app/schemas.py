from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

SeverityLevel = Literal["CRITICAL", "URGENT", "STANDARD"]
EmergencyCategory = Literal[
    "CARDIAC_STEMI",
    "STROKE",
    "MAJOR_TRAUMA",
    "OBSTETRIC",
    "RESPIRATORY",
    "GENERAL_ER",
]
FeedMode = Literal["LIVE_API", "MANUAL_PORTAL", "OFFLINE_FALLBACK"]


class VitalsInput(BaseModel):
    bp_systolic: int | None = None
    spo2: int | None = None
    heart_rate: int | None = None
    gcs: int | None = None


class TriageRequest(BaseModel):
    notes: str = Field(..., min_length=1, description="Free-text caller or paramedic notes")
    age: int | None = Field(default=None, ge=0, le=120)
    gender: str | None = None
    vitals: VitalsInput | None = None


class TriageResponse(BaseModel):
    category: EmergencyCategory
    severity: SeverityLevel
    required_capabilities: list[str]
    stability_window_min: int
    instability_score: float
    red_flags: list[str]
    dpdp_clinical_summary: str


class ETARequest(BaseModel):
    base_duration_min: float = Field(..., ge=0.5)
    distance_km: float = Field(..., ge=0.1)
    corridors: list[str] = Field(default_factory=list)
    peak_hour_active: bool = False
    monsoon_active: bool = False
    intersects_flood_zone: bool = False
    hour_of_day: int | None = Field(default=None, ge=0, le=23)


class ETAResponse(BaseModel):
    eta_p50_min: float
    eta_p90_min: float
    congestion_factor: float
    monsoon_penalty_min: float
    delay_risk: Literal["LOW", "MODERATE", "HIGH"]
    route_advisory: str


class HospitalCandidate(BaseModel):
    id: str
    name: str
    ward: str
    hospital_type: Literal["BMC", "GOVT", "PRIVATE"]
    distance_km: float
    base_duration_min: float
    corridors: list[str] = Field(default_factory=list)
    intersects_flood_zone: bool = False
    flood_rerouted: bool = False
    icu_beds_available: int = Field(ge=0)
    er_beds_available: int = Field(ge=0)
    ventilators_available: int = Field(ge=0)
    blood_bank_ready: bool = True
    capabilities: list[str] = Field(default_factory=list)
    on_duty_specialists: list[str] = Field(default_factory=list)
    feed_mode: FeedMode = "LIVE_API"
    heartbeat_age_sec: int = Field(default=15, ge=0)
    inbound_reserved_beds: int = Field(default=0, ge=0)


class ReadinessRequest(BaseModel):
    hospital: HospitalCandidate
    required_capabilities: list[str] = Field(default_factory=list)
    hour_of_day: int | None = Field(default=None, ge=0, le=23)


class ReadinessResponse(BaseModel):
    hospital_id: str
    effective_icu_beds: int
    capability_match_ratio: float
    missing_capabilities: list[str]
    readiness_probability: float
    confidence_score: float
    confidence_label: Literal["HIGH_LIVE", "MODERATE_MANUAL", "LOW_ESTIMATED"]
    fallback_used: bool
    freshness_note: str


class RankHospitalsRequest(BaseModel):
    triage: TriageResponse
    candidates: list[HospitalCandidate]
    peak_hour_active: bool = False
    monsoon_active: bool = False
    hour_of_day: int | None = Field(default=None, ge=0, le=23)
    top_n: int = Field(default=3, ge=1, le=10)


class RankedHospital(BaseModel):
    hospital_id: str
    hospital_name: str
    ward: str
    hospital_type: str
    rank: int
    composite_score: float
    distance_km: float
    eta_p50_min: float
    eta_p90_min: float
    delay_risk: Literal["LOW", "MODERATE", "HIGH"]
    effective_icu_beds: int
    er_beds_available: int
    ventilators_available: int
    readiness_probability: float
    confidence_score: float
    confidence_label: Literal["HIGH_LIVE", "MODERATE_MANUAL", "LOW_ESTIMATED"]
    fallback_used: bool
    capability_match_ratio: float
    missing_capabilities: list[str]
    is_fully_ready: bool
    reasons: list[str]
    warnings: list[str]


class StabilizePlan(BaseModel):
    stabilize_hospital_id: str
    stabilize_hospital_name: str
    stabilize_eta_min: float
    definitive_hospital_id: str
    definitive_hospital_name: str
    definitive_eta_min: float
    rationale: str


class RankHospitalsResponse(BaseModel):
    recommendations: list[RankedHospital]
    nearest_hospital_name: str
    nearest_hospital_eta_min: float
    nearest_comparison: str
    estimated_minutes_saved: int
    secondary_transfer_avoided: bool
    stabilize_first_alert: str | None = None
    stabilize_plan: StabilizePlan | None = None

