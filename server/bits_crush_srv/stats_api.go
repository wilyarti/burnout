package main

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

// --- Unified Cross-Game Models (all HTML apps on bitcrush.dingbat.app) ---

type PlayerProfile struct {
	UserID        uint32 `json:"user_id"`
	Username      string `json:"username"`
	BytesBank     int64  `json:"bytes_bank"`
	BytesEarned   int64  `json:"bytes_earned"`
	RobotCalm     int64  `json:"robot_calm"`
	TotalSessions uint32 `json:"total_sessions"`
	TotalPlaySec  uint64 `json:"total_play_sec"`
	BitBashes     uint64 `json:"bit_bashes"`
	MasteredCount uint32 `json:"mastered_count"`
	CampaignDone  uint32 `json:"campaign_done"`
	RefreshRegion uint32 `json:"refresh_region"`
	BitsCrushBest uint32 `json:"bits_crush_best"`
	LastGameID    string `json:"last_game_id"`
	UpdatedAt     int64  `json:"updated_at"`
}

type GameStatRow struct {
	UserID       uint32          `json:"user_id"`
	GameID       string          `json:"game_id"`
	Plays        uint32          `json:"plays"`
	Wins         uint32          `json:"wins"`
	BestScore    int64           `json:"best_score"`
	BestLevel    uint32          `json:"best_level"`
	BestCombo    uint32          `json:"best_combo"`
	TotalScore   int64           `json:"total_score"`
	TotalPlaySec uint64          `json:"total_play_sec"`
	Streak       uint32          `json:"streak"`
	Metrics      json.RawMessage `json:"metrics,omitempty"`
	LastPlayedAt int64           `json:"last_played_at"`
}

type GameSessionRow struct {
	ID         int64           `json:"id"`
	UserID     uint32          `json:"user_id"`
	Username   string          `json:"username"`
	GameID     string          `json:"game_id"`
	Mode       string          `json:"mode"`
	Score      int64           `json:"score"`
	Level      uint32          `json:"level"`
	BestCombo  uint32          `json:"best_combo"`
	DurationMs uint32          `json:"duration_ms"`
	Completed  bool            `json:"completed"`
	Meta       json.RawMessage `json:"meta,omitempty"`
	CreatedAt  int64           `json:"created_at"`
}

type PuzzleProgressRow struct {
	GameID     string          `json:"game_id"`
	ItemID     string          `json:"item_id"`
	Status     string          `json:"status"` // seen | attempted | solved | mastered
	BestCycles uint32          `json:"best_cycles"`
	BestSize   uint32          `json:"best_size"`
	Attempts   uint32          `json:"attempts"`
	Meta       json.RawMessage `json:"meta,omitempty"`
	UpdatedAt  int64           `json:"updated_at"`
}

type TelemetryEventIn struct {
	GameID    string          `json:"game_id"`
	EventType string          `json:"event_type"`
	Payload   json.RawMessage `json:"payload,omitempty"`
}

type PublicGameSummary struct {
	GameID        string `json:"game_id"`
	UniquePlayers int64  `json:"unique_players"`
	TotalPlays    int64  `json:"total_plays"`
	TotalWins     int64  `json:"total_wins"`
	TopScore      int64  `json:"top_score"`
}

func nullableJSON(raw json.RawMessage) any {
	if len(raw) > 0 && json.Valid(raw) {
		return string(raw)
	}
	return nil
}

// --- Store Methods ---

