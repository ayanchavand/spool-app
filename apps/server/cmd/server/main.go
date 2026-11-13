package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/routes"
)

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

// newHTTPServer bounds header reads (slowloris) without capping body/response
// time, since uploads, media streaming and SSE are legitimately long-lived.
func newHTTPServer(addr string, h http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           h,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
}

func main() {
	port := getEnv("PORT", "4320")
	host := getEnv("HOST", "0.0.0.0")

	executableDir, _ := os.Executable()
	baseDir := filepath.Dir(executableDir)

	webDistPath := getEnv("WEB_DIST_PATH", filepath.Join(baseDir, "../../web/dist"))
	if _, err := os.Stat(webDistPath); err != nil {
		// Try fallback relative to working directory
		if cwd, err := os.Getwd(); err == nil {
			fallback := filepath.Join(cwd, "../web/dist")
			if _, err := os.Stat(fallback); err == nil {
				webDistPath = fallback
			} else {
				fallback2 := filepath.Join(cwd, "apps/web/dist")
				if _, err := os.Stat(fallback2); err == nil {
					webDistPath = fallback2
				}
			}
		}
	}

	r := chi.NewRouter()
	routes.RegisterRoutes(r, webDistPath)

	addr := fmt.Sprintf("%s:%s", host, port)
	log.Printf("Server starting on http://%s (serving Web Dist from %s)", addr, webDistPath)

	srv := newHTTPServer(addr, r)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() { errCh <- srv.ListenAndServe() }()

	select {
	case err := <-errCh:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("Server failed to start: %v", err)
		}
	case <-ctx.Done():
		log.Printf("Shutting down...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			log.Printf("Graceful shutdown incomplete: %v", err)
		}
		db.CloseAllVaultDbs()
	}
}
