"use client";

import { useEffect, useState } from "react";
import type {
  DPDPInspectorView,
  EmergencyCase,
  EvaluateResponse,
  FamilyTrackerView,
  HospitalPreAlertView,
  LatLng,
  Snapshot,
  TriageSummary,
  RankedRecommendation,
  Vitals,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8080";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export function fetchSnapshot(): Promise<Snapshot> {
  return apiFetch<Snapshot>("/api/v1/snapshot");
}

export function evaluateEmergency(payload: {
  origin: LatLng;
  origin_label: string;
  notes: string;
  vitals?: Vitals;
}): Promise<EvaluateResponse> {
  return apiFetch<EvaluateResponse>("/api/v1/emergencies/evaluate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function dispatchEmergency(payload: {
  origin: LatLng;
  origin_label: string;
  notes: string;
  vitals?: Vitals;
  triage: TriageSummary;
  selected_hospital_id: string;
  recommendations: RankedRecommendation[];
  override_reason?: string;
  minutes_saved: number;
  secondary_transfer_avoided: boolean;
  nearest_comparison: string;
}): Promise<EmergencyCase> {
  return apiFetch<EmergencyCase>("/api/v1/emergencies/dispatch", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchHospitalPreAlerts(
  hospitalId: string
): Promise<{ hospital_id: string; pre_alerts: HospitalPreAlertView[] }> {
  return apiFetch(`/api/v1/hospitals/${hospitalId}/pre-alerts`);
}

export function updateHospitalReadiness(
  hospitalId: string,
  patch: {
    icu_beds_available?: number;
    er_beds_available?: number;
    ventilators_available?: number;
    blood_bank_ready?: boolean;
    feed_mode?: string;
    heartbeat_age_sec?: number;
  }
): Promise<{ hospital: unknown; diverted_cases: string[] }> {
  return apiFetch(`/api/v1/hospitals/${hospitalId}/readiness`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function acknowledgePreAlert(caseId: string): Promise<EmergencyCase> {
  return apiFetch(`/api/v1/cases/${caseId}/ack`, { method: "POST" });
}

export function sendCaseVitals(
  caseId: string,
  vitals: Vitals,
  note: string
): Promise<EmergencyCase> {
  return apiFetch(`/api/v1/cases/${caseId}/vitals`, {
    method: "POST",
    body: JSON.stringify({ vitals, note }),
  });
}

export function divertCase(
  caseId: string,
  reason: string
): Promise<EmergencyCase> {
  return apiFetch(`/api/v1/cases/${caseId}/divert`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function markCaseArrived(caseId: string): Promise<EmergencyCase> {
  return apiFetch(`/api/v1/cases/${caseId}/arrive`, { method: "POST" });
}

export function fetchFamilyTracker(token: string): Promise<FamilyTrackerView> {
  return apiFetch(`/api/v1/family/${token}`);
}

export function setSimEnvironment(payload: {
  peak_hour_active?: boolean;
  monsoon_active?: boolean;
  flood_zone_id?: string;
  flood_active?: boolean;
}): Promise<Snapshot> {
  return apiFetch("/api/v1/sim/environment", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function resetDemo(): Promise<Snapshot> {
  return apiFetch("/api/v1/sim/reset", { method: "POST" });
}

export function clearCorridorJunction(
  caseId: string,
  junctionId: string
): Promise<EmergencyCase> {
  return apiFetch(`/api/v1/cases/${caseId}/corridor/${junctionId}/clear`, {
    method: "POST",
  });
}

export function fetchDPDPInspector(
  caseId: string
): Promise<DPDPInspectorView> {
  return apiFetch(`/api/v1/cases/${caseId}/dpdp-inspect`);
}

export function useSnapshotStream(paused = false) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paused) {
      setConnected(false);
      return;
    }

    let active = true;
    fetchSnapshot()
      .then((s) => {
        if (active) {
          setSnapshot(s);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    const es = new EventSource(`${API_BASE}/api/v1/stream`);
    es.onopen = () => {
      if (active) {
        setConnected(true);
        setError(null);
      }
    };
    es.onmessage = (ev) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(ev.data) as Snapshot;
        setSnapshot(parsed);
        setConnected(true);
        setError(null);
      } catch {
        // Ignore malformed frame
      }
    };
    es.onerror = () => {
      if (active) {
        setConnected(false);
      }
    };

    return () => {
      active = false;
      es.close();
    };
  }, [paused]);

  return { snapshot, connected, error, setSnapshot };
}

