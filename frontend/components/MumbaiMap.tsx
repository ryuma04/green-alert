"use client";

import dynamic from "next/dynamic";
import type {
  Ambulance,
  EmergencyCase,
  FloodZone,
  Hospital,
  LatLng,
  RankedRecommendation,
} from "@/lib/types";

const MumbaiMapInner = dynamic(() => import("./MumbaiMapInner"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[430px] rounded-[22px] border-[3px] border-[#17151F] bg-[#FDF1D0] flex items-center justify-center font-semibold text-[#5A5870]">
      Loading Mumbai OpenStreetMap GIS layer...
    </div>
  ),
});

interface MumbaiMapProps {
  hospitals: Hospital[];
  floodZones: FloodZone[];
  ambulances: Ambulance[];
  activeCases: EmergencyCase[];
  recommendations?: RankedRecommendation[];
  selectedOrigin?: LatLng | null;
  heightClass?: string;
}

export function MumbaiMap(props: MumbaiMapProps) {
  return <MumbaiMapInner {...props} />;
}

