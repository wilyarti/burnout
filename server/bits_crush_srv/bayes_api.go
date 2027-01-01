// BURNOUT: Cross-Game Bayesian Weights (BPN1 binary) & Game Completion Unlock Codes API.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

type GameCompletionRow struct {
	UserID         uint32          `json:"user_id"`
	GameID         string          `json:"game_id"`
	BpnGameID      uint8           `json:"bpn_game_id"`
	CompletionCode string          `json:"code"`
	Stage          uint32          `json:"stage"`
	Level          uint32          `json:"level"`
	Score          int64           `json:"score"`
	Meta           json.RawMessage `json:"meta,omitempty"`
	CompletedAt    int64           `json:"completed_at"`
}

var bpnGameIDToName = map[uint8]string{
	BpnGameBitsCrush:   "bits_crush",
	BpnGameSkyStrike:   "sky_strike",
	BpnGameEchoCW:      "echo_cw",
	BpnGameMorseRX:     "morse_rx",
	BpnGameBitsBlitz:   "bits_blitz",
	BpnGameBubbleCrush: "bubble_crush",
	BpnGameBitPuzzle:   "bit_puzzle",
	BpnGameChains:      "chains",
	BpnGameBridge:      "bridge",
	BpnGameRefresh:     "refresh",
	BpnGameCampaign:    "campaign",
	BpnGameASMBench:    "asm_bench",
	BpnGameQuickFox:    "quick_fox",
	BpnGameSystemsC:    "systems_c",
	BpnGameMorseTX:     "morse_tx",
	BpnGameBitFactory:  "bit_factory",
	BpnGameTimes:       "times",
	BpnGameAbacus:      "abacus",
	BpnGameHexSlime:    "hex_slime",
	BpnGameBitWeave:    "bit_weave",
	BpnGameOctavein:    "octavein",
	BpnGameClockwork:   "clockwork",
}

func defaultBayesWeights() BpnBayesWeights {
	var w BpnBayesWeights
	w.Version = 1
	w.Flags = 0x02
	w.MorseUnlocked = 4
	w.UpdatedAt = uint32(time.Now().Unix())
	for i := 0; i < 26; i++ {
		w.MorsePKnow[i] = 13107 // ~0.20
	}
	for i := 0; i < 16; i++ {
		w.GameSkill[i] = 9830 // ~0.15
	}
	return w
}

func mergeBayesWeights(base, inc BpnBayesWeights) BpnBayesWeights {
	out := base
	out.Version = 1
	out.Flags = base.Flags | inc.Flags
	if inc.MorseUnlocked > out.MorseUnlocked {
		out.MorseUnlocked = inc.MorseUnlocked
	}
	if out.MorseUnlocked < 2 {
		out.MorseUnlocked = 2
	}
	if out.MorseUnlocked > 26 {
		out.MorseUnlocked = 26
	}
	now := uint32(time.Now().Unix())
	out.UpdatedAt = now

	// Sample-weighted Bayesian fusion for every A-Z Morse letter
	for i := 0; i < 26; i++ {
		nA := uint32(base.MorseSamples[i])
		nB := uint32(inc.MorseSamples[i])
		if nB == 0 && nA == 0 {
			if inc.MorsePKnow[i] > 0 {
				out.MorsePKnow[i] = inc.MorsePKnow[i]
			}
			continue
		}
		if nA == 0 {
			out.MorsePKnow[i] = inc.MorsePKnow[i]
			out.MorseSamples[i] = inc.MorseSamples[i]
			continue
		}
		if nB == 0 {
			continue
		}
		wA := nA
		if wA > 40 {
			wA = 40
		}
		wB := nB
		if wB > 40 {
			wB = 40
		}
		merged := (uint64(base.MorsePKnow[i])*uint64(wA) + uint64(inc.MorsePKnow[i])*uint64(wB)) / uint64(wA+wB)
		if merged > 65535 {
			merged = 65535
		}
		out.MorsePKnow[i] = uint16(merged)
		if nB > nA {
			out.MorseSamples[i] = inc.MorseSamples[i]
		}
	}

	// Cross-game skill weights: blend favoring fresher/higher mastery signal
	for i := 0; i < 16; i++ {
		a := uint32(base.GameSkill[i])
		b := uint32(inc.GameSkill[i])
		if b > a {
			out.GameSkill[i] = uint16((a + b*2) / 3)
		} else if b > 0 && a == 0 {
			out.GameSkill[i] = uint16(b)
		} else if b > 0 {
			out.GameSkill[i] = uint16((a*3 + b) / 4)
		}
	}

	out.CompletedMask = base.CompletedMask | inc.CompletedMask
	if inc.UnlockCount > out.UnlockCount {
		out.UnlockCount = inc.UnlockCount
	}
	if inc.CrossPressureQ16 > out.CrossPressureQ16 {
		out.CrossPressureQ16 = inc.CrossPressureQ16
	}
	if inc.GlobalTier > out.GlobalTier {
		out.GlobalTier = inc.GlobalTier
	}
	return out
}

