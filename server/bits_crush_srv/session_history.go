// BURNOUT: Active Play Session Lease (concurrent device conflict guard) & MySQL Code History Snapshots.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type ActiveSession struct {
	DeviceID    string `json:"device_id"`
	DeviceLabel string `json:"device_label"`
	ClaimedAt   int64  `json:"claimed_at"`
	LastSeenAt  int64  `json:"last_seen_at"`
}

type CodeSnapshot struct {
	ID          int64           `json:"id"`
	GameID      string          `json:"game_id"`
	Label       string          `json:"label"`
	CodeHash    string          `json:"code_hash"`
	LineCount   uint32          `json:"line_count"`
	Preview     string          `json:"preview"`
	ProgJSON    json.RawMessage `json:"prog"`
	BlocksJSON  json.RawMessage `json:"blocks"`
	DeviceLabel string          `json:"device_label"`
	Pinned      bool            `json:"pinned"`
	CreatedAt   int64           `json:"created_at"`
}

func sanitizeDeviceID(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) > 64 {
		s = s[:64]
	}
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' {
			b.WriteByte(c)
		}
	}
	return b.String()
}

func sanitizeShortLabel(raw string, maxLen int) string {
	s := strings.TrimSpace(raw)
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	if len(s) > maxLen {
		s = s[:maxLen]
	}
	return s
}

// --- Store: Active Play Session Lease ---

