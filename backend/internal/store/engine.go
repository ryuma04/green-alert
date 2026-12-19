package store

import (
	"context"
	"fmt"
	"math"
	"sort"
	"sync"
	"time"

	"goldenhour-backend/internal/aiclient"
	"goldenhour-backend/internal/city"
	"goldenhour-backend/internal/domain"
	"goldenhour-backend/internal/routing"
)

// AIService defines the operations required from the Python FastAPI engine.
type AIService interface {
	Health(ctx context.Context) (*aiclient.HealthResponse, error)
	Triage(ctx context.Context, payload aiclient.TriageRequest) (domain.TriageSummary, error)
	RankHospitals(ctx context.Context, payload aiclient.RankHospitalsRequest) (aiclient.RankHospitalsResponse, error)
}

type Snapshot struct {
	CityID           string                   `json:"city_id"`
	Timestamp        time.Time                `json:"timestamp"`
	Hospitals        []domain.Hospital        `json:"hospitals"`
	FloodZones       []domain.FloodZone       `json:"flood_zones"`
	TrafficJunctions []domain.TrafficJunction `json:"traffic_junctions"`
	Ambulances       []domain.Ambulance       `json:"ambulances"`
	Cases            []domain.EmergencyCase   `json:"cases"`
	AuditEvents      []domain.AuditEvent      `json:"audit_events"`
	SimState         domain.SimState          `json:"sim_state"`
	ImpactMetrics    domain.ImpactMetrics     `json:"impact_metrics"`
}

type EvaluateRequest struct {
	Origin      domain.LatLng  `json:"origin"`
	OriginLabel string         `json:"origin_label"`
	Notes       string         `json:"notes"`
	Age         *int           `json:"age,omitempty"`
	Gender      string         `json:"gender,omitempty"`
	Vitals      *domain.Vitals `json:"vitals,omitempty"`
}

type EvaluateResponse struct {
	Triage                   domain.TriageSummary          `json:"triage"`
	Recommendations          []domain.RankedRecommendation `json:"recommendations"`
	NearestHospitalName      string                        `json:"nearest_hospital_name"`
	NearestHospitalETAMin    float64                       `json:"nearest_hospital_eta_min"`
	NearestComparison        string                        `json:"nearest_comparison"`
	EstimatedMinutesSaved    int                           `json:"estimated_minutes_saved"`
	SecondaryTransferAvoided bool                          `json:"secondary_transfer_avoided"`
	StabilizeFirstAlert      *string                       `json:"stabilize_first_alert"`
	StabilizePlan            *domain.StabilizePlan         `json:"stabilize_plan,omitempty"`
}

type DispatchRequest struct {
	Origin           domain.LatLng                `json:"origin"`
	OriginLabel      string                       `json:"origin_label"`
	Notes            string                       `json:"notes"`
	Vitals           *domain.Vitals               `json:"vitals,omitempty"`
	Triage           domain.TriageSummary         `json:"triage"`
	SelectedHospital string                       `json:"selected_hospital_id"`
	Recommendations  []domain.RankedRecommendation `json:"recommendations"`
	OverrideReason   string                       `json:"override_reason,omitempty"`
	MinutesSaved     int                          `json:"minutes_saved"`
	TransferAvoided  bool                         `json:"secondary_transfer_avoided"`
	NearestComparison string                      `json:"nearest_comparison"`
}

type ReadinessPatch struct {
	ICUBedsAvailable     *int      `json:"icu_beds_available,omitempty"`
	ERBedsAvailable      *int      `json:"er_beds_available,omitempty"`
	VentilatorsAvailable *int      `json:"ventilators_available,omitempty"`
	BloodBankReady       *bool     `json:"blood_bank_ready,omitempty"`
	OnDutySpecialists    *[]string `json:"on_duty_specialists,omitempty"`
	FeedMode             *string   `json:"feed_mode,omitempty"`
	HeartbeatAgeSec      *int      `json:"heartbeat_age_sec,omitempty"`
}

type Engine struct {
	mu           sync.RWMutex
	cityID       string
	ai           AIService
	router       *routing.Router
	hospitals    map[string]*domain.Hospital
	hospitalOrder []string
	floodZones   map[string]*domain.FloodZone
	floodOrder   []string
	ambulances   map[string]*domain.Ambulance
	ambOrder     []string
	cases            map[string]*domain.EmergencyCase
	caseOrder        []string
	familyIndex      map[string]string // token -> caseID
	trafficJunctions []domain.TrafficJunction
	auditEvents      []domain.AuditEvent
	simState         domain.SimState
	impact           domain.ImpactMetrics
	nextCaseSeq      int
	subscribers      map[chan Snapshot]struct{}
}

func NewEngine(cityID string, ai AIService, router *routing.Router) *Engine {
	e := &Engine{
		cityID:      cityID,
		ai:          ai,
		router:      router,
		subscribers: make(map[chan Snapshot]struct{}),
	}
	e.Reset()
	return e
}

