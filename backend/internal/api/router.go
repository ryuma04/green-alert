package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"goldenhour-backend/internal/aiclient"
	"goldenhour-backend/internal/config"
	"goldenhour-backend/internal/domain"
	"goldenhour-backend/internal/store"
)

// AIChecker abstracts downstream AI health checks for testing.
type AIChecker interface {
	Health(ctx context.Context) (*aiclient.HealthResponse, error)
}

// NewRouter builds the HTTP router with CORS, REST endpoints, and live SSE stream.
func NewRouter(cfg config.Config, ai AIChecker, eng *store.Engine) http.Handler {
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
				"mid-route-diversion",
			},
		})
	})

	if eng != nil {
		registerEngineRoutes(mux, eng)
	}

	return withCORS(cfg.AllowedOrigin, mux)
}

func registerEngineRoutes(mux *http.ServeMux, eng *store.Engine) {
	mux.HandleFunc("GET /api/v1/snapshot", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, eng.Snapshot())
	})

	mux.HandleFunc("GET /api/v1/stream", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		ch, unsub := eng.Subscribe()
		defer unsub()

		// Send immediate initial frame
		sendSSE(w, flusher, eng.Snapshot())

		for {
			select {
			case <-r.Context().Done():
				return
			case snap, open := <-ch:
				if !open {
					return
				}
				sendSSE(w, flusher, snap)
			}
		}
	})

	mux.HandleFunc("POST /api/v1/emergencies/evaluate", func(w http.ResponseWriter, r *http.Request) {
		var req store.EvaluateRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid evaluate request")
			return
		}
		if req.Notes == "" {
			writeError(w, http.StatusBadRequest, "notes are required")
			return
		}
		res, err := eng.EvaluateEmergency(r.Context(), req)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, res)
	})

	mux.HandleFunc("POST /api/v1/emergencies/dispatch", func(w http.ResponseWriter, r *http.Request) {
		var req store.DispatchRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid dispatch request")
			return
		}
		if req.SelectedHospital == "" {
			writeError(w, http.StatusBadRequest, "selected_hospital_id is required")
			return
		}
		ec, err := eng.DispatchCase(req)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusCreated, ec)
	})

	mux.HandleFunc("GET /api/v1/hospitals/{id}/pre-alerts", func(w http.ResponseWriter, r *http.Request) {
		hospitalID := r.PathValue("id")
		alerts := eng.GetHospitalPreAlerts(hospitalID)
		writeJSON(w, http.StatusOK, map[string]any{
			"hospital_id": hospitalID,
			"pre_alerts":  alerts,
		})
	})

	mux.HandleFunc("PATCH /api/v1/hospitals/{id}/readiness", func(w http.ResponseWriter, r *http.Request) {
		hospitalID := r.PathValue("id")
		var patch store.ReadinessPatch
		if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
			writeError(w, http.StatusBadRequest, "invalid readiness payload")
			return
		}
		hosp, diverted, err := eng.UpdateHospitalReadiness(r.Context(), hospitalID, patch)
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"hospital":       hosp,
			"diverted_cases": diverted,
		})
	})

	mux.HandleFunc("POST /api/v1/cases/{id}/ack", func(w http.ResponseWriter, r *http.Request) {
		ec, err := eng.AcknowledgePreAlert(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, ec)
	})

	mux.HandleFunc("POST /api/v1/cases/{id}/vitals", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Vitals domain.Vitals `json:"vitals"`
			Note   string        `json:"note"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid vitals payload")
			return
		}
		ec, err := eng.UpdateVitals(r.PathValue("id"), body.Vitals, body.Note)
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, ec)
	})

	mux.HandleFunc("POST /api/v1/cases/{id}/divert", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Reason string `json:"reason"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.Reason == "" {
			body.Reason = "Crew requested emergency diversion"
		}
		ec, err := eng.DivertCase(r.Context(), r.PathValue("id"), body.Reason)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, ec)
	})

	mux.HandleFunc("POST /api/v1/cases/{id}/arrive", func(w http.ResponseWriter, r *http.Request) {
		ec, err := eng.MarkArrived(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, ec)
	})

	mux.HandleFunc("POST /api/v1/cases/{id}/corridor/{junctionId}/clear", func(w http.ResponseWriter, r *http.Request) {
		ec, err := eng.ClearCorridorJunction(r.PathValue("id"), r.PathValue("junctionId"))
		if err != nil {
			writeError(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, ec)
	})

	mux.HandleFunc("GET /api/v1/cases/{id}/dpdp-inspect", func(w http.ResponseWriter, r *http.Request) {
		view, ok := eng.GetDPDPInspector(r.PathValue("id"))
		if !ok {
			writeError(w, http.StatusNotFound, "case not found")
			return
		}
		writeJSON(w, http.StatusOK, view)
	})

	mux.HandleFunc("GET /api/v1/family/{token}", func(w http.ResponseWriter, r *http.Request) {
		view, ok := eng.GetFamilyTracker(r.PathValue("token"))
		if !ok {
			writeError(w, http.StatusNotFound, "tracking link expired or not found")
			return
		}
		writeJSON(w, http.StatusOK, view)
	})

	mux.HandleFunc("POST /api/v1/sim/environment", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			PeakHourActive *bool  `json:"peak_hour_active"`
			MonsoonActive  *bool  `json:"monsoon_active"`
			FloodZoneID    string `json:"flood_zone_id"`
			FloodActive    *bool  `json:"flood_active"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid sim payload")
			return
		}
		snap := eng.SetEnvironmentSim(body.PeakHourActive, body.MonsoonActive, body.FloodZoneID, body.FloodActive)
		writeJSON(w, http.StatusOK, snap)
	})

	mux.HandleFunc("POST /api/v1/sim/reset", func(w http.ResponseWriter, r *http.Request) {
		eng.Reset()
		writeJSON(w, http.StatusOK, eng.Snapshot())
	})
}

func sendSSE(w http.ResponseWriter, flusher http.Flusher, payload any) {
	data, err := json.Marshal(payload)
	if err != nil {
		return
	}
	fmt.Fprintf(w, "data: %s\n\n", data)
	flusher.Flush()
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

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
