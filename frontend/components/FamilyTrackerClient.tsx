"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  HeartHandshake,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { fetchFamilyTracker, fetchSnapshot } from "@/lib/api";
import type { FamilyTrackerView } from "@/lib/types";

export function FamilyTrackerClient() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "demo";

  const [tracker, setTracker] = useState<FamilyTrackerView | null>(null);
  const [loading, setLoading] = useState(true);
  const [noActiveDemo, setNoActiveDemo] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        let targetToken = token;
        if (token === "demo") {
          const snap = await fetchSnapshot();
          const firstCase = snap.cases[0];
          if (!firstCase) {
            if (active) {
              setNoActiveDemo(true);
              setLoading(false);
            }
            return;
          }
          targetToken = firstCase.family_token;
        }
        const view = await fetchFamilyTracker(targetToken);
        if (active) {
          setTracker(view);
          setNoActiveDemo(false);
          setLoading(false);
        }
      } catch {
        if (active) {
          setNoActiveDemo(true);
          setLoading(false);
        }
      }
    }

    load();
    const interval = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token]);

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-12">
        <div className="card-brutal text-center font-bold">
          Loading live ambulance status...
        </div>
      </div>
    );
  }

  if (noActiveDemo || !tracker) {
    return (
      <div className="max-w-xl mx-auto py-10">
        <div className="card-brutal bg-[#FDF1D0] text-center space-y-4">
          <HeartHandshake className="w-10 h-10 mx-auto" />
          <h1 className="font-display font-extrabold text-2xl">
            No Active Family Tracking Link Yet
          </h1>
          <p className="text-sm text-[#5A5870]">
            Dispatch an emergency from the 108 Command Center first to generate
            an ephemeral DPDP-compliant family tracking link.
          </p>
          <Link href="/dispatch" className="btn-primary">
            Open 108 Dispatch →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-6 space-y-6">
      <div className="card-pastel bg-[#A8CCF4] space-y-5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-chip text-xs font-bold bg-white border-[2px] border-[#17151F] px-3 py-1 rounded-full">
            {tracker.ambulance_call_sign}
          </span>
          <span className="rounded-full bg-[#F9D56E] border-[2px] border-[#17151F] px-3 py-1 text-xs font-extrabold">
            {tracker.status}
          </span>
        </div>

        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#17151F]/70">
            Destination Hospital
          </span>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl mt-1">
            {tracker.hospital_name}
          </h1>
          <p className="text-sm font-medium mt-1 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 shrink-0" />
            <span>
              {tracker.hospital_address} (Ward {tracker.ward})
            </span>
          </p>
        </div>

        <div className="bg-white border-[3px] border-[#17151F] rounded-[22px] p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5" />
            <span className="font-bold text-sm">Expected Arrival</span>
          </div>
          <span className="font-display font-extrabold text-3xl">
            {tracker.status === "ARRIVED" ? "Arrived" : `${tracker.eta_min} min`}
          </span>
        </div>

        <div className="bg-white rounded-[22px] border-[2px] border-[#17151F] p-4 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[#5A5870]">
            Live Journey Milestones
          </div>
          {tracker.milestones.map((m) => (
            <div key={m} className="flex items-center gap-2.5 text-sm font-bold">
              <CheckCircle2 className="w-4 h-4 text-[#17151F] shrink-0" />
              <span>{m}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Explicit DPDP Zero-PII Banner */}
      <div className="rounded-[24px] bg-[#FDF1D0] border-[2px] border-[#17151F] p-4 flex items-start gap-3 text-xs font-medium">
        <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <strong className="block mb-0.5">
            Zero-Clinical / Zero-PII Public Link
          </strong>
          {tracker.privacy_notice}
        </div>
      </div>
    </div>
  );
}