func (e *Engine) Reset() {
	now := time.Now().UTC()

	e.mu.Lock()
	e.hospitals = make(map[string]*domain.Hospital)
	e.hospitalOrder = nil
	for _, h := range city.MumbaiHospitals(now) {
		hc := h
		e.hospitals[hc.ID] = &hc
		e.hospitalOrder = append(e.hospitalOrder, hc.ID)
	}

	e.floodZones = make(map[string]*domain.FloodZone)
	e.floodOrder = nil
	for _, fz := range city.MumbaiFloodZones() {
		fc := fz
		e.floodZones[fc.ID] = &fc
		e.floodOrder = append(e.floodOrder, fc.ID)
	}

	e.ambulances = make(map[string]*domain.Ambulance)
	e.ambOrder = nil
	for _, a := range city.InitialAmbulances() {
		ac := a
		e.ambulances[ac.ID] = &ac
		e.ambOrder = append(e.ambOrder, ac.ID)
	}

	e.cases = make(map[string]*domain.EmergencyCase)
	e.caseOrder = nil
	e.familyIndex = make(map[string]string)
	e.trafficJunctions = city.MumbaiTrafficJunctions()
	e.auditEvents = nil
	e.simState = domain.SimState{}
	e.impact = domain.ImpactMetrics{}
	e.nextCaseSeq = 1
	e.mu.Unlock()

	e.broadcast()
}

func (e *Engine) Subscribe() (chan Snapshot, func()) {
	ch := make(chan Snapshot, 8)
	e.mu.Lock()
	e.subscribers[ch] = struct{}{}
	e.mu.Unlock()
	return ch, func() {
		e.mu.Lock()
		delete(e.subscribers, ch)
		close(ch)
		e.mu.Unlock()
	}
}

func (e *Engine) Snapshot() Snapshot {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.snapshotLocked()
}

func (e *Engine) snapshotLocked() Snapshot {
	now := time.Now().UTC()
	hospitals := make([]domain.Hospital, 0, len(e.hospitalOrder))
	for _, id := range e.hospitalOrder {
		h := *e.hospitals[id]
		if h.FeedMode != "OFFLINE_FALLBACK" {
			h.HeartbeatAgeSec = int(now.Sub(h.LastHeartbeat).Seconds())
		}
		hospitals = append(hospitals, h)
	}

	floods := make([]domain.FloodZone, 0, len(e.floodOrder))
	for _, id := range e.floodOrder {
		floods = append(floods, *e.floodZones[id])
	}

	ambulances := make([]domain.Ambulance, 0, len(e.ambOrder))
	for _, id := range e.ambOrder {
		ambulances = append(ambulances, *e.ambulances[id])
	}

	cases := make([]domain.EmergencyCase, 0, len(e.caseOrder))
	for i := len(e.caseOrder) - 1; i >= 0; i-- {
		c := *e.cases[e.caseOrder[i]]
		cases = append(cases, c)
	}

	return Snapshot{
		CityID:           e.cityID,
		Timestamp:        now,
		Hospitals:        hospitals,
		FloodZones:       floods,
		TrafficJunctions: append([]domain.TrafficJunction(nil), e.trafficJunctions...),
		Ambulances:       ambulances,
		Cases:            cases,
		AuditEvents:      append([]domain.AuditEvent(nil), e.auditEvents...),
		SimState:         e.simState,
		ImpactMetrics:    e.impact,
	}
}

func (e *Engine) broadcast() {
	snap := e.Snapshot()
	e.mu.RLock()
	defer e.mu.RUnlock()
	for ch := range e.subscribers {
		select {
		case ch <- snap:
		default:
			// Drop slow subscriber frame so dispatch path never blocks
		}
	}
}

func (e *Engine) EvaluateEmergency(ctx context.Context, req EvaluateRequest, excludeHospitalIDs ...string) (EvaluateResponse, error) {
	triage, err := e.ai.Triage(ctx, aiclient.TriageRequest{
		Notes:  req.Notes,
		Age:    req.Age,
		Gender: req.Gender,
		Vitals: req.Vitals,
	})
	if err != nil {
		// Safety fallback so AI unavailability never delays an ambulance
		triage = fallbackTriage(req.Notes)
	}
	return e.rankCandidates(ctx, req.Origin, triage, excludeHospitalIDs...)
}

