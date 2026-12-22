package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Server struct {
	verifier *WasmVerifier
	store    *Store
	hmacKey  []byte
	rlMu     sync.Mutex
	rlHits   map[string][]time.Time
}

func main() {
	addr := flag.String("addr", ":8095", "HTTP listen address")
	wasmPath := flag.String("wasm", "../../web/bits_crush.wasm", "Path to bits_crush.wasm")
	dbPath := flag.String("db", "bits_crush.db", "Path to SQLite database")
	webDir := flag.String("web", "", "Optional static web directory to serve (e.g. ../../web)")
	flag.Parse()

	ctx := context.Background()
	verifier, err := NewWasmVerifier(ctx, *wasmPath)
	if err != nil {
		log.Fatalf("wasm init failed: %v", err)
	}
	defer verifier.Close(ctx)

	store, err := OpenStore(*dbPath)
	if err != nil {
		log.Fatalf("sqlite init failed: %v", err)
	}
	defer store.Close()

	hmacKey := []byte(os.Getenv("BITS_CRUSH_HMAC_SECRET"))
	if len(hmacKey) < 16 {
		hmacKey = make([]byte, 32)
		_, _ = rand.Read(hmacKey)
		log.Println("WARN: BITS_CRUSH_HMAC_SECRET not set; using ephemeral signing key")
	}

	srv := &Server{
		verifier: verifier,
		store:    store,
		hmacKey:  hmacKey,
		rlHits:   make(map[string][]time.Time),
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", srv.handleHealth)
	mux.HandleFunc("POST /api/runs/start", srv.handleStartRun)
	mux.HandleFunc("POST /api/runs/submit", srv.handleSubmitRun)
	mux.HandleFunc("GET /api/leaderboard", srv.handleLeaderboard)
	lobby := NewLobbyHub()
	mux.HandleFunc("GET /api/replays/{id}", srv.handleGetReplay)
	mux.HandleFunc("GET /ws/lobby", lobby.HandleWS)

	if *webDir != "" {
		mux.Handle("/", http.FileServer(http.Dir(*webDir)))
		log.Printf("Serving static web files from %s", *webDir)
	}

	log.Printf("Bits Crush authoritative Go server listening on %s (wasm=%s, db=%s)", *addr, *wasmPath, *dbPath)
	if err := http.ListenAndServe(*addr, withCORS(mux)); err != nil {
		log.Fatal(err)
	}
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) allowIP(ip string, maxPerMin int) bool {
	s.rlMu.Lock()
	defer s.rlMu.Unlock()
	now := time.Now()
	cutoff := now.Add(-time.Minute)
	hits := s.rlHits[ip]
	kept := hits[:0]
	for _, t := range hits {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= maxPerMin {
		s.rlHits[ip] = kept
		return false
	}
	s.rlHits[ip] = append(kept, now)
	return true
}

func clientIP(r *http.Request) string {
	if xf := r.Header.Get("X-Forwarded-For"); xf != "" {
		return strings.TrimSpace(strings.Split(xf, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (s *Server) signToken(runID string, seed, mode uint32, issuedAt int64) string {
	mac := hmac.New(sha256.New, s.hmacKey)
	fmt.Fprintf(mac, "%s:%d:%d:%d", runID, seed, mode, issuedAt)
	return hex.EncodeToString(mac.Sum(nil))
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "tick_ms": FixedTickMs})
}

func (s *Server) handleStartRun(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if !s.allowIP(ip, 30) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	var req struct {
		Mode uint32 `json:"mode"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req)
	if req.Mode > 4 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid mode"})
		return
	}

	var idBytes [12]byte
	var seedBytes [4]byte
	_, _ = rand.Read(idBytes[:])
	_, _ = rand.Read(seedBytes[:])
	runID := hex.EncodeToString(idBytes[:])
	seed := binary.LittleEndian.Uint32(seedBytes[:])
	if seed == 0 {
		seed = 0x51F15EED
	}
	issuedAt := time.Now().Unix()

	if err := s.store.SaveRunToken(runID, seed, req.Mode, issuedAt, ip); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to issue run token"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"run_id":    runID,
		"seed":      seed,
		"mode":      req.Mode,
		"issued_at": issuedAt,
		"sig":       s.signToken(runID, seed, req.Mode, issuedAt),
	})
}

func (s *Server) handleSubmitRun(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if !s.allowIP(ip, 20) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	var req struct {
		RunID      string   `json:"run_id"`
		Sig        string   `json:"sig"`
		PlayerName string   `json:"player_name"`
		Replay     ReplayV1 `json:"replay"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid payload"})
		return
	}

	tok, err := s.store.ConsumeRunToken(req.RunID)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
		return
	}
	expectedSig := s.signToken(tok.RunID, tok.Seed, tok.Mode, tok.IssuedAt)
	if !hmac.Equal([]byte(req.Sig), []byte(expectedSig)) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid token signature"})
		return
	}
	if req.Replay.Seed != tok.Seed || req.Replay.Mode != tok.Mode {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "seed/mode mismatch with run token"})
		return
	}

	// Wall-clock sanity check: prevent speedhacked / pre-baked instant submissions
	replaySec := float64(req.Replay.TotalTicks) * (FixedTickMs / 1000.0)
	elapsedSec := float64(time.Now().Unix() - tok.IssuedAt)
	if replaySec > 5.0 && elapsedSec < replaySec*0.88 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "run submitted faster than real time"})
		return
	}

	verified, err := s.verifier.VerifyReplay(r.Context(), &req.Replay)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "replay verification failed: " + err.Error()})
		return
	}

	name := strings.TrimSpace(req.PlayerName)
	if name == "" {
		name = "Guest"
	}
	if len(name) > 20 {
		name = name[:20]
	}
	req.Replay.PlayerName = name

	replayID, err := s.store.SaveVerifiedRun(name, &req.Replay, verified)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save leaderboard entry"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"verified":  true,
		"replay_id": replayID,
		"result":    verified,
	})
}

func (s *Server) handleLeaderboard(w http.ResponseWriter, r *http.Request) {
	mode, _ := strconv.ParseUint(r.URL.Query().Get("mode"), 10, 32)
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	entries, err := s.store.TopLeaderboard(uint32(mode), limit)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"mode": mode, "entries": entries})
}

func (s *Server) handleGetReplay(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid replay id"})
		return
	}
	replay, err := s.store.GetReplay(id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "replay not found"})
		return
	}
	writeJSON(w, http.StatusOK, replay)
}