func (s *Store) GetBayesWeights(userID uint32) (BpnBayesWeights, bool, error) {
	var raw []byte
	err := s.db.QueryRow(
		`SELECT payload_bin FROM bayes_weights WHERE user_id = ?`,
		userID,
	).Scan(&raw)
	if err == sql.ErrNoRows {
		return defaultBayesWeights(), false, nil
	}
	if err != nil {
		return defaultBayesWeights(), false, err
	}
	w, err := BpnDecodeBayesWeights(raw)
	if err != nil {
		return defaultBayesWeights(), false, nil
	}
	return w, true, nil
}

func (s *Store) SaveBayesWeights(userID uint32, w BpnBayesWeights) error {
	raw := BpnEncodeBayesWeights(w)
	now := time.Now().Unix()
	_, err := s.db.Exec(
		`INSERT INTO bayes_weights (user_id, payload_bin, global_tier, completed_mask, updated_at)
		 VALUES (?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
		   payload_bin = VALUES(payload_bin),
		   global_tier = VALUES(global_tier),
		   completed_mask = completed_mask | VALUES(completed_mask),
		   updated_at = VALUES(updated_at)`,
		userID, raw, uint32(w.GlobalTier), w.CompletedMask, now,
	)
	return err
}

func (s *Store) SaveGameCompletion(row GameCompletionRow) (GameCompletionRow, error) {
	now := time.Now().Unix()
	if row.CompletedAt <= 0 {
		row.CompletedAt = now
	}
	_, err := s.db.Exec(
		`INSERT INTO game_completions
		   (user_id, game_id, bpn_game_id, completion_code, stage, level, score, meta_json, completed_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
		   stage = GREATEST(stage, VALUES(stage)),
		   level = GREATEST(level, VALUES(level)),
		   score = GREATEST(score, VALUES(score)),
		   meta_json = COALESCE(VALUES(meta_json), meta_json)`,
		row.UserID, row.GameID, row.BpnGameID, row.CompletionCode,
		row.Stage, row.Level, row.Score, nullableJSON(row.Meta), row.CompletedAt,
	)
	if err != nil {
		return row, err
	}
	// Read back authoritative completion code (first-minted code is permanent!)
	var out GameCompletionRow
	var meta sql.NullString
	err = s.db.QueryRow(
		`SELECT user_id, game_id, bpn_game_id, completion_code, stage, level, score, meta_json, completed_at
		 FROM game_completions WHERE user_id = ? AND game_id = ?`,
		row.UserID, row.GameID,
	).Scan(&out.UserID, &out.GameID, &out.BpnGameID, &out.CompletionCode, &out.Stage, &out.Level, &out.Score, &meta, &out.CompletedAt)
	if err != nil {
		return row, err
	}
	if meta.Valid && len(meta.String) > 0 {
		out.Meta = json.RawMessage(meta.String)
	}
	return out, nil
}

