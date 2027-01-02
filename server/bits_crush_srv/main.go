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
	auth     *AuthClient
	hmacKey  []byte
	rlMu         sync.Mutex
	rlHits       map[string][]time.Time
	econMu       sync.Mutex
	econCooldown map[string]time.Time
	wifiEnv      *wifiEnvLoader
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8095", "HTTP listen address")
	udpAddr := flag.String("udp", ":8096", "BPN1 public UDP relay listen address (empty to disable)")
	wasmPath := flag.String("wasm", "../../web/bits_crush.wasm", "Path to bits_crush.wasm")
	mysqlDSN := flag.String("dsn", os.Getenv("BITS_CRUSH_MYSQL_DSN"), "MySQL DSN (or BITS_CRUSH_MYSQL_DSN env)")
	authdURL := flag.String("authd", os.Getenv("CH_AUTHD_URL"), "Local ch-authd HTTP base URL (default http://127.0.0.1:8080)")
	webDir := flag.String("web", "", "Optional static web directory to serve (e.g. ../../web)")
	envFile := flag.String("env", os.Getenv("BITS_CRUSH_ENV_FILE"), "Optional .env file path for live-modifiable Wi-Fi exchange rates")
	flag.Parse()

	if *authdURL == "" {
		*authdURL = "http://127.0.0.1:8080"
	}

	ctx := context.Background()
	verifier, err := NewWasmVerifier(ctx, *wasmPath)
	if err != nil {
		log.Fatalf("wasm init failed: %v", err)
	}
	defer verifier.Close(ctx)

	store, err := OpenStore(*mysqlDSN)
	if err != nil {
		log.Fatalf("mysql init failed: %v", err)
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
		auth:     NewAuthClient(*authdURL),
		hmacKey:  hmacKey,
		rlHits:       make(map[string][]time.Time),
		econCooldown: make(map[string]time.Time),
		wifiEnv:      newWifiEnvLoader(*envFile),
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", srv.handleHealth)
	mux.HandleFunc("POST /api/sentry-tunnel", srv.handleSentryTunnel)

	// ch-authd BFF authentication (zero duplicate accounts; uses radio.dingbat.app's C authd)
	mux.HandleFunc("POST /api/auth/register", srv.handleAuthRegister)
	mux.HandleFunc("POST /api/auth/login", srv.handleAuthLogin)
	mux.HandleFunc("POST /api/auth/logout", srv.handleAuthLogout)
	mux.HandleFunc("GET /api/auth/me", srv.handleAuthMe)

	// Universal cross-game cloud save sync (covers all 17 Burnout games via storage.js)
	mux.HandleFunc("GET /api/sync/manifest", srv.handleSyncManifest)
	mux.HandleFunc("GET /api/sync/pull", srv.handleSyncPull)
	mux.HandleFunc("POST /api/sync/push", srv.handleSyncPush)
	mux.HandleFunc("DELETE /api/sync", srv.handleSyncDelete)

	// Active play session lease (prevents stale concurrent tabs from overwriting newer saves)
	mux.HandleFunc("POST /api/session/claim", srv.handleSessionClaim)
	mux.HandleFunc("GET /api/session/active", srv.handleSessionActive)

	// MySQL-backed code history snapshots (auto-snapshots on large edits + rename/pin/delete/restore)
	mux.HandleFunc("GET /api/code/history", srv.handleListCodeHistory)
	mux.HandleFunc("POST /api/code/history", srv.handleSaveCodeHistory)
	mux.HandleFunc("PATCH /api/code/history/{id}", srv.handleUpdateCodeHistory)
	mux.HandleFunc("DELETE /api/code/history/{id}", srv.handleDeleteCodeHistory)

	// Unified cross-game profile, stats, sessions, progress & telemetry (all HTML games)
	mux.HandleFunc("GET /api/profile", srv.handleGetProfile)
	mux.HandleFunc("PUT /api/profile", srv.handlePutProfile)
	mux.HandleFunc("POST /api/profile", srv.handlePutProfile)
	mux.HandleFunc("GET /api/stats", srv.handleGetStats)
	mux.HandleFunc("POST /api/stats", srv.handlePostStats)
	mux.HandleFunc("GET /api/sessions", srv.handleGetSessions)
	mux.HandleFunc("POST /api/sessions", srv.handlePostSession)
	mux.HandleFunc("GET /api/progress", srv.handleGetProgress)
	mux.HandleFunc("POST /api/progress", srv.handlePostProgress)
	mux.HandleFunc("POST /api/telemetry", srv.handlePostTelemetry)
	mux.HandleFunc("GET /api/games/summary", srv.handlePublicGamesSummary)

	// Cross-game Bayesian difficulty weights (BPN1 binary) & unique game completion unlock codes
	mux.HandleFunc("GET /api/bayes/weights", srv.handleGetBayesWeights)
	mux.HandleFunc("POST /api/bayes/weights", srv.handlePostBayesWeights)
	mux.HandleFunc("GET /api/completions", srv.handleGetCompletions)
	mux.HandleFunc("POST /api/completions", srv.handlePostCompletion)

	// Admin-only user progression, decoded Bayesian weights & Skill Tree inspector
	mux.HandleFunc("GET /api/admin/users", srv.handleAdminListUsers)
	mux.HandleFunc("GET /api/admin/users/{id}/overview", srv.handleAdminUserOverview)
	mux.HandleFunc("GET /api/admin/times/{id}", srv.handleAdminGetTimes)

	// Bayesian Times Table Drill (server-stored Beta + BKT + latency weights)
	mux.HandleFunc("GET /api/times/state", srv.handleGetTimesState)
	mux.HandleFunc("POST /api/times/attempt", srv.handlePostTimesAttempt)
	mux.HandleFunc("POST /api/times/reset", srv.handleResetTimesState)

	// Generic multi-game leaderboards
	mux.HandleFunc("POST /api/scores", srv.handlePostScore)
	mux.HandleFunc("GET /api/scores/{game}/{board}", srv.handleGetScores)

	// Server-authoritative Bits Crush economy, loot crates, slots & power-ups
	mux.HandleFunc("GET /api/economy", srv.handleGetEconomy)
	mux.HandleFunc("POST /api/economy/crate/open", srv.handleOpenCrate)
	mux.HandleFunc("POST /api/economy/crate/buy", srv.handleBuyCrate)
	mux.HandleFunc("POST /api/economy/slot/spin", srv.handleSpinSlots)
	mux.HandleFunc("POST /api/economy/powerup/use", srv.handleUsePowerup)
	mux.HandleFunc("POST /api/economy/run/reward", srv.handleClaimRunReward)
	mux.HandleFunc("POST /api/economy/bytes/spend", srv.handleSpendBytes)
	mux.HandleFunc("POST /api/economy/bytes/earn", srv.handleEarnBytes)

	// Wi-Fi minutes exchange (authed purchase + public monotonic ledger for GL-MT6000 hotspot)
	mux.HandleFunc("GET /api/wifi/status", srv.handleGetWifiStatus)
	mux.HandleFunc("POST /api/wifi/purchase", srv.handlePurchaseWifi)
	mux.HandleFunc("GET /api/wifi/ledger", srv.handlePublicWifiLedger)

	// Authoritative Bits Crush WASM-verified runs & replays
	mux.HandleFunc("POST /api/runs/start", srv.handleStartRun)
	mux.HandleFunc("POST /api/runs/submit", srv.handleSubmitRun)
	mux.HandleFunc("GET /api/leaderboard", srv.handleLeaderboard)
	mux.HandleFunc("GET /api/leaderboard/overview", srv.handleLeaderboardOverview)
	mux.HandleFunc("GET /api/replays/{id}", srv.handleGetReplay)

	lobby := NewLobbyHub(srv.auth)
	lobby.SetStore(srv.store)
	mux.HandleFunc("GET /ws/lobby", lobby.HandleWS)
	mux.HandleFunc("GET /api/factory/rooms", lobby.HandleListFactoryRooms)
	mux.HandleFunc("GET /api/factory/room/{code}", lobby.HandleGetFactoryRoom)
	mux.HandleFunc("POST /api/factory/room/{code}/save", lobby.HandleSaveFactoryRoom)

	bpnUDP := NewBpnUDPServer(lobby, srv.auth)
	lobby.SetUDPServer(bpnUDP)
	mux.HandleFunc("POST /api/net/session", bpnUDP.HandleMintSession)
	if *udpAddr != "" {
		if err := bpnUDP.Start(*udpAddr); err != nil {
			log.Printf("WARN: BPN1 UDP relay failed to bind %s: %v", *udpAddr, err)
		} else {
			defer bpnUDP.Close()
		}
	}

	if *webDir != "" {
		mux.Handle("/", http.FileServer(http.Dir(*webDir)))
		log.Printf("Serving static web files from %s", *webDir)
	}

	log.Printf("Burnout / Bits Crush Go server listening on %s (wasm=%s, authd=%s)", *addr, *wasmPath, *authdURL)
	if err := http.ListenAndServe(*addr, withCORS(mux)); err != nil {
		log.Fatal(err)
	}
}

