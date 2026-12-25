package main

import (
	"bufio"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

// WifiExchangeConfig holds the .env-configurable exchange rate and limits.
type WifiExchangeConfig struct {
	CoinsPerBlock        uint32 `json:"coins_per_block"`
	MinutesPerBlock      uint32 `json:"minutes_per_block"`
	DailyMaxMinutes      uint32 `json:"daily_max_minutes"`
	MaxBlocksPerPurchase uint32 `json:"max_blocks_per_purchase"`
	TimezoneOffsetHours  int    `json:"timezone_offset_hours"`
}

type WifiLedgerUser struct {
	UserID       uint32 `json:"user_id"`
	Username     string `json:"username"`
	TotalMinutes uint64 `json:"total_minutes"`
	UpdatedAt    int64  `json:"updated_at"`
}

type WifiPurchaseRecord struct {
	ID           int64  `json:"id"`
	MinutesAdded uint32 `json:"minutes_added"`
	CoinsSpent   uint32 `json:"coins_spent"`
	CreatedAt    int64  `json:"created_at"`
}

var (
	errDailyWifiLimitExceeded = errors.New("daily wifi minute limit exceeded")
	errInvalidBlockCount      = errors.New("invalid block count")
)

type wifiEnvLoader struct {
	mu      sync.Mutex
	path    string
	modTime time.Time
	cached  map[string]string
}

func newWifiEnvLoader(explicitPath string) *wifiEnvLoader {
	path := strings.TrimSpace(explicitPath)
	if path == "" {
		for _, candidate := range []string{
			".env",
			"/etc/bitcrush/wifi_exchange.env",
			"/var/www/burnout/server/bits_crush_srv/.env",
		} {
			if _, err := os.Stat(candidate); err == nil {
				path = candidate
				break
			}
		}
	}
	return &wifiEnvLoader{
		path:   path,
		cached: make(map[string]string),
	}
}

func (l *wifiEnvLoader) readMap() map[string]string {
	l.mu.Lock()
	defer l.mu.Unlock()

	if l.path == "" {
		// Re-check default .env in case it was created after server startup.
		for _, candidate := range []string{
			".env",
			"/etc/bitcrush/wifi_exchange.env",
			"/var/www/burnout/server/bits_crush_srv/.env",
		} {
			if _, err := os.Stat(candidate); err == nil {
				l.path = candidate
				break
			}
		}
		if l.path == "" {
			return l.cached
		}
	}

	fi, err := os.Stat(l.path)
	if err != nil {
		return l.cached
	}
	if !fi.ModTime().After(l.modTime) && len(l.cached) > 0 {
		return l.cached
	}

	f, err := os.Open(l.path)
	if err != nil {
		return l.cached
	}
	defer f.Close()

	parsed := make(map[string]string)
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "export ") {
			line = strings.TrimSpace(line[len("export "):])
		}
		eq := strings.IndexByte(line, '=')
		if eq <= 0 {
			continue
		}
		k := strings.TrimSpace(line[:eq])
		v := strings.TrimSpace(line[eq+1:])
		if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
			v = v[1 : len(v)-1]
		} else if hash := strings.Index(v, " #"); hash >= 0 {
			v = strings.TrimSpace(v[:hash])
		}
		parsed[k] = v
	}
	l.cached = parsed
	l.modTime = fi.ModTime()
	return l.cached
}

func (l *wifiEnvLoader) lookupUint32(key string, def uint32) uint32 {
	// .env file takes precedence when present so live edits apply without restart;
	// process environment variables act as fallback/override when key is absent in .env.
	m := l.readMap()
	raw := strings.TrimSpace(m[key])
	if raw == "" {
		raw = strings.TrimSpace(os.Getenv(key))
	}
	if raw == "" {
		return def
	}
	n, err := strconv.ParseUint(raw, 10, 32)
	if err != nil {
		return def
	}
	return uint32(n)
}

func (l *wifiEnvLoader) lookupInt(key string, def int) int {
	m := l.readMap()
	raw := strings.TrimSpace(m[key])
	if raw == "" {
		raw = strings.TrimSpace(os.Getenv(key))
	}
	if raw == "" {
		return def
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return def
	}
	return n
}

