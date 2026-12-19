"use client";

import { useEffect, useState } from "react";
import { Database, Lock, ShieldCheck, X } from "lucide-react";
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

  useEffect(() => {
    if (!caseId) return;
    setLoading(true);
    fetchDPDPInspector(caseId)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [caseId]);

  if (!caseId) return null;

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
              Live Privacy &amp; Payload Inspector · {caseId}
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

        {loading || !data ? (
          <div className="card-brutal text-center font-bold py-8">
            Loading live role-scoped payloads...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Side-by-side Role Payloads */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="card-brutal bg-[#C3B1F5]/35 space-y-2 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">
                    Hospital ER Pre-Alert Payload
                  </span>
                  <span className="font-mono-chip text-[10px] bg-white border border-[#17151F] px-2 py-0.5 rounded-full">
                    MINIMIZED CLINICAL
                  </span>
                </div>
                <pre className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3 text-[11px] font-mono-chip overflow-x-auto max-h-56">
                  {JSON.stringify(data.hospital_payload, null, 2)}
                </pre>
              </div>

              <div className="card-brutal bg-[#A8CCF4]/35 space-y-2 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    Family Public Tracker Payload
                  </span>
                  <span className="font-mono-chip text-[10px] bg-[#B9E4A1] border border-[#17151F] px-2 py-0.5 rounded-full">
                    ZERO PII / ZERO CLINICAL
                  </span>
                </div>
                <pre className="bg-white rounded-2xl border-[2px] border-[#17151F] p-3 text-[11px] font-mono-chip overflow-x-auto max-h-56">
                  {JSON.stringify(data.family_payload, null, 2)}
                </pre>
              </div>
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