func (e *Engine) rankCandidates(ctx context.Context, origin domain.LatLng, triage domain.TriageSummary, excludeHospitalIDs ...string) (EvaluateResponse, error) {
	excluded := make(map[string]bool, len(excludeHospitalIDs))
	for _, id := range excludeHospitalIDs {
		excluded[id] = true
	}

	e.mu.RLock()
	now := time.Now().UTC()
	sim := e.simState
	floods := make([]domain.FloodZone, 0, len(e.floodOrder))
	for _, fid := range e.floodOrder {
		fz := *e.floodZones[fid]
		// If global monsoon is active, automatically activate major hotspots unless toggled
		if sim.MonsoonActive && (fid == "hindmata" || fid == "kurla-lbs") {
			fz.Active = true
		}
		floods = append(floods, fz)
	}

	type distItem struct {
		h      domain.Hospital
		distM  float64
	}
	items := make([]distItem, 0, len(e.hospitalOrder))
	for _, hid := range e.hospitalOrder {
		if excluded[hid] {
			continue
		}
		h := *e.hospitals[hid]
		if h.FeedMode != "OFFLINE_FALLBACK" {
			h.HeartbeatAgeSec = int(now.Sub(h.LastHeartbeat).Seconds())
		} else {
			h.HeartbeatAgeSec = int(math.Max(float64(h.HeartbeatAgeSec), 1800))
		}
		items = append(items, distItem{
			h:     h,
			distM: routing.HaversineMeters(origin, h.Location),
		})
	}
	e.mu.RUnlock()

	sort.Slice(items, func(i, j int) bool { return items[i].distM < items[j].distM })
	limit := min(8, len(items))
	selected := items[:limit]

	routes := make(map[string]routing.RouteResult, limit)
	var rMu sync.Mutex
	var wg sync.WaitGroup

	for _, item := range selected {
		wg.Add(1)
		go func(h domain.Hospital) {
			defer wg.Done()
			res := e.router.ComputeRoute(ctx, origin, h.Location, floods)
			rMu.Lock()
			routes[h.ID] = res
			rMu.Unlock()
		}(item.h)
	}
	wg.Wait()

	candidates := make([]aiclient.HospitalCandidatePayload, 0, len(selected))
	for _, item := range selected {
		h := item.h
		rt := routes[h.ID]
		candidates = append(candidates, aiclient.HospitalCandidatePayload{
			ID:                  h.ID,
			Name:                h.Name,
			Ward:                h.Ward,
			HospitalType:        h.HospitalType,
			DistanceKm:          rt.DistanceKm,
			BaseDurationMin:     rt.BaseDurationMin,
			Corridors:           h.Corridors,
			IntersectsFloodZone: rt.IntersectsFloodZone,
			FloodRerouted:       rt.FloodRerouted,
			ICUBedsAvailable:    h.ICUBedsAvailable,
			ERBedsAvailable:     h.ERBedsAvailable,
			VentilatorsAvail:    h.VentilatorsAvailable,
			BloodBankReady:      h.BloodBankReady,
			Capabilities:        h.Capabilities,
			OnDutySpecialists:   h.OnDutySpecialists,
			FeedMode:            h.FeedMode,
			HeartbeatAgeSec:     h.HeartbeatAgeSec,
			InboundReservedBeds: h.InboundReservedBeds,
		})
	}

	ranked, err := e.ai.RankHospitals(ctx, aiclient.RankHospitalsRequest{
		Triage:         triage,
		Candidates:     candidates,
		PeakHourActive: sim.PeakHourActive,
		MonsoonActive:  sim.MonsoonActive,
		TopN:           3,
	})
	if err != nil {
		ranked = fallbackRank(candidates, routes)
	}

	for i := range ranked.Recommendations {
		rt := routes[ranked.Recommendations[i].HospitalID]
		ranked.Recommendations[i].RouteCoords = rt.Coords
		ranked.Recommendations[i].RoutingSource = rt.Source
		ranked.Recommendations[i].FloodRerouted = rt.FloodRerouted
	}

	return EvaluateResponse{
		Triage:                   triage,
		Recommendations:          ranked.Recommendations,
		NearestHospitalName:      ranked.NearestHospitalName,
		NearestHospitalETAMin:    ranked.NearestHospitalETAMin,
		NearestComparison:        ranked.NearestComparison,
		EstimatedMinutesSaved:    ranked.EstimatedMinutesSaved,
		SecondaryTransferAvoided: ranked.SecondaryTransferAvoided,
		StabilizeFirstAlert:      ranked.StabilizeFirstAlert,
		StabilizePlan:            ranked.StabilizePlan,
	}, nil
}