func (s *Server) wifiConfig() WifiExchangeConfig {
	if s.wifiEnv == nil {
		return WifiExchangeConfig{
			CoinsPerBlock:        500,
			MinutesPerBlock:      15,
			DailyMaxMinutes:      60,
			MaxBlocksPerPurchase: 4,
			TimezoneOffsetHours:  10,
		}
	}
	coins := s.wifiEnv.lookupUint32("WIFI_COINS_PER_BLOCK", 500)
	if coins == 0 {
		coins = 500
	}
	mins := s.wifiEnv.lookupUint32("WIFI_MINUTES_PER_BLOCK", 15)
	if mins == 0 {
		mins = 15
	}
	dailyMax := s.wifiEnv.lookupUint32("WIFI_DAILY_MAX_MINUTES", 60)
	maxBlocks := s.wifiEnv.lookupUint32("WIFI_MAX_BLOCKS_PER_PURCHASE", 4)
	if maxBlocks == 0 {
		maxBlocks = 1
	}
	if maxBlocks > 24 {
		maxBlocks = 24
	}
	tzOffset := s.wifiEnv.lookupInt("WIFI_TIMEZONE_OFFSET_HOURS", 10)
	if tzOffset < -12 || tzOffset > 14 {
		tzOffset = 10
	}
	return WifiExchangeConfig{
		CoinsPerBlock:        coins,
		MinutesPerBlock:      mins,
		DailyMaxMinutes:      dailyMax,
		MaxBlocksPerPurchase: maxBlocks,
		TimezoneOffsetHours:  tzOffset,
	}
}

func localDayStartUnix(offsetHours int) int64 {
	loc := time.FixedZone("LOCAL", offsetHours*3600)
	now := time.Now().In(loc)
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	return start.Unix()
}

func (s *Store) GetUserWifiState(userID uint32, dayStartUnix int64) (totalMinutes uint64, todayMinutes uint32, recent []WifiPurchaseRecord, err error) {
	err = s.db.QueryRow(`SELECT total_minutes FROM wifi_minutes WHERE user_id = ?`, userID).Scan(&totalMinutes)
	if errors.Is(err, sql.ErrNoRows) {
		totalMinutes = 0
		err = nil
	} else if err != nil {
		return 0, 0, nil, err
	}

	var todayNull sql.NullInt64
	err = s.db.QueryRow(
		`SELECT COALESCE(SUM(minutes_added), 0) FROM wifi_purchases WHERE user_id = ? AND created_at >= ?`,
		userID, dayStartUnix,
	).Scan(&todayNull)
	if err != nil {
		return 0, 0, nil, err
	}
	if todayNull.Valid && todayNull.Int64 > 0 {
		todayMinutes = uint32(todayNull.Int64)
	}

	rows, err := s.db.Query(`
		SELECT id, minutes_added, coins_spent, created_at
		FROM wifi_purchases
		WHERE user_id = ?
		ORDER BY id DESC
		LIMIT 15`, userID)
	if err != nil {
		return totalMinutes, todayMinutes, nil, err
	}
	defer rows.Close()

	recent = make([]WifiPurchaseRecord, 0, 15)
	for rows.Next() {
		var r WifiPurchaseRecord
		if scanErr := rows.Scan(&r.ID, &r.MinutesAdded, &r.CoinsSpent, &r.CreatedAt); scanErr == nil {
			recent = append(recent, r)
		}
	}
	return totalMinutes, todayMinutes, recent, nil
}

