from __future__ import annotations

import math
from datetime import datetime, timezone

from app.schemas import (
    ETARequest,
    ETAResponse,
    HospitalCandidate,
    RankedHospital,
    RankHospitalsRequest,
    RankHospitalsResponse,
    ReadinessRequest,
    ReadinessResponse,
    StabilizePlan,
)

# Typical Mumbai arterial rush multipliers during peak windows
_CORRIDOR_PEAK_FACTORS: dict[str, float] = {
    "WEH": 1.65,
    "EEH": 1.55,
    "LBS": 1.70,
    "JVLR": 1.65,
    "SION_PANVEL": 1.50,
    "SOUTH_CENTRAL": 1.40,
}


def _current_ist_hour(explicit_hour: int | None) -> int:
    if explicit_hour is not None:
        return explicit_hour
    # IST is UTC+5:30
    utc_now = datetime.now(timezone.utc)
    return (utc_now.hour + 5 + (1 if utc_now.minute >= 30 else 0)) % 24


def _is_rush_hour(hour: int) -> bool:
    return (8 <= hour <= 11) or (17 <= hour <= 21)


def predict_eta(req: ETARequest) -> ETAResponse:
    hour = _current_ist_hour(req.hour_of_day)
    rush = req.peak_hour_active or _is_rush_hour(hour)

    corridor_mult = 1.12  # Baseline Mumbai urban friction
    if rush:
        if req.corridors:
            corridor_mult = max(_CORRIDOR_PEAK_FACTORS.get(c, 1.45) for c in req.corridors)
        else:
            corridor_mult = 1.45

    monsoon_penalty = 0.0
    if req.monsoon_active:
        corridor_mult *= 1.18
        monsoon_penalty += 4.0
    if req.intersects_flood_zone:
        # Unavoidable waterlogging corridor delay even after local bypass
        monsoon_penalty += 14.0

    eta_p50 = round(max(2.0, req.base_duration_min * corridor_mult + monsoon_penalty), 1)
    spread = 1.28 if (rush or req.monsoon_active) else 1.15
    if req.intersects_flood_zone:
        spread = 1.45
    eta_p90 = round(eta_p50 * spread, 1)

    delay_risk = "LOW"
    if req.intersects_flood_zone or corridor_mult >= 1.65:
        delay_risk = "HIGH"
    elif rush or req.monsoon_active:
        delay_risk = "MODERATE"

    advisory_parts: list[str] = []
    if req.intersects_flood_zone:
        advisory_parts.append("Route touches active waterlogging hotspot; flood delay factored")
    elif req.monsoon_active:
        advisory_parts.append("Monsoon slowdown factored across Mumbai arteries")
    if rush:
        corridors_str = ", ".join(req.corridors) if req.corridors else "arterial roads"
        advisory_parts.append(f"Peak-hour congestion on {corridors_str}")
    if not advisory_parts:
        advisory_parts.append("Normal Mumbai arterial flow")

    return ETAResponse(
        eta_p50_min=eta_p50,
        eta_p90_min=eta_p90,
        congestion_factor=round(corridor_mult, 2),
        monsoon_penalty_min=round(monsoon_penalty, 1),
        delay_risk=delay_risk,
        route_advisory="; ".join(advisory_parts),
    )


def predict_readiness(req: ReadinessRequest) -> ReadinessResponse:
    h = req.hospital
    hour = _current_ist_hour(req.hour_of_day)

    hospital_feature_set = set(h.capabilities) | set(h.on_duty_specialists)
    if h.blood_bank_ready:
        hospital_feature_set.add("BLOOD_BANK")
    if h.icu_beds_available > 0:
        hospital_feature_set.add("ICU_BED")
    if h.er_beds_available > 0:
        hospital_feature_set.add("ER_BED")
    if h.ventilators_available > 0:
        hospital_feature_set.add("VENTILATOR")

    req_caps = req.required_capabilities or ["ER_BED"]
    missing = [cap for cap in req_caps if cap not in hospital_feature_set]
    matched = len(req_caps) - len(missing)
    cap_ratio = round(matched / len(req_caps), 2)

    effective_icu = max(0, h.icu_beds_available - h.inbound_reserved_beds)

    # Confidence & staleness decay for missing/offline live feeds
    age_min = h.heartbeat_age_sec / 60.0
    fallback_used = False
    if h.feed_mode == "LIVE_API" and age_min <= 5.0:
        confidence = max(0.85, 0.98 * math.exp(-0.02 * age_min))
        conf_label = "HIGH_LIVE"
        freshness_note = f"Live feed ({h.heartbeat_age_sec}s ago)"
    elif h.feed_mode == "MANUAL_PORTAL" and age_min <= 45.0:
        confidence = max(0.62, 0.88 * math.exp(-0.008 * age_min))
        conf_label = "MODERATE_MANUAL"
        freshness_note = f"Manual ward check-in ({max(1, int(age_min))}m ago)"
    else:
        fallback_used = True
        confidence = max(0.30, 0.58 * math.exp(-0.008 * max(0.0, age_min - 15.0)))
        conf_label = "LOW_ESTIMATED"
        freshness_note = f"No live feed ({max(1, int(age_min))}m stale) — diurnal estimate"

    # Diurnal hospital occupancy prior (busy evening ER hours slightly lower unconfirmed readiness)
    diurnal_prior = 0.62 if (10 <= hour <= 22) else 0.74

    if "ICU_BED" in req_caps:
        if effective_icu >= 3:
            bed_prob = 0.95
        elif effective_icu == 2:
            bed_prob = 0.85
        elif effective_icu == 1:
            bed_prob = 0.68
        else:
            bed_prob = 0.05
    else:
        bed_prob = 0.90 if h.er_beds_available > 0 else 0.10

    if fallback_used:
        # Blend stale reported capacity with diurnal prior weighted by confidence
        readiness_prob = confidence * bed_prob + (1.0 - confidence) * diurnal_prior
    else:
        readiness_prob = bed_prob * (0.85 + 0.15 * confidence)

    # Capability mismatch steeply reduces clinical readiness
    readiness_prob *= 0.25 + 0.75 * cap_ratio
    readiness_prob = round(max(0.02, min(0.99, readiness_prob)), 2)

    return ReadinessResponse(
        hospital_id=h.id,
        effective_icu_beds=effective_icu,
        capability_match_ratio=cap_ratio,
        missing_capabilities=missing,
        readiness_probability=readiness_prob,
        confidence_score=round(confidence, 2),
        confidence_label=conf_label,
        fallback_used=fallback_used,
        freshness_note=freshness_note,
    )