func (s *Store) ListGameCompletions(userID uint32) ([]GameCompletionRow, error) {
	rows, err := s.db.Query(
		`SELECT user_id, game_id, bpn_game_id, completion_code, stage, level, score, meta_json, completed_at
		 FROM game_completions WHERE user_id = ? ORDER BY completed_at ASC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]GameCompletionRow, 0, 16)
	for rows.Next() {
		var r GameCompletionRow
		var meta sql.NullString
		if err := rows.Scan(&r.UserID, &r.GameID, &r.BpnGameID, &r.CompletionCode, &r.Stage, &r.Level, &r.Score, &meta, &r.CompletedAt); err != nil {
			continue
		}
		if meta.Valid && len(meta.String) > 0 {
			r.Meta = json.RawMessage(meta.String)
		}
		out = append(out, r)
	}
	return out, nil
}

// --- HTTP Handlers ---

// GET /api/bayes/weights -> returns raw 152-byte BPN1 binary frame (application/octet-stream)
func (s *Server) handleGetBayesWeights(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	weights, _, err := s.store.GetBayesWeights(u.ID)
	if err != nil {
		http.Error(w, "db error", http.StatusInternalServerError)
		return
	}
	payload := BpnEncodeBayesWeights(weights)
	frame := BpnEncodeFrame(BpnHeader{
		GameID: BpnGameSystem,
		Opcode: BpnOpBayesWeights,
		SlotID: 255,
	}, payload, true, nil, nil)
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(frame)
}

// POST /api/bayes/weights -> accepts raw BPN1 binary frame, merges with DB, returns merged BPN1 frame
func (s *Server) handlePostBayesWeights(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !s.allowBucket("bayes", clientIP(r), 120) {
		http.Error(w, "rate limited", http.StatusTooManyRequests)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 512))
	if err != nil || len(body) < BpnHeaderLen+BpnBayesWeightsLen {
		http.Error(w, "invalid binary frame", http.StatusBadRequest)
		return
	}
	hdr, payload, err := BpnDecodeHeader(body, nil, nil)
	if err != nil || hdr.Opcode != BpnOpBayesWeights {
		http.Error(w, "bad bpn header or opcode", http.StatusBadRequest)
		return
	}
	inc, err := BpnDecodeBayesWeights(payload)
	if err != nil {
		http.Error(w, "bad bayes payload", http.StatusBadRequest)
		return
	}
	existing, found, err := s.store.GetBayesWeights(u.ID)
	if err != nil {
		http.Error(w, "db error", http.StatusInternalServerError)
		return
	}
	var merged BpnBayesWeights
	if found {
		merged = mergeBayesWeights(existing, inc)
	} else {
		merged = inc
		merged.UpdatedAt = uint32(time.Now().Unix())
	}
	if err := s.store.SaveBayesWeights(u.ID, merged); err != nil {
		http.Error(w, "save failed", http.StatusInternalServerError)
		return
	}
	outPayload := BpnEncodeBayesWeights(merged)
	outFrame := BpnEncodeFrame(BpnHeader{
		GameID: hdr.GameID,
		Opcode: BpnOpBayesWeights,
		SlotID: 255,
		Seq:    hdr.Seq,
	}, outPayload, true, nil, nil)
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(outFrame)
}

// GET /api/completions -> returns all game completion unlock codes for the signed-in user
func (s *Server) handleGetCompletions(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "completions": []GameCompletionRow{}})
		return
	}
	list, err := s.store.ListGameCompletions(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "completions": list})
}

// POST /api/completions -> accepts BPN1 binary BpnGameComplete OR JSON completion payload
func (s *Server) handlePostCompletion(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "local_only": true})
		return
	}
	if !s.allowBucket("completions", clientIP(r), 60) {
		writeJSON(w, http.StatusTooManyRequests, map[string]any{"ok": false, "error": "rate_limited"})
		return
	}
	ct := strings.ToLower(r.Header.Get("Content-Type"))
	var row GameCompletionRow
	row.UserID = u.ID

	if strings.Contains(ct, "octet-stream") {
		body, err := io.ReadAll(io.LimitReader(r.Body, 256))
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "read_error"})
			return
		}
		hdr, payload, err := BpnDecodeHeader(body, nil, nil)
		if err != nil || hdr.Opcode != BpnOpGameComplete {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "bad_bpn_frame"})
			return
		}
		gc, err := BpnDecodeGameComplete(payload)
		if err != nil || gc.Code == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "bad_payload"})
			return
		}
		row.BpnGameID = gc.GameID
		row.GameID = strings.TrimSpace(r.Header.Get("X-Burnout-Game"))
		if row.GameID == "" {
			row.GameID = bpnGameIDToName[gc.GameID]
		}
		if row.GameID == "" {
			row.GameID = "game"
		}
		row.CompletionCode = gc.Code
		row.Stage = uint32(gc.Stage)
		row.Level = uint32(gc.Level)
		row.Score = int64(gc.Score)
		row.CompletedAt = int64(gc.CompletedAt)
	} else {
		var in struct {
			GameID    string          `json:"game_id"`
			BpnGameID uint8           `json:"bpn_game_id"`
			Code      string          `json:"code"`
			Stage     uint32          `json:"stage"`
			Level     uint32          `json:"level"`
			Score     int64           `json:"score"`
			Meta      json.RawMessage `json:"meta"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "bad_json"})
			return
		}
		if in.GameID == "" || in.Code == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "missing_fields"})
			return
		}
		row.GameID = in.GameID
		row.BpnGameID = in.BpnGameID
		row.CompletionCode = in.Code
		row.Stage = in.Stage
		row.Level = in.Level
		row.Score = in.Score
		row.Meta = in.Meta
	}

	saved, err := s.store.SaveGameCompletion(row)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	// Also OR completed bit into bayes_weights
	if saved.BpnGameID > 0 && saved.BpnGameID < 31 {
		bw, _, err := s.store.GetBayesWeights(u.ID)
		if err == nil {
			bw.CompletedMask |= (1 << saved.BpnGameID)
			_ = s.store.SaveBayesWeights(u.ID, bw)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"completion": saved,
	})
}