func (s *Store) GetOrCreateProfile(userID uint32, username string) (*PlayerProfile, error) {
	now := time.Now().Unix()
	_, _ = s.db.Exec(
		`INSERT IGNORE INTO player_profiles (user_id, username, updated_at) VALUES (?, ?, ?)`,
		userID, username, now,
	)
	var p PlayerProfile
	err := s.db.QueryRow(
		`SELECT user_id, username, bytes_bank, bytes_earned, robot_calm, total_sessions, total_play_sec,
		        bit_bashes, mastered_count, campaign_done, refresh_region, bits_crush_best, last_game_id, updated_at
		 FROM player_profiles WHERE user_id = ?`,
		userID,
	).Scan(
		&p.UserID, &p.Username, &p.BytesBank, &p.BytesEarned, &p.RobotCalm,
		&p.TotalSessions, &p.TotalPlaySec, &p.BitBashes, &p.MasteredCount,
		&p.CampaignDone, &p.RefreshRegion, &p.BitsCrushBest, &p.LastGameID, &p.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) UpsertProfile(p *PlayerProfile) error {
	now := time.Now().Unix()
	_, err := s.db.Exec(
		`INSERT INTO player_profiles (
			user_id, username, bytes_bank, bytes_earned, robot_calm,
			bit_bashes, mastered_count, campaign_done, refresh_region, bits_crush_best, last_game_id, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE
			username        = VALUES(username),
			bytes_bank      = GREATEST(bytes_bank, VALUES(bytes_bank)),
			bytes_earned    = GREATEST(bytes_earned, VALUES(bytes_earned)),
			robot_calm      = GREATEST(robot_calm, VALUES(robot_calm)),
			bit_bashes      = GREATEST(bit_bashes, VALUES(bit_bashes)),
			mastered_count  = GREATEST(mastered_count, VALUES(mastered_count)),
			campaign_done   = GREATEST(campaign_done, VALUES(campaign_done)),
			refresh_region  = GREATEST(refresh_region, VALUES(refresh_region)),
			bits_crush_best = GREATEST(bits_crush_best, VALUES(bits_crush_best)),
			last_game_id    = IF(VALUES(last_game_id) = '', last_game_id, VALUES(last_game_id)),
			updated_at      = VALUES(updated_at)`,
		p.UserID, p.Username, p.BytesBank, p.BytesEarned, p.RobotCalm,
		p.BitBashes, p.MasteredCount, p.CampaignDone, p.RefreshRegion, p.BitsCrushBest, p.LastGameID, now,
	)
	return err
}

func (s *Store) ListGameStats(userID uint32, gameID string) ([]GameStatRow, error) {
	var rows *sql.Rows
	var err error
	if gameID != "" {
		rows, err = s.db.Query(
			`SELECT user_id, game_id, plays, wins, best_score, best_level, best_combo,
			        total_score, total_play_sec, streak, metrics_json, last_played_at
			 FROM game_stats WHERE user_id = ? AND game_id = ?`,
			userID, gameID,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT user_id, game_id, plays, wins, best_score, best_level, best_combo,
			        total_score, total_play_sec, streak, metrics_json, last_played_at
			 FROM game_stats WHERE user_id = ? ORDER BY last_played_at DESC`,
			userID,
		)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []GameStatRow
	for rows.Next() {
		var r GameStatRow
		var m sql.NullString
		if err := rows.Scan(
			&r.UserID, &r.GameID, &r.Plays, &r.Wins, &r.BestScore, &r.BestLevel, &r.BestCombo,
			&r.TotalScore, &r.TotalPlaySec, &r.Streak, &m, &r.LastPlayedAt,
		); err != nil {
			return nil, err
		}
		if m.Valid {
			r.Metrics = json.RawMessage(m.String)
		}
		out = append(out, r)
	}
	if out == nil {
		out = []GameStatRow{}
	}
	return out, rows.Err()
}

func (s *Store) UpsertGameStats(userID uint32, r *GameStatRow, playDelta, winDelta uint32, scoreDelta int64, secDelta uint64) error {
	now := time.Now().Unix()
	_, err := s.db.Exec(
		`INSERT INTO game_stats (
			user_id, game_id, plays, wins, best_score, best_level, best_combo,
			total_score, total_play_sec, streak, metrics_json, last_played_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE
			plays          = plays + ?,
			wins           = wins + ?,
			best_score     = GREATEST(best_score, VALUES(best_score)),
			best_level     = GREATEST(best_level, VALUES(best_level)),
			best_combo     = GREATEST(best_combo, VALUES(best_combo)),
			total_score    = total_score + ?,
			total_play_sec = total_play_sec + ?,
			streak         = GREATEST(streak, VALUES(streak)),
			metrics_json   = COALESCE(VALUES(metrics_json), metrics_json),
			last_played_at = VALUES(last_played_at)`,
		userID, r.GameID, playDelta, winDelta, r.BestScore, r.BestLevel, r.BestCombo,
		scoreDelta, secDelta, r.Streak, nullableJSON(r.Metrics), now,
		playDelta, winDelta, scoreDelta, secDelta,
	)
	return err
}

func (s *Store) RecordGameSession(userID uint32, username string, sess *GameSessionRow) (int64, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	now := time.Now().Unix()
	completed := 0
	var winDelta uint32
	if sess.Completed {
		completed = 1
		winDelta = 1
	}
	res, err := tx.Exec(
		`INSERT INTO game_sessions (user_id, username, game_id, mode, score, level, best_combo, duration_ms, completed, meta_json, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		userID, username, sess.GameID, sess.Mode, sess.Score, sess.Level, sess.BestCombo,
		sess.DurationMs, completed, nullableJSON(sess.Meta), now,
	)
	if err != nil {
		return 0, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, err
	}

	secDelta := uint64(sess.DurationMs / 1000)
	if _, err := tx.Exec(
		`INSERT INTO game_stats (
			user_id, game_id, plays, wins, best_score, best_level, best_combo,
			total_score, total_play_sec, last_played_at
		) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE
			plays          = plays + 1,
			wins           = wins + ?,
			best_score     = GREATEST(best_score, VALUES(best_score)),
			best_level     = GREATEST(best_level, VALUES(best_level)),
			best_combo     = GREATEST(best_combo, VALUES(best_combo)),
			total_score    = total_score + VALUES(total_score),
			total_play_sec = total_play_sec + VALUES(total_play_sec),
			last_played_at = VALUES(last_played_at)`,
		userID, sess.GameID, winDelta, sess.Score, sess.Level, sess.BestCombo, sess.Score, secDelta, now,
		winDelta,
	); err != nil {
		return 0, err
	}

	if _, err := tx.Exec(
		`INSERT INTO player_profiles (user_id, username, total_sessions, total_play_sec, last_game_id, updated_at)
		 VALUES (?, ?, 1, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
			username       = VALUES(username),
			total_sessions = total_sessions + 1,
			total_play_sec = total_play_sec + VALUES(total_play_sec),
			last_game_id   = VALUES(last_game_id),
			updated_at     = VALUES(updated_at)`,
		userID, username, secDelta, sess.GameID, now,
	); err != nil {
		return 0, err
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return id, nil
}

func (s *Store) ListGameSessions(userID uint32, gameID string, limit int) ([]GameSessionRow, error) {
	if limit <= 0 || limit > 100 {
		limit = 25
	}
	var rows *sql.Rows
	var err error
	if gameID != "" {
		rows, err = s.db.Query(
			`SELECT id, user_id, username, game_id, mode, score, level, best_combo, duration_ms, completed, meta_json, created_at
			 FROM game_sessions WHERE user_id = ? AND game_id = ? ORDER BY id DESC LIMIT ?`,
			userID, gameID, limit,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT id, user_id, username, game_id, mode, score, level, best_combo, duration_ms, completed, meta_json, created_at
			 FROM game_sessions WHERE user_id = ? ORDER BY id DESC LIMIT ?`,
			userID, limit,
		)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []GameSessionRow
	for rows.Next() {
		var r GameSessionRow
		var comp int
		var m sql.NullString
		if err := rows.Scan(
			&r.ID, &r.UserID, &r.Username, &r.GameID, &r.Mode, &r.Score, &r.Level,
			&r.BestCombo, &r.DurationMs, &comp, &m, &r.CreatedAt,
		); err != nil {
			return nil, err
		}
		r.Completed = comp != 0
		if m.Valid {
			r.Meta = json.RawMessage(m.String)
		}
		out = append(out, r)
	}
	if out == nil {
		out = []GameSessionRow{}
	}
	return out, rows.Err()
}

func (s *Store) ListPuzzleProgress(userID uint32, gameID string) ([]PuzzleProgressRow, error) {
	var rows *sql.Rows
	var err error
	if gameID != "" {
		rows, err = s.db.Query(
			`SELECT game_id, item_id, status, best_cycles, best_size, attempts, meta_json, updated_at
			 FROM puzzle_progress WHERE user_id = ? AND game_id = ? ORDER BY item_id ASC`,
			userID, gameID,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT game_id, item_id, status, best_cycles, best_size, attempts, meta_json, updated_at
			 FROM puzzle_progress WHERE user_id = ? ORDER BY game_id ASC, item_id ASC`,
			userID,
		)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []PuzzleProgressRow
	for rows.Next() {
		var r PuzzleProgressRow
		var m sql.NullString
		if err := rows.Scan(&r.GameID, &r.ItemID, &r.Status, &r.BestCycles, &r.BestSize, &r.Attempts, &m, &r.UpdatedAt); err != nil {
			return nil, err
		}
		if m.Valid {
			r.Meta = json.RawMessage(m.String)
		}
		out = append(out, r)
	}
	if out == nil {
		out = []PuzzleProgressRow{}
	}
	return out, rows.Err()
}

func (s *Store) UpsertPuzzleProgressBatch(userID uint32, items []PuzzleProgressRow, coinGames map[string]bool) (uint32, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	var newlySolvedAsm uint32
	now := time.Now().Unix()
	for _, it := range items {
		attempts := it.Attempts
		if attempts == 0 {
			attempts = 1
		}
		if coinGames[it.GameID] && (it.Status == "solved" || it.Status == "mastered") {
			var prevStatus string
			scanErr := tx.QueryRow(
				`SELECT status FROM puzzle_progress WHERE user_id = ? AND game_id = ? AND item_id = ? FOR UPDATE`,
				userID, it.GameID, it.ItemID,
			).Scan(&prevStatus)
			if scanErr == sql.ErrNoRows || (scanErr == nil && prevStatus != "solved" && prevStatus != "mastered") {
				newlySolvedAsm++
			}
		}
		if _, err := tx.Exec(
			`INSERT INTO puzzle_progress (user_id, game_id, item_id, status, best_cycles, best_size, attempts, meta_json, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			 ON DUPLICATE KEY UPDATE
				status      = IF(FIELD(VALUES(status),'seen','attempted','solved','mastered') >= FIELD(status,'seen','attempted','solved','mastered'), VALUES(status), status),
				best_cycles = IF(VALUES(best_cycles) > 0 AND (best_cycles = 0 OR VALUES(best_cycles) < best_cycles), VALUES(best_cycles), best_cycles),
				best_size   = IF(VALUES(best_size) > 0 AND (best_size = 0 OR VALUES(best_size) < best_size), VALUES(best_size), best_size),
				attempts    = attempts + ?,
				meta_json   = COALESCE(VALUES(meta_json), meta_json),
				updated_at  = VALUES(updated_at)`,
			userID, it.GameID, it.ItemID, it.Status, it.BestCycles, it.BestSize, attempts, nullableJSON(it.Meta), now,
			attempts,
		); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return newlySolvedAsm, nil
}

func (s *Store) InsertTelemetryBatch(userID uint32, events []TelemetryEventIn) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	now := time.Now().Unix()
	for _, ev := range events {
		if _, err := tx.Exec(
			`INSERT INTO telemetry_events (user_id, game_id, event_type, payload_json, created_at)
			 VALUES (?, ?, ?, ?, ?)`,
			userID, ev.GameID, ev.EventType, nullableJSON(ev.Payload), now,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) PublicGamesSummary() ([]PublicGameSummary, error) {
	rows, err := s.db.Query(
		`SELECT game_id, COUNT(DISTINCT user_id), COALESCE(SUM(plays),0), COALESCE(SUM(wins),0), COALESCE(MAX(best_score),0)
		 FROM game_stats GROUP BY game_id ORDER BY SUM(plays) DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []PublicGameSummary
	for rows.Next() {
		var r PublicGameSummary
		if err := rows.Scan(&r.GameID, &r.UniquePlayers, &r.TotalPlays, &r.TotalWins, &r.TopScore); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	if out == nil {
		out = []PublicGameSummary{}
	}
	return out, rows.Err()
}

// --- HTTP Handlers ---

func (s *Server) handleGetProfile(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	profile, err := s.store.GetOrCreateProfile(u.ID, u.Username)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load profile"})
		return
	}
	stats, _ := s.store.ListGameStats(u.ID, "")
	sessions, _ := s.store.ListGameSessions(u.ID, "", 15)
	writeJSON(w, http.StatusOK, map[string]any{
		"profile":  profile,
		"stats":    stats,
		"sessions": sessions,
	})
}

func (s *Server) handlePutProfile(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("stats", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var p PlayerProfile
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&p); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid profile payload"})
		return
	}
	if p.LastGameID != "" && !isValidIdent(p.LastGameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid last_game_id"})
		return
	}
	p.UserID = u.ID
	p.Username = u.Username
	if err := s.store.UpsertProfile(&p); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update profile"})
		return
	}
	updated, err := s.store.GetOrCreateProfile(u.ID, u.Username)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "profile": updated})
}

func (s *Server) handleGetStats(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	gameID := r.URL.Query().Get("game")
	if gameID != "" && !isValidIdent(gameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game"})
		return
	}
	stats, err := s.store.ListGameStats(u.ID, gameID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load stats"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"stats": stats})
}

func (s *Server) handlePostStats(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("stats", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		GameID       string          `json:"game_id"`
		PlayDelta    uint32          `json:"play_delta"`
		WinDelta     uint32          `json:"win_delta"`
		ScoreDelta   int64           `json:"score_delta"`
		PlaySecDelta uint64          `json:"play_sec_delta"`
		BestScore    int64           `json:"best_score"`
		BestLevel    uint32          `json:"best_level"`
		BestCombo    uint32          `json:"best_combo"`
		Streak       uint32          `json:"streak"`
		Metrics      json.RawMessage `json:"metrics,omitempty"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid stats payload"})
		return
	}
	if !isValidIdent(req.GameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game_id"})
		return
	}
	row := &GameStatRow{
		GameID:    req.GameID,
		BestScore: req.BestScore,
		BestLevel: req.BestLevel,
		BestCombo: req.BestCombo,
		Streak:    req.Streak,
		Metrics:   req.Metrics,
	}
	if err := s.store.UpsertGameStats(u.ID, row, req.PlayDelta, req.WinDelta, req.ScoreDelta, req.PlaySecDelta); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update stats"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handlePostSession(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("stats", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var sess GameSessionRow
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&sess); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid session payload"})
		return
	}
	if !isValidIdent(sess.GameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game_id"})
		return
	}
	if len(sess.Mode) > 32 {
		sess.Mode = sess.Mode[:32]
	}
	id, err := s.store.RecordGameSession(u.ID, u.Username, &sess)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to record session"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": id})
}

func (s *Server) handleGetSessions(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	gameID := r.URL.Query().Get("game")
	if gameID != "" && !isValidIdent(gameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game"})
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	sessions, err := s.store.ListGameSessions(u.ID, gameID, limit)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load sessions"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}

func (s *Server) handleGetProgress(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	gameID := r.URL.Query().Get("game")
	if gameID != "" && !isValidIdent(gameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game"})
		return
	}
	items, err := s.store.ListPuzzleProgress(u.ID, gameID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load progress"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"progress": items})
}

func (s *Server) handlePostProgress(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("stats", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		Items []PuzzleProgressRow `json:"items"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid progress payload"})
		return
	}
	if len(req.Items) == 0 || len(req.Items) > 64 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "items count must be 1..64"})
		return
	}
	for _, it := range req.Items {
		if !isValidIdent(it.GameID, 32) || !isValidIdent(it.ItemID, 64) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game_id or item_id"})
			return
		}
		switch it.Status {
		case "seen", "attempted", "solved", "mastered":
		default:
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid status (seen|attempted|solved|mastered)"})
			return
		}
	}
	newlySolvedAsm, err := s.store.UpsertPuzzleProgressBatch(u.ID, req.Items, s.enabledAsmCoinGames())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save progress"})
		return
	}
	coinsAward := uint32(0)
	var econ *UserEconomy
	if newlySolvedAsm > 0 {
		perPuzzle := uint32(150)
		if s.wifiEnv != nil {
			perPuzzle = s.wifiEnv.lookupUint32("WIFI_ASM_PUZZLE_COINS", 150)
		}
		coinsAward = newlySolvedAsm * perPuzzle
		if coinsAward > 0 {
			if e, eErr := s.store.AwardRunRewards(u.ID, coinsAward, 0, 0); eErr == nil {
				econ = e
			}
		}
	}
	resp := map[string]any{
		"ok":           true,
		"count":        len(req.Items),
		"newly_solved": newlySolvedAsm,
		"coins_award":  coinsAward,
	}
	if econ != nil {
		resp["economy"] = econ
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handlePostTelemetry(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("stats", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		Events []TelemetryEventIn `json:"events"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid telemetry payload"})
		return
	}
	if len(req.Events) == 0 || len(req.Events) > 50 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "events count must be 1..50"})
		return
	}
	for _, ev := range req.Events {
		if !isValidIdent(ev.GameID, 32) || !isValidIdent(ev.EventType, 48) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game_id or event_type"})
			return
		}
	}
	if err := s.store.InsertTelemetryBatch(u.ID, req.Events); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to store telemetry"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "count": len(req.Events)})
}

func (s *Server) handlePublicGamesSummary(w http.ResponseWriter, r *http.Request) {
	summary, err := s.store.PublicGamesSummary()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to query summary"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"games": summary})
}


// --- Unified Public Leaderboard Overview (non-sensitive aggregate view) ---

type OverviewPlayer struct {
	UserID        uint32   `json:"user_id"`
	Username      string   `json:"username"`
	Coins         uint32   `json:"coins"`
	Spins         uint32   `json:"spins"`
	Crates        uint32   `json:"crates"`
	CratesOpened  uint32   `json:"crates_opened"`
	PassivesCount int      `json:"passives_count"`
	Passives      []string `json:"passives"`
	BytesBank     int64    `json:"bytes_bank"`
	BytesEarned   int64    `json:"bytes_earned"`
	MasteredCount uint32   `json:"mastered_count"`
	CampaignDone  uint32   `json:"campaign_done"`
	BitsCrushBest uint32   `json:"bits_crush_best"`
	TotalSessions uint32   `json:"total_sessions"`
	TopScore      int64    `json:"top_score"`
}

type OverviewBoardEntry struct {
	Username  string `json:"username"`
	BestScore int64  `json:"best_score"`
	Runs      int64  `json:"runs"`
	Verified  bool   `json:"verified"`
	Rank      int    `json:"rank"`
	PrevRank  int    `json:"prev_rank"`  // 0 if new in last 24h
	RankDelta int    `json:"rank_delta"` // positive = climbed up
	PBGain    int64  `json:"pb_gain"`    // latest PB improvement over prior PB
	LastAt    int64  `json:"last_at"`
}

type OverviewGameStat struct {
	Username  string `json:"username"`
	GameID    string `json:"game_id"`
	Plays     uint32 `json:"plays"`
	Wins      uint32 `json:"wins"`
	BestScore int64  `json:"best_score"`
	BestLevel uint32 `json:"best_level"`
	BestCombo uint32 `json:"best_combo"`
	Streak    uint32 `json:"streak"`
}

type OverviewHistoryPoint struct {
	GameID    string `json:"game_id"`
	BoardKey  string `json:"board_key"`
	Username  string `json:"username"`
	Score     int64  `json:"score"`
	PrevBest  int64  `json:"prev_best"`
	PBGain    int64  `json:"pb_gain"`
	IsPB      bool   `json:"is_pb"`
	CreatedAt int64  `json:"created_at"`
}

type LeaderboardOverviewResponse struct {
	GeneratedAt         int64                                     `json:"generated_at"`
	Players             []OverviewPlayer                          `json:"players"`
	Games               map[string]map[string][]OverviewBoardEntry `json:"games"`
	GameStats           []OverviewGameStat                        `json:"game_stats"`
	VerifiedLeaderboard []LeaderboardEntry                        `json:"verified_leaderboard"`
	History             []OverviewHistoryPoint                    `json:"history"`
	RecentRuns          []OverviewHistoryPoint                    `json:"recent_runs"`
}

func (s *Store) GetLeaderboardOverview() (*LeaderboardOverviewResponse, error) {
	now := time.Now().Unix()
	resp := &LeaderboardOverviewResponse{
		GeneratedAt:         now,
		Players:             []OverviewPlayer{},
		Games:               map[string]map[string][]OverviewBoardEntry{},
		GameStats:           []OverviewGameStat{},
		VerifiedLeaderboard: []LeaderboardEntry{},
		History:             []OverviewHistoryPoint{},
		RecentRuns:          []OverviewHistoryPoint{},
	}

	// 1. Public player economy + profile summary (no emails/tokens/raw saves)
	pRows, err := s.db.Query(`
		SELECT
			uid,
			COALESCE(
				NULLIF(p_user, ''),
				(SELECT sc.username FROM scores sc WHERE sc.user_id = uid ORDER BY sc.id DESC LIMIT 1),
				(SELECT lb.player_name FROM leaderboard lb WHERE lb.user_id = uid ORDER BY lb.id DESC LIMIT 1),
				CONCAT('player_', uid)
			) AS username,
			coins, spins, crates, crates_opened, passives_mask,
			bytes_bank, bytes_earned, mastered_count, campaign_done, bits_crush_best, total_sessions,
			COALESCE((SELECT MAX(sc.score) FROM scores sc WHERE sc.user_id = uid), 0) AS top_score
		FROM (
			SELECT
				p.user_id AS uid,
				p.username AS p_user,
				COALESCE(e.coins, 0) AS coins,
				COALESCE(e.spins, 0) AS spins,
				COALESCE(e.crates, 0) AS crates,
				COALESCE(e.total_crates_opened, 0) AS crates_opened,
				COALESCE(e.passives_mask, 0) AS passives_mask,
				p.bytes_bank, p.bytes_earned, p.mastered_count, p.campaign_done,
				p.bits_crush_best, p.total_sessions
			FROM player_profiles p
			LEFT JOIN user_economy e ON e.user_id = p.user_id
			UNION
			SELECT
				e.user_id AS uid,
				'' AS p_user,
				e.coins, e.spins, e.crates, e.total_crates_opened, e.passives_mask,
				0, 0, 0, 0, 0, 0
			FROM user_economy e
			LEFT JOIN player_profiles p ON p.user_id = e.user_id
			WHERE p.user_id IS NULL
		) combined
		ORDER BY top_score DESC, coins DESC, bytes_earned DESC
		LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer pRows.Close()
	for pRows.Next() {
		var pl OverviewPlayer
		var pmask uint32
		if err := pRows.Scan(
			&pl.UserID, &pl.Username,
			&pl.Coins, &pl.Spins, &pl.Crates, &pl.CratesOpened, &pmask,
			&pl.BytesBank, &pl.BytesEarned, &pl.MasteredCount, &pl.CampaignDone,
			&pl.BitsCrushBest, &pl.TotalSessions, &pl.TopScore,
		); err != nil {
			return nil, err
		}
		pl.Passives = make([]string, 0, 8)
		for i := uint32(0); i < 8; i++ {
			if (pmask>>i)&1 == 1 {
				pl.Passives = append(pl.Passives, passiveIDs[i])
			}
		}
		pl.PassivesCount = len(pl.Passives)
		resp.Players = append(resp.Players, pl)
	}
	if err := pRows.Err(); err != nil {
		return nil, err
	}

	// 2. Scan chronological runs from scores to compute per-board rankings, 24h rank deltas, PB gains & climb history
	type boardUserAgg struct {
		username   string
		bestScore  int64
		prevBest   int64
		pbGain     int64
		best24hAgo int64
		runs       int64
		verified   bool
		lastAt     int64
	}
	cutoff24h := now - 86400
	boardAggs := map[string]map[string]*boardUserAgg{} // "game|board" -> username -> agg
	var allRuns []OverviewHistoryPoint

	hRows, err := s.db.Query(`
		SELECT game_id, board_key, username, score, verified, created_at
		FROM (
			SELECT id, game_id, board_key, username, score, verified, created_at
			FROM scores
			ORDER BY id DESC
			LIMIT 20000
		) recent
		ORDER BY created_at ASC, id ASC`)
	if err != nil {
		return nil, err
	}
	defer hRows.Close()
	for hRows.Next() {
		var gid, bkey, uname string
		var sc, ts int64
		var ver int
		if err := hRows.Scan(&gid, &bkey, &uname, &sc, &ver, &ts); err != nil {
			return nil, err
		}
		gbKey := gid + "|" + bkey
		if boardAggs[gbKey] == nil {
			boardAggs[gbKey] = map[string]*boardUserAgg{}
		}
		ag := boardAggs[gbKey][uname]
		if ag == nil {
			ag = &boardUserAgg{username: uname}
			boardAggs[gbKey][uname] = ag
		}
		ag.runs++
		if ver != 0 {
			ag.verified = true
		}
		if ts > ag.lastAt {
			ag.lastAt = ts
		}
		isPB := sc > ag.bestScore
		prevB := ag.bestScore
		gain := int64(0)
		if isPB {
			gain = sc - prevB
			ag.prevBest = prevB
			ag.bestScore = sc
			ag.pbGain = gain
		}
		if ts <= cutoff24h && sc > ag.best24hAgo {
			ag.best24hAgo = sc
		}
		pt := OverviewHistoryPoint{
			GameID:    gid,
			BoardKey:  bkey,
			Username:  uname,
			Score:     sc,
			PrevBest:  prevB,
			PBGain:    gain,
			IsPB:      isPB,
			CreatedAt: ts,
		}
		allRuns = append(allRuns, pt)
		if isPB {
			resp.History = append(resp.History, pt)
		}
	}
	if err := hRows.Err(); err != nil {
		return nil, err
	}

	// Keep last 300 PB climb points and last 25 recent runs (newest first)
	if len(resp.History) > 300 {
		resp.History = resp.History[len(resp.History)-300:]
	}
	for i := len(allRuns) - 1; i >= 0 && len(resp.RecentRuns) < 25; i-- {
		resp.RecentRuns = append(resp.RecentRuns, allRuns[i])
	}

	// Build sorted boards with current rank vs 24h-ago rank
	for gbKey, usersMap := range boardAggs {
		sep := 0
		for i := 0; i < len(gbKey); i++ {
			if gbKey[i] == '|' {
				sep = i
				break
			}
		}
		gid := gbKey[:sep]
		bkey := gbKey[sep+1:]

		list := make([]*boardUserAgg, 0, len(usersMap))
		prevList := make([]*boardUserAgg, 0, len(usersMap))
		for _, ag := range usersMap {
			list = append(list, ag)
			if ag.best24hAgo > 0 {
				prevList = append(prevList, ag)
			}
		}
		// Sort current desc
		for i := 0; i < len(list); i++ {
			for j := i + 1; j < len(list); j++ {
				if list[j].bestScore > list[i].bestScore || (list[j].bestScore == list[i].bestScore && list[j].username < list[i].username) {
					list[i], list[j] = list[j], list[i]
				}
			}
		}
		// Sort 24h-ago desc
		for i := 0; i < len(prevList); i++ {
			for j := i + 1; j < len(prevList); j++ {
				if prevList[j].best24hAgo > prevList[i].best24hAgo || (prevList[j].best24hAgo == prevList[i].best24hAgo && prevList[j].username < prevList[i].username) {
					prevList[i], prevList[j] = prevList[j], prevList[i]
				}
			}
		}
		prevRankByUser := map[string]int{}
		for idx, ag := range prevList {
			prevRankByUser[ag.username] = idx + 1
		}
		if resp.Games[gid] == nil {
			resp.Games[gid] = map[string][]OverviewBoardEntry{}
		}
		entries := make([]OverviewBoardEntry, 0, len(list))
		for idx, ag := range list {
			if idx >= 25 {
				break
			}
			curRank := idx + 1
			pr := prevRankByUser[ag.username]
			delta := 0
			if pr > 0 {
				delta = pr - curRank
			}
			entries = append(entries, OverviewBoardEntry{
				Username:  ag.username,
				BestScore: ag.bestScore,
				Runs:      ag.runs,
				Verified:  ag.verified,
				Rank:      curRank,
				PrevRank:  pr,
				RankDelta: delta,
				PBGain:    ag.pbGain,
				LastAt:    ag.lastAt,
			})
		}
		resp.Games[gid][bkey] = entries
	}

	// 3. Per-game stats
	gRows, err := s.db.Query(`
		SELECT
			COALESCE(
				NULLIF(p.username, ''),
				(SELECT sc.username FROM scores sc WHERE sc.user_id = g.user_id ORDER BY sc.id DESC LIMIT 1),
				CONCAT('player_', g.user_id)
			) AS username,
			g.game_id, g.plays, g.wins, g.best_score, g.best_level, g.best_combo, g.streak
		FROM game_stats g
		LEFT JOIN player_profiles p ON p.user_id = g.user_id
		ORDER BY g.game_id, g.best_score DESC
		LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer gRows.Close()
	for gRows.Next() {
		var gs OverviewGameStat
		if err := gRows.Scan(&gs.Username, &gs.GameID, &gs.Plays, &gs.Wins, &gs.BestScore, &gs.BestLevel, &gs.BestCombo, &gs.Streak); err != nil {
			return nil, err
		}
		resp.GameStats = append(resp.GameStats, gs)
	}
	if err := gRows.Err(); err != nil {
		return nil, err
	}

	// 4. Verified Bits Crush WASM leaderboard
	lbRows, err := s.db.Query(`
		SELECT id, user_id, player_name, mode, score, level, max_combo, gatekeepers, duration_ms, created_at
		FROM leaderboard
		ORDER BY score DESC, id ASC
		LIMIT 25`)
	if err == nil {
		defer lbRows.Close()
		for lbRows.Next() {
			var le LeaderboardEntry
			if err := lbRows.Scan(&le.ID, &le.UserID, &le.PlayerName, &le.Mode, &le.Score, &le.Level, &le.MaxCombo, &le.Gatekeepers, &le.DurationMs, &le.CreatedAt); err == nil {
				resp.VerifiedLeaderboard = append(resp.VerifiedLeaderboard, le)
			}
		}
	}

	return resp, nil
}

func (s *Server) handleLeaderboardOverview(w http.ResponseWriter, r *http.Request) {
	overview, err := s.store.GetLeaderboardOverview()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "db error"})
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=10")
	writeJSON(w, http.StatusOK, overview)
}
