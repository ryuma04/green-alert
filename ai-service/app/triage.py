from __future__ import annotations

import re

from app.schemas import EmergencyCategory, SeverityLevel, TriageRequest, TriageResponse

_SYNDROME_RULES: list[tuple[EmergencyCategory, tuple[str, ...], list[str], int]] = [
    (
        "CARDIAC_STEMI",
        (
            "chest pain",
            "stemi",
            "cardiac",
            "heart attack",
            "angina",
            "diaphoresis",
            "sweating",
            "myocardial",
            "arrhythmia",
            "cardiac arrest",
            "palpitation",
        ),
        ["ICU_BED", "CATH_LAB", "CARDIOLOGIST", "VENTILATOR"],
        35,
    ),
    (
        "STROKE",
        (
            "stroke",
            "slurred speech",
            "facial droop",
            "weakness",
            "hemiplegia",
            "paralysis",
            "seizure",
            "unconscious",
            "head injury",
            "neuro",
            "aphasia",
        ),
        ["ICU_BED", "STROKE_UNIT", "NEUROSURGEON", "CT_SCAN"],
        40,
    ),
    (
        "MAJOR_TRAUMA",
        (
            "trauma",
            "accident",
            "polytrauma",
            "bleeding",
            "hemorrhage",
            "fracture",
            "crash",
            "fall",
            "crush",
            "stab",
            "burn",
        ),
        ["ICU_BED", "TRAUMA_TEAM", "BLOOD_BANK", "VENTILATOR"],
        30,
    ),
    (
        "OBSTETRIC",
        (
            "pregnant",
            "pregnancy",
            "obstetric",
            "labor",
            "labour",
            "eclampsia",
            "postpartum",
            "pph",
            "maternal",
            "delivery",
        ),
        ["OBSTETRIC_OT", "ICU_BED", "BLOOD_BANK"],
        30,
    ),
    (
        "RESPIRATORY",
        (
            "breathless",
            "dyspnea",
            "asthma",
            "hypoxia",
            "respiratory",
            "choking",
            "spo2",
            "pneumonia",
            "anaphylaxis",
            "copd",
        ),
        ["ICU_BED", "VENTILATOR"],
        35,
    ),
]


def _extract_age_bracket(notes: str, explicit_age: int | None) -> str:
    age = explicit_age
    if age is None:
        m = re.search(r"\b(\d{1,3})\s*(?:yo|yrs?|years?|m|f)\b", notes.lower())
        if m:
            candidate = int(m.group(1))
            if 0 <= candidate <= 115:
                age = candidate
    if age is None:
        return "Adult"
    if age < 14:
        return "Pediatric (<14)"
    lower = (age // 5) * 5
    return f"Age {lower}-{lower + 4}"


def _extract_gender(notes: str, explicit_gender: str | None) -> str:
    if explicit_gender:
        g = explicit_gender.strip().upper()
        if g.startswith("M"):
            return "Male"
        if g.startswith("F"):
            return "Female"
    low = notes.lower()
    if re.search(r"\b(\d{1,3}m|male|man|gentleman)\b", low):
        return "Male"
    if re.search(r"\b(\d{1,3}f|female|woman|pregnant|maternal)\b", low):
        return "Female"
    return "Unspecified"


def analyze_triage(req: TriageRequest) -> TriageResponse:
    low = req.notes.lower()

    matched_category: EmergencyCategory = "GENERAL_ER"
    required_caps: list[str] = ["ER_BED", "ICU_BED"]
    stability_window = 50
    red_flags: list[str] = []

    best_hits = 0
    for category, keywords, caps, window in _SYNDROME_RULES:
        hits = [kw for kw in keywords if kw in low]
        if len(hits) > best_hits:
            best_hits = len(hits)
            matched_category = category
            required_caps = list(caps)
            stability_window = window
            red_flags = hits[:4]

    instability = 0.35 if best_hits == 0 else 0.65

    # Inspect structured or inline vitals for shock / hypoxia / neuro compromise
    if req.vitals:
        if req.vitals.bp_systolic is not None and req.vitals.bp_systolic < 90:
            instability += 0.20
            red_flags.append(f"Hypotension (SBP {req.vitals.bp_systolic})")
            if "BLOOD_BANK" not in required_caps and matched_category in ("MAJOR_TRAUMA", "OBSTETRIC"):
                required_caps.append("BLOOD_BANK")
        if req.vitals.spo2 is not None and req.vitals.spo2 < 90:
            instability += 0.20
            red_flags.append(f"Hypoxia (SpO2 {req.vitals.spo2}%)")
            if "VENTILATOR" not in required_caps:
                required_caps.append("VENTILATOR")
        if req.vitals.gcs is not None and req.vitals.gcs <= 8:
            instability += 0.20
            red_flags.append(f"Low GCS ({req.vitals.gcs})")
            if "VENTILATOR" not in required_caps:
                required_caps.append("VENTILATOR")

    # Inline critical cues in text
    if any(cue in low for cue in ("unconscious", "arrest", "hypotensive", "severe bleeding", "bp 80", "bp 85", "bp 90")):
        instability = max(instability, 0.85)

    instability = round(min(1.0, instability), 2)

    severity: SeverityLevel = "STANDARD"
    if instability >= 0.75 or matched_category in ("CARDIAC_STEMI", "STROKE", "MAJOR_TRAUMA", "OBSTETRIC"):
        severity = "CRITICAL"
    elif instability >= 0.50 or matched_category == "RESPIRATORY":
        severity = "URGENT"

    if instability >= 0.85:
        stability_window = min(stability_window, 22)

    age_bracket = _extract_age_bracket(req.notes, req.age)
    gender = _extract_gender(req.notes, req.gender)
    syndrome_label = matched_category.replace("_", " ").title()
    flag_text = ", ".join(red_flags[:3]) if red_flags else "Acute clinical presentation"

    dpdp_summary = f"{gender}, {age_bracket} | {severity} {syndrome_label} | {flag_text}"

    return TriageResponse(
        category=matched_category,
        severity=severity,
        required_capabilities=required_caps,
        stability_window_min=stability_window,
        instability_score=instability,
        red_flags=red_flags,
        dpdp_clinical_summary=dpdp_summary,
    )

