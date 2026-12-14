import Link from "next/link";
import {
  Activity,
  Ambulance,
  ArrowRight,
  Building2,
  Database,
  HeartHandshake,
  ShieldCheck,
  WifiOff,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="space-y-12 py-4">
      {/* Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#FDF1D0] border-[2px] border-[#17151F] px-4 py-1.5 text-xs font-bold uppercase tracking-widest">
            Golden-Hour Routing · Mumbai Edition
          </div>

          <h1 className="font-display font-extrabold text-4xl sm:text-5xl lg:text-[56px] leading-[1.06]">
            Route to the hospital that is{" "}
            <span className="marker-swipe">ready</span>, not merely{" "}
            <span className="underline decoration-[#6E56D9] decoration-4 underline-offset-4">
              nearest
            </span>
            .
          </h1>

          <p className="text-lg text-[#5A5870] max-w-xl leading-relaxed">
            Real-time Mumbai Golden-Hour coordination across 108 dispatch,
            ambulance crews, BMC &amp; private hospitals, and patient families —
            accounting for ICU beds, on-duty specialists, monsoon waterlogging,
            and DPDP Act 2023 privacy.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link href="/dispatch" className="btn-primary">
              <span>Launch 108 Dispatch</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/ambulance" className="btn-secondary">
              <Ambulance className="w-4 h-4" />
              <span>Open Crew Console</span>
            </Link>
          </div>
        </div>

        {/* Hero Feature Card */}
        <div className="lg:col-span-5">
          <div className="card-pastel bg-[#C3B1F5] relative">
            <span className="absolute -top-4 -right-3 rotate-6 rounded-full bg-[#F9D56E] border-[3px] border-[#17151F] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider shadow-[3px_3px_0_0_#17151F]">
              Golden Hour!
            </span>
            <div className="inline-block rounded-full bg-white px-3.5 py-1 text-xs font-bold mb-4">
              3-Tier Architecture
            </div>
            <h2 className="font-display font-extrabold text-2xl mb-3">
              Zero-Transfer Dispatch Pipeline
            </h2>
            <ul className="space-y-3 text-sm font-medium">
              <li className="bg-white rounded-2xl p-3 border-[2px] border-[#17151F]">
                <span className="font-bold">1. FastAPI AI Triage:</span> Extracts
                syndrome, required specialists &amp; DPDP summary in &lt;50ms.
              </li>
              <li className="bg-white rounded-2xl p-3 border-[2px] border-[#17151F]">
                <span className="font-bold">2. Go Routing &amp; Lock:</span> OSRM
                road routes avoiding Hindmata/Kurla flooding + atomic bed lock.
              </li>
              <li className="bg-white rounded-2xl p-3 border-[2px] border-[#17151F]">
                <span className="font-bold">3. Pre-Alert &amp; Fallback:</span>{" "}
                Live ER countdown, auto mid-route diversion &amp; tunnel offline cache.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Stakeholder Views */}
      <section className="space-y-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5A5870]">
            Stakeholder Consoles
          </span>
          <h2 className="font-display font-extrabold text-3xl mt-1">
            Four Coordinated Views, One Live State
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Link
            href="/dispatch"
            className="card-pastel bg-[#A8CCF4] flex flex-col justify-between"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold mb-4">
                <Activity className="w-3.5 h-3.5" />
                108 &amp; Private Dispatch
              </span>
              <h3 className="font-display font-extrabold text-xl mb-2">
                Command &amp; Triage Center
              </h3>
              <p className="text-sm text-[#17151F]/80">
                Intake emergencies, compare Top-3 ready Mumbai hospitals vs.
                nearest clinic, and simulate peak hour or monsoon flooding.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 font-bold text-sm">
              <span>Open Dispatch</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </Link>

          <Link
            href="/ambulance"
            className="card-pastel bg-[#B9E4A1] flex flex-col justify-between"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold mb-4">
                <WifiOff className="w-3.5 h-3.5" />
                Tunnel-Offline Resilient
              </span>
              <h3 className="font-display font-extrabold text-xl mb-2">
                Ambulance Crew Console
              </h3>
              <p className="text-sm text-[#17151F]/80">
                Mobile-first view with cached Top-3 backup hospitals, queued
                vitals sync during tunnel drops, and 1-tap diversion.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 font-bold text-sm">
              <span>Open Crew View</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </Link>

          <Link
            href="/hospital"
            className="card-pastel bg-[#F2A58B] flex flex-col justify-between"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold mb-4">
                <Building2 className="w-3.5 h-3.5" />
                BMC &amp; Private ERs
              </span>
              <h3 className="font-display font-extrabold text-xl mb-2">
                Hospital ER &amp; Readiness
              </h3>
              <p className="text-sm text-[#17151F]/80">
                Receive DPDP-minimized incoming pre-alerts with T-minus ETA and
                update ICU/Vent/Specialist readiness in one tap.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 font-bold text-sm">
              <span>Open Hospital Portal</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </Link>
        </div>
      </section>

      {/* Data Provenance & DPDP Notice Banner */}
      <section className="rounded-[28px] bg-[#FDF1D0] p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white border-[2px] border-[#17151F] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-base flex flex-wrap items-center gap-2">
              <span>Real vs. Simulated Data Transparency</span>
              <span className="font-mono-chip text-xs bg-white px-2.5 py-0.5 rounded-full border border-[#17151F]">
                DPDP ACT 2023
              </span>
            </div>
            <p className="text-sm text-[#5A5870] mt-1">
              <strong>Real baselines:</strong> 14 Mumbai hospital coordinates &amp;
              BMC wards, OpenStreetMap road routing (OSRM), and Mumbai flood
              hotspots (Hindmata, Kurla, Sion, Milan/Andheri Subways).{" "}
              <strong>Simulated feeds:</strong> live ICU/ventilator counts,
              specialist shifts, ambulance GPS movement, and traffic/flood toggles.
            </p>
          </div>
        </div>
        <Link
          href="/family/demo"
          className="btn-secondary shrink-0 text-sm py-2.5 px-4"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Family Zero-PII Demo</span>
        </Link>
      </section>
    </div>
  );
}
