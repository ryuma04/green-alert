package api

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"goldenhour-backend/internal/aiclient"
	"goldenhour-backend/internal/config"
)

// AIChecker abstracts downstream AI health checks for testing.
type AIChecker interface {
	Health(ctx context.Context) (*aiclient.HealthResponse, error)
}

// NewRouter builds the HTTP router with CORS and core health/status endpoints.
func NewRouter(cfg config.Config, ai AIChecker) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		aiStatus := "unreachable"
		var aiErr string
		if ai != nil {
			if res, err := ai.Health(ctx); err == nil && res != nil {
				aiStatus = res.Status
			} else if err != nil {
				aiErr = err.Error()
			}
		}

		writeJSON(w, http.StatusOK, map[string]any{
			"status":     "ok",
			"service":    "goldenhour-backend",
			"city":       cfg.CityID,
			"timestamp":  time.Now().UTC().Format(time.RFC3339),
			"ai_service": map[string]any{"status": aiStatus, "error": aiErr},
		})
	})

	mux.HandleFunc("GET /api/v1/system", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"city_id":        cfg.CityID,
			"ai_service_url": cfg.AIServiceURL,
			"capabilities": []string{
				"hospital-readiness-registry",
				"osrm-flood-aware-routing",
				"dpdp-2023-privacy-projection",
				"pre-alert-state-machine",
			},
		})
	})

	return withCORS(cfg.AllowedOrigin, mux)
}

func withCORS(allowedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", allowedOrigin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

