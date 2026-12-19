"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudRain,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Zap,
} from "lucide-react";
import { MumbaiMap } from "@/components/MumbaiMap";
import { DPDPInspectorModal } from "@/components/DPDPInspectorModal";
import {
  clearCorridorJunction,
  dispatchEmergency,
  evaluateEmergency,
  resetDemo,
  setSimEnvironment,
  useSnapshotStream,
} from "@/lib/api";
import type { EvaluateResponse, LatLng } from "@/lib/types";

const ORIGIN_PRESETS: { label: string; coords: LatLng }[] = [
  { label: "Andheri East (WEH)", coords: { lat: 19.1136, lng: 72.8697 } },
  { label: "Kurla West (LBS)", coords: { lat: 19.066, lng: 72.8797 } },
  { label: "Dadar East (Hindmata)", coords: { lat: 19.0178, lng: 72.8478 } },
  { label: "Chembur (Sion-Panvel)", coords: { lat: 19.0522, lng: 72.9005 } },
  { label: "Mulund West (EEH)", coords: { lat: 19.1726, lng: 72.9425 } },
];

const SCENARIO_PRESETS = [
  {
    label: "58M Cardiac STEMI",
    notes: "58M crushing chest pain, diaphoresis, hypotensive BP 86/54",
    bp: 86,
    spo2: 92,
  },
  {
    label: "64F Acute Stroke",
    notes: "64F sudden slurred speech, facial droop, right-side weakness",
    bp: 165,
    spo2: 95,
  },
  {
    label: "29M Polytrauma",
    notes: "29M highway polytrauma crash, severe bleeding, low GCS 8",
    bp: 82,
    spo2: 88,
  },
  {
    label: "31F Obstetric PPH",
    notes: "31F pregnant obstetric hemorrhage, severe bleeding",
    bp: 84,
    spo2: 91,
  },
];