func (s *Store) GetActiveSession(userID uint32) (*ActiveSession, error) {
	var a ActiveSession
	err := s.db.QueryRow(
		`SELECT device_id, device_label, claimed_at, last_seen_at FROM active_play_sessions WHERE user_id = ?`,
		userID,
	).Scan(&a.DeviceID, &a.DeviceLabel, &a.ClaimedAt, &a.LastSeenAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (s *Store) ClaimActiveSession(userID uint32, deviceID, deviceLabel string) (*ActiveSession, error) {
	now := time.Now().UnixMilli()
	_, err := s.db.Exec(
		`INSERT INTO active_play_sessions (user_id, device_id, device_label, claimed_at, last_seen_at)
		 VALUES (?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
		   device_id = VALUES(device_id),
		   device_label = VALUES(device_label),
		   claimed_at = VALUES(claimed_at),
		   last_seen_at = VALUES(last_seen_at)`,
		userID, deviceID, deviceLabel, now, now,
	)
	if err != nil {
		return nil, err
	}
	return &ActiveSession{
		DeviceID:    deviceID,
		DeviceLabel: deviceLabel,
		ClaimedAt:   now,
		LastSeenAt:  now,
	}, nil
}

func (s *Store) TouchActiveSession(userID uint32, deviceID string) {
	now := time.Now().UnixMilli()
	_, _ = s.db.Exec(
		`UPDATE active_play_sessions SET last_seen_at = ? WHERE user_id = ? AND device_id = ?`,
		now, userID, deviceID,
	)
}

// --- Store: Code History Snapshots ---

func (s *Store) ListCodeSnapshots(userID uint32, gameID string, limit int) ([]CodeSnapshot, error) {
	if limit <= 0 || limit > 60 {
		limit = 40
	}
	rows, err := s.db.Query(
		`SELECT id, game_id, label, code_hash, line_count, preview, prog_json, blocks_json, device_label, pinned, created_at
		 FROM code_snapshots
		 WHERE user_id = ? AND game_id = ?
		 ORDER BY pinned DESC, created_at DESC
		 LIMIT ?`,
		userID, gameID, limit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]CodeSnapshot, 0, 16)
	for rows.Next() {
		var cs CodeSnapshot
		var progStr, blocksStr string
		var pinnedInt int
		if err := rows.Scan(
			&cs.ID, &cs.GameID, &cs.Label, &cs.CodeHash, &cs.LineCount,
			&cs.Preview, &progStr, &blocksStr, &cs.DeviceLabel, &pinnedInt, &cs.CreatedAt,
		); err != nil {
			return nil, err
		}
		cs.ProgJSON = json.RawMessage(progStr)
		cs.BlocksJSON = json.RawMessage(blocksStr)
		cs.Pinned = pinnedInt != 0
		out = append(out, cs)
	}
	return out, rows.Err()
}

func (s *Store) SaveCodeSnapshot(userID uint32, snap CodeSnapshot) (*CodeSnapshot, error) {
	now := time.Now().UnixMilli()
	h := sha256.Sum256([]byte(string(snap.ProgJSON) + "|" + string(snap.BlocksJSON)))
	codeHash := hex.EncodeToString(h[:8]) // 16 hex chars
	pinnedInt := 0
	if snap.Pinned {
		pinnedInt = 1
	}

	_, err := s.db.Exec(
		`INSERT INTO code_snapshots
		   (user_id, game_id, label, code_hash, line_count, preview, prog_json, blocks_json, device_label, pinned, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
		   created_at = VALUES(created_at),
		   line_count = VALUES(line_count),
		   preview = VALUES(preview),
		   prog_json = VALUES(prog_json),
		   blocks_json = VALUES(blocks_json),
		   device_label = VALUES(device_label),
		   label = IF(VALUES(label) <> '', VALUES(label), label),
		   pinned = GREATEST(pinned, VALUES(pinned))`,
		userID, snap.GameID, snap.Label, codeHash, snap.LineCount, snap.Preview,
		string(snap.ProgJSON), string(snap.BlocksJSON), snap.DeviceLabel, pinnedInt, now,
	)
	if err != nil {
		return nil, err
	}

	// Prune oldest unpinned snapshots beyond 30 per user+game
	_, _ = s.db.Exec(
		`DELETE FROM code_snapshots
		 WHERE user_id = ? AND game_id = ? AND pinned = 0 AND id NOT IN (
		   SELECT id FROM (
		     SELECT id FROM code_snapshots
		     WHERE user_id = ? AND game_id = ? AND pinned = 0
		     ORDER BY created_at DESC
		     LIMIT 30
		   ) keep_ids
		 )`,
		userID, snap.GameID, userID, snap.GameID,
	)

	var saved CodeSnapshot
	var progStr, blocksStr string
	var pInt int
	err = s.db.QueryRow(
		`SELECT id, game_id, label, code_hash, line_count, preview, prog_json, blocks_json, device_label, pinned, created_at
		 FROM code_snapshots
		 WHERE user_id = ? AND game_id = ? AND code_hash = ?`,
		userID, snap.GameID, codeHash,
	).Scan(
		&saved.ID, &saved.GameID, &saved.Label, &saved.CodeHash, &saved.LineCount,
		&saved.Preview, &progStr, &blocksStr, &saved.DeviceLabel, &pInt, &saved.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	saved.ProgJSON = json.RawMessage(progStr)
	saved.BlocksJSON = json.RawMessage(blocksStr)
	saved.Pinned = pInt != 0
	return &saved, nil
}

func (s *Store) UpdateCodeSnapshot(userID uint32, id int64, label *string, pinned *bool) (bool, error) {
	if label != nil && pinned != nil {
		pInt := 0
		if *pinned {
			pInt = 1
		}
		res, err := s.db.Exec(
			`UPDATE code_snapshots SET label = ?, pinned = ? WHERE id = ? AND user_id = ?`,
			*label, pInt, id, userID,
		)
		if err != nil {
			return false, err
		}
		n, _ := res.RowsAffected()
		return n > 0, nil
	}
	if label != nil {
		res, err := s.db.Exec(
			`UPDATE code_snapshots SET label = ? WHERE id = ? AND user_id = ?`,
			*label, id, userID,
		)
		if err != nil {
			return false, err
		}
		n, _ := res.RowsAffected()
		return n > 0, nil
	}
	if pinned != nil {
		pInt := 0
		if *pinned {
			pInt = 1
		}
		res, err := s.db.Exec(
			`UPDATE code_snapshots SET pinned = ? WHERE id = ? AND user_id = ?`,
			pInt, id, userID,
		)
		if err != nil {
			return false, err
		}
		n, _ := res.RowsAffected()
		return n > 0, nil
	}
	return false, nil
}

func (s *Store) DeleteCodeSnapshot(userID uint32, id int64) (bool, error) {
	res, err := s.db.Exec(`DELETE FROM code_snapshots WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// --- HTTP Handlers: Active Session Lease ---

func (s *Server) handleSessionClaim(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("session_claim", clientIP(r), 60) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		DeviceID    string `json:"device_id"`
		DeviceLabel string `json:"device_label"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req)
	devID := sanitizeDeviceID(req.DeviceID)
	if devID == "" {
		devID = sanitizeDeviceID(r.Header.Get("X-Device-Id"))
	}
	if devID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "device_id required"})
		return
	}
	label := sanitizeShortLabel(req.DeviceLabel, 96)
	if label == "" {
		label = sanitizeShortLabel(r.Header.Get("X-Device-Label"), 96)
	}
	if label == "" {
		label = "Browser"
	}
	sess, err := s.store.ClaimActiveSession(u.ID, devID, label)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to claim session"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"active_session": sess,
	})
}

