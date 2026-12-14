"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  BellRing,
  Building2,
  CheckCircle2,
  Minus,
  Plus,
  ShieldCheck,
} from "lucide-react";
import {
  acknowledgePreAlert,
  fetchHospitalPreAlerts,
  updateHospitalReadiness,
  useSnapshotStream,
} from "@/lib/api";
import type { HospitalPreAlertView } from "@/lib/types";

export default function HospitalPortalPage() {
  const { snapshot, connected } = useSnapshotStream(false);
  const [selectedHospitalId, setSelectedHospitalId] = useState("kem-parel");
  const [preAlerts, setPreAlerts] = useState<HospitalPreAlertView[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Auto-focus first hospital that has an incoming active case if user hasn't picked
  useEffect(() => {
    if (!snapshot) return;
    const activeTarget = snapshot.cases.find((c) => c.status !== "ARRIVED");
    if (activeTarget && selectedHospitalId === "kem-parel") {
      setSelectedHospitalId(activeTarget.assigned_hospital_id);
    }
  }, [snapshot?.cases.length]);

  useEffect(() => {
    if (!selectedHospitalId) return;
    fetchHospitalPreAlerts(selectedHospitalId)
      .then((res) => setPreAlerts(res.pre_alerts || []))
      .catch(() => null);
  }, [selectedHospitalId, snapshot?.timestamp]);

  const hospital = snapshot?.hospitals.find((h) => h.id === selectedHospitalId);

  async function handlePatch(patch: {
    icu_beds_available?: number;
    er_beds_available?: number;
    ventilators_available?: number;
    feed_mode?: string;
    heartbeat_age_sec?: number;
  }) {
    if (!hospital) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await updateHospitalReadiness(hospital.id, patch);
      if (res.diverted_cases && res.diverted_cases.length > 0) {
        setNotice(
          `Capacity dropped to 0 ICU beds — Go backend automatically diverted case(s): ${res.diverted_cases.join(", ")}!`
        );
      } else {
        setNotice("Hospital readiness heartbeat updated.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAck(caseId: string) {
    setBusy(true);
    try {
      await acknowledgePreAlert(caseId);
      const res = await fetchHospitalPreAlerts(selectedHospitalId);
      setPreAlerts(res.pre_alerts || []);
      setNotice(`Acknowledged pre-alert for ${caseId}. ER team notified.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5A5870]">
            Receiving Hospital ER &amp; Bed Readiness Portal
          </span>
          <h1 className="font-display font-extrabold text-3xl mt-1">
            Hospital Pre-Alert Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedHospitalId}
            onChange={(e) => setSelectedHospitalId(e.target.value)}
            className="input-clay border-[3px] border-[#17151F] font-bold text-sm"
          >
            {(snapshot?.hospitals || []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.hospital_type} · ICU: {h.icu_beds_available})
              </option>
            ))}
          </select>
          <span
            className={`rounded-full border-[2px] border-[#17151F] px-3 py-1.5 text-xs font-bold ${
              connected ? "bg-[#B9E4A1]" : "bg-[#F2A58B]"
            }`}
          >
            {connected ? "Live Feed" : "Offline"}
          </span>
        </div>
      </div>

      {notice && (
        <div className="rounded-[20px] bg-[#FDF1D0] border-[3px] border-[#17151F] p-4 text-sm font-bold flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 text-[#6E56D9]" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: DPDP-Minimized Pre-Alert Queue */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-2xl flex items-center gap-2">
              <BellRing className="w-5 h-5" />
              <span>Incoming Pre-Alerts</span>
            </h2>
            <span className="inline-flex items-center gap-1 font-mono-chip text-xs bg-[#FDF1D0] border border-[#17151F] px-3 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              DPDP ACT 2023 MINIMIZED
            </span>
          </div>

          {preAlerts.length === 0 ? (
            <div className="card-brutal bg-white text-sm text-[#5A5870] py-8 text-center">
              No ambulances currently routed to{" "}
              <strong>{hospital?.name || selectedHospitalId}</strong>.
            </div>
          ) : (
            preAlerts.map((pa) => (
              <div
                key={pa.case_id}
                className={`card-brutal space-y-4 ${
                  pa.pre_alert_ack ? "bg-[#B9E4A1]/30" : "bg-[#FFFFFF]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-chip text-xs font-bold bg-[#F9D56E] border-[2px] border-[#17151F] px-2.5 py-0.5 rounded-full">
                        {pa.case_id}
                      </span>
                      <span className="font-mono-chip text-xs bg-[#A8CCF4] border border-[#17151F] px-2.5 py-0.5 rounded-full">
                        {pa.ambulance_call_sign}
                      </span>
                      <span className="rounded-full bg-[#F2A58B] border border-[#17151F] px-2.5 py-0.5 text-xs font-bold">
                        {pa.severity} · {pa.category}
                      </span>
                    </div>
                    <p className="font-bold text-base mt-2">
                      {pa.dpdp_clinical_summary}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#17151F] text-white px-4 py-2 text-center">
                    <div className="text-[10px] uppercase tracking-wider opacity-75">
                      ETA
                    </div>
                    <div className="font-display font-extrabold text-2xl">
                      {pa.status === "ARRIVED" ? "HERE" : `${pa.eta_min}m`}
                    </div>
                  </div>
                </div>

                {pa.latest_vitals && (
                  <div className="flex flex-wrap gap-2 text-xs font-mono-chip">
                    {pa.latest_vitals.bp_systolic && (
                      <span className="bg-[#F5F1E8] px-3 py-1 rounded-full border border-[#17151F]">
                        SBP: {pa.latest_vitals.bp_systolic}
                      </span>
                    )}
                    {pa.latest_vitals.spo2 && (
                      <span className="bg-[#F5F1E8] px-3 py-1 rounded-full border border-[#17151F]">
                        SpO2: {pa.latest_vitals.spo2}%
                      </span>
                    )}
                    {pa.latest_vitals.gcs && (
                      <span className="bg-[#F5F1E8] px-3 py-1 rounded-full border border-[#17151F]">
                        GCS: {pa.latest_vitals.gcs}
                      </span>
                    )}
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold uppercase text-[#5A5870] mb-1.5">
                    Prep Checklist Required Before Arrival:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pa.required_capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded-full bg-[#FDF1D0] border border-[#17151F] px-3 py-1 text-xs font-bold"
                      >
                        □ {cap}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-[#5A5870]">
                    Privacy Mode: <strong>{pa.privacy_mode}</strong>
                  </span>
                  {pa.pre_alert_ack ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#17151F]">
                      <CheckCircle2 className="w-4 h-4" />
                      ER Team Ready
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAck(pa.case_id)}
                      className="btn-primary text-sm py-2.5 px-5"
                    >
                      Acknowledge &amp; Prep Bay
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right: Zero-EMR 1-Tap Ward Readiness Controls */}
        <div className="lg:col-span-5 space-y-4">
          {hospital && (
            <div className="card-pastel bg-[#F2A58B] space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold mb-2">
                    <Building2 className="w-3.5 h-3.5" />
                    Zero-EMR 1-Tap Ward Check-In
                  </span>
                  <h2 className="font-display font-extrabold text-xl">
                    {hospital.name}
                  </h2>
                  <p className="text-xs font-medium mt-0.5">
                    {hospital.address} · Ward {hospital.ward}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {/* ICU Counter */}
                <div className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3.5 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm">ICU Beds Free</div>
                    <div className="text-xs text-[#5A5870]">
                      Inbound soft-locked: {hospital.inbound_reserved_beds} ·
                      Set 0 to test auto-diversion
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          icu_beds_available: Math.max(
                            0,
                            hospital.icu_beds_available - 1
                          ),
                        })
                      }
                      className="w-9 h-9 rounded-full border-[2px] border-[#17151F] bg-[#F5F1E8] flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-display font-extrabold text-2xl w-8 text-center">
                      {hospital.icu_beds_available}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          icu_beds_available: hospital.icu_beds_available + 1,
                        })
                      }
                      className="w-9 h-9 rounded-full border-[2px] border-[#17151F] bg-[#B9E4A1] flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* ER Counter */}
                <div className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3.5 flex items-center justify-between">
                  <div className="font-bold text-sm">ER / Trauma Bays</div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          er_beds_available: Math.max(
                            0,
                            hospital.er_beds_available - 1
                          ),
                        })
                      }
                      className="w-9 h-9 rounded-full border-[2px] border-[#17151F] bg-[#F5F1E8] flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-display font-extrabold text-2xl w-8 text-center">
                      {hospital.er_beds_available}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          er_beds_available: hospital.er_beds_available + 1,
                        })
                      }
                      className="w-9 h-9 rounded-full border-[2px] border-[#17151F] bg-[#B9E4A1] flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Ventilators */}
                <div className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3.5 flex items-center justify-between">
                  <div className="font-bold text-sm">Ventilators Ready</div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          ventilators_available: Math.max(
                            0,
                            hospital.ventilators_available - 1
                          ),
                        })
                      }
                      className="w-9 h-9 rounded-full border-[2px] border-[#17151F] bg-[#F5F1E8] flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-display font-extrabold text-2xl w-8 text-center">
                      {hospital.ventilators_available}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          ventilators_available:
                            hospital.ventilators_available + 1,
                        })
                      }
                      className="w-9 h-9 rounded-full border-[2px] border-[#17151F] bg-[#B9E4A1] flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Feed Mode / Fallback Simulation */}
              <div className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3.5 space-y-2">
                <div className="text-xs font-bold uppercase text-[#5A5870]">
                  Telemetry Feed Mode (Test Fallback Confidence)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["LIVE_API", "Live API"],
                      ["MANUAL_PORTAL", "Manual 1-Tap"],
                      ["OFFLINE_FALLBACK", "Drop Feed (Stale)"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handlePatch({
                          feed_mode: mode,
                          heartbeat_age_sec:
                            mode === "OFFLINE_FALLBACK" ? 2400 : 0,
                        })
                      }
                      className={
                        hospital.feed_mode === mode
                          ? "chip-active text-xs"
                          : "chip-clay text-xs"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

