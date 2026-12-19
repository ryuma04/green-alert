from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_triage_stemi_extraction() -> None:
    res = client.post(
        "/ai/triage",
        json={
            "notes": "58M crushing chest pain with sweating near Andheri East",
            "vitals": {"bp_systolic": 84, "spo2": 93},
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["category"] == "CARDIAC_STEMI"
    assert data["severity"] == "CRITICAL"
    assert "CATH_LAB" in data["required_capabilities"]
    assert "Male, Age 55-59" in data["dpdp_clinical_summary"]


def test_rank_prefers_ready_hospital_over_nearest_unready() -> None:
    triage = client.post(
        "/ai/triage",
        json={"notes": "60M STEMI cardiac emergency"},
    ).json()

    candidates = [
        {
            "id": "nearest-unready",
            "name": "Local Nursing Home",
            "ward": "K-East",
            "hospital_type": "PRIVATE",
            "distance_km": 1.8,
            "base_duration_min": 6.0,
            "corridors": ["WEH"],
            "icu_beds_available": 0,
            "er_beds_available": 2,
            "ventilators_available": 0,
            "blood_bank_ready": False,
            "capabilities": ["ER_BED"],
            "on_duty_specialists": [],
            "feed_mode": "LIVE_API",
            "heartbeat_age_sec": 10,
            "inbound_reserved_beds": 0,
        },
        {
            "id": "ready-tertiary",
            "name": "Kokilaben Dhirubhai Ambani Hospital",
            "ward": "K-West",
            "hospital_type": "PRIVATE",
            "distance_km": 5.4,
            "base_duration_min": 14.0,
            "corridors": ["WEH"],
            "icu_beds_available": 4,
            "er_beds_available": 6,
            "ventilators_available": 5,
            "blood_bank_ready": True,
            "capabilities": ["ICU_BED", "CATH_LAB", "VENTILATOR"],
            "on_duty_specialists": ["CARDIOLOGIST"],
            "feed_mode": "LIVE_API",
            "heartbeat_age_sec": 15,
            "inbound_reserved_beds": 0,
        },
    ]

    res = client.post(
        "/ai/rank-hospitals",
        json={"triage": triage, "candidates": candidates, "peak_hour_active": True},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["recommendations"][0]["hospital_id"] == "ready-tertiary"
    assert data["secondary_transfer_avoided"] is True
    assert data["estimated_minutes_saved"] > 0


def test_readiness_fallback_on_stale_feed() -> None:
    res = client.post(
        "/ai/predict-readiness",
        json={
            "hospital": {
                "id": "h-stale",
                "name": "Sion Hospital",
                "ward": "F-North",
                "hospital_type": "BMC",
                "distance_km": 3.0,
                "base_duration_min": 10.0,
                "icu_beds_available": 2,
                "er_beds_available": 5,
                "ventilators_available": 2,
                "blood_bank_ready": True,
                "capabilities": ["ICU_BED", "TRAUMA_TEAM"],
                "on_duty_specialists": ["CARDIOLOGIST"],
                "feed_mode": "OFFLINE_FALLBACK",
                "heartbeat_age_sec": 2400,
                "inbound_reserved_beds": 0,
            },
            "required_capabilities": ["ICU_BED", "TRAUMA_TEAM"],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["fallback_used"] is True
    assert data["confidence_label"] == "LOW_ESTIMATED"
    assert data["confidence_score"] < 0.6


def test_anti_herding_soft_lock_shifts_second_ambulance() -> None:
    triage = client.post("/ai/triage", json={"notes": "58M STEMI chest pain"}).json()
    candidates = [
        {
            "id": "hosp-a",
            "name": "Hospital A",
            "ward": "K-West",
            "hospital_type": "PRIVATE",
            "distance_km": 2.5,
            "base_duration_min": 8.0,
            "corridors": ["WEH"],
            "icu_beds_available": 1,
            "er_beds_available": 4,
            "ventilators_available": 2,
            "blood_bank_ready": True,
            "capabilities": ["ICU_BED", "CATH_LAB"],
            "on_duty_specialists": ["CARDIOLOGIST"],
            "feed_mode": "LIVE_API",
            "heartbeat_age_sec": 10,
            "inbound_reserved_beds": 1,  # Soft-locked by Ambulance #1!
        },
        {
            "id": "hosp-b",
            "name": "Hospital B",
            "ward": "K-West",
            "hospital_type": "PRIVATE",
            "distance_km": 4.0,
            "base_duration_min": 12.0,
            "corridors": ["WEH"],
            "icu_beds_available": 3,
            "er_beds_available": 5,
            "ventilators_available": 3,
            "blood_bank_ready": True,
            "capabilities": ["ICU_BED", "CATH_LAB"],
            "on_duty_specialists": ["CARDIOLOGIST"],
            "feed_mode": "LIVE_API",
            "heartbeat_age_sec": 10,
            "inbound_reserved_beds": 0,
        },
    ]
    res = client.post("/ai/rank-hospitals", json={"triage": triage, "candidates": candidates})
    assert res.status_code == 200
    assert res.json()["recommendations"][0]["hospital_id"] == "hosp-b"


def test_stabilize_first_split_plan_when_definitive_exceeds_window() -> None:
    triage = client.post(
        "/ai/triage",
        json={"notes": "29M severe bleeding trauma", "vitals": {"bp_systolic": 75, "spo2": 85}},
    ).json()
    candidates = [
        {
            "id": "near-er",
            "name": "Local Stabilization ER",
            "ward": "T-Ward",
            "hospital_type": "BMC",
            "distance_km": 2.0,
            "base_duration_min": 7.0,
            "corridors": ["LBS"],
            "icu_beds_available": 0,
            "er_beds_available": 4,
            "ventilators_available": 1,
            "blood_bank_ready": True,
            "capabilities": ["ER_BED", "BLOOD_BANK"],
            "on_duty_specialists": [],
            "feed_mode": "LIVE_API",
            "heartbeat_age_sec": 15,
            "inbound_reserved_beds": 0,
        },
        {
            "id": "far-tertiary",
            "name": "KEM Tertiary Trauma",
            "ward": "F-South",
            "hospital_type": "BMC",
            "distance_km": 18.0,
            "base_duration_min": 22.0,
            "corridors": ["EEH", "LBS"],
            "icu_beds_available": 4,
            "er_beds_available": 6,
            "ventilators_available": 5,
            "blood_bank_ready": True,
            "capabilities": ["ICU_BED", "TRAUMA_TEAM", "BLOOD_BANK", "VENTILATOR"],
            "on_duty_specialists": ["TRAUMA_TEAM"],
            "feed_mode": "LIVE_API",
            "heartbeat_age_sec": 15,
            "inbound_reserved_beds": 0,
        },
    ]
    res = client.post(
        "/ai/rank-hospitals",
        json={"triage": triage, "candidates": candidates, "peak_hour_active": True},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["stabilize_plan"] is not None
    assert data["stabilize_plan"]["stabilize_hospital_id"] == "near-er"
    assert data["stabilize_plan"]["definitive_hospital_id"] == "far-tertiary"