func (e *Engine) DispatchCase(req DispatchRequest) (domain.EmergencyCase, error) {
	e.mu.Lock()

	h, ok := e.hospitals[req.SelectedHospital]
	if !ok {
		e.mu.Unlock()
		return domain.EmergencyCase{}, fmt.Errorf("hospital %q not found", req.SelectedHospital)
	}

	var chosenRec *domain.RankedRecommendation
	for i := range req.Recommendations {
		if req.Recommendations[i].HospitalID == req.SelectedHospital {
			rc := req.Recommendations[i]
			chosenRec = &rc
			break
		}
	}

	etaMin := 15.0
	var coords []domain.LatLng
	routingSource := "LOCAL_CORRIDOR_FALLBACK"
	if chosenRec != nil {
		etaMin = chosenRec.ETAP50Min
		coords = chosenRec.RouteCoords
		routingSource = chosenRec.RoutingSource
	}
	if len(coords) < 2 {
		fb := e.router.ComputeRoute(context.Background(), req.Origin, h.Location, nil)
		coords = fb.Coords
		etaMin = fb.BaseDurationMin
		routingSource = fb.Source
	}

	// Pick nearest idle ambulance (or first available if all busy)
	var chosenAmb *domain.Ambulance
	bestDist := math.MaxFloat64
	for _, aid := range e.ambOrder {
		amb := e.ambulances[aid]
		d := routing.HaversineMeters(req.Origin, amb.Location)
		if amb.Status == "IDLE" && d < bestDist {
			bestDist = d
			chosenAmb = amb
		}
	}
	if chosenAmb == nil && len(e.ambOrder) > 0 {
		chosenAmb = e.ambulances[e.ambOrder[0]]
	}

	now := time.Now().UTC()
	caseID := fmt.Sprintf("MUM-%03d", e.nextCaseSeq)
	famToken := fmt.Sprintf("fam-%03d-%d", e.nextCaseSeq, now.Unix()%10000)
	e.nextCaseSeq++

	ambCallSign := "108-MUM-UNIT"
	ambID := "amb-unassigned"
	if chosenAmb != nil {
		ambCallSign = chosenAmb.CallSign
		ambID = chosenAmb.ID
		chosenAmb.Status = "EN_ROUTE"
		chosenAmb.ActiveCaseID = caseID
		chosenAmb.Location = coords[0]
		chosenAmb.RouteCoords = coords
		chosenAmb.RouteStep = 0
	}

	h.InboundReservedBeds++

	initialMsg := fmt.Sprintf("PRE-ALERT: Incoming %s (%s) | ETA %.0f min | Need: %v",
		req.Triage.Severity, req.Triage.DPDPClinicalSummary, etaMin, req.Triage.RequiredCapabilities)

	greenCorridor := buildGreenCorridor(coords, etaMin, req.Triage.Severity, e.trafficJunctions)

	ec := &domain.EmergencyCase{
		ID:                       caseID,
		CreatedAt:                now,
		UpdatedAt:                now,
		Origin:                   req.Origin,
		OriginLabel:              req.OriginLabel,
		Triage:                   req.Triage,
		Vitals:                   req.Vitals,
		AssignedHospitalID:       h.ID,
		AssignedHospitalName:     h.Name,
		AmbulanceID:              ambID,
		AmbulanceCallSign:        ambCallSign,
		Status:                   "EN_ROUTE",
		ETAMin:                   etaMin,
		InitialETAMin:            etaMin,
		RouteCoords:              coords,
		RoutingSource:            routingSource,
		Backups:                  req.Recommendations,
		FamilyToken:              famToken,
		PreAlertEvents:           []domain.PreAlertEvent{{Timestamp: now, Hospital: h.Name, Message: initialMsg, Kind: "INITIAL"}},
		MilestoneFlags:           make(map[string]bool),
		OverrideReason:           req.OverrideReason,
		MinutesSaved:             req.MinutesSaved,
		SecondaryTransferAvoided: req.TransferAvoided,
		NearestComparison:        req.NearestComparison,
		GreenCorridor:            greenCorridor,
	}

	e.cases[caseID] = ec
	e.caseOrder = append(e.caseOrder, caseID)
	e.familyIndex[famToken] = caseID

	e.recordAuditLocked("DISPATCH", "DISPATCH_CASE", caseID, "Triage + Readiness Match",
		fmt.Sprintf("Locked 1 bed at %s; generated anonymized ER pre-alert & tokenized family link", h.Name))
	if len(greenCorridor) > 0 {
		e.recordAuditLocked("TRAFFIC_POLICE", "GREEN_CORRIDOR_REQUESTED", caseID, "Route & ETA Window Only",
			fmt.Sprintf("Requested clearance across %d Mumbai arterial junctions (zero medical data shared)", len(greenCorridor)))
	}

	e.impact.TotalDispatches++
	e.impact.ActiveCases = e.countActiveLocked()
	e.impact.TotalMinutesSaved += req.MinutesSaved
	if req.TransferAvoided {
		e.impact.SecondaryTransfersAvoided++
	}

	out := *ec
	e.mu.Unlock()
	e.broadcast()
	return out, nil
}

func (e *Engine) UpdateHospitalReadiness(ctx context.Context, hospitalID string, patch ReadinessPatch) (domain.Hospital, []string, error) {
	e.mu.Lock()
	h, ok := e.hospitals[hospitalID]
	if !ok {
		e.mu.Unlock()
		return domain.Hospital{}, nil, fmt.Errorf("hospital %q not found", hospitalID)
	}

	now := time.Now().UTC()
	if patch.ICUBedsAvailable != nil {
		h.ICUBedsAvailable = max(0, *patch.ICUBedsAvailable)
	}
	if patch.ERBedsAvailable != nil {
		h.ERBedsAvailable = max(0, *patch.ERBedsAvailable)
	}
	if patch.VentilatorsAvailable != nil {
		h.VentilatorsAvailable = max(0, *patch.VentilatorsAvailable)
	}
	if patch.BloodBankReady != nil {
		h.BloodBankReady = *patch.BloodBankReady
	}
	if patch.OnDutySpecialists != nil {
		h.OnDutySpecialists = *patch.OnDutySpecialists
	}
	if patch.FeedMode != nil {
		h.FeedMode = *patch.FeedMode
	}
	if patch.HeartbeatAgeSec != nil {
		h.HeartbeatAgeSec = *patch.HeartbeatAgeSec
		h.LastHeartbeat = now.Add(-time.Duration(*patch.HeartbeatAgeSec) * time.Second)
	} else if h.FeedMode != "OFFLINE_FALLBACK" {
		h.LastHeartbeat = now
		h.HeartbeatAgeSec = 0
	}

	// Check if active critical ICU cases headed here now need automatic diversion
	var impactedCases []string
	if h.ICUBedsAvailable == 0 {
		for _, cid := range e.caseOrder {
			c := e.cases[cid]
			if c.AssignedHospitalID == hospitalID && (c.Status == "EN_ROUTE" || c.Status == "PRE_ALERT_ACK") {
				impactedCases = append(impactedCases, cid)
			}
		}
	}
	updatedHospital := *h
	e.mu.Unlock()

	var diverted []string
	for _, cid := range impactedCases {
		if _, err := e.DivertCase(ctx, cid, fmt.Sprintf("%s lost ICU capacity mid-route", updatedHospital.Name)); err == nil {
			diverted = append(diverted, cid)
		}
	}

	e.broadcast()
	return updatedHospital, diverted, nil
}

