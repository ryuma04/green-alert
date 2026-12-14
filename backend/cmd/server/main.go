package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"goldenhour-backend/internal/aiclient"
	"goldenhour-backend/internal/api"
	"goldenhour-backend/internal/config"
	"goldenhour-backend/internal/routing"
	"goldenhour-backend/internal/store"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg := config.Load()

	ai := aiclient.New(cfg.AIServiceURL)
	rt := routing.NewRouter("")
	eng := store.NewEngine(cfg.CityID, ai, rt)

	tickerCtx, cancelTicker := context.WithCancel(context.Background())
	defer cancelTicker()
	go eng.StartTicker(tickerCtx)

	router := api.NewRouter(cfg, ai, eng)

	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      router,
		ReadTimeout:  cfg.ReadTimeout,
		WriteTimeout: 0, // Allow long-lived SSE streams
	}

	go func() {
		logger.Info("starting go backend", "port", cfg.Port, "city", cfg.CityID, "ai_service_url", cfg.AIServiceURL)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server failed", "error", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	logger.Info("shutting down go backend")
	cancelTicker()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
	}
}