def rank_hospitals(req: RankHospitalsRequest) -> RankHospitalsResponse:
    if not req.candidates:
        return RankHospitalsResponse(
            recommendations=[],
            nearest_hospital_name="None",
            nearest_hospital_eta_min=0.0,
            nearest_comparison="No candidate hospitals provided.",
            estimated_minutes_saved=0,
            secondary_transfer_avoided=False,
        )

    scored: list[tuple[float, HospitalCandidate, ETAResponse, ReadinessResponse]] = []

    for h in req.candidates:
        eta = predict_eta(
            ETARequest(
                base_duration_min=h.base_duration_min,
                distance_km=h.distance_km,
                corridors=h.corridors,
                peak_hour_active=req.peak_hour_active,
                monsoon_active=req.monsoon_active,
                intersects_flood_zone=h.intersects_flood_zone,
                hour_of_day=req.hour_of_day,
            )
        )
        readiness = predict_readiness(
            ReadinessRequest(
                hospital=h,
                required_capabilities=req.triage.required_capabilities,
                hour_of_day=req.hour_of_day,
            )
        )

        # Multi-objective Golden-Hour composite score (0-100)
        cap_score = readiness.capability_match_ratio * 38.0
        ready_score = readiness.readiness_probability * 30.0

        # Normalize ETA score: <= 10 min -> 24 pts, 45+ min -> ~2 pts
        eta_norm = max(0.0, 1.0 - max(0.0, eta.eta_p50_min - 8.0) / 42.0)
        eta_score = eta_norm * 24.0
        conf_score = readiness.confidence_score * 8.0

        total = cap_score + ready_score + eta_score + conf_score

        # Strong penalty if critical ICU bed or key specialist is missing
        if "ICU_BED" in req.triage.required_capabilities and readiness.effective_icu_beds == 0:
            total -= 35.0
        if readiness.missing_capabilities:
            total -= 12.0 * len(readiness.missing_capabilities)
        if h.intersects_flood_zone:
            total -= 10.0

        total = round(max(1.0, min(99.0, total)), 1)
        scored.append((total, h, eta, readiness))

    scored.sort(key=lambda item: item[0], reverse=True)

    recommendations: list[RankedHospital] = []
    for idx, (score, h, eta, readiness) in enumerate(scored[: req.top_n], start=1):
        reasons: list[str] = []
        warnings: list[str] = []

        if not readiness.missing_capabilities:
            reasons.append("Full clinical capability & specialist match")
        else:
            warnings.append("Missing: " + ", ".join(readiness.missing_capabilities))

        if "ICU_BED" in req.triage.required_capabilities:
            if readiness.effective_icu_beds > 0:
                reasons.append(f"{readiness.effective_icu_beds} effective ICU beds open")
            else:
                warnings.append("0 ICU beds available (high transfer risk)")

        if h.flood_rerouted:
            reasons.append("Detoured around active monsoon waterlogging")
        elif h.intersects_flood_zone:
            warnings.append("Corridor passes near waterlogging hotspot")

        reasons.append(readiness.freshness_note)
        if h.inbound_reserved_beds > 0:
            warnings.append(f"{h.inbound_reserved_beds} ambulance(s) already inbound")

        recommendations.append(
            RankedHospital(
                hospital_id=h.id,
                hospital_name=h.name,
                ward=h.ward,
                hospital_type=h.hospital_type,
                rank=idx,
                composite_score=score,
                distance_km=round(h.distance_km, 1),
                eta_p50_min=eta.eta_p50_min,
                eta_p90_min=eta.eta_p90_min,
                delay_risk=eta.delay_risk,
                effective_icu_beds=readiness.effective_icu_beds,
                er_beds_available=h.er_beds_available,
                ventilators_available=h.ventilators_available,
                readiness_probability=readiness.readiness_probability,
                confidence_score=readiness.confidence_score,
                confidence_label=readiness.confidence_label,
                fallback_used=readiness.fallback_used,
                capability_match_ratio=readiness.capability_match_ratio,
                missing_capabilities=readiness.missing_capabilities,
                is_fully_ready=(
                    len(readiness.missing_capabilities) == 0
                    and ("ICU_BED" not in req.triage.required_capabilities or readiness.effective_icu_beds > 0)
                ),
                reasons=reasons,
                warnings=warnings,
            )
        )

    # Counterfactual comparison vs physically nearest hospital
    nearest_tuple = min(scored, key=lambda item: item[1].distance_km)
    _, nearest_h, nearest_eta, nearest_readiness = nearest_tuple
    top_rec = recommendations[0]

    secondary_avoided = False
    minutes_saved = 0

    if top_rec.hospital_id != nearest_h.id:
        nearest_unready = (
            len(nearest_readiness.missing_capabilities) > 0
            or ("ICU_BED" in req.triage.required_capabilities and nearest_readiness.effective_icu_beds == 0)
        )
        if nearest_unready:
            secondary_avoided = True
            # Typical Mumbai secondary transfer overhead: ER triage + ambulance re-dispatch + transit
            naive_total = nearest_eta.eta_p50_min + 28.0
            minutes_saved = max(5, int(round(naive_total - top_rec.eta_p50_min)))
            missing_desc = (
                "0 ICU beds"
                if nearest_readiness.effective_icu_beds == 0
                else "missing " + ", ".join(nearest_readiness.missing_capabilities[:2])
            )
            comparison = (
                f"Bypassed physically nearest {nearest_h.name} ({nearest_eta.eta_p50_min}m, {missing_desc}) "
                f"in favor of ready {top_rec.hospital_name} ({top_rec.eta_p50_min}m), avoiding a ~28m secondary transfer."
            )
        elif nearest_h.intersects_flood_zone and not top_rec.warnings:
            minutes_saved = max(4, int(round(nearest_eta.eta_p50_min - top_rec.eta_p50_min)))
            comparison = (
                f"Selected {top_rec.hospital_name} ({top_rec.eta_p50_min}m) over flood-impacted {nearest_h.name} "
                f"({nearest_eta.eta_p50_min}m), saving ~{minutes_saved}m."
            )
        else:
            comparison = (
                f"Selected {top_rec.hospital_name} ({top_rec.eta_p50_min}m, score {top_rec.composite_score}) "
                f"over nearest {nearest_h.name} ({nearest_eta.eta_p50_min}m) for higher live readiness."
            )
    else:
        comparison = f"Nearest facility {top_rec.hospital_name} ({top_rec.eta_p50_min}m) is also clinically ready."

    stabilize_alert: str | None = None
    stabilize_plan: StabilizePlan | None = None
    if top_rec.eta_p50_min > req.triage.stability_window_min:
        stabilize_alert = (
            f"Best definitive care ({top_rec.hospital_name}) ETA {top_rec.eta_p50_min}m exceeds "
            f"{req.triage.stability_window_min}m stability window — consider nearest ER stabilization en route."
        )
        # Find fastest ER-capable facility for Tier-1 stabilization hop
        er_candidates = [
            (h, eta)
            for _, h, eta, _ in scored
            if h.id != top_rec.hospital_id and h.er_beds_available > 0 and eta.eta_p50_min < top_rec.eta_p50_min
        ]
        if er_candidates:
            stab_h, stab_eta = min(er_candidates, key=lambda item: item[1].eta_p50_min)
            stabilize_plan = StabilizePlan(
                stabilize_hospital_id=stab_h.id,
                stabilize_hospital_name=stab_h.name,
                stabilize_eta_min=stab_eta.eta_p50_min,
                definitive_hospital_id=top_rec.hospital_id,
                definitive_hospital_name=top_rec.hospital_name,
                definitive_eta_min=top_rec.eta_p50_min,
                rationale=(
                    f"Airway/hemodynamic stabilization at {stab_h.name} ({stab_eta.eta_p50_min}m) "
                    f"before pre-booked tertiary transfer to {top_rec.hospital_name} ({top_rec.eta_p50_min}m)."
                ),
            )

    return RankHospitalsResponse(
        recommendations=recommendations,
        nearest_hospital_name=nearest_h.name,
        nearest_hospital_eta_min=nearest_eta.eta_p50_min,
        nearest_comparison=comparison,
        estimated_minutes_saved=minutes_saved,
        secondary_transfer_avoided=secondary_avoided,
        stabilize_first_alert=stabilize_alert,
        stabilize_plan=stabilize_plan,
    )

