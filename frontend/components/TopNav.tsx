"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Ambulance,
  Building2,
  Compass,
  HeartHandshake,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: Compass },
  { href: "/dispatch", label: "108 Dispatch", icon: Activity },
  { href: "/ambulance", label: "Crew Console", icon: Ambulance },
  { href: "/hospital", label: "Hospital ER", icon: Building2 },
];

export function TopNav() {
  const pathname = usePathname();

  return (
    <header className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 pb-2">
      <div className="nav-clay px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-[3px] border-[#17151F]">
        <Link href="/" className="flex items-center gap-2.5 pl-1">
          <span className="w-9 h-9 rounded-full bg-[#F9D56E] border-[3px] border-[#17151F] flex items-center justify-center font-display font-extrabold text-sm">
            GH
          </span>
          <div className="leading-tight">
            <span className="font-display font-extrabold text-lg block">
              GreenAlert
            </span>
            <span className="text-[11px] uppercase tracking-widest text-[#5A5870] font-semibold block">
              Mumbai · Golden Hour
            </span>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? "bg-[#17151F] text-white"
                    : "text-[#17151F] hover:bg-[#F5F1E8]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/family/demo"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#A8CCF4] border-[2px] border-[#17151F] px-3.5 py-1.5 text-xs font-bold text-[#17151F]"
          >
            <HeartHandshake className="w-3.5 h-3.5" />
            Family View
          </Link>
        </div>
      </div>
    </header>
  );
}