func (e *Engine) DivertCase(ctx context.Context, caseID, reason string) (domain.EmergencyCase, error) {
	e.mu.RLock()
	c, ok := e.cases[caseID]
	if !ok {
		e.mu.RUnlock()
		return domain.EmergencyCase{}, fmt.Errorf("case %q not found", caseID)
	}
	oldHospID := c.AssignedHospitalID
	triage := c.Triage
	ambPos := c.Origin
	if amb, exists := e.ambulances[c.AmbulanceID]; exists {
		ambPos = amb.Location
	}
	e.mu.RUnlock()

	eval, err := e.rankCandidates(ctx, ambPos, triage, oldHospID)
	if err != nil || len(eval.Recommendations) == 0 {
		return domain.EmergencyCase{}, fmt.Errorf("no alternate hospital available for diversion")
	}

	newRec := eval.Recommendations[0]

	e.mu.Lock()
	c = e.cases[caseID]
	now := time.Now().UTC()

	if oldHosp, exists := e.hospitals[oldHospID]; exists && oldHosp.InboundReservedBeds > 0 {
		oldHosp.InboundReservedBeds--
	}
	if newHosp, exists := e.hospitals[newRec.HospitalID]; exists {
		newHosp.InboundReservedBeds++
	}

	c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
		Timestamp: now,
		Hospital:  c.AssignedHospitalName,
		Message:   fmt.Sprintf("CANCELLED / DIVERTED: %s", reason),
		Kind:      "DIVERTED",
	})

	c.AssignedHospitalID = newRec.HospitalID
	c.AssignedHospitalName = newRec.HospitalName
	c.Status = "DIVERTED"
	c.PreAlertAck = false
	c.PreAlertAckAt = nil
	c.ETAMin = newRec.ETAP50Min
	c.InitialETAMin = newRec.ETAP50Min
	c.RouteCoords = newRec.RouteCoords
	c.RoutingSource = newRec.RoutingSource
	c.Backups = eval.Recommendations
	c.UpdatedAt = now
	c.GreenCorridor = buildGreenCorridor(newRec.RouteCoords, newRec.ETAP50Min, triage.Severity, e.trafficJunctions)
	c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
		Timestamp: now,
		Hospital:  newRec.HospitalName,
		Message:   fmt.Sprintf("URGENT DIVERSION PRE-ALERT: %s (%s) | New ETA %.0f min", triage.Severity, triage.DPDPClinicalSummary, newRec.ETAP50Min),
		Kind:      "INITIAL",
	})

	e.recordAuditLocked("DISPATCH", "AUTO_DIVERSION", caseID, "De-identified Clinical + Route",
		fmt.Sprintf("Diverted from old facility to %s; old pre-alert revoked", newRec.HospitalName))

	if amb, exists := e.ambulances[c.AmbulanceID]; exists && len(newRec.RouteCoords) > 0 {
		amb.RouteCoords = newRec.RouteCoords
		amb.RouteStep = 0
		amb.Status = "EN_ROUTE"
	}

	e.impact.AutoDiversionsExecuted++
	out := *c
	e.mu.Unlock()
	e.broadcast()
	return out, nil
}

func (e *Engine) AcknowledgePreAlert(caseID string) (domain.EmergencyCase, error) {
	e.mu.Lock()
	c, ok := e.cases[caseID]
	if !ok {
		e.mu.Unlock()
		return domain.EmergencyCase{}, fmt.Errorf("case %q not found", caseID)
	}
	now := time.Now().UTC()
	c.PreAlertAck = true
	c.PreAlertAckAt = &now
	if c.Status == "EN_ROUTE" || c.Status == "DIVERTED" {
		c.Status = "PRE_ALERT_ACK"
	}
	c.UpdatedAt = now
	c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
		Timestamp: now,
		Hospital:  c.AssignedHospitalName,
		Message:   "ER / ICU Team Acknowledged — Bay & Specialist Prepped",
		Kind:      "ACK",
	})
	e.recordAuditLocked("HOSPITAL_ER", "PRE_ALERT_ACK", caseID, "DPDP Minimized Clinical",
		fmt.Sprintf("%s acknowledged readiness prep", c.AssignedHospitalName))
	out := *c
	e.mu.Unlock()
	e.broadcast()
	return out, nil
}

func (e *Engine) UpdateVitals(caseID string, vitals domain.Vitals, note string) (domain.EmergencyCase, error) {
	e.mu.Lock()
	c, ok := e.cases[caseID]
	if !ok {
		e.mu.Unlock()
		return domain.EmergencyCase{}, fmt.Errorf("case %q not found", caseID)
	}
	now := time.Now().UTC()
	c.Vitals = &vitals
	c.UpdatedAt = now

	msg := fmt.Sprintf("Vitals delta: SBP %d | SpO2 %d%% | HR %d | GCS %d", vitals.BPSystolic, vitals.SpO2, vitals.HeartRate, vitals.GCS)
	if note != "" {
		msg += " (" + note + ")"
	}
	c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
		Timestamp: now,
		Hospital:  c.AssignedHospitalName,
		Message:   msg,
		Kind:      "VITALS_ALERT",
	})
	out := *c
	e.mu.Unlock()
	e.broadcast()
	return out, nil
}

func (e *Engine) MarkArrived(caseID string) (domain.EmergencyCase, error) {
	e.mu.Lock()
	c, ok := e.cases[caseID]
	if !ok {
		e.mu.Unlock()
		return domain.EmergencyCase{}, fmt.Errorf("case %q not found", caseID)
	}
	now := time.Now().UTC()
	if c.Status != "ARRIVED" {
		if h, exists := e.hospitals[c.AssignedHospitalID]; exists && h.InboundReservedBeds > 0 {
			h.InboundReservedBeds--
		}
		if amb, exists := e.ambulances[c.AmbulanceID]; exists {
			amb.Status = "IDLE"
			amb.ActiveCaseID = ""
		}
	}
	c.Status = "ARRIVED"
	c.ETAMin = 0
	c.UpdatedAt = now
	c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
		Timestamp: now,
		Hospital:  c.AssignedHospitalName,
		Message:   "Ambulance arrived at ER bay — handoff complete",
		Kind:      "ARRIVED",
	})
	e.impact.ActiveCases = e.countActiveLocked()
	out := *c
	e.mu.Unlock()
	e.broadcast()
	return out, nil
}

