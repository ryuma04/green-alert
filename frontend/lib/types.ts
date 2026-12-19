export interface LatLng {
  lat: number;
  lng: number;
}

export interface Vitals {
  bp_systolic?: number;
  spo2?: number;
  heart_rate?: number;
  gcs?: number;
}

export interface Hospital {
  id: string;
  name: string;
  address: string;
  ward: string;
  zone: string;
  hospital_type: "BMC" | "GOVT" | "PRIVATE";
  location: LatLng;
  corridors: string[];
  icu_beds_total: number;
  icu_beds_available: number;
  er_beds_available: number;
  ventilators_available: number;
  blood_bank_ready: boolean;
  capabilities: string[];
  on_duty_specialists: string[];
  feed_mode: "LIVE_API" | "MANUAL_PORTAL" | "OFFLINE_FALLBACK";
  heartbeat_age_sec: number;
  inbound_reserved_beds: number;
  baseline_provenance: string;
  feed_provenance: string;
}

export interface FloodZone {
  id: string;
  name: string;
  corridor: string;
  center: LatLng;
  radius_meters: number;
  active: boolean;
  provenance: string;
}

export interface Ambulance {
  id: string;
  call_sign: string;
  agency: string;
  location: LatLng;
  status: string;
  active_case_id?: string;
  route_coords?: LatLng[];
  route_step: number;
  provenance: string;
}

export interface TriageSummary {
  category: string;
  severity: "CRITICAL" | "URGENT" | "STANDARD";
  required_capabilities: string[];
  stability_window_min: number;
  instability_score: number;
  red_flags: string[];
  dpdp_clinical_summary: string;
}

export interface RankedRecommendation {
  hospital_id: string;
  hospital_name: string;
  ward: string;
  hospital_type: string;
  rank: number;
  composite_score: number;
  distance_km: number;
  eta_p50_min: number;
  eta_p90_min: number;
  delay_risk: "LOW" | "MODERATE" | "HIGH";
  effective_icu_beds: number;
  er_beds_available: number;
  ventilators_available: number;
  readiness_probability: number;
  confidence_score: number;
  confidence_label: "HIGH_LIVE" | "MODERATE_MANUAL" | "LOW_ESTIMATED";
  fallback_used: boolean;
  capability_match_ratio: number;
  missing_capabilities: string[];
  is_fully_ready: boolean;
  reasons: string[];
  warnings: string[];
  route_coords?: LatLng[];
  routing_source?: string;
  flood_rerouted?: boolean;
}

export interface PreAlertEvent {
  timestamp: string;
  hospital: string;
  message: string;
  kind: string;
}

export interface EmergencyCase {
  id: string;
  created_at: string;
  updated_at: string;
  origin: LatLng;
  origin_label: string;
  triage: TriageSummary;
  vitals?: Vitals;
  assigned_hospital_id: string;
  assigned_hospital_name: string;
  ambulance_id: string;
  ambulance_call_sign: string;
  status: string;
  eta_min: number;
  initial_eta_min: number;
  route_coords: LatLng[];
  routing_source: string;
  backups: RankedRecommendation[];
  family_token: string;
  pre_alert_ack: boolean;
  pre_alert_ack_at?: string;
  pre_alert_events: PreAlertEvent[];
  override_reason?: string;
  minutes_saved: number;
  secondary_transfer_avoided: boolean;
  nearest_comparison: string;
  green_corridor?: GreenCorridorSignal[];
}

export interface StabilizePlan {
  stabilize_hospital_id: string;
  stabilize_hospital_name: string;
  stabilize_eta_min: number;
  definitive_hospital_id: string;
  definitive_hospital_name: string;
  definitive_eta_min: number;
  rationale: string;
}

export interface TrafficJunction {
  id: string;
  name: string;
  corridor: string;
  location: LatLng;
  provenance: string;
}

export interface GreenCorridorSignal {
  junction_id: string;
  junction_name: string;
  corridor: string;
  location: LatLng;
  eta_window_min: number;
  status: "REQUESTED" | "CLEARED";
  cleared_at?: string;
}

export interface AuditEvent {
  timestamp: string;
  actor_role: string;
  action: string;
  case_id: string;
  data_scope: string;
  dpdp_note: string;
}

export interface DataProvenanceItem {
  dataset: string;
  category: string;
  source: string;
}

export interface DPDPInspectorView {
  case_id: string;
  hospital_payload: HospitalPreAlertView;
  family_payload: FamilyTrackerView;
  audit_trail: AuditEvent[];
  data_provenance: DataProvenanceItem[];
}

export interface SimState {
  peak_hour_active: boolean;
  monsoon_active: boolean;
}

export interface ImpactMetrics {
  total_dispatches: number;
  active_cases: number;
  total_minutes_saved: number;
  secondary_transfers_avoided: number;
  auto_diversions_executed: number;
}

export interface Snapshot {
  city_id: string;
  timestamp: string;
  hospitals: Hospital[];
  flood_zones: FloodZone[];
  traffic_junctions?: TrafficJunction[];
  ambulances: Ambulance[];
  cases: EmergencyCase[];
  audit_events?: AuditEvent[];
  sim_state: SimState;
  impact_metrics: ImpactMetrics;
}

export interface EvaluateResponse {
  triage: TriageSummary;
  recommendations: RankedRecommendation[];
  nearest_hospital_name: string;
  nearest_hospital_eta_min: number;
  nearest_comparison: string;
  estimated_minutes_saved: number;
  secondary_transfer_avoided: boolean;
  stabilize_first_alert?: string | null;
  stabilize_plan?: StabilizePlan | null;
}

export interface HospitalPreAlertView {
  case_id: string;
  hospital_id: string;
  hospital_name: string;
  ambulance_call_sign: string;
  status: string;
  eta_min: number;
  dpdp_clinical_summary: string;
  category: string;
  severity: string;
  required_capabilities: string[];
  latest_vitals?: Vitals;
  pre_alert_ack: boolean;
  pre_alert_ack_at?: string;
  pre_alert_events: PreAlertEvent[];
  privacy_mode: string;
}

export interface FamilyTrackerView {
  token: string;
  case_ref: string;
  hospital_name: string;
  hospital_address: string;
  ward: string;
  ambulance_call_sign: string;
  status: string;
  eta_min: number;
  milestones: string[];
  privacy_notice: string;
}

