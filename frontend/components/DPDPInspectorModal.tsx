"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Code2, Database, Lock, ShieldCheck, X } from "lucide-react";
import { fetchDPDPInspector } from "@/lib/api";
import type { DPDPInspectorView } from "@/lib/types";

interface DPDPInspectorModalProps {
  caseId: string | null;
  onClose: () => void;
}

export function DPDPInspectorModal({
  caseId,
  onClose,
}: DPDPInspectorModalProps) {
  const [data, setData] = useState<DPDPInspectorView | null>(null);
  const [loading, setLoading] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    if (!caseId) return;
    setLoading(true);
    setShowRawJson(false);
    fetchDPDPInspector(caseId)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [caseId]);

  if (!caseId) return null;

  const h = data?.hospital_payload;
  const f = data?.family_payload;

  return (
    <div className="fixed inset-0 z-50 bg-[#17151F]/55 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] overflow-y-auto bg-[#F5F1E8] border-[3px] border-[#17151F] rounded-[28px] shadow-[8px_8px_0_0_#17151F] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF1D0] border-[2px] border-[#17151F] px-3 py-0.5 text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              India DPDP Act 2023 &amp; Data Provenance
            </span>
            <h2 className="font-display font-extrabold text-2xl mt-2">
              Live Privacy &amp; Access Inspector · {caseId}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white border-[3px] border-[#17151F] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading || !data || !h || !f ? (
          <div className="card-brutal text-center font-bold py-8">
            Loading live role-scoped views...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Side-by-side Human-Readable Privacy Comparison */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Hospital ER View */}
              <div className="card-brutal bg-[#C3B1F5]/35 space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-extrabold text-base">
                    Hospital ER Pre-Alert View
                  </span>
                  <span className="font-mono-chip text-[10px] font-bold bg-white border border-[#17151F] px-2.5 py-0.5 rounded-full">
                    MINIMIZED CLINICAL
                  </span>
                </div>

                <div className="bg-white rounded-2xl border-[2px] border-[#17151F] divide-y divide-[#17151F]/15 text-xs">
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#5A5870] font-semibold">Case &amp; Unit</span>
                    <span className="font-mono-chip font-bold">
                      {h.case_id} · {h.ambulance_call_sign}
                    </span>
                  </div>
                  <div className="p-3 space-y-1">
                    <div className="text-[#5A5870] font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#17151F]" />
                      <span>De-identified Clinical Summary</span>
                    </div>
                    <div className="font-bold text-[#17151F]">
                      {h.dpdp_clinical_summary}
                    </div>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#5A5870] font-semibold">Prep Required</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {h.required_capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="rounded-full bg-[#FDF1D0] border border-[#17151F] px-2 py-0.5 text-[10px] font-bold"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2 bg-[#FDECEC]/60 rounded-b-2xl">
                    <span className="text-[#D64545] font-bold">
                      Name / Phone / Aadhaar
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#D64545] text-[#D64545] px-2.5 py-0.5 text-[10px] font-bold">
                      <Lock className="w-3 h-3" />
                      Never Collected
                    </span>
                  </div>
                </div>
              </div>

              {/* Family Public View */}
              <div className="card-brutal bg-[#A8CCF4]/35 space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-extrabold text-base flex items-center gap-1.5">
                    <Lock className="w-4 h-4" />
                    Family Public Tracker View
                  </span>
                  <span className="font-mono-chip text-[10px] font-bold bg-[#B9E4A1] border border-[#17151F] px-2.5 py-0.5 rounded-full">
                    ZERO PII / ZERO CLINICAL
                  </span>
                </div>

                <div className="bg-white rounded-2xl border-[2px] border-[#17151F] divide-y divide-[#17151F]/15 text-xs">
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#5A5870] font-semibold">Destination</span>
                    <span className="font-bold text-right">
                      {f.hospital_name} (Ward {f.ward})
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#5A5870] font-semibold">Live ETA &amp; Status</span>
                    <span className="font-mono-chip font-bold">
                      {f.eta_min} min · {f.status}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-[#5A5870] font-semibold">Journey Milestones</span>
                    <span className="font-semibold text-right">
                      {f.milestones.join(" → ")}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2 bg-[#B9E4A1]/35 rounded-b-2xl">
                    <span className="font-bold text-[#17151F]">
                      Diagnosis, Vitals &amp; Identity
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#17151F] px-2.5 py-0.5 text-[10px] font-bold">
                      <Lock className="w-3 h-3" />
                      Redacted at API Layer
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Optional Raw API Payload Toggle */}
            <div>
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="chip-clay text-xs font-bold border border-[#17151F]"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>
                  {showRawJson
                    ? "Hide Raw Wire Payloads"
                    : "Show Raw Wire Payloads (Technical Audit)"}
                </span>
              </button>

              {showRawJson && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                  <pre className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3 text-[11px] font-mono-chip overflow-x-auto max-h-48">
                    {JSON.stringify(h, null, 2)}
                  </pre>
                  <pre className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3 text-[11px] font-mono-chip overflow-x-auto max-h-48">
                    {JSON.stringify(f, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* DPDP Audit Trail */}
            <div className="card-brutal p-4 space-y-2">
              <div className="font-display font-extrabold text-base">
                DPDP Access &amp; Consent Audit Trail
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs">
                {data.audit_trail.map((ev, i) => (
                  <div
                    key={i}
                    className="bg-[#F5F1E8] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono-chip font-bold bg-white border border-[#17151F] px-2 py-0.5 rounded-full mr-2">
                        {ev.actor_role}
                      </span>
                      <strong>{ev.action}</strong> — {ev.dpdp_note}
                    </div>
                    <span className="text-[11px] text-[#5A5870]">
                      Scope: {ev.data_scope}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Real vs Simulated Data Provenance */}
            <div className="card-brutal bg-[#FDF1D0] p-4 space-y-2">
              <div className="font-display font-extrabold text-base flex items-center gap-2">
                <Database className="w-4 h-4" />
                <span>Real Public Baselines vs. Simulated Telemetry</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {data.data_provenance.map((item) => (
                  <div
                    key={item.dataset}
                    className="bg-white rounded-xl border border-[#17151F] p-2.5 flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold">{item.dataset}</div>
                      <div className="text-[#5A5870]">{item.source}</div>
                    </div>
                    <span
                      className={`font-mono-chip text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#17151F] shrink-0 ${
                        item.category === "REAL_PUBLIC_BASELINE"
                          ? "bg-[#B9E4A1]"
                          : "bg-[#F9D56E]"
                      }`}
                    >
                      {item.category === "REAL_PUBLIC_BASELINE"
                        ? "REAL"
                        : "SIMULATED"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