func (s *Server) handleSessionActive(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	sess, err := s.store.GetActiveSession(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load active session"})
		return
	}
	devID := sanitizeDeviceID(r.Header.Get("X-Device-Id"))
	isOwner := sess == nil || (devID != "" && sess.DeviceID == devID)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"active_session": sess,
		"is_owner":       isOwner,
	})
}

// --- HTTP Handlers: Code History Snapshots ---

func (s *Server) handleListCodeHistory(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	gameID := strings.TrimSpace(r.URL.Query().Get("game"))
	if gameID == "" {
		gameID = "refresh"
	}
	if !isValidIdent(gameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game"})
		return
	}
	snaps, err := s.store.ListCodeSnapshots(u.ID, gameID, 40)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load code history"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"snapshots": snaps,
	})
}

func (s *Server) handleSaveCodeHistory(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("code_history", clientIP(r), 60) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		GameID      string          `json:"game_id"`
		Label       string          `json:"label"`
		LineCount   uint32          `json:"line_count"`
		Preview     string          `json:"preview"`
		Prog        json.RawMessage `json:"prog"`
		Blocks      json.RawMessage `json:"blocks"`
		DeviceLabel string          `json:"device_label"`
		Pinned      bool            `json:"pinned"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid snapshot payload"})
		return
	}
	gameID := strings.TrimSpace(req.GameID)
	if gameID == "" {
		gameID = "refresh"
	}
	if !isValidIdent(gameID, 32) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid game_id"})
		return
	}
	if len(req.Prog) == 0 || !json.Valid(req.Prog) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "prog JSON required"})
		return
	}
	blocks := req.Blocks
	if len(blocks) == 0 {
		blocks = json.RawMessage("[]")
	} else if !json.Valid(blocks) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid blocks JSON"})
		return
	}
	devLabel := sanitizeShortLabel(req.DeviceLabel, 96)
	if devLabel == "" {
		devLabel = sanitizeShortLabel(r.Header.Get("X-Device-Label"), 96)
	}
	snap, err := s.store.SaveCodeSnapshot(u.ID, CodeSnapshot{
		GameID:      gameID,
		Label:       sanitizeShortLabel(req.Label, 96),
		LineCount:   req.LineCount,
		Preview:     sanitizeShortLabel(req.Preview, 240),
		ProgJSON:    req.Prog,
		BlocksJSON:  blocks,
		DeviceLabel: devLabel,
		Pinned:      req.Pinned,
	})
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save code snapshot"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"snapshot": snap,
	})
}

func (s *Server) handleUpdateCodeHistory(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("code_history", clientIP(r), 60) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid snapshot id"})
		return
	}
	var req struct {
		Label  *string `json:"label"`
		Pinned *bool   `json:"pinned"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid update payload"})
		return
	}
	if req.Label != nil {
		clean := sanitizeShortLabel(*req.Label, 96)
		req.Label = &clean
	}
	ok, err := s.store.UpdateCodeSnapshot(u.ID, id, req.Label, req.Pinned)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update snapshot"})
		return
	}
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "snapshot not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleDeleteCodeHistory(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("code_history", clientIP(r), 60) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid snapshot id"})
		return
	}
	ok, err := s.store.DeleteCodeSnapshot(u.ID, id)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to delete snapshot"})
		return
	}
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "snapshot not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