func isAllowedOrigin(origin string) bool {
	if origin == "" {
		return false
	}
	switch origin {
	case "https://bitcrush.dingbat.app", "https://radio.dingbat.app", "https://dingbat.app":
		return true
	}
	if strings.HasPrefix(origin, "http://127.0.0.1:") ||
		strings.HasPrefix(origin, "http://localhost:") ||
		origin == "http://127.0.0.1" ||
		origin == "http://localhost" {
		return true
	}
	if extra := os.Getenv("CORS_ALLOWED_ORIGINS"); extra != "" {
		for _, part := range strings.Split(extra, ",") {
			if strings.TrimSpace(part) == origin {
				return true
			}
		}
	}
	return false
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if isAllowedOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, If-None-Match")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) allowBucket(bucket, ip string, maxPerMin int) bool {
	s.rlMu.Lock()
	defer s.rlMu.Unlock()
	now := time.Now()
	cutoff := now.Add(-time.Minute)
	key := bucket + ":" + ip
	hits := s.rlHits[key]
	kept := hits[:0]
	for _, t := range hits {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= maxPerMin {
		s.rlHits[key] = kept
		return false
	}
	s.rlHits[key] = append(kept, now)
	return true
}

func (s *Server) allowIP(ip string, maxPerMin int) bool {
	return s.allowBucket("api", ip, maxPerMin)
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

func isValidIdent(s string, maxLen int) bool {
	if len(s) == 0 || len(s) > maxLen {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		ok := (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
			(c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.'
		if !ok {
			return false
		}
	}
	return true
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
	dbOK := s.store.Ping() == nil
	status := http.StatusOK
	if !dbOK {
		status = http.StatusServiceUnavailable
	}
	writeJSON(w, status, map[string]any{"ok": dbOK, "db": dbOK, "tick_ms": FixedTickMs})
}

// --- Universal Cross-Game Cloud Save Sync (/api/sync/manifest, /pull, /push, DELETE /api/sync) ---

func (s *Server) handleSyncManifest(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	manifest, err := s.store.PullUserSaveManifest(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load manifest"})
		return
	}
	if manifest == nil {
		manifest = []UserSaveMeta{}
	}
	h := sha256.New()
	fmt.Fprintf(h, "u:%d;", u.ID)
	for _, m := range manifest {
		fmt.Fprintf(h, "%s:%d:%s;", m.Key, m.Rev, m.Hash)
	}
	etag := `W/"` + hex.EncodeToString(h.Sum(nil)[:12]) + `"`
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "no-cache")
	if inm := strings.TrimSpace(r.Header.Get("If-None-Match")); inm != "" && inm == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"user":     u,
		"etag":     etag,
		"manifest": manifest,
	})
}

func (s *Server) handleSyncPull(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var filterKeys []string
	if rawKeys := strings.TrimSpace(r.URL.Query().Get("keys")); rawKeys != "" {
		for _, part := range strings.Split(rawKeys, ",") {
			k := strings.TrimSpace(part)
			if k == "" {
				continue
			}
			if !isValidIdent(k, 64) {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid save key in filter"})
				return
			}
			filterKeys = append(filterKeys, k)
			if len(filterKeys) > 32 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "too many keys"})
				return
			}
		}
	}
	items, err := s.store.PullUserSaves(u.ID, filterKeys...)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load saves"})
		return
	}
	if items == nil {
		items = []UserSaveItem{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"user":  u,
		"saves": items,
	})
}