func (s *Store) PurchaseWifiMinutes(userID uint32, username string, blocks uint32, cfg WifiExchangeConfig) (*UserEconomy, uint64, uint32, error) {
	if blocks == 0 || blocks > cfg.MaxBlocksPerPurchase {
		return nil, 0, 0, errInvalidBlockCount
	}
	minutesToAdd := blocks * cfg.MinutesPerBlock
	coinsCost := blocks * cfg.CoinsPerBlock
	dayStart := localDayStartUnix(cfg.TimezoneOffsetHours)

	tx, err := s.db.Begin()
	if err != nil {
		return nil, 0, 0, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, 0, 0, err
	}

	var todaySum int64
	if err := tx.QueryRow(
		`SELECT COALESCE(SUM(minutes_added), 0) FROM wifi_purchases WHERE user_id = ? AND created_at >= ?`,
		userID, dayStart,
	).Scan(&todaySum); err != nil {
		return nil, 0, 0, err
	}
	if cfg.DailyMaxMinutes > 0 && uint32(todaySum)+minutesToAdd > cfg.DailyMaxMinutes {
		return e, 0, uint32(todaySum), errDailyWifiLimitExceeded
	}
	if e.Coins < coinsCost {
		return e, 0, uint32(todaySum), errNotEnoughCoins
	}

	e.Coins -= coinsCost
	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, 0, 0, err
	}

	now := time.Now().Unix()
	if _, err := tx.Exec(`
		INSERT INTO wifi_minutes (user_id, username, total_minutes, total_coins, updated_at)
		VALUES (?, ?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE
			username      = VALUES(username),
			total_minutes = total_minutes + VALUES(total_minutes),
			total_coins   = total_coins + VALUES(total_coins),
			updated_at    = VALUES(updated_at)`,
		userID, username, minutesToAdd, coinsCost, now,
	); err != nil {
		return nil, 0, 0, err
	}

	if _, err := tx.Exec(`
		INSERT INTO wifi_purchases (user_id, username, minutes_added, coins_spent, created_at)
		VALUES (?, ?, ?, ?, ?)`,
		userID, username, minutesToAdd, coinsCost, now,
	); err != nil {
		return nil, 0, 0, err
	}

	var totalMinutes uint64
	if err := tx.QueryRow(`SELECT total_minutes FROM wifi_minutes WHERE user_id = ?`, userID).Scan(&totalMinutes); err != nil {
		return nil, 0, 0, err
	}

	if err := tx.Commit(); err != nil {
		return nil, 0, 0, err
	}
	return e, totalMinutes, uint32(todaySum) + minutesToAdd, nil
}

func (s *Store) GetPublicWifiLedger() ([]WifiLedgerUser, error) {
	rows, err := s.db.Query(`
		SELECT u.user_id, u.username,
		       COALESCE(w.total_minutes, 0) AS total_minutes,
		       COALESCE(w.updated_at, 0) AS updated_at
		FROM (
			SELECT user_id, MIN(username) AS username
			FROM (
				SELECT user_id, username FROM wifi_minutes WHERE username <> ''
				UNION ALL
				SELECT user_id, username FROM player_profiles WHERE username <> ''
				UNION ALL
				SELECT user_id, username FROM scores WHERE username <> ''
				UNION ALL
				SELECT user_id, player_name AS username FROM leaderboard WHERE user_id > 0 AND player_name <> ''
			) all_u
			GROUP BY user_id
		) u
		LEFT JOIN wifi_minutes w ON w.user_id = u.user_id
		ORDER BY u.username ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	users := make([]WifiLedgerUser, 0, 16)
	for rows.Next() {
		var u WifiLedgerUser
		if err := rows.Scan(&u.UserID, &u.Username, &u.TotalMinutes, &u.UpdatedAt); err == nil {
			users = append(users, u)
		}
	}
	return users, nil
}

func (s *Server) handleGetWifiStatus(w http.ResponseWriter, r *http.Request) {
	cfg := s.wifiConfig()
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":            true,
			"authenticated": false,
			"config":        cfg,
		})
		return
	}

	econ, err := s.store.GetOrInitEconomy(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load coin balance"})
		return
	}
	dayStart := localDayStartUnix(cfg.TimezoneOffsetHours)
	totalMins, todayMins, recent, err := s.store.GetUserWifiState(u.ID, dayStart)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load wifi status"})
		return
	}
	remaining := uint32(0)
	if cfg.DailyMaxMinutes > todayMins {
		remaining = cfg.DailyMaxMinutes - todayMins
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                      true,
		"authenticated":           true,
		"user":                    u,
		"coins":                   econ.Coins,
		"total_minutes":           totalMins,
		"today_minutes":           todayMins,
		"remaining_daily_minutes": remaining,
		"config":                  cfg,
		"recent_purchases":        recent,
	})
}

func (s *Server) handlePurchaseWifi(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("wifi_purchase", clientIP(r), 20) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		Blocks uint32 `json:"blocks"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request payload"})
		return
	}
	if req.Blocks == 0 {
		req.Blocks = 1
	}

	cfg := s.wifiConfig()
	econ, totalMins, todayMins, err := s.store.PurchaseWifiMinutes(u.ID, u.Username, req.Blocks, cfg)
	if err != nil {
		switch {
		case errors.Is(err, errInvalidBlockCount):
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid block count"})
		case errors.Is(err, errNotEnoughCoins):
			writeJSON(w, http.StatusBadRequest, map[string]any{
				"error": "not enough coins",
				"coins": econ.Coins,
			})
		case errors.Is(err, errDailyWifiLimitExceeded):
			writeJSON(w, http.StatusBadRequest, map[string]any{
				"error":         "daily Wi-Fi limit reached",
				"today_minutes": todayMins,
				"daily_max":     cfg.DailyMaxMinutes,
			})
		default:
			log.Printf("wifi purchase error user=%d: %v", u.ID, err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "purchase failed"})
		}
		return
	}

	remaining := uint32(0)
	if cfg.DailyMaxMinutes > todayMins {
		remaining = cfg.DailyMaxMinutes - todayMins
	}
	_, _, recent, _ := s.store.GetUserWifiState(u.ID, localDayStartUnix(cfg.TimezoneOffsetHours))

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                      true,
		"minutes_added":           req.Blocks * cfg.MinutesPerBlock,
		"coins_spent":             req.Blocks * cfg.CoinsPerBlock,
		"coins":                   econ.Coins,
		"total_minutes":           totalMins,
		"today_minutes":           todayMins,
		"remaining_daily_minutes": remaining,
		"config":                  cfg,
		"recent_purchases":        recent,
	})
}

