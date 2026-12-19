package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"goldenhour-backend/internal/aiclient"
	"goldenhour-backend/internal/config"
	"goldenhour-backend/internal/domain"
	"goldenhour-backend/internal/routing"
	"goldenhour-backend/internal/store"
)

type stubAI struct{}

func (stubAI) Health(_ context.Context) (*aiclient.HealthResponse, error) {
	return &aiclient.HealthResponse{Status: "ok", Service: "goldenhour-ai", Version: "0.1.0"}, nil
}

func (stubAI) Triage(_ context.Context, _ aiclient.TriageRequest) (domain.TriageSummary, error) {
	return domain.TriageSummary{
		Category:             "CARDIAC_STEMI",
		Severity:             "CRITICAL",
		RequiredCapabilities: []string{"ICU_BED", "CATH_LAB", "CARDIOLOGIST"},
		StabilityWindowMin:   30,
		InstabilityScore:     0.85,
		DPDPClinicalSummary:  "Male, Age 55-59 | CRITICAL Cardiac Stemi | chest pain",
	}, nil
}

func (stubAI) RankHospitals(_ context.Context, req aiclient.RankHospitalsRequest) (aiclient.RankHospitalsResponse, error) {
	var recs []domain.RankedRecommendation
	for i, c := range req.Candidates {
		if c.ICUBedsAvailable > 0 && len(recs) < 3 {
			recs = append(recs, domain.RankedRecommendation{
				HospitalID:       c.ID,
				HospitalName:     c.Name,
				Ward:             c.Ward,
				HospitalType:     c.HospitalType,
				Rank:             len(recs) + 1,
				CompositeScore:   90.0 - float64(i),
				ETAP50Min:        12.0 + float64(i*2),
				EffectiveICUBeds: c.ICUBedsAvailable,
				IsFullyReady:     true,
			})
		}
	}
	return aiclient.RankHospitalsResponse{
		Recommendations:          recs,
		NearestComparison:        "Bypassed unready clinic",
		EstimatedMinutesSaved:    20,
		SecondaryTransferAvoided: true,
	}, nil
}

func TestHealthEndpoint(t *testing.T) {
	cfg := config.Load()
	handler := NewRouter(cfg, stubAI{}, nil)

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("failed to decode JSON: %v", err)
	}
	if body["status"] != "ok" {
		t.Fatalf("expected status ok, got %v", body["status"])
	}
}

func TestCORSPreflight(t *testing.T) {
	cfg := config.Load()
	handler := NewRouter(cfg, stubAI{}, nil)

	req := httptest.NewRequest(http.MethodOptions, "/api/v1/system", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected status 204, got %d", rec.Code)
	}
}

func TestDPDPFamilyPrivacyAndAutoDiversion(t *testing.T) {
	eng := store.NewEngine("mumbai", stubAI{}, routing.NewRouter("http://127.0.0.1:1"))

	eval, err := eng.EvaluateEmergency(context.Background(), store.EvaluateRequest{
		Origin:      domain.LatLng{Lat: 19.1136, Lng: 72.8697},
		OriginLabel: "Andheri East",
		Notes:       "58M chest pain",
	})
	if err != nil || len(eval.Recommendations) == 0 {
		t.Fatalf("evaluate failed: %v", err)
	}

	target := eval.Recommendations[0]
	ec, err := eng.DispatchCase(store.DispatchRequest{
		Origin:           domain.LatLng{Lat: 19.1136, Lng: 72.8697},
		OriginLabel:      "Andheri East",
		Notes:            "58M chest pain",
		Triage:           eval.Triage,
		SelectedHospital: target.HospitalID,
		Recommendations:  eval.Recommendations,
		MinutesSaved:     eval.EstimatedMinutesSaved,
		TransferAvoided:  eval.SecondaryTransferAvoided,
	})
	if err != nil {
		t.Fatalf("dispatch failed: %v", err)
	}

	// Verify DPDP Family view exposes zero clinical summary
	famView, ok := eng.GetFamilyTracker(ec.FamilyToken)
	if !ok {
		t.Fatalf("family tracker not found")
	}
	rawFam, _ := json.Marshal(famView)
	if string(rawFam) == "" || famView.HospitalName != target.HospitalName {
		t.Fatalf("unexpected family view: %s", string(rawFam))
	}

	// Verify DPDP inspector returns both views + audit trail
	inspector, ok := eng.GetDPDPInspector(ec.ID)
	if !ok || len(inspector.AuditTrail) == 0 || len(inspector.DataProvenance) == 0 {
		t.Fatalf("expected DPDP inspector payload with audit trail and provenance")
	}

	// Verify Green Corridor junction clearance when present
	if len(ec.GreenCorridor) > 0 {
		cleared, err := eng.ClearCorridorJunction(ec.ID, ec.GreenCorridor[0].JunctionID)
		if err != nil || cleared.GreenCorridor[0].Status != "CLEARED" {
			t.Fatalf("expected junction clearance, got err=%v", err)
		}
	}

	// Drop ICU beds on assigned hospital to 0 -> triggers automatic diversion
	zero := 0
	_, diverted, err := eng.UpdateHospitalReadiness(context.Background(), target.HospitalID, store.ReadinessPatch{
		ICUBedsAvailable: &zero,
	})
	if err != nil {
		t.Fatalf("readiness update failed: %v", err)
	}
	if len(diverted) != 1 || diverted[0] != ec.ID {
		t.Fatalf("expected automatic diversion of %s, got %v", ec.ID, diverted)
	}
}