func (e *Engine) SetEnvironmentSim(peakHour, monsoon *bool, floodZoneID string, floodActive *bool) Snapshot {
	e.mu.Lock()
	if peakHour != nil {
		e.simState.PeakHourActive = *peakHour
	}
	if monsoon != nil {
		e.simState.MonsoonActive = *monsoon
		for _, fz := range e.floodZones {
			if fz.ID == "hindmata" || fz.ID == "kurla-lbs" {
				fz.Active = *monsoon
			}
		}
	}
	if floodZoneID != "" && floodActive != nil {
		if fz, ok := e.floodZones[floodZoneID]; ok {
			fz.Active = *floodActive
		}
	}
	e.mu.Unlock()
	e.broadcast()
	return e.Snapshot()
}

// GetHospitalPreAlerts returns DPDP Act 2023 minimized clinical views for a hospital.
func (e *Engine) GetHospitalPreAlerts(hospitalID string) []domain.HospitalPreAlertView {
	e.mu.RLock()
	defer e.mu.RUnlock()

	out := make([]domain.HospitalPreAlertView, 0)
	for i := len(e.caseOrder) - 1; i >= 0; i-- {
		c := e.cases[e.caseOrder[i]]
		if c.AssignedHospitalID != hospitalID {
			continue
		}
		out = append(out, domain.HospitalPreAlertView{
			CaseID:               c.ID,
			HospitalID:           c.AssignedHospitalID,
			HospitalName:         c.AssignedHospitalName,
			AmbulanceCallSign:    c.AmbulanceCallSign,
			Status:               c.Status,
			ETAMin:               c.ETAMin,
			DPDPClinicalSummary:  c.Triage.DPDPClinicalSummary,
			Category:             c.Triage.Category,
			Severity:             c.Triage.Severity,
			RequiredCapabilities: c.Triage.RequiredCapabilities,
			LatestVitals:         c.Vitals,
			PreAlertAck:          c.PreAlertAck,
			PreAlertAckAt:        c.PreAlertAckAt,
			PreAlertEvents:       c.PreAlertEvents,
			PrivacyMode:          "DPDP_ACT_2023_MINIMIZED",
		})
	}
	return out
}

// GetFamilyTracker returns a zero-clinical, zero-PII public view for families.
func (e *Engine) GetFamilyTracker(token string) (domain.FamilyTrackerView, bool) {
	e.mu.RLock()
	defer e.mu.RUnlock()

	cid, ok := e.familyIndex[token]
	if !ok {
		return domain.FamilyTrackerView{}, false
	}
	c, ok := e.cases[cid]
	if !ok {
		return domain.FamilyTrackerView{}, false
	}
	h := e.hospitals[c.AssignedHospitalID]

	milestones := []string{"Ambulance Dispatched"}
	if c.Status == "DIVERTED" {
		milestones = append(milestones, "Re-routed to Ready Hospital")
	}
	milestones = append(milestones, "En Route to Hospital")
	if c.PreAlertAck {
		milestones = append(milestones, "Hospital ER Team Pre-Alerted & Ready")
	}
	if c.Status == "ARRIVED" {
		milestones = append(milestones, "Arrived Safely at Hospital")
	}

	return domain.FamilyTrackerView{
		Token:             token,
		CaseRef:           c.ID,
		HospitalName:      c.AssignedHospitalName,
		HospitalAddress:   h.Address,
		Ward:              h.Ward,
		AmbulanceCallSign: c.AmbulanceCallSign,
		Status:            c.Status,
		ETAMin:            c.ETAMin,
		Milestones:        milestones,
		PrivacyNotice:     "Protected under India DPDP Act 2023 — medical details & personal identifiers are never shared on public tracking links.",
	}, true
}

func (e *Engine) ClearCorridorJunction(caseID, junctionID string) (domain.EmergencyCase, error) {
	e.mu.Lock()
	c, ok := e.cases[caseID]
	if !ok {
		e.mu.Unlock()
		return domain.EmergencyCase{}, fmt.Errorf("case %q not found", caseID)
	}
	now := time.Now().UTC()
	found := false
	jName := junctionID
	for i := range c.GreenCorridor {
		if c.GreenCorridor[i].JunctionID == junctionID {
			c.GreenCorridor[i].Status = "CLEARED"
			c.GreenCorridor[i].ClearedAt = &now
			jName = c.GreenCorridor[i].JunctionName
			found = true
			break
		}
	}
	if !found {
		e.mu.Unlock()
		return domain.EmergencyCase{}, fmt.Errorf("junction %q not on case corridor", junctionID)
	}
	c.UpdatedAt = now
	c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
		Timestamp: now,
		Hospital:  c.AssignedHospitalName,
		Message:   fmt.Sprintf("Mumbai Police cleared Green Corridor at %s", jName),
		Kind:      "CORRIDOR_CLEARED",
	})
	e.recordAuditLocked("TRAFFIC_POLICE", "CORRIDOR_CLEARED", caseID, "Junction ETA Only",
		fmt.Sprintf("Cleared signal priority at %s", jName))
	out := *c
	e.mu.Unlock()
	e.broadcast()
	return out, nil
}

