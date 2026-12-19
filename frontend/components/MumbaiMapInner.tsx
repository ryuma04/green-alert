"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import L from "leaflet";
import type {
  Ambulance,
  EmergencyCase,
  FloodZone,
  Hospital,
  LatLng,
  RankedRecommendation,
} from "@/lib/types";

interface MumbaiMapInnerProps {
  hospitals: Hospital[];
  floodZones: FloodZone[];
  ambulances: Ambulance[];
  activeCases: EmergencyCase[];
  recommendations?: RankedRecommendation[];
  selectedOrigin?: LatLng | null;
  heightClass?: string;
}

export default function MumbaiMapInner({
  hospitals,
  floodZones,
  ambulances,
  activeCases,
  recommendations = [],
  selectedOrigin,
  heightClass = "h-[430px]",
}: MumbaiMapInnerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [19.076, 72.8777],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Flood zones
    for (const fz of floodZones) {
      if (!fz.active) continue;
      L.circle([fz.center.lat, fz.center.lng], {
        radius: fz.radius_meters,
        color: "#D64545",
        weight: 2.5,
        dashArray: "6 5",
        fillColor: "#F2A58B",
        fillOpacity: 0.45,
      })
        .bindPopup(
          `<strong>Waterlogging: ${fz.name}</strong><br/>Corridor: ${fz.corridor}`
        )
        .addTo(group);
    }

    // 2. Candidate recommendation routes (dashed backup vs primary)
    recommendations.forEach((rec, idx) => {
      if (!rec.route_coords || rec.route_coords.length < 2) return;
      const latlngs = rec.route_coords.map(
        (c) => [c.lat, c.lng] as [number, number]
      );
      L.polyline(latlngs, {
        color: idx === 0 ? "#6E56D9" : "#5A5870",
        weight: idx === 0 ? 5 : 3,
        dashArray: idx === 0 ? undefined : "6 6",
        opacity: idx === 0 ? 0.95 : 0.6,
      }).addTo(group);
    });

    // 3. Active dispatched routes
    for (const c of activeCases) {
      if (c.status === "ARRIVED" || !c.route_coords || c.route_coords.length < 2)
        continue;
      const latlngs = c.route_coords.map(
        (pt) => [pt.lat, pt.lng] as [number, number]
      );
      L.polyline(latlngs, {
        color: "#17151F",
        weight: 6,
        opacity: 0.9,
      }).addTo(group);
      L.polyline(latlngs, {
        color: "#F9D56E",
        weight: 3,
        opacity: 1,
      }).addTo(group);
    }

    // 4. Hospitals
    const recIds = new Set(recommendations.map((r) => r.hospital_id));
    for (const h of hospitals) {
      const effectiveICU = Math.max(
        0,
        h.icu_beds_available - h.inbound_reserved_beds
      );
      let fill = "#B9E4A1"; // mint ready
      if (h.feed_mode === "OFFLINE_FALLBACK") {
        fill = "#F2A58B"; // coral stale/estimated
      } else if (effectiveICU === 0) {
        fill = "#D64545"; // danger full
      } else if (h.feed_mode === "MANUAL_PORTAL") {
        fill = "#F9D56E"; // butter manual
      }

      const marker = L.circleMarker([h.location.lat, h.location.lng], {
        radius: recIds.has(h.id) ? 10 : 7,
        color: "#17151F",
        weight: recIds.has(h.id) ? 3.5 : 2.5,
        fillColor: fill,
        fillOpacity: 1,
      });

      marker.bindPopup(
        `<div style="font-family:Outfit,sans-serif;min-width:190px">
          <div style="font-weight:800;font-size:14px">${h.name}</div>
          <div style="font-size:12px;color:#5A5870">${h.hospital_type} · Ward ${h.ward}</div>
          <div style="margin-top:6px;font-size:12px">
            <strong>ICU:</strong> ${effectiveICU} free (${h.inbound_reserved_beds} locked) ·
            <strong>ER:</strong> ${h.er_beds_available} ·
            <strong>Vent:</strong> ${h.ventilators_available}
          </div>
          <div style="font-size:11px;margin-top:4px;color:#5A5870">Feed: ${h.feed_mode}</div>
        </div>`
      );
      marker.addTo(group);
    }

    // 5. Emergency pickup origin pin
    if (selectedOrigin) {
      const originIcon = L.divIcon({
        className: "",
        html: `<div style="background:#D64545;color:#fff;border:3px solid #17151F;border-radius:9999px;padding:2px 8px;font-weight:800;font-size:11px;white-space:nowrap;box-shadow:0 3px 0 #17151F;">SOS</div>`,
        iconSize: [44, 24],
        iconAnchor: [22, 12],
      });
      L.marker([selectedOrigin.lat, selectedOrigin.lng], {
        icon: originIcon,
      }).addTo(group);
    }

    // 6. Green Corridor Traffic Junction pins for active cases
    for (const c of activeCases) {
      if (c.status === "ARRIVED" || !c.green_corridor) continue;
      for (const j of c.green_corridor) {
        const bg = j.status === "CLEARED" ? "#B9E4A1" : "#F9D56E";
        const jIcon = L.divIcon({
          className: "",
          html: `<div style="background:${bg};color:#17151F;border:2px solid #17151F;border-radius:9999px;padding:1px 7px;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:10px;white-space:nowrap;">🚦 ${j.status === "CLEARED" ? "CLR" : `T+${j.eta_window_min}m`}</div>`,
          iconSize: [74, 20],
          iconAnchor: [37, 10],
        });
        L.marker([j.location.lat, j.location.lng], { icon: jIcon })
          .bindPopup(
            `<strong>Green Corridor: ${j.junction_name}</strong><br/>Status: ${j.status} · ETA Window: ~${j.eta_window_min}m`
          )
          .addTo(group);
      }
    }

    // 7. Ambulances
    for (const amb of ambulances) {
      const bg = amb.status === "EN_ROUTE" ? "#F9D56E" : "#A8CCF4";
      const ambIcon = L.divIcon({
        className: "",
        html: `<div style="background:${bg};color:#17151F;border:2.5px solid #17151F;border-radius:9999px;padding:2px 8px;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:10px;white-space:nowrap;box-shadow:0 3px 0 #17151F;">🚑 ${amb.call_sign}</div>`,
        iconSize: [104, 24],
        iconAnchor: [52, 12],
      });
      L.marker([amb.location.lat, amb.location.lng], { icon: ambIcon })
        .bindPopup(
          `<strong>${amb.call_sign}</strong> (${amb.agency})<br/>Status: ${amb.status}`
        )
        .addTo(group);
    }
  }, [hospitals, floodZones, ambulances, activeCases, recommendations, selectedOrigin]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-[22px] border-[3px] border-[#17151F] overflow-hidden`}
    />
  );
}

