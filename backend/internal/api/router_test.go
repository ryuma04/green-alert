package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"goldenhour-backend/internal/aiclient"
	"goldenhour-backend/internal/config"
)

type stubAIChecker struct {
	resp *aiclient.HealthResponse
	err  error
}

func (s stubAIChecker) Health(_ context.Context) (*aiclient.HealthResponse, error) {
	return s.resp, s.err
}

func TestHealthEndpoint(t *testing.T) {
	cfg := config.Load()
	handler := NewRouter(cfg, stubAIChecker{
		resp: &aiclient.HealthResponse{Status: "ok", Service: "goldenhour-ai", Version: "0.1.0"},
	})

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
	if body["city"] != "mumbai" {
		t.Fatalf("expected city mumbai, got %v", body["city"])
	}
}

func TestCORSPreflight(t *testing.T) {
	cfg := config.Load()
	handler := NewRouter(cfg, nil)

	req := httptest.NewRequest(http.MethodOptions, "/api/v1/system", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected status 204, got %d", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != cfg.AllowedOrigin {
		t.Fatalf("expected CORS origin %q, got %q", cfg.AllowedOrigin, got)
	}
}