func (e *Engine) GetDPDPInspector(caseID string) (domain.DPDPInspectorView, bool) {
	e.mu.RLock()
	defer e.mu.RUnlock()

	c, ok := e.cases[caseID]
	if !ok {
		return domain.DPDPInspectorView{}, false
	}

	h := e.hospitals[c.AssignedHospitalID]
	hospView := domain.HospitalPreAlertView{
		CaseID:               c.ID,
		HospitalID:           c.AssignedHospitalID,
		HospitalName:         c.AssignedHospitalName,
		AmbulanceCallSign:    c.AmbulanceCallSign,
		Status:               c.Status,
		ETAMin:               c.ETAMin,
		DPDPClinicalSummary:  c.Triage.DPDPClinicalSummary,
		Category:             c.Triage.Category,
		Severity:             c.Triage.Severity,
		RequiredCapabilities: c.Triage.RequiredCapabilities,
		LatestVitals:         c.Vitals,
		PreAlertAck:          c.PreAlertAck,
		PreAlertAckAt:        c.PreAlertAckAt,
		PreAlertEvents:       c.PreAlertEvents,
		PrivacyMode:          "DPDP_ACT_2023_MINIMIZED",
	}

	milestones := []string{"Ambulance Dispatched"}
	if c.Status == "DIVERTED" {
		milestones = append(milestones, "Re-routed to Ready Hospital")
	}
	milestones = append(milestones, "En Route to Hospital")
	if c.PreAlertAck {
		milestones = append(milestones, "Hospital ER Team Pre-Alerted & Ready")
	}
	if c.Status == "ARRIVED" {
		milestones = append(milestones, "Arrived Safely at Hospital")
	}
	famView := domain.FamilyTrackerView{
		Token:             c.FamilyToken,
		CaseRef:           c.ID,
		HospitalName:      c.AssignedHospitalName,
		HospitalAddress:   h.Address,
		Ward:              h.Ward,
		AmbulanceCallSign: c.AmbulanceCallSign,
		Status:            c.Status,
		ETAMin:            c.ETAMin,
		Milestones:        milestones,
		PrivacyNotice:     "Protected under India DPDP Act 2023 — medical details & personal identifiers are never shared on public tracking links.",
	}

	var caseAudit []domain.AuditEvent
	for i := len(e.auditEvents) - 1; i >= 0; i-- {
		if e.auditEvents[i].CaseID == caseID {
			caseAudit = append(caseAudit, e.auditEvents[i])
		}
	}

	provenance := []domain.DataProvenanceItem{
		{Dataset: "14 Mumbai Hospitals (Coordinates, Wards, Facility Type)", Category: "REAL_PUBLIC_BASELINE", Source: "BMC / MCGM & OpenStreetMap"},
		{Dataset: "Road Geometry & Base Drive Times", Category: "REAL_PUBLIC_BASELINE", Source: "OpenStreetMap / OSRM"},
		{Dataset: "5 Monsoon Waterlogging Hotspots & 8 Arterial Junctions", Category: "REAL_PUBLIC_BASELINE", Source: "Mumbai Monsoon & Traffic GIS Baselines"},
		{Dataset: "Live ICU/ER/Ventilator Counts & Specialist Roster", Category: "SIMULATED_LIVE_FEED", Source: "Documented Synthetic Telemetry Stream"},
		{Dataset: "Ambulance GPS Movement & Peak-Hour/Flood Triggers", Category: "SIMULATED_LIVE_FEED", Source: "Interactive Simulation Engine"},
	}

	return domain.DPDPInspectorView{
		CaseID:          c.ID,
		HospitalPayload: hospView,
		FamilyPayload:   famView,
		AuditTrail:      caseAudit,
		DataProvenance:  provenance,
	}, true
}

func (e *Engine) recordAuditLocked(actorRole, action, caseID, scope, note string) {
	e.auditEvents = append(e.auditEvents, domain.AuditEvent{
		Timestamp: time.Now().UTC(),
		ActorRole: actorRole,
		Action:    action,
		CaseID:    caseID,
		DataScope: scope,
		DPDPNote:  note,
	})
	if len(e.auditEvents) > 100 {
		e.auditEvents = e.auditEvents[len(e.auditEvents)-100:]
	}
}

func buildGreenCorridor(routeCoords []domain.LatLng, etaMin float64, severity string, junctions []domain.TrafficJunction) []domain.GreenCorridorSignal {
	if len(routeCoords) < 2 || (severity != "CRITICAL" && severity != "URGENT") {
		return nil
	}
	type hit struct {
		stepIdx int
		j       domain.TrafficJunction
	}
	var hits []hit
	for _, j := range junctions {
		bestIdx := -1
		bestDist := 1800.0 // within 1.8km of route polyline
		for idx, pt := range routeCoords {
			d := routing.HaversineMeters(pt, j.Location)
			if d <= bestDist {
				bestDist = d
				bestIdx = idx
			}
		}
		if bestIdx >= 0 {
			hits = append(hits, hit{stepIdx: bestIdx, j: j})
		}
	}
	sort.Slice(hits, func(i, j int) bool { return hits[i].stepIdx < hits[j].stepIdx })
	if len(hits) > 4 {
		hits = hits[:4]
	}

	signals := make([]domain.GreenCorridorSignal, 0, len(hits))
	for _, h := range hits {
		frac := float64(h.stepIdx) / float64(len(routeCoords)-1)
		win := math.Round(max(1.0, etaMin*frac)*10) / 10
		signals = append(signals, domain.GreenCorridorSignal{
			JunctionID:   h.j.ID,
			JunctionName: h.j.Name,
			Corridor:     h.j.Corridor,
			Location:     h.j.Location,
			ETAWindowMin: win,
			Status:       "REQUESTED",
		})
	}
	return signals
}

