"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Navigation,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  divertCase,
  markCaseArrived,
  sendCaseVitals,
  useSnapshotStream,
} from "@/lib/api";
import type { EmergencyCase, Vitals } from "@/lib/types";

const CACHE_KEY = "greenalert_crew_case_cache";
const QUEUE_KEY = "greenalert_crew_vitals_queue";

interface QueuedVital {
  caseId: string;
  vitals: Vitals;
  note: string;
  queuedAt: string;
}

export default function AmbulancePage() {
  const [tunnelOffline, setTunnelOffline] = useState(false);
  const { snapshot, connected } = useSnapshotStream(tunnelOffline);

  const [cachedCase, setCachedCase] = useState<EmergencyCase | null>(null);
  const [queuedVitals, setQueuedVitals] = useState<QueuedVital[]>([]);
  const [offlineEta, setOfflineEta] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Load initial local cache & offline vitals queue
  useEffect(() => {
    try {
      const rawCase = localStorage.getItem(CACHE_KEY);
      if (rawCase) {
        const parsed = JSON.parse(rawCase) as EmergencyCase;
        setCachedCase(parsed);
        setOfflineEta(parsed.eta_min);
      }
      const rawQueue = localStorage.getItem(QUEUE_KEY);
      if (rawQueue) setQueuedVitals(JSON.parse(rawQueue));
    } catch {
      // ignore storage errors
    }
  }, []);

  const liveCase =
    snapshot?.cases.find((c) => c.status !== "ARRIVED") ||
    snapshot?.cases[0] ||
    null;

  // Keep local tunnel cache updated whenever online snapshot updates
  useEffect(() => {
    if (!tunnelOffline && liveCase) {
      setCachedCase(liveCase);
      setOfflineEta(liveCase.eta_min);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(liveCase));
      } catch {
        // ignore quota errors
      }
    }
  }, [liveCase, tunnelOffline]);

  // Simulate local ETA countdown while inside a tunnel
  useEffect(() => {
    if (!tunnelOffline) return;
    const timer = setInterval(() => {
      setOfflineEta((prev) =>
        prev === null ? null : Math.max(0, Math.round((prev - 0.1) * 10) / 10)
      );
    }, 3000);
    return () => clearInterval(timer);
  }, [tunnelOffline]);

  // Flush queued vitals automatically upon exiting tunnel
  useEffect(() => {
    if (tunnelOffline || queuedVitals.length === 0) return;
    let active = true;
    (async () => {
      for (const item of queuedVitals) {
        await sendCaseVitals(item.caseId, item.vitals, item.note).catch(
          () => null
        );
      }
      if (!active) return;
      setQueuedVitals([]);
      localStorage.removeItem(QUEUE_KEY);
      setStatusNotice(
        `Reconnected: synced ${queuedVitals.length} queued vitals update(s) to Hospital ER.`
      );
    })();
    return () => {
      active = false;
    };
  }, [tunnelOffline, queuedVitals]);

  const activeCase = tunnelOffline ? cachedCase : liveCase || cachedCase;
  const displayEta = tunnelOffline
    ? offlineEta ?? activeCase?.eta_min ?? 0
    : activeCase?.eta_min ?? 0;

  async function handleSendVitals(vitals: Vitals, note: string) {
    if (!activeCase) return;
    if (tunnelOffline) {
      const next = [
        ...queuedVitals,
        {
          caseId: activeCase.id,
          vitals,
          note: `${note} [Queued in Tunnel]`,
          queuedAt: new Date().toISOString(),
        },
      ];
      setQueuedVitals(next);
      localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
      setStatusNotice(
        "Tunnel offline: vitals saved locally & queued for auto-sync on reconnect."
      );
      return;
    }

    setBusy(true);
    try {
      await sendCaseVitals(activeCase.id, vitals, note);
      setStatusNotice("Vitals delta sent to receiving ER.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDivert() {
    if (!activeCase || tunnelOffline) return;
    setBusy(true);
    try {
      const updated = await divertCase(
        activeCase.id,
        "Crew requested emergency diversion en route"
      );
      setStatusNotice(
        `Diverted to backup ready hospital: ${updated.assigned_hospital_name}`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleArrived() {
    if (!activeCase || tunnelOffline) return;
    setBusy(true);
    try {
      await markCaseArrived(activeCase.id);
      setStatusNotice("Arrival confirmed — bed lock released & handoff logged.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 py-4 max-w-4xl mx-auto">
      {/* Header + Tunnel Simulator */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5A5870]">
            Mobile Crew Console · Offline-Resilient
          </span>
          <h1 className="font-display font-extrabold text-3xl mt-1">
            Ambulance Crew View
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setTunnelOffline((v) => !v)}
          className={
            tunnelOffline
              ? "btn-primary bg-[#D64545] shadow-[0_4px_0_0_#17151F]"
              : "btn-secondary"
          }
        >
          {tunnelOffline ? (
            <>
              <WifiOff className="w-4 h-4" />
              <span>Tunnel Offline (Tap to Reconnect)</span>
            </>
          ) : (
            <>
              <Wifi className="w-4 h-4" />
              <span>Simulate Tunnel Network Drop</span>
            </>
          )}
        </button>
      </div>

      {tunnelOffline && (
        <div className="rounded-[24px] bg-[#FDF1D0] border-[3px] border-[#17151F] p-4 flex items-start gap-3">
          <WifiOff className="w-5 h-5 shrink-0 text-[#D64545] mt-0.5" />
          <div className="text-sm">
            <strong>Tunnel / Underpass Offline Mode Active:</strong> Live
            network disconnected. Crew console is running on cached route &amp;
            pre-computed Top-3 backup hospitals. Queued vitals ({queuedVitals.length})
            will sync automatically upon reconnect.
          </div>
        </div>
      )}

      {statusNotice && (
        <div className="rounded-[20px] bg-[#B9E4A1] border-[3px] border-[#17151F] p-3.5 text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {!activeCase ? (
        <div className="card-brutal bg-[#FDF1D0] space-y-4 text-center py-10">
          <Ambulance className="w-10 h-10 mx-auto" />
          <h2 className="font-display font-extrabold text-2xl">
            No Active Dispatch Assigned
          </h2>
          <p className="text-sm text-[#5A5870] max-w-md mx-auto">
            Start a dispatch from the 108 Command Center to stream live routes,
            ER pre-alert status, and cached tunnel backups here.
          </p>
          <Link href="/dispatch" className="btn-primary">
            Go to 108 Dispatch →
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Primary Destination Card */}
          <div className="card-pastel bg-[#A8CCF4] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-chip text-xs font-bold bg-white border-[2px] border-[#17151F] px-3 py-0.5 rounded-full">
                    {activeCase.ambulance_call_sign}
                  </span>
                  <span className="font-mono-chip text-xs font-bold bg-[#F9D56E] border-[2px] border-[#17151F] px-3 py-0.5 rounded-full">
                    {activeCase.id} · {activeCase.status}
                  </span>
                  <span className="text-xs font-bold bg-white/80 px-2.5 py-0.5 rounded-full">
                    {connected && !tunnelOffline ? "Live Sync" : "Cached Local"}
                  </span>
                </div>
                <h2 className="font-display font-extrabold text-2xl sm:text-3xl mt-3">
                  {activeCase.assigned_hospital_name}
                </h2>
                <p className="text-sm font-semibold mt-1">
                  {activeCase.triage.dpdp_clinical_summary}
                </p>
              </div>

              <div className="bg-white border-[3px] border-[#17151F] rounded-[22px] px-5 py-3 text-center shadow-[4px_4px_0_0_#17151F]">
                <div className="text-[11px] font-bold uppercase text-[#5A5870]">
                  ETA
                </div>
                <div className="font-display font-extrabold text-3xl">
                  {activeCase.status === "ARRIVED" ? "0m" : `${displayEta}m`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-bold">
              {activeCase.triage.required_capabilities.map((cap) => (
                <span
                  key={cap}
                  className="rounded-full bg-white border-[2px] border-[#17151F] px-3 py-1"
                >
                  {cap}
                </span>
              ))}
              <span className="rounded-full bg-[#B9E4A1] border-[2px] border-[#17151F] px-3 py-1">
                {activeCase.pre_alert_ack
                  ? "✓ Receiving ER Ready"
                  : "Pre-Alert Transmitted"}
              </span>
            </div>

            {activeCase.green_corridor && activeCase.green_corridor.length > 0 && (
              <div className="rounded-2xl bg-white border-[2px] border-[#17151F] p-3 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A5870]">
                  Mumbai Police Green Corridor Status
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeCase.green_corridor.map((j) => (
                    <span
                      key={j.junction_id}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold border border-[#17151F] ${
                        j.status === "CLEARED" ? "bg-[#B9E4A1]" : "bg-[#FDF1D0]"
                      }`}
                    >
                      {j.status === "CLEARED" ? "✓ Cleared: " : `T+${j.eta_window_min}m: `}
                      {j.junction_name.split(" (")[0]}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Big Crew Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  handleSendVitals(
                    { bp_systolic: 78, spo2: 87, heart_rate: 128, gcs: 11 },
                    "Hypotensive deterioration"
                  )
                }
                className="btn-secondary text-sm py-3"
              >
                <AlertTriangle className="w-4 h-4 text-[#D64545]" />
                <span>Send Deterioration Vitals</span>
              </button>

              <button
                type="button"
                disabled={busy || tunnelOffline || activeCase.status === "ARRIVED"}
                onClick={handleDivert}
                className="btn-secondary text-sm py-3"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Request Diversion</span>
              </button>

              <button
                type="button"
                disabled={busy || tunnelOffline || activeCase.status === "ARRIVED"}
                onClick={handleArrived}
                className="btn-primary text-sm py-3"
              >
                <Navigation className="w-4 h-4" />
                <span>Mark Arrived at ER</span>
              </button>
            </div>
          </div>

          {/* Cached Top-3 Backups (Always visible even inside tunnels) */}
          <div className="card-brutal space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-xl">
                Cached Top-3 Ready Backups (Tunnel Safe)
              </h3>
              <span className="font-mono-chip text-xs bg-[#FDF1D0] px-2.5 py-0.5 rounded-full border border-[#17151F]">
                OFFLINE SNAPSHOT
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {activeCase.backups?.map((b) => (
                <div
                  key={b.hospital_id}
                  className={`rounded-2xl border-[2px] border-[#17151F] p-4 space-y-1.5 ${
                    b.hospital_id === activeCase.assigned_hospital_id
                      ? "bg-[#B9E4A1]"
                      : "bg-[#F5F1E8]"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>#{b.rank} · {b.ward}</span>
                    <span>{b.eta_p50_min}m</span>
                  </div>
                  <div className="font-display font-bold text-sm">
                    {b.hospital_name}
                  </div>
                  <div className="text-xs text-[#5A5870]">
                    ICU Free: {b.effective_icu_beds} · Vents:{" "}
                    {b.ventilators_available}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