export default function DispatchPage() {
  const { snapshot, connected, error: streamErr, setSnapshot } =
    useSnapshotStream(false);

  const [selectedOrigin, setSelectedOrigin] = useState(ORIGIN_PRESETS[0]);
  const [notes, setNotes] = useState(SCENARIO_PRESETS[0].notes);
  const [bpSystolic, setBpSystolic] = useState<string>("86");
  const [spo2, setSpo2] = useState<string>("92");
  const [overrideReason, setOverrideReason] = useState("");

  const [evalResult, setEvalResult] = useState<EvaluateResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [inspectCaseId, setInspectCaseId] = useState<string | null>(null);

  async function handleEvaluate() {
    setEvaluating(true);
    setErrMsg(null);
    setActionMsg(null);
    try {
      const res = await evaluateEmergency({
        origin: selectedOrigin.coords,
        origin_label: selectedOrigin.label,
        notes,
        vitals: {
          bp_systolic: bpSystolic ? Number(bpSystolic) : undefined,
          spo2: spo2 ? Number(spo2) : undefined,
        },
      });
      setEvalResult(res);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setEvaluating(false);
    }
  }

  async function handleDispatch(hospitalId: string, isOverride: boolean) {
    if (!evalResult) return;
    setDispatchingId(hospitalId);
    setErrMsg(null);
    try {
      const ec = await dispatchEmergency({
        origin: selectedOrigin.coords,
        origin_label: selectedOrigin.label,
        notes,
        vitals: {
          bp_systolic: bpSystolic ? Number(bpSystolic) : undefined,
          spo2: spo2 ? Number(spo2) : undefined,
        },
        triage: evalResult.triage,
        selected_hospital_id: hospitalId,
        recommendations: evalResult.recommendations,
        override_reason: isOverride
          ? overrideReason || "Dispatcher clinical override"
          : undefined,
        minutes_saved: evalResult.estimated_minutes_saved,
        secondary_transfer_avoided: evalResult.secondary_transfer_avoided,
        nearest_comparison: evalResult.nearest_comparison,
      });
      setActionMsg(
        `Dispatched ${ec.ambulance_call_sign} to ${ec.assigned_hospital_name} (Case ${ec.id}) — ER pre-alert sent!`
      );
      setEvalResult(null);
      setOverrideReason("");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setDispatchingId(null);
    }
  }

  async function togglePeakHour() {
    if (!snapshot) return;
    const updated = await setSimEnvironment({
      peak_hour_active: !snapshot.sim_state.peak_hour_active,
    });
    setSnapshot(updated);
  }

  async function toggleMonsoon() {
    if (!snapshot) return;
    const updated = await setSimEnvironment({
      monsoon_active: !snapshot.sim_state.monsoon_active,
    });
    setSnapshot(updated);
  }

  async function toggleFloodZone(zoneId: string, active: boolean) {
    const updated = await setSimEnvironment({
      flood_zone_id: zoneId,
      flood_active: !active,
    });
    setSnapshot(updated);
  }

  async function handleReset() {
    const updated = await resetDemo();
    setSnapshot(updated);
    setEvalResult(null);
    setActionMsg("Demo reset to clean Mumbai baseline.");
  }

  const hospitals = snapshot?.hospitals || [];
  const floodZones = snapshot?.flood_zones || [];
  const ambulances = snapshot?.ambulances || [];
  const cases = snapshot?.cases || [];
  const metrics = snapshot?.impact_metrics;

  return (
    <div className="space-y-8 py-4">
      {/* Header + Live Status */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5A5870]">
            Emergency Operations Center · Mumbai
          </span>
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl mt-1">
            108 Golden-Hour Dispatch
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border-[2px] border-[#17151F] px-3.5 py-1.5 text-xs font-bold ${
              connected ? "bg-[#B9E4A1]" : "bg-[#F2A58B]"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#17151F]" />
            {connected ? "Live Stream Connected" : "Reconnecting..."}
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="btn-secondary text-xs py-2 px-4"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reset Demo
          </button>
        </div>
      </div>

      {(streamErr || errMsg) && (
        <div className="rounded-[20px] bg-[#FDECEC] border-[3px] border-[#D64545] p-4 text-sm font-semibold text-[#D64545]">
          {errMsg || `Backend unreachable (${streamErr}). Start Go (:8080) & FastAPI (:8001).`}
        </div>
      )}

      {actionMsg && (
        <div className="rounded-[20px] bg-[#B9E4A1] border-[3px] border-[#17151F] p-4 text-sm font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{actionMsg}</span>
          </div>
          <Link href="/ambulance" className="underline text-xs shrink-0">
            Open Crew Console →
          </Link>
        </div>
      )}

      {/* 4 KPI Tiles (Strict design.md one-pastel-per-card) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-pastel bg-[#B9E4A1] py-4 px-5">
          <span className="text-xs font-bold uppercase tracking-wider text-[#17151F]/70">
            Minutes Saved
          </span>
          <div className="font-display font-extrabold text-3xl mt-1">
            {metrics?.total_minutes_saved ?? 0}m
          </div>
        </div>
        <div className="card-pastel bg-[#A8CCF4] py-4 px-5">
          <span className="text-xs font-bold uppercase tracking-wider text-[#17151F]/70">
            Active Dispatches
          </span>
          <div className="font-display font-extrabold text-3xl mt-1">
            {metrics?.active_cases ?? 0}
          </div>
        </div>
        <div className="card-pastel bg-[#F9D56E] py-4 px-5">
          <span className="text-xs font-bold uppercase tracking-wider text-[#17151F]/70">
            Transfers Avoided
          </span>
          <div className="font-display font-extrabold text-3xl mt-1">
            {metrics?.secondary_transfers_avoided ?? 0}
          </div>
        </div>
        <div className="card-pastel bg-[#F2A58B] py-4 px-5">
          <span className="text-xs font-bold uppercase tracking-wider text-[#17151F]/70">
            Auto-Diversions
          </span>
          <div className="font-display font-extrabold text-3xl mt-1">
            {metrics?.auto_diversions_executed ?? 0}
          </div>
        </div>
      </div>

      {/* Main Split Grid: Intake + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Emergency Intake */}
        <div className="lg:col-span-5 space-y-6">
          <div className="card-brutal space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-xl">
                1. Emergency Call Intake
              </h2>
              <span className="font-mono-chip text-xs bg-[#FDF1D0] border border-[#17151F] px-2.5 py-0.5 rounded-full">
                AI TRIAGE
              </span>
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#5A5870] block mb-2">
                Pickup Location (Mumbai)
              </label>
              <div className="flex flex-wrap gap-2">
                {ORIGIN_PRESETS.map((loc) => {
                  const active = selectedOrigin.label === loc.label;
                  return (
                    <button
                      key={loc.label}
                      type="button"
                      onClick={() => setSelectedOrigin(loc)}
                      className={active ? "chip-active text-xs" : "chip-clay text-xs"}
                    >
                      {loc.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#5A5870] block mb-2">
                Quick Clinical Presets
              </label>
              <div className="flex flex-wrap gap-2">
                {SCENARIO_PRESETS.map((sc) => (
                  <button
                    key={sc.label}
                    type="button"
                    onClick={() => {
                      setNotes(sc.notes);
                      setBpSystolic(String(sc.bp));
                      setSpo2(String(sc.spo2));
                    }}
                    className="chip-clay text-xs"
                  >
                    <Sparkles className="w-3 h-3 text-[#6E56D9]" />
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#5A5870] block mb-1.5">
                Caller / Paramedic Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-clay w-full border-[2px] border-[#17151F]"
                placeholder="e.g., 58M chest pain, sweating near Andheri East"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#5A5870] block mb-1">
                  Systolic BP (mmHg)
                </label>
                <input
                  type="number"
                  value={bpSystolic}
                  onChange={(e) => setBpSystolic(e.target.value)}
                  className="input-clay w-full border-[2px] border-[#17151F]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#5A5870] block mb-1">
                  SpO2 (%)
                </label>
                <input
                  type="number"
                  value={spo2}
                  onChange={(e) => setSpo2(e.target.value)}
                  className="input-clay w-full border-[2px] border-[#17151F]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={evaluating || !notes.trim()}
              onClick={handleEvaluate}
              className="btn-primary w-full"
            >
              <Zap className="w-4 h-4" />
              <span>
                {evaluating
                  ? "Evaluating Ready Hospitals..."
                  : "Find Ready Hospital"}
              </span>
            </button>
          </div>

          {/* Simulation Controls Card */}
          <div className="card-brutal space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-lg">
                Mumbai Condition Simulators
              </h3>
              <span className="text-[11px] font-bold uppercase text-[#5A5870]">
                Simulated Feeds
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={togglePeakHour}
                className={
                  snapshot?.sim_state.peak_hour_active
                    ? "chip-active text-xs"
                    : "chip-clay text-xs"
                }
              >
                <Clock className="w-3.5 h-3.5" />
                Peak-Hour Rush (WEH/EEH/LBS)
              </button>
              <button
                type="button"
                onClick={toggleMonsoon}
                className={
                  snapshot?.sim_state.monsoon_active
                    ? "chip-active text-xs"
                    : "chip-clay text-xs"
                }
              >
                <CloudRain className="w-3.5 h-3.5" />
                Heavy Monsoon Alert
              </button>
            </div>

            <div className="pt-1">
              <div className="text-xs font-bold text-[#5A5870] mb-1.5">
                Waterlogging Hotspots (Click to toggle closure):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {floodZones.map((fz) => (
                  <button
                    key={fz.id}
                    type="button"
                    onClick={() => toggleFloodZone(fz.id, fz.active)}
                    className={`rounded-full px-3 py-1 text-xs font-bold border-[2px] border-[#17151F] transition ${
                      fz.active
                        ? "bg-[#F2A58B] text-[#17151F]"
                        : "bg-white text-[#5A5870]"
                    }`}
                  >
                    {fz.active ? "🌊 " : ""}
                    {fz.name.split(" (")[0]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Map + AI Recommendations */}
        <div className="lg:col-span-7 space-y-6">
          <div className="card-brutal p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="font-display font-extrabold text-lg">
                Live Mumbai Readiness &amp; Routing Map
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#B9E4A1] border border-[#17151F]" />
                  Ready
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#F9D56E] border border-[#17151F]" />
                  Manual Feed
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#F2A58B] border border-[#17151F]" />
                  No Live Feed
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#D64545] border border-[#17151F]" />
                  ICU Full
                </span>
              </div>
            </div>

            <MumbaiMap
              hospitals={hospitals}
              floodZones={floodZones}
              ambulances={ambulances}
              activeCases={cases}
              recommendations={evalResult?.recommendations}
              selectedOrigin={selectedOrigin.coords}
            />
          </div>

          {/* AI Triage + Ranked Top-3 Recommendations */}
          {evalResult && (
            <div className="space-y-4">
              {/* Lavender AI Insight Box */}
              <div className="card-pastel bg-[#C3B1F5] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-extrabold border-[2px] border-[#17151F]">
                    <Sparkles className="w-3.5 h-3.5 text-[#6E56D9]" />
                    AI Triage · {evalResult.triage.severity} ·{" "}
                    {evalResult.triage.category}
                  </div>
                  <span className="font-mono-chip text-xs bg-white px-2.5 py-1 rounded-full border border-[#17151F]">
                    DPDP MINIMIZED
                  </span>
                </div>
                <p className="font-bold text-sm">
                  {evalResult.triage.dpdp_clinical_summary}
                </p>
                <p className="text-xs font-medium">
                  <strong>Why not nearest?</strong>{" "}
                  {evalResult.nearest_comparison}
                </p>
                {evalResult.stabilize_first_alert && (
                  <div className="rounded-xl bg-[#FDF1D0] border-[2px] border-[#17151F] p-3 text-xs space-y-2">
                    <div className="font-bold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#D64545]" />
                      <span>{evalResult.stabilize_first_alert}</span>
                    </div>
                    {evalResult.stabilize_plan && (
                      <div className="bg-white rounded-xl border border-[#17151F] p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono-chip text-[10px] font-bold bg-[#B9E4A1] px-2 py-0.5 rounded-full border border-[#17151F] mr-2">
                            2-TIER SPLIT PLAN
                          </span>
                          <span className="font-semibold">
                            {evalResult.stabilize_plan.rationale}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleDispatch(
                              evalResult.stabilize_plan!.stabilize_hospital_id,
                              true
                            )
                          }
                          className="btn-secondary text-xs py-1.5 px-3"
                        >
                          Route to Stabilization ER (
                          {evalResult.stabilize_plan.stabilize_eta_min}m)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Top-3 Ranked Hospital Cards */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-extrabold text-xl">
                    Top-3 Ready Hospitals
                  </h3>
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Optional crew/dispatcher override reason..."
                    className="input-clay text-xs py-1.5 px-3 w-64 border border-[#17151F]"
                  />
                </div>

                {evalResult.recommendations.map((rec, idx) => (
                  <div
                    key={rec.hospital_id}
                    className={`card-brutal p-5 space-y-3 ${
                      idx === 0 ? "bg-[#FFFFFF]" : "bg-white/95"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[#F9D56E] border-[2px] border-[#17151F] px-3 py-0.5 text-xs font-extrabold">
                            #{rec.rank} · Score {rec.composite_score}
                          </span>
                          <span className="font-mono-chip text-xs bg-[#F5F1E8] px-2.5 py-0.5 rounded-full border border-[#17151F]">
                            {rec.hospital_type} · Ward {rec.ward}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold border border-[#17151F] ${
                              rec.fallback_used
                                ? "bg-[#F2A58B]"
                                : rec.confidence_label === "HIGH_LIVE"
                                ? "bg-[#B9E4A1]"
                                : "bg-[#FDF1D0]"
                            }`}
                          >
                            {rec.fallback_used
                              ? "Estimated (No Live Feed)"
                              : rec.confidence_label === "HIGH_LIVE"
                              ? "Live Feed"
                              : "Manual Check-in"}
                          </span>
                        </div>
                        <h4 className="font-display font-extrabold text-lg mt-2">
                          {rec.hospital_name}
                        </h4>
                      </div>

                      <div className="text-right">
                        <div className="font-display font-extrabold text-2xl">
                          {rec.eta_p50_min} min
                        </div>
                        <div className="text-xs text-[#5A5870]">
                          {rec.distance_km} km · P90 {rec.eta_p90_min}m ·{" "}
                          {rec.routing_source === "OSRM_PUBLIC"
                            ? "OSM/OSRM"
                            : "Corridor Graph"}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 text-xs font-semibold">
                      <span className="rounded-full bg-[#F5F1E8] px-3 py-1">
                        ICU Free: <strong>{rec.effective_icu_beds}</strong>
                      </span>
                      <span className="rounded-full bg-[#F5F1E8] px-3 py-1">
                        ER Beds: <strong>{rec.er_beds_available}</strong>
                      </span>
                      <span className="rounded-full bg-[#F5F1E8] px-3 py-1">
                        Vents: <strong>{rec.ventilators_available}</strong>
                      </span>
                      <span className="rounded-full bg-[#F5F1E8] px-3 py-1">
                        Delay Risk: <strong>{rec.delay_risk}</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {rec.reasons.map((r) => (
                        <span
                          key={r}
                          className="rounded-full bg-[#B9E4A1]/60 border border-[#17151F] px-2.5 py-0.5 font-medium"
                        >
                          ✓ {r}
                        </span>
                      ))}
                      {rec.warnings.map((w) => (
                        <span
                          key={w}
                          className="rounded-full bg-[#FDECEC] border border-[#D64545] text-[#D64545] px-2.5 py-0.5 font-semibold"
                        >
                          ⚠ {w}
                        </span>
                      ))}
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={dispatchingId === rec.hospital_id}
                        onClick={() => handleDispatch(rec.hospital_id, idx > 0)}
                        className={idx === 0 ? "btn-primary" : "btn-secondary"}
                      >
                        <span>
                          {dispatchingId === rec.hospital_id
                            ? "Dispatching..."
                            : idx === 0
                            ? "Dispatch & Send Pre-Alert"
                            : "Override & Dispatch Here"}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Dispatches & Live Pre-Alert Stream */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-2xl">
            Active Dispatches &amp; Pre-Alert Log
          </h2>
          <span className="text-xs font-semibold text-[#5A5870]">
            Auto-advances every 2s · Triggers mid-route diversion if ICU beds hit 0
          </span>
        </div>

        {cases.length === 0 ? (
          <div className="card-brutal bg-[#FDF1D0] text-sm font-medium text-[#5A5870]">
            No active dispatches yet. Evaluate an emergency above and click{" "}
            <strong>Dispatch &amp; Send Pre-Alert</strong> to watch live routing,
            ER pre-alerts, and ambulance movement.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {cases.map((c) => (
              <div key={c.id} className="card-brutal space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-chip text-xs font-bold bg-[#F9D56E] border-[2px] border-[#17151F] px-2.5 py-0.5 rounded-full">
                        {c.id}
                      </span>
                      <span className="font-mono-chip text-xs bg-[#A8CCF4] border border-[#17151F] px-2.5 py-0.5 rounded-full">
                        {c.ambulance_call_sign}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold border border-[#17151F] ${
                          c.status === "DIVERTED"
                            ? "bg-[#F2A58B]"
                            : c.status === "ARRIVED"
                            ? "bg-[#B9E4A1]"
                            : "bg-[#FDF1D0]"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <h3 className="font-display font-extrabold text-lg mt-2">
                      → {c.assigned_hospital_name}
                    </h3>
                    <p className="text-xs text-[#5A5870] mt-0.5">
                      {c.triage.dpdp_clinical_summary}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-display font-extrabold text-2xl">
                      {c.status === "ARRIVED" ? "Arrived" : `${c.eta_min}m`}
                    </div>
                    <div className="text-[11px] font-bold text-[#5A5870]">
                      {c.pre_alert_ack ? "✓ ER Ack" : "Awaiting ER Ack"}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F5F1E8] p-3 space-y-1.5 max-h-32 overflow-y-auto text-xs">
                  {c.pre_alert_events
                    .slice()
                    .reverse()
                    .map((ev, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="font-mono-chip text-[10px] bg-white px-1.5 py-0.5 rounded border border-[#17151F] shrink-0">
                          {ev.kind}
                        </span>
                        <span>{ev.message}</span>
                      </div>
                    ))}
                </div>

                {c.green_corridor && c.green_corridor.length > 0 && (
                  <div className="rounded-2xl bg-[#FDF1D0] border-[2px] border-[#17151F] p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>🚦 Mumbai Police Green Corridor</span>
                      <span className="font-mono-chip text-[10px] bg-white px-2 py-0.5 rounded-full border border-[#17151F]">
                        ROUTE ONLY · NO CLINICAL DATA
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.green_corridor.map((j) => (
                        <button
                          key={j.junction_id}
                          type="button"
                          disabled={j.status === "CLEARED" || c.status === "ARRIVED"}
                          onClick={() =>
                            clearCorridorJunction(c.id, j.junction_id)
                          }
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold border border-[#17151F] transition ${
                            j.status === "CLEARED"
                              ? "bg-[#B9E4A1] cursor-default"
                              : "bg-white hover:bg-[#F9D56E] cursor-pointer"
                          }`}
                        >
                          {j.status === "CLEARED" ? "✓ " : `T+${j.eta_window_min}m · `}
                          {j.junction_name.split(" (")[0]}
                          {j.status !== "CLEARED" && " · Tap Clear"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <span className="font-semibold text-[#5A5870]">
                    {c.secondary_transfer_avoided && (
                      <span className="inline-flex items-center gap-1 text-[#17151F]">
                        <ShieldAlert className="w-3.5 h-3.5 text-[#6E56D9]" />
                        Saved ~{c.minutes_saved}m vs nearest
                      </span>
                    )}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setInspectCaseId(c.id)}
                      className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
                    >
                      <span>DPDP &amp; Provenance</span>
                    </button>
                    <Link
                      href={`/family/${c.family_token}`}
                      className="inline-flex items-center gap-1 font-bold underline"
                    >
                      <span>Family Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                    <Link
                      href="/hospital"
                      className="inline-flex items-center gap-1 font-bold underline"
                    >
                      <span>Hospital ER →</span>
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <DPDPInspectorModal
        caseId={inspectCaseId}
        onClose={() => setInspectCaseId(null)}
      />
    </div>
  );
}