// StartTicker advances active ambulances along their routes every 2 seconds.
func (e *Engine) StartTicker(ctx context.Context) {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if e.tickAmbulances() {
				e.broadcast()
			}
		}
	}
}

func (e *Engine) tickAmbulances() bool {
	e.mu.Lock()
	defer e.mu.Unlock()

	changed := false
	now := time.Now().UTC()

	for _, cid := range e.caseOrder {
		c := e.cases[cid]
		if c.Status == "ARRIVED" {
			continue
		}
		amb, ok := e.ambulances[c.AmbulanceID]
		if !ok || len(c.RouteCoords) < 2 {
			continue
		}

		// Move ~1/16th of route per 2s tick (~32s full demo transit)
		stepDelta := max(1, len(c.RouteCoords)/16)
		nextStep := min(len(c.RouteCoords)-1, amb.RouteStep+stepDelta)
		if nextStep != amb.RouteStep {
			amb.RouteStep = nextStep
			amb.Location = c.RouteCoords[nextStep]
			remainingFrac := float64(len(c.RouteCoords)-1-nextStep) / float64(len(c.RouteCoords)-1)
			c.ETAMin = math.Round((c.InitialETAMin*remainingFrac)*10) / 10
			c.UpdatedAt = now
			changed = true

			if c.ETAMin <= 5.0 && !c.MilestoneFlags["T5"] {
				c.MilestoneFlags["T5"] = true
				c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
					Timestamp: now,
					Hospital:  c.AssignedHospitalName,
					Message:   "T-5 MIN PRE-ALERT: Clear ER triage bay & elevator",
					Kind:      "ETA_UPDATE",
				})
			}
			if c.ETAMin <= 2.0 && !c.MilestoneFlags["T2"] {
				c.MilestoneFlags["T2"] = true
				c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
					Timestamp: now,
					Hospital:  c.AssignedHospitalName,
					Message:   "T-2 MIN PRE-ALERT: Ambulance approaching gate",
					Kind:      "ETA_UPDATE",
				})
			}

			if nextStep == len(c.RouteCoords)-1 {
				c.Status = "ARRIVED"
				c.ETAMin = 0
				amb.Status = "IDLE"
				amb.ActiveCaseID = ""
				if h, exists := e.hospitals[c.AssignedHospitalID]; exists && h.InboundReservedBeds > 0 {
					h.InboundReservedBeds--
				}
				c.PreAlertEvents = append(c.PreAlertEvents, domain.PreAlertEvent{
					Timestamp: now,
					Hospital:  c.AssignedHospitalName,
					Message:   "Ambulance arrived at ER bay — handoff complete",
					Kind:      "ARRIVED",
				})
				e.impact.ActiveCases = e.countActiveLocked()
			}
		}
	}

	return changed
}

func (e *Engine) countActiveLocked() int {
	n := 0
	for _, cid := range e.caseOrder {
		if e.cases[cid].Status != "ARRIVED" {
			n++
		}
	}
	return n
}

func fallbackTriage(notes string) domain.TriageSummary {
	return domain.TriageSummary{
		Category:             "GENERAL_ER",
		Severity:             "URGENT",
		RequiredCapabilities: []string{"ER_BED", "ICU_BED"},
		StabilityWindowMin:   35,
		InstabilityScore:     0.6,
		RedFlags:             []string{"Fallback clinical triage"},
		DPDPClinicalSummary:  "Adult | URGENT Acute Case (" + notes + ")",
	}
}

func fallbackRank(candidates []aiclient.HospitalCandidatePayload, routes map[string]routing.RouteResult) aiclient.RankHospitalsResponse {
	recs := make([]domain.RankedRecommendation, 0, min(3, len(candidates)))
	for i, c := range candidates {
		if i >= 3 {
			break
		}
		rt := routes[c.ID]
		recs = append(recs, domain.RankedRecommendation{
			HospitalID:           c.ID,
			HospitalName:         c.Name,
			Ward:                 c.Ward,
			HospitalType:         c.HospitalType,
			Rank:                 i + 1,
			CompositeScore:       75.0 - float64(i*5),
			DistanceKm:           rt.DistanceKm,
			ETAP50Min:            rt.BaseDurationMin * 1.2,
			ETAP90Min:            rt.BaseDurationMin * 1.5,
			DelayRisk:            "MODERATE",
			EffectiveICUBeds:     max(0, c.ICUBedsAvailable-c.InboundReservedBeds),
			ERBedsAvailable:      c.ERBedsAvailable,
			VentilatorsAvailable: c.VentilatorsAvail,
			ReadinessProbability: 0.75,
			ConfidenceScore:      0.70,
			ConfidenceLabel:      "MODERATE_MANUAL",
			IsFullyReady:         c.ICUBedsAvailable > 0,
			Reasons:              []string{"Deterministic local ranking fallback"},
		})
	}
	return aiclient.RankHospitalsResponse{
		Recommendations:   recs,
		NearestComparison: "Local fallback ranking active.",
	}
}

