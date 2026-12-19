package domain

import "time"

type LatLng struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type Vitals struct {
	BPSystolic int `json:"bp_systolic,omitempty"`
	SpO2       int `json:"spo2,omitempty"`
	HeartRate  int `json:"heart_rate,omitempty"`
	GCS        int `json:"gcs,omitempty"`
}

type Hospital struct {
	ID                   string    `json:"id"`
	Name                 string    `json:"name"`
	Address              string    `json:"address"`
	Ward                 string    `json:"ward"`
	Zone                 string    `json:"zone"`
	HospitalType         string    `json:"hospital_type"` // BMC | GOVT | PRIVATE
	Location             LatLng    `json:"location"`
	Corridors            []string  `json:"corridors"`
	ICUBedsTotal         int       `json:"icu_beds_total"`
	ICUBedsAvailable     int       `json:"icu_beds_available"`
	ERBedsAvailable      int       `json:"er_beds_available"`
	VentilatorsAvailable int       `json:"ventilators_available"`
	BloodBankReady       bool      `json:"blood_bank_ready"`
	Capabilities         []string  `json:"capabilities"`
	OnDutySpecialists    []string  `json:"on_duty_specialists"`
	FeedMode             string    `json:"feed_mode"` // LIVE_API | MANUAL_PORTAL | OFFLINE_FALLBACK
	LastHeartbeat        time.Time `json:"last_heartbeat"`
	HeartbeatAgeSec      int       `json:"heartbeat_age_sec"`
	InboundReservedBeds  int       `json:"inbound_reserved_beds"`
	BaselineProvenance   string    `json:"baseline_provenance"`
	FeedProvenance       string    `json:"feed_provenance"`
}

type FloodZone struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Corridor     string  `json:"corridor"`
	Center       LatLng  `json:"center"`
	RadiusMeters float64 `json:"radius_meters"`
	Active       bool    `json:"active"`
	Provenance   string  `json:"provenance"`
}

type Ambulance struct {
	ID           string   `json:"id"`
	CallSign     string   `json:"call_sign"`
	Agency       string   `json:"agency"` // 108_MEMS | PRIVATE | BMC
	Location     LatLng   `json:"location"`
	Status       string   `json:"status"` // IDLE | EN_ROUTE | ARRIVED
	ActiveCaseID string   `json:"active_case_id,omitempty"`
	RouteCoords  []LatLng `json:"route_coords,omitempty"`
	RouteStep    int      `json:"route_step"`
	Provenance   string   `json:"provenance"`
}

type TriageSummary struct {
	Category             string   `json:"category"`
	Severity             string   `json:"severity"`
	RequiredCapabilities []string `json:"required_capabilities"`
	StabilityWindowMin   int      `json:"stability_window_min"`
	InstabilityScore     float64  `json:"instability_score"`
	RedFlags             []string `json:"red_flags"`
	DPDPClinicalSummary  string   `json:"dpdp_clinical_summary"`
}

type RankedRecommendation struct {
	HospitalID            string   `json:"hospital_id"`
	HospitalName          string   `json:"hospital_name"`
	Ward                  string   `json:"ward"`
	HospitalType          string   `json:"hospital_type"`
	Rank                  int      `json:"rank"`
	CompositeScore        float64  `json:"composite_score"`
	DistanceKm            float64  `json:"distance_km"`
	ETAP50Min             float64  `json:"eta_p50_min"`
	ETAP90Min             float64  `json:"eta_p90_min"`
	DelayRisk             string   `json:"delay_risk"`
	EffectiveICUBeds      int      `json:"effective_icu_beds"`
	ERBedsAvailable       int      `json:"er_beds_available"`
	VentilatorsAvailable  int      `json:"ventilators_available"`
	ReadinessProbability  float64  `json:"readiness_probability"`
	ConfidenceScore       float64  `json:"confidence_score"`
	ConfidenceLabel       string   `json:"confidence_label"`
	FallbackUsed          bool     `json:"fallback_used"`
	CapabilityMatchRatio  float64  `json:"capability_match_ratio"`
	MissingCapabilities   []string `json:"missing_capabilities"`
	IsFullyReady          bool     `json:"is_fully_ready"`
	Reasons               []string `json:"reasons"`
	Warnings              []string `json:"warnings"`
	RouteCoords           []LatLng `json:"route_coords,omitempty"`
	RoutingSource         string   `json:"routing_source,omitempty"`
	FloodRerouted         bool     `json:"flood_rerouted,omitempty"`
}

type PreAlertEvent struct {
	Timestamp time.Time `json:"timestamp"`
	Hospital  string    `json:"hospital"`
	Message   string    `json:"message"`
	Kind      string    `json:"kind"` // INITIAL | ETA_UPDATE | VITALS_ALERT | ACK | DIVERTED | ARRIVED
}

