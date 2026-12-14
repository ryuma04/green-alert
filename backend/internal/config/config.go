package config

import (
	"os"
	"time"
)

// Config holds runtime configuration for the Go backend service.
type Config struct {
	Port          string
	AIServiceURL  string
	AllowedOrigin string
	CityID        string
	ReadTimeout   time.Duration
	WriteTimeout  time.Duration
}

// Load reads configuration from environment variables with sensible local defaults.
func Load() Config {
	return Config{
		Port:          getEnv("PORT", "8080"),
		AIServiceURL:  getEnv("AI_SERVICE_URL", "http://localhost:8001"),
		AllowedOrigin: getEnv("ALLOWED_ORIGIN", "http://localhost:3000"),
		CityID:        getEnv("CITY_ID", "mumbai"),
		ReadTimeout:   10 * time.Second,
		WriteTimeout:  15 * time.Second,
	}
}

func getEnv(key, fallback string) string {
	if val, ok := os.LookupEnv(key); ok && val != "" {
		return val
	}
	return fallback
}

