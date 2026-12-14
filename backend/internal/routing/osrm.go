package routing

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"goldenhour-backend/internal/domain"
)

// RouteResult captures road geometry, distance, duration, and flood checks.
type RouteResult struct {
	DistanceKm          float64
	BaseDurationMin     float64
	Coords              []domain.LatLng
	Source              string // OSRM_PUBLIC | LOCAL_CORRIDOR_FALLBACK
	IntersectsFloodZone bool
	FloodRerouted       bool
}

// Router wraps public OSRM routing with Mumbai flood-avoidance and local fallback.
type Router struct {
	osrmBaseURL string
	httpClient  *http.Client
}

func NewRouter(osrmBaseURL string) *Router {
	if osrmBaseURL == "" {
		osrmBaseURL = "https://router.project-osrm.org"
	}
	return &Router{
		osrmBaseURL: strings.TrimRight(osrmBaseURL, "/"),
		httpClient: &http.Client{
			Timeout: 2500 * time.Millisecond,
		},
	}
}

type osrmResponse struct {
	Code   string `json:"code"`
	Routes []struct {
		Distance float64 `json:"distance"` // meters
		Duration float64 `json:"duration"` // seconds
		Geometry struct {
			Coordinates [][]float64 `json:"coordinates"` // [lng, lat]
		} `json:"geometry"`
	} `json:"routes"`
}

// ComputeRoute fetches real OSM road routing via OSRM or falls back locally.
func (r *Router) ComputeRoute(ctx context.Context, origin, dest domain.LatLng, floodZones []domain.FloodZone) RouteResult {
	res, err := r.queryOSRM(ctx, []domain.LatLng{origin, dest})
	if err != nil {
		res = r.fallbackRoute(origin, dest)
	}

	hit := firstIntersectedFlood(res.Coords, floodZones)
	if hit != nil {
		// Attempt detour waypoint perpendicular to the flooded center
		detour := computeDetourWaypoint(origin, dest, *hit)
		if detoured, err := r.queryOSRM(ctx, []domain.LatLng{origin, detour, dest}); err == nil {
			if firstIntersectedFlood(detoured.Coords, floodZones) == nil {
				detoured.FloodRerouted = true
				return detoured
			}
		}
		// Even on fallback, synthesize a clean detour bypass if possible or mark warning
		fbDetour := r.fallbackDetour(origin, detour, dest)
		if firstIntersectedFlood(fbDetour.Coords, floodZones) == nil {
			fbDetour.FloodRerouted = true
			return fbDetour
		}
		res.IntersectsFloodZone = true
	}

	return res
}

func (r *Router) queryOSRM(ctx context.Context, waypoints []domain.LatLng) (RouteResult, error) {
	parts := make([]string, 0, len(waypoints))
	for _, wp := range waypoints {
		parts = append(parts, fmt.Sprintf("%.6f,%.6f", wp.Lng, wp.Lat))
	}
	url := fmt.Sprintf("%s/route/v1/driving/%s?overview=full&geometries=geojson", r.osrmBaseURL, strings.Join(parts, ";"))

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return RouteResult{}, err
	}

	resp, err := r.httpClient.Do(req)
	if err != nil {
		return RouteResult{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return RouteResult{}, fmt.Errorf("osrm status %d", resp.StatusCode)
	}

	var parsed osrmResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return RouteResult{}, err
	}
	if parsed.Code != "Ok" || len(parsed.Routes) == 0 {
		return RouteResult{}, fmt.Errorf("osrm returned code %s", parsed.Code)
	}

	rt := parsed.Routes[0]
	coords := make([]domain.LatLng, 0, len(rt.Geometry.Coordinates))
	for _, c := range rt.Geometry.Coordinates {
		if len(c) >= 2 {
			coords = append(coords, domain.LatLng{Lat: c[1], Lng: c[0]})
		}
	}

	return RouteResult{
		DistanceKm:      math.Round((rt.Distance/1000.0)*10) / 10,
		BaseDurationMin: math.Round((rt.Duration/60.0)*10) / 10,
		Coords:          coords,
		Source:          "OSRM_PUBLIC",
	}, nil
}