type EmergencyCase struct {
	ID                     string                 `json:"id"`
	CreatedAt              time.Time              `json:"created_at"`
	UpdatedAt              time.Time              `json:"updated_at"`
	Origin                 LatLng                 `json:"origin"`
	OriginLabel            string                 `json:"origin_label"`
	Triage                 TriageSummary          `json:"triage"`
	Vitals                 *Vitals                `json:"vitals,omitempty"`
	AssignedHospitalID     string                 `json:"assigned_hospital_id"`
	AssignedHospitalName   string                 `json:"assigned_hospital_name"`
	AmbulanceID            string                 `json:"ambulance_id"`
	AmbulanceCallSign      string                 `json:"ambulance_call_sign"`
	Status                 string                 `json:"status"` // EN_ROUTE | PRE_ALERT_ACK | DIVERTED | ARRIVED
	ETAMin                 float64                `json:"eta_min"`
	InitialETAMin          float64                `json:"initial_eta_min"`
	RouteCoords            []LatLng               `json:"route_coords"`
	RoutingSource          string                 `json:"routing_source"`
	Backups                []RankedRecommendation `json:"backups"`
	FamilyToken            string                 `json:"family_token"`
	PreAlertAck            bool                   `json:"pre_alert_ack"`
	PreAlertAckAt          *time.Time             `json:"pre_alert_ack_at,omitempty"`
	PreAlertEvents         []PreAlertEvent        `json:"pre_alert_events"`
	MilestoneFlags         map[string]bool        `json:"-"`
	OverrideReason         string                 `json:"override_reason,omitempty"`
	MinutesSaved           int                     `json:"minutes_saved"`
	SecondaryTransferAvoided bool                  `json:"secondary_transfer_avoided"`
	NearestComparison      string                  `json:"nearest_comparison"`
	GreenCorridor          []GreenCorridorSignal   `json:"green_corridor,omitempty"`
}

type StabilizePlan struct {
	StabilizeHospitalID   string  `json:"stabilize_hospital_id"`
	StabilizeHospitalName string  `json:"stabilize_hospital_name"`
	StabilizeETAMin       float64 `json:"stabilize_eta_min"`
	DefinitiveHospitalID  string  `json:"definitive_hospital_id"`
	DefinitiveHospitalName string `json:"definitive_hospital_name"`
	DefinitiveETAMin      float64 `json:"definitive_eta_min"`
	Rationale             string  `json:"rationale"`
}

type TrafficJunction struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Corridor   string `json:"corridor"`
	Location   LatLng `json:"location"`
	Provenance string `json:"provenance"`
}

type GreenCorridorSignal struct {
	JunctionID   string    `json:"junction_id"`
	JunctionName string    `json:"junction_name"`
	Corridor     string    `json:"corridor"`
	Location     LatLng    `json:"location"`
	ETAWindowMin float64   `json:"eta_window_min"`
	Status       string    `json:"status"` // REQUESTED | CLEARED
	ClearedAt    *time.Time `json:"cleared_at,omitempty"`
}

type AuditEvent struct {
	Timestamp time.Time `json:"timestamp"`
	ActorRole string    `json:"actor_role"` // DISPATCH | HOSPITAL_ER | AMBULANCE_CREW | TRAFFIC_POLICE | FAMILY_PUBLIC
	Action    string    `json:"action"`
	CaseID    string    `json:"case_id"`
	DataScope string    `json:"data_scope"`
	DPDPNote  string    `json:"dpdp_note"`
}

type DataProvenanceItem struct {
	Dataset    string `json:"dataset"`
	Category   string `json:"category"` // REAL_PUBLIC_BASELINE | SIMULATED_LIVE_FEED
	Source     string `json:"source"`
}

type DPDPInspectorView struct {
	CaseID           string               `json:"case_id"`
	HospitalPayload  HospitalPreAlertView `json:"hospital_payload"`
	FamilyPayload    FamilyTrackerView    `json:"family_payload"`
	AuditTrail       []AuditEvent         `json:"audit_trail"`
	DataProvenance   []DataProvenanceItem `json:"data_provenance"`
}

// HospitalPreAlertView enforces DPDP Act 2023 data minimization for receiving ER teams.
type HospitalPreAlertView struct {
	CaseID               string          `json:"case_id"`
	HospitalID           string          `json:"hospital_id"`
	HospitalName         string          `json:"hospital_name"`
	AmbulanceCallSign    string          `json:"ambulance_call_sign"`
	Status               string          `json:"status"`
	ETAMin               float64         `json:"eta_min"`
	DPDPClinicalSummary  string          `json:"dpdp_clinical_summary"`
	Category             string          `json:"category"`
	Severity             string          `json:"severity"`
	RequiredCapabilities []string        `json:"required_capabilities"`
	LatestVitals         *Vitals         `json:"latest_vitals,omitempty"`
	PreAlertAck          bool            `json:"pre_alert_ack"`
	PreAlertAckAt        *time.Time      `json:"pre_alert_ack_at,omitempty"`
	PreAlertEvents       []PreAlertEvent `json:"pre_alert_events"`
	PrivacyMode          string          `json:"privacy_mode"`
}

// FamilyTrackerView enforces zero clinical/PII exposure for patient families.
type FamilyTrackerView struct {
	Token             string   `json:"token"`
	CaseRef           string   `json:"case_ref"`
	HospitalName      string   `json:"hospital_name"`
	HospitalAddress   string   `json:"hospital_address"`
	Ward              string   `json:"ward"`
	AmbulanceCallSign string   `json:"ambulance_call_sign"`
	Status            string   `json:"status"`
	ETAMin            float64  `json:"eta_min"`
	Milestones        []string `json:"milestones"`
	PrivacyNotice     string   `json:"privacy_notice"`
}

type SimState struct {
	PeakHourActive bool `json:"peak_hour_active"`
	MonsoonActive  bool `json:"monsoon_active"`
}

type ImpactMetrics struct {
	TotalDispatches          int `json:"total_dispatches"`
	ActiveCases              int `json:"active_cases"`
	TotalMinutesSaved        int `json:"total_minutes_saved"`
	SecondaryTransfersAvoided int `json:"secondary_transfers_avoided"`
	AutoDiversionsExecuted   int `json:"auto_diversions_executed"`
}