func (s *Server) handleSyncDelete(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("sync_delete", clientIP(r), 15) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		Password     string   `json:"password"`
		Keys         []string `json:"keys"`
		All          bool     `json:"all"`
		IncludeStats bool     `json:"include_stats"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid reset payload"})
		return
	}
	if req.Password == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "password confirmation required"})
		return
	}
	if !req.All && len(req.Keys) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "specify keys or all: true"})
		return
	}
	if len(req.Keys) > 32 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "too many keys"})
		return
	}
	for _, k := range req.Keys {
		if !isValidIdent(k, 64) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid save key"})
			return
		}
	}

	status, body, err := s.auth.Reauthenticate(r.Context(), u.Username, req.Password)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "auth server unavailable"})
		return
	}
	if status != http.StatusOK {
		if status == http.StatusTooManyRequests {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_, _ = w.Write(body)
			return
		}
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "incorrect password"})
		return
	}

	deleted, err := s.store.DeleteUserSaves(u.ID, req.Keys, req.All, req.IncludeStats)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to reset cloud saves"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"deleted": deleted,
	})
}

func (s *Server) handleSyncPush(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("sync_push", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	if devID := sanitizeDeviceID(r.Header.Get("X-Device-Id")); devID != "" {
		active, err := s.store.GetActiveSession(u.ID)
		if err == nil {
			if active != nil && active.DeviceID != devID {
				writeJSON(w, http.StatusConflict, map[string]any{
					"error":          "Another device is currently the active session",
					"code":           "SESSION_SUPERSEDED",
					"active_session": active,
				})
				return
			}
			if active == nil {
				label := sanitizeShortLabel(r.Header.Get("X-Device-Label"), 96)
				if label == "" {
					label = "Browser"
				}
				_, _ = s.store.ClaimActiveSession(u.ID, devID, label)
			} else {
				s.store.TouchActiveSession(u.ID, devID)
			}
		}
	}
	var req struct {
		Saves []UserSaveItem `json:"saves"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid sync payload"})
		return
	}
	if len(req.Saves) == 0 || len(req.Saves) > 32 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "saves count must be 1..32"})
		return
	}
	for _, it := range req.Saves {
		if !isValidIdent(it.Key, 64) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid save key"})
			return
		}
		if len(it.Payload) == 0 || len(it.Payload) > 256<<10 || !json.Valid(it.Payload) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid or oversized save payload"})
			return
		}
	}
	revs, err := s.store.PushUserSaves(u.ID, req.Saves)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save progress"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "revs": revs})
}