func (r *Router) fallbackRoute(origin, dest domain.LatLng) RouteResult {
	straightKm := HaversineMeters(origin, dest) / 1000.0
	roadKm := math.Max(0.4, straightKm*1.32) // Mumbai arterial tortuosity factor
	// ~26 km/h baseline ambulance urban speed before rush-hour multiplier
	durationMin := math.Max(2.0, (roadKm/26.0)*60.0)

	coords := interpolateLine(origin, dest, 14)
	return RouteResult{
		DistanceKm:      math.Round(roadKm*10) / 10,
		BaseDurationMin: math.Round(durationMin*10) / 10,
		Coords:          coords,
		Source:          "LOCAL_CORRIDOR_FALLBACK",
	}
}

func (r *Router) fallbackDetour(origin, via, dest domain.LatLng) RouteResult {
	leg1 := interpolateLine(origin, via, 8)
	leg2 := interpolateLine(via, dest, 8)
	coords := append(leg1, leg2[1:]...)

	distKm := (HaversineMeters(origin, via) + HaversineMeters(via, dest)) / 1000.0 * 1.25
	durMin := math.Max(3.0, (distKm/25.0)*60.0)
	return RouteResult{
		DistanceKm:      math.Round(distKm*10) / 10,
		BaseDurationMin: math.Round(durMin*10) / 10,
		Coords:          coords,
		Source:          "LOCAL_CORRIDOR_FALLBACK",
	}
}

func computeDetourWaypoint(origin, dest domain.LatLng, zone domain.FloodZone) domain.LatLng {
	// Offset perpendicular to origin->dest vector by ~1.3km away from flooded center
	dx := dest.Lng - origin.Lng
	dy := dest.Lat - origin.Lat
	norm := math.Hypot(dx, dy)
	if norm == 0 {
		return domain.LatLng{Lat: zone.Center.Lat + 0.012, Lng: zone.Center.Lng + 0.012}
	}
	perpLat := dx / norm
	perpLng := -dy / norm
	return domain.LatLng{
		Lat: zone.Center.Lat + perpLat*0.014,
		Lng: zone.Center.Lng + perpLng*0.014,
	}
}

func firstIntersectedFlood(coords []domain.LatLng, zones []domain.FloodZone) *domain.FloodZone {
	for i := range zones {
		z := &zones[i]
		if !z.Active {
			continue
		}
		for _, pt := range coords {
			if HaversineMeters(pt, z.Center) <= z.RadiusMeters {
				return z
			}
		}
	}
	return nil
}

func interpolateLine(a, b domain.LatLng, steps int) []domain.LatLng {
	pts := make([]domain.LatLng, 0, steps+1)
	for i := 0; i <= steps; i++ {
		t := float64(i) / float64(steps)
		pts = append(pts, domain.LatLng{
			Lat: a.Lat + (b.Lat-a.Lat)*t,
			Lng: a.Lng + (b.Lng-a.Lng)*t,
		})
	}
	return pts
}

// HaversineMeters returns great-circle distance in meters between two coordinates.
func HaversineMeters(a, b domain.LatLng) float64 {
	const earthR = 6371000.0
	lat1 := a.Lat * math.Pi / 180
	lat2 := b.Lat * math.Pi / 180
	dLat := (b.Lat - a.Lat) * math.Pi / 180
	dLng := (b.Lng - a.Lng) * math.Pi / 180

	sinLat := math.Sin(dLat / 2)
	sinLng := math.Sin(dLng / 2)
	h := sinLat*sinLat + math.Cos(lat1)*math.Cos(lat2)*sinLng*sinLng
	return 2 * earthR * math.Asin(math.Sqrt(h))
}