// handlePublicWifiLedger is a public read-only JSON endpoint polled by the GL-MT6000 router.
// Each user's total_minutes is a monotonically increasing counter; the router compares
// (new - original) to credit newly purchased minutes without needing write access.
func (s *Server) handlePublicWifiLedger(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("wifi_ledger", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	users, err := s.store.GetPublicWifiLedger()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load wifi ledger"})
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"generated_at": time.Now().Unix(),
		"users":        users,
	})
}

func (l *wifiEnvLoader) lookupBool(key string, def bool) bool {
	m := l.readMap()
	raw := strings.ToLower(strings.TrimSpace(m[key]))
	if raw == "" {
		raw = strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	}
	switch raw {
	case "yes", "true", "1", "on":
		return true
	case "no", "false", "0", "off":
		return false
	default:
		return def
	}
}

func (s *Server) coinBool(key string, def bool) bool {
	if s.wifiEnv == nil {
		return def
	}
	return s.wifiEnv.lookupBool(key, def)
}

func (s *Server) isCoinModeEnabled(mode string) bool {
	switch strings.ToLower(strings.TrimSpace(mode)) {
	case "classic", "0":
		return s.coinBool("COIN_GAME_CLASSIC", false)
	case "morse_tx", "1":
		return s.coinBool("COIN_GAME_MORSE_TX", false)
	case "shift", "2":
		return s.coinBool("COIN_GAME_SHIFT", false)
	case "morse_rx", "3":
		return s.coinBool("COIN_GAME_MORSE_RX", true)
	case "pangram", "quick_fox", "4":
		return s.coinBool("COIN_GAME_QUICK_FOX", true)
	case "sky_strike", "5":
		return s.coinBool("COIN_GAME_SKY_STRIKE", true)
	case "echo_cw", "6":
		return s.coinBool("COIN_GAME_ECHO_CW", true)
	default:
		return false
	}
}

func (s *Server) isCoinModeIDEnabled(mode uint32) bool {
	return s.isCoinModeEnabled(strconv.FormatUint(uint64(mode), 10))
}

func (s *Server) enabledBitsCrushCoinModes() []string {
	modes := []string{"classic", "morse_tx", "shift", "morse_rx", "pangram", "sky_strike", "echo_cw"}
	out := make([]string, 0, len(modes))
	for _, m := range modes {
		if s.isCoinModeEnabled(m) {
			out = append(out, m)
		}
	}
	return out
}

func (s *Server) enabledAsmCoinGames() map[string]bool {
	mg := s.coinBool("COIN_GAME_MINIGAMES", true)
	return map[string]bool{
		"campaign":   s.coinBool("COIN_GAME_CAMPAIGN", true),
		"bit_puzzle": s.coinBool("COIN_GAME_BIT_PUZZLE", true),
		"chains":     s.coinBool("COIN_GAME_CHAINS", true),
		"bridge":     s.coinBool("COIN_GAME_BRIDGE", true),
		"refresh":    s.coinBool("COIN_GAME_REFRESH", true),
		"systems_c":  s.coinBool("COIN_GAME_SYSTEMS_C", true),
		"precalc":    s.coinBool("COIN_GAME_PRECALC", true),
		"mg_fde":     mg,
		"mg_shelf":   mg,
		"mg_mc":      mg,
	}
}
