package aiclient

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"goldenhour-backend/internal/domain"
)

// HealthResponse mirrors the FastAPI /health response payload.
type HealthResponse struct {
	Status  string `json:"status"`
	Service string `json:"service"`
	Version string `json:"version"`
}

type TriageRequest struct {
	Notes  string         `json:"notes"`
	Age    *int           `json:"age,omitempty"`
	Gender string         `json:"gender,omitempty"`
	Vitals *domain.Vitals `json:"vitals,omitempty"`
}

type HospitalCandidatePayload struct {
	ID                  string   `json:"id"`
	Name                string   `json:"name"`
	Ward                string   `json:"ward"`
	HospitalType        string   `json:"hospital_type"`
	DistanceKm          float64  `json:"distance_km"`
	BaseDurationMin     float64  `json:"base_duration_min"`
	Corridors           []string `json:"corridors"`
	IntersectsFloodZone bool     `json:"intersects_flood_zone"`
	FloodRerouted       bool     `json:"flood_rerouted"`
	ICUBedsAvailable    int      `json:"icu_beds_available"`
	ERBedsAvailable     int      `json:"er_beds_available"`
	VentilatorsAvail    int      `json:"ventilators_available"`
	BloodBankReady      bool     `json:"blood_bank_ready"`
	Capabilities        []string `json:"capabilities"`
	OnDutySpecialists   []string `json:"on_duty_specialists"`
	FeedMode            string   `json:"feed_mode"`
	HeartbeatAgeSec     int      `json:"heartbeat_age_sec"`
	InboundReservedBeds int      `json:"inbound_reserved_beds"`
}

type RankHospitalsRequest struct {
	Triage         domain.TriageSummary       `json:"triage"`
	Candidates     []HospitalCandidatePayload `json:"candidates"`
	PeakHourActive bool                       `json:"peak_hour_active"`
	MonsoonActive  bool                       `json:"monsoon_active"`
	TopN           int                        `json:"top_n"`
}

type RankHospitalsResponse struct {
	Recommendations          []domain.RankedRecommendation `json:"recommendations"`
	NearestHospitalName      string                        `json:"nearest_hospital_name"`
	NearestHospitalETAMin    float64                       `json:"nearest_hospital_eta_min"`
	NearestComparison        string                        `json:"nearest_comparison"`
	EstimatedMinutesSaved    int                           `json:"estimated_minutes_saved"`
	SecondaryTransferAvoided bool                          `json:"secondary_transfer_avoided"`
	StabilizeFirstAlert      *string                       `json:"stabilize_first_alert"`
	StabilizePlan            *domain.StabilizePlan         `json:"stabilize_plan,omitempty"`
}

// Client communicates with the Python FastAPI AI service.
type Client struct {
	baseURL    string
	httpClient *http.Client
}

// New creates a new AI service HTTP client.
func New(baseURL string) *Client {
	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		httpClient: &http.Client{
			Timeout: 5 * time.Second,
		},
	}
}

// Health checks the availability of the downstream AI service.
func (c *Client) Health(ctx context.Context) (*HealthResponse, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/health", nil)
	if err != nil {
		return nil, fmt.Errorf("build ai health request: %w", err)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call ai health endpoint: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("ai health returned status %d", resp.StatusCode)
	}

	var payload HealthResponse
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, fmt.Errorf("decode ai health response: %w", err)
	}

	return &payload, nil
}

func (c *Client) Triage(ctx context.Context, payload TriageRequest) (domain.TriageSummary, error) {
	var out domain.TriageSummary
	err := c.postJSON(ctx, "/ai/triage", payload, &out)
	return out, err
}

func (c *Client) RankHospitals(ctx context.Context, payload RankHospitalsRequest) (RankHospitalsResponse, error) {
	var out RankHospitalsResponse
	err := c.postJSON(ctx, "/ai/rank-hospitals", payload, &out)
	return out, err
}

func (c *Client) postJSON(ctx context.Context, path string, reqBody, respBody any) error {
	raw, err := json.Marshal(reqBody)
	if err != nil {
		return fmt.Errorf("marshal request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(raw))
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("call %s: %w", path, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s returned status %d", path, resp.StatusCode)
	}

	if err := json.NewDecoder(resp.Body).Decode(respBody); err != nil {
		return fmt.Errorf("decode %s response: %w", path, err)
	}
	return nil
}