// --- Generic Multi-Game Leaderboards (/api/scores) ---

func (s *Server) handlePostScore(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("scores", clientIP(r), 60) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		GameID   string          `json:"game_id"`
		BoardKey string          `json:"board_key"`
		Score    int64           `json:"score"`
		Meta     json.RawMessage `json:"meta"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid payload"})
		return
	}
	if !isValidIdent(req.GameID, 32) || !isValidIdent(req.BoardKey, 64) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game_id or board_key"})
		return
	}
	maxScore := int64(1_000_000_000)
	if req.GameID == "bits_crush" {
		maxScore = 10_000_000
	}
	if req.Score < 0 || req.Score > maxScore {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "score out of bounds"})
		return
	}
	id, err := s.store.SaveScore(u.ID, u.Username, req.GameID, req.BoardKey, req.Score, req.Meta, false)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save score"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": id, "username": u.Username})
}

func (s *Server) handleGetScores(w http.ResponseWriter, r *http.Request) {
	gameID := r.PathValue("game")
	boardKey := r.PathValue("board")
	if !isValidIdent(gameID, 32) || !isValidIdent(boardKey, 64) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game or board"})
		return
	}
	orderAsc := strings.EqualFold(r.URL.Query().Get("order"), "asc")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	entries, err := s.store.TopScores(gameID, boardKey, orderAsc, limit)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to query scores"})
		return
	}
	if entries == nil {
		entries = []GameScoreEntry{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"game_id":   gameID,
		"board_key": boardKey,
		"entries":   entries,
	})
}

// --- Authoritative Bits Crush WASM-Verified Runs & Replays ---

func (s *Server) handleStartRun(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if !s.allowBucket("runs_start", ip, 60) {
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
	if !s.allowBucket("runs_submit", ip, 60) {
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

	var userID uint32
	name := strings.TrimSpace(req.PlayerName)
	if u, _ := s.currentUser(r); u != nil {
		userID = u.ID
		name = u.Username
	}
	if name == "" {
		name = "Guest"
	}
	if len(name) > 20 {
		name = name[:20]
	}
	req.Replay.PlayerName = name

	replayID, err := s.store.SaveVerifiedRun(userID, name, &req.Replay, verified)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save leaderboard entry"})
		return
	}

	var econ *UserEconomy
	if userID > 0 && s.isCoinModeIDEnabled(req.Replay.Mode) {
		coinsAward := verified.Score/120 + verified.Level*18 + verified.Gatekeepers*25
		if coinsAward > 400 {
			coinsAward = 400
		}
		cratesAward := verified.Gatekeepers
		if cratesAward > 3 {
			cratesAward = 3
		}
		spinsAward := uint32(0)
		if verified.Gatekeepers >= 1 {
			spinsAward = 1
		} else if verified.Level >= 3 && verified.Score >= 1500 {
			spinsAward = 1
		}
		if e, eErr := s.store.AwardRunRewards(userID, coinsAward, cratesAward, spinsAward); eErr == nil {
			econ = e
		}
	}

	resp := map[string]any{
		"verified":  true,
		"replay_id": replayID,
		"result":    verified,
	}
	if econ != nil {
		resp["economy"] = econ
	}
	writeJSON(w, http.StatusOK, resp)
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
