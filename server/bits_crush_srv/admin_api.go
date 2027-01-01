// BURNOUT: Admin-Only User Skill Tree, Decoded Bayesian Weights & Weekly/Monthly Progress Insights API.
// Strictly gated by ch-authd AuthUser.IsAdmin (or optional ADMIN_USERS env allowlist).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"encoding/json"
	"math"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

type AdminUserSummary struct {
	UserID         uint32  `json:"user_id"`
	Username       string  `json:"username"`
	BytesBank      int64   `json:"bytes_bank"`
	BytesEarned    int64   `json:"bytes_earned"`
	RobotCalm      int64   `json:"robot_calm"`
	TotalSessions  uint32  `json:"total_sessions"`
	TotalPlaySec   uint64  `json:"total_play_sec"`
	CompletedCount int     `json:"completed_count"`
	GlobalTier     uint32  `json:"global_tier"`
	CrossMult      float64 `json:"cross_mult"`
	MorseMastered  int     `json:"morse_mastered"`
	Sessions7d     int     `json:"sessions_7d"`
	Sessions30d    int     `json:"sessions_30d"`
	LastGameID     string  `json:"last_game_id"`
	LastActiveAt   int64   `json:"last_active_at"`
}

type AdminMorseLetter struct {
	Char     string  `json:"char"`
	PKnow    float64 `json:"p_know"`
	Pct      int     `json:"pct"`
	Samples  uint8   `json:"samples"`
	Mastered bool    `json:"mastered"`
}

type AdminGameSkill struct {
	GameID string  `json:"game_id"`
	BpnID  uint8   `json:"bpn_id"`
	PSkill float64 `json:"p_skill"`
	Pct    int     `json:"pct"`
}

type AdminDecodedBayes struct {
	HasServerWeights bool               `json:"has_server_weights"`
	Version          uint8              `json:"version"`
	MorseUnlocked    uint8              `json:"morse_unlocked"`
	MorseMastered    int                `json:"morse_mastered"`
	GlobalTier       uint8              `json:"global_tier"`
	CompletedMask    uint32             `json:"completed_mask"`
	CrossPressure    float64            `json:"cross_pressure"`
	SpeedMult        float64            `json:"speed_mult"`
	UnlockCount      uint16             `json:"unlock_count"`
	UpdatedAt        uint32             `json:"updated_at"`
	MorseLetters     []AdminMorseLetter `json:"morse_letters"`
	WeakestLetters   []AdminMorseLetter `json:"weakest_letters"`
	StrongestLetters []AdminMorseLetter `json:"strongest_letters"`
	GameSkills       []AdminGameSkill   `json:"game_skills"`
}

type AdminPeriodMetrics struct {
	Sessions      int     `json:"sessions"`
	PrevSessions  int     `json:"prev_sessions"`
	Wins          int     `json:"wins"`
	PrevWins      int     `json:"prev_wins"`
	PlaySec       int64   `json:"play_sec"`
	PrevPlaySec   int64   `json:"prev_play_sec"`
	ScoreSum      int64   `json:"score_sum"`
	PuzzlesSolved int     `json:"puzzles_solved"`
	Completions   int     `json:"completions"`
	ActiveDays    int     `json:"active_days"`
	TrendPct      float64 `json:"trend_pct"`
}

type AdminDayBucket struct {
	Date     string `json:"date"`
	Sessions int    `json:"sessions"`
	Wins     int    `json:"wins"`
	PlaySec  int64  `json:"play_sec"`
	Puzzles  int    `json:"puzzles"`
	Score    int64  `json:"score"`
}

type AdminWeekBucket struct {
	WeekStart   string `json:"week_start"`
	Sessions    int    `json:"sessions"`
	Wins        int    `json:"wins"`
	PlaySec     int64  `json:"play_sec"`
	Puzzles     int    `json:"puzzles"`
	Completions int    `json:"completions"`
}

type AdminInsights struct {
	Weekly         AdminPeriodMetrics `json:"weekly"`
	Monthly        AdminPeriodMetrics `json:"monthly"`
	Daily30d       []AdminDayBucket   `json:"daily_30d"`
	Weekly8w       []AdminWeekBucket  `json:"weekly_8w"`
	TotalPuzzles   int                `json:"total_puzzles"`
	SolvedPuzzles  int                `json:"solved_puzzles"`
	MasteredPuz    int                `json:"mastered_puzzles"`
	PuzzlesByGame  map[string]int     `json:"puzzles_by_game"`
	RecentSessions []GameSessionRow   `json:"recent_sessions"`
}

type AdminUserOverview struct {
	UserID      uint32                     `json:"user_id"`
	Username    string                     `json:"username"`
	Profile     *PlayerProfile             `json:"profile"`
	Bayes       AdminDecodedBayes          `json:"bayes"`
	Completions []GameCompletionRow        `json:"completions"`
	GameStats   []GameStatRow              `json:"game_stats"`
	Insights    AdminInsights              `json:"insights"`
	SkillSaves  map[string]json.RawMessage `json:"skill_saves"`
}

func isAdminUser(u *AuthUser) bool {
	if u == nil {
		return false
	}
	if u.IsAdmin {
		return true
	}
	envList := strings.TrimSpace(os.Getenv("ADMIN_USERS"))
	if envList == "" {
		return false
	}
	uname := strings.ToLower(strings.TrimSpace(u.Username))
	for _, entry := range strings.Split(envList, ",") {
		if strings.ToLower(strings.TrimSpace(entry)) == uname && uname != "" {
			return true
		}
	}
	return false
}

func (s *Server) requireAdmin(w http.ResponseWriter, r *http.Request) *AuthUser {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"ok": false, "error": "auth_required"})
		return nil
	}
	if !isAdminUser(u) {
		writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "error": "admin_only"})
		return nil
	}
	return u
}

func decodeBayesForAdmin(w BpnBayesWeights, found bool) AdminDecodedBayes {
	letters := make([]AdminMorseLetter, 26)
	mastered := 0
	for i := 0; i < 26; i++ {
		p := float64(w.MorsePKnow[i]) / 65535.0
		if !found && w.MorsePKnow[i] == 0 {
			p = 0.20
		}
		pct := int(math.Round(p * 100))
		isM := p >= 0.80
		if isM {
			mastered++
		}
		letters[i] = AdminMorseLetter{
			Char:     string(byte('A' + i)),
			PKnow:    math.Round(p*1000) / 1000,
			Pct:      pct,
			Samples:  w.MorseSamples[i],
			Mastered: isM,
		}
	}

	// Sort copies to find weakest (prioritizing practiced letters) and strongest
	sortedWeak := make([]AdminMorseLetter, 26)
	copy(sortedWeak, letters)
	sort.Slice(sortedWeak, func(i, j int) bool {
		if sortedWeak[i].PKnow != sortedWeak[j].PKnow {
			return sortedWeak[i].PKnow < sortedWeak[j].PKnow
		}
		return sortedWeak[i].Samples > sortedWeak[j].Samples
	})

	sortedStrong := make([]AdminMorseLetter, 26)
	copy(sortedStrong, letters)
	sort.Slice(sortedStrong, func(i, j int) bool {
		if sortedStrong[i].PKnow != sortedStrong[j].PKnow {
			return sortedStrong[i].PKnow > sortedStrong[j].PKnow
		}
		return sortedStrong[i].Samples > sortedStrong[j].Samples
	})

	skills := make([]AdminGameSkill, 0, 15)
	for id := uint8(1); id < 16; id++ {
		gname, ok := bpnGameIDToName[id]
		if !ok {
			continue
		}
		p := float64(w.GameSkill[id]) / 65535.0
		skills = append(skills, AdminGameSkill{
			GameID: gname,
			BpnID:  id,
			PSkill: math.Round(p*1000) / 1000,
			Pct:    int(math.Round(p * 100)),
		})
	}

	cp := float64(w.CrossPressureQ16) / 65535.0
	speedMult := math.Round((1.0+cp*0.75)*100) / 100

	return AdminDecodedBayes{
		HasServerWeights: found,
		Version:          w.Version,
		MorseUnlocked:    w.MorseUnlocked,
		MorseMastered:    mastered,
		GlobalTier:       w.GlobalTier,
		CompletedMask:    w.CompletedMask,
		CrossPressure:    math.Round(cp*1000) / 1000,
		SpeedMult:        speedMult,
		UnlockCount:      w.UnlockCount,
		UpdatedAt:        w.UpdatedAt,
		MorseLetters:     letters,
		WeakestLetters:   sortedWeak[:5],
		StrongestLetters: sortedStrong[:5],
		GameSkills:       skills,
	}
}

func computeTrendPct(cur, prev int) float64 {
	if prev <= 0 {
		if cur > 0 {
			return 100
		}
		return 0
	}
	return math.Round((float64(cur-prev)/float64(prev))*1000) / 10
}

func (s *Store) ListAdminUsers() ([]AdminUserSummary, error) {
	now := time.Now().Unix()
	cut7 := now - 7*86400
	cut30 := now - 30*86400

	byUser := map[uint32]*AdminUserSummary{}
	ensure := func(uid uint32) *AdminUserSummary {
		if uid == 0 {
			return nil
		}
		if u, ok := byUser[uid]; ok {
			return u
		}
		u := &AdminUserSummary{
			UserID:    uid,
			Username:  "user_" + strconv.FormatUint(uint64(uid), 10),
			CrossMult: 1.0,
		}
		byUser[uid] = u
		return u
	}

	// 1. Profiles
	if rows, err := s.db.Query(
		`SELECT user_id, username, bytes_bank, bytes_earned, robot_calm, total_sessions, total_play_sec, last_game_id, updated_at
		 FROM player_profiles ORDER BY updated_at DESC LIMIT 500`,
	); err == nil {
		for rows.Next() {
			var uid, totSess uint32
			var uname, lastGame string
			var bBank, bEarn, calm, upd int64
			var playSec uint64
			if err := rows.Scan(&uid, &uname, &bBank, &bEarn, &calm, &totSess, &playSec, &lastGame, &upd); err == nil {
				u := ensure(uid)
				if u != nil {
					if uname != "" {
						u.Username = uname
					}
					u.BytesBank = bBank
					u.BytesEarned = bEarn
					u.RobotCalm = calm
					u.TotalSessions = totSess
					u.TotalPlaySec = playSec
					u.LastGameID = lastGame
					if upd > u.LastActiveAt {
						u.LastActiveAt = upd
					}
				}
			}
		}
		rows.Close()
	}

	// 2. Bayesian weights
	if rows, err := s.db.Query(`SELECT user_id, payload_bin, global_tier, updated_at FROM bayes_weights LIMIT 500`); err == nil {
		for rows.Next() {
			var uid, tier uint32
			var raw []byte
			var upd int64
			if err := rows.Scan(&uid, &raw, &tier, &upd); err == nil {
				u := ensure(uid)
				if u != nil {
					u.GlobalTier = tier
					if upd > u.LastActiveAt {
						u.LastActiveAt = upd
					}
					if bw, err := BpnDecodeBayesWeights(raw); err == nil {
						dec := decodeBayesForAdmin(bw, true)
						u.MorseMastered = dec.MorseMastered
						u.CrossMult = dec.SpeedMult
					}
				}
			}
		}
		rows.Close()
	}

	// 3. Completion counts
	if rows, err := s.db.Query(`SELECT user_id, COUNT(*), MAX(completed_at) FROM game_completions GROUP BY user_id`); err == nil {
		for rows.Next() {
			var uid uint32
			var cnt int
			var maxAt int64
			if err := rows.Scan(&uid, &cnt, &maxAt); err == nil {
				u := ensure(uid)
				if u != nil {
					u.CompletedCount = cnt
					if maxAt > u.LastActiveAt {
						u.LastActiveAt = maxAt
					}
				}
			}
		}
		rows.Close()
	}

	// 4. 7d / 30d session counts + usernames fallback from game_sessions
	if rows, err := s.db.Query(
		`SELECT user_id, MAX(username),
		        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END),
		        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END),
		        MAX(created_at)
		 FROM game_sessions GROUP BY user_id`,
		cut7, cut30,
	); err == nil {
		for rows.Next() {
			var uid uint32
			var uname string
			var s7, s30 int
			var maxAt int64
			if err := rows.Scan(&uid, &uname, &s7, &s30, &maxAt); err == nil {
				u := ensure(uid)
				if u != nil {
					if uname != "" && strings.HasPrefix(u.Username, "user_") {
						u.Username = uname
					}
					u.Sessions7d = s7
					u.Sessions30d = s30
					if maxAt > u.LastActiveAt {
						u.LastActiveAt = maxAt
					}
				}
			}
		}
		rows.Close()
	}

	// 5. Also include users & fallback usernames from scores, leaderboard, wifi_minutes, wifi_purchases
	applyNamed := func(query string) {
		if rows, err := s.db.Query(query); err == nil {
			for rows.Next() {
				var uid uint32
				var uname sqlNullOrStr
				var ts int64
				if err := rows.Scan(&uid, &uname, &ts); err == nil {
					u := ensure(uid)
					if u != nil {
						name := strings.TrimSpace(uname.String)
						if name != "" && strings.HasPrefix(u.Username, "user_") {
							u.Username = name
						}
						if ts > u.LastActiveAt {
							u.LastActiveAt = ts
						}
					}
				}
			}
			rows.Close()
		}
	}
	applyNamed(`SELECT user_id, MAX(NULLIF(username, '')), MAX(created_at) FROM scores GROUP BY user_id`)
	applyNamed(`SELECT user_id, MAX(NULLIF(player_name, '')), MAX(created_at) FROM leaderboard WHERE user_id > 0 GROUP BY user_id`)
	applyNamed(`SELECT user_id, NULLIF(username, ''), updated_at FROM wifi_minutes`)
	applyNamed(`SELECT user_id, MAX(NULLIF(username, '')), MAX(created_at) FROM wifi_purchases GROUP BY user_id`)

	// 6. Include any remaining users who only have rows in user_saves, times_bayes, user_economy, game_stats, puzzle_progress, active_play_sessions, or code_snapshots
	applyIDOnly := func(query string) {
		if rows, err := s.db.Query(query); err == nil {
			for rows.Next() {
				var uid uint32
				var upd int64
				if err := rows.Scan(&uid, &upd); err == nil {
					u := ensure(uid)
					if u != nil && upd > u.LastActiveAt {
						u.LastActiveAt = upd
					}
				}
			}
			rows.Close()
		}
	}
	applyIDOnly(`SELECT user_id, MAX(updated_at) FROM user_saves GROUP BY user_id LIMIT 500`)
	applyIDOnly(`SELECT user_id, updated_at FROM times_bayes LIMIT 500`)
	applyIDOnly(`SELECT user_id, updated_at FROM user_economy LIMIT 500`)
	applyIDOnly(`SELECT user_id, MAX(last_played_at) FROM game_stats GROUP BY user_id LIMIT 500`)
	applyIDOnly(`SELECT user_id, MAX(updated_at) FROM puzzle_progress GROUP BY user_id LIMIT 500`)
	applyIDOnly(`SELECT user_id, last_seen_at FROM active_play_sessions LIMIT 500`)
	applyIDOnly(`SELECT user_id, MAX(created_at) FROM code_snapshots GROUP BY user_id LIMIT 500`)

	out := make([]AdminUserSummary, 0, len(byUser))
	for _, u := range byUser {
		out = append(out, *u)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].LastActiveAt != out[j].LastActiveAt {
			return out[i].LastActiveAt > out[j].LastActiveAt
		}
		return out[i].UserID < out[j].UserID
	})
	return out, nil
}

func (s *Store) BuildAdminUserOverview(userID uint32) (*AdminUserOverview, error) {
	nowTime := time.Now().UTC()
	now := nowTime.Unix()
	cut7 := now - 7*86400
	cut14 := now - 14*86400
	cut30 := now - 30*86400
	cut60 := now - 60*86400

	ov := &AdminUserOverview{
		UserID:      userID,
		Username:    "user_" + strconv.FormatUint(uint64(userID), 10),
		Completions: make([]GameCompletionRow, 0),
		GameStats:   make([]GameStatRow, 0),
		SkillSaves:  make(map[string]json.RawMessage),
	}

	// Profile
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
	if err == nil {
		ov.Profile = &p
		if strings.TrimSpace(p.Username) != "" {
			ov.Username = strings.TrimSpace(p.Username)
		}
	}
	if strings.HasPrefix(ov.Username, "user_") {
		var fb sqlNullOrStr
		_ = s.db.QueryRow(
			`SELECT COALESCE(
				(SELECT gs.username FROM game_sessions gs WHERE gs.user_id = ? AND gs.username <> '' ORDER BY gs.id DESC LIMIT 1),
				(SELECT sc.username FROM scores sc WHERE sc.user_id = ? AND sc.username <> '' ORDER BY sc.id DESC LIMIT 1),
				(SELECT lb.player_name FROM leaderboard lb WHERE lb.user_id = ? AND lb.player_name <> '' ORDER BY lb.id DESC LIMIT 1),
				(SELECT wm.username FROM wifi_minutes wm WHERE wm.user_id = ? AND wm.username <> '' LIMIT 1),
				(SELECT wp.username FROM wifi_purchases wp WHERE wp.user_id = ? AND wp.username <> '' ORDER BY wp.id DESC LIMIT 1)
			)`,
			userID, userID, userID, userID, userID,
		).Scan(&fb)
		if name := strings.TrimSpace(fb.String); name != "" {
			ov.Username = name
		}
	}

	// Decoded Bayesian weights
	bw, found, _ := s.GetBayesWeights(userID)
	ov.Bayes = decodeBayesForAdmin(bw, found)

	// Completions
	if comps, err := s.ListGameCompletions(userID); err == nil {
		ov.Completions = comps
	}

	// Per-game stats
	if stats, err := s.ListGameStats(userID, ""); err == nil {
		ov.GameStats = stats
	}

	// Skill-relevant save blobs from user_saves
	skillKeys := map[string]bool{
		"burnout.v1":               true,
		"burnout_refresh_v2":       true,
		"burnout_memtree_v3":       true,
		"burnout_chapters_done_v1": true,
		"burnout.lib.v1":           true,
		"burnout_skill_unlocks_v1": true,
		"burnout_completions_v1":   true,
		"burnout_bayes_v1":         true,
	}
	if rows, err := s.db.Query(`SELECT save_key, payload_gz FROM user_saves WHERE user_id = ?`, userID); err == nil {
		for rows.Next() {
			var k string
			var gz []byte
			if err := rows.Scan(&k, &gz); err == nil && skillKeys[k] {
				if raw, err := gunzipBytes(gz, 512<<10); err == nil && json.Valid(raw) {
					ov.SkillSaves[k] = json.RawMessage(raw)
				}
			}
		}
		rows.Close()
	}

	// --- Build Weekly & Monthly Progress Insights (Daily 30d + Weekly 8w) ---
	todayStart := time.Date(nowTime.Year(), nowTime.Month(), nowTime.Day(), 0, 0, 0, 0, time.UTC)
	dailyMap := make(map[string]*AdminDayBucket, 30)
	dailyList := make([]AdminDayBucket, 30)
	for i := 0; i < 30; i++ {
		d := todayStart.AddDate(0, 0, -(29 - i)).Format("2006-01-02")
		dailyList[i] = AdminDayBucket{Date: d}
		dailyMap[d] = &dailyList[i]
	}

	// Align 8 weekly buckets ending today
	weeklyList := make([]AdminWeekBucket, 8)
	weekStarts := make([]int64, 8)
	for i := 0; i < 8; i++ {
		ws := todayStart.AddDate(0, 0, -(7-i)*7)
		weekStarts[i] = ws.Unix()
		weeklyList[i] = AdminWeekBucket{WeekStart: ws.Format("2006-01-02")}
	}
	weekIdxFor := func(ts int64) int {
		for i := 7; i >= 0; i-- {
			if ts >= weekStarts[i] {
				return i
			}
		}
		return -1
	}

	var wk, mo AdminPeriodMetrics
	activeDays7 := map[string]bool{}
	activeDays30 := map[string]bool{}
	recent := make([]GameSessionRow, 0, 25)

	// Query last 60 days of game_sessions for accurate week-over-week & month-over-month deltas
	if rows, err := s.db.Query(
		`SELECT id, user_id, username, game_id, mode, score, level, best_combo, duration_ms, completed, meta_json, created_at
		 FROM game_sessions
		 WHERE user_id = ? AND created_at >= ?
		 ORDER BY created_at DESC LIMIT 2000`,
		userID, cut60,
	); err == nil {
		for rows.Next() {
			var r GameSessionRow
			var meta sqlNullOrStr
			var compInt int
			if err := rows.Scan(&r.ID, &r.UserID, &r.Username, &r.GameID, &r.Mode, &r.Score, &r.Level, &r.BestCombo, &r.DurationMs, &compInt, &meta, &r.CreatedAt); err != nil {
				continue
			}
			r.Completed = compInt != 0
			if meta.Valid && len(meta.String) > 0 {
				r.Meta = json.RawMessage(meta.String)
			}
			if r.Username != "" && strings.HasPrefix(ov.Username, "user_") {
				ov.Username = r.Username
			}
			if len(recent) < 25 {
				recent = append(recent, r)
			}

			durSec := int64(r.DurationMs / 1000)
			if durSec <= 0 {
				durSec = 20
			}
			dayStr := time.Unix(r.CreatedAt, 0).UTC().Format("2006-01-02")

			if r.CreatedAt >= cut7 {
				wk.Sessions++
				if r.Completed {
					wk.Wins++
				}
				wk.PlaySec += durSec
				wk.ScoreSum += r.Score
				activeDays7[dayStr] = true
			} else if r.CreatedAt >= cut14 {
				wk.PrevSessions++
				if r.Completed {
					wk.PrevWins++
				}
				wk.PrevPlaySec += durSec
			}

			if r.CreatedAt >= cut30 {
				mo.Sessions++
				if r.Completed {
					mo.Wins++
				}
				mo.PlaySec += durSec
				mo.ScoreSum += r.Score
				activeDays30[dayStr] = true
				if db, ok := dailyMap[dayStr]; ok {
					db.Sessions++
					if r.Completed {
						db.Wins++
					}
					db.PlaySec += durSec
					db.Score += r.Score
				}
			} else if r.CreatedAt >= cut60 {
				mo.PrevSessions++
				if r.Completed {
					mo.PrevWins++
				}
				mo.PrevPlaySec += durSec
			}

			if wi := weekIdxFor(r.CreatedAt); wi >= 0 {
				weeklyList[wi].Sessions++
				if r.Completed {
					weeklyList[wi].Wins++
				}
				weeklyList[wi].PlaySec += durSec
			}
		}
		rows.Close()
	}

	// Puzzle progress counts + weekly/monthly puzzle solves
	puzByGame := map[string]int{}
	totalPuz, solvedPuz, masteredPuz := 0, 0, 0
	if rows, err := s.db.Query(`SELECT game_id, status, updated_at FROM puzzle_progress WHERE user_id = ?`, userID); err == nil {
		for rows.Next() {
			var gid, status string
			var upd int64
			if err := rows.Scan(&gid, &status, &upd); err != nil {
				continue
			}
			totalPuz++
			if status == "solved" || status == "mastered" {
				solvedPuz++
				puzByGame[gid]++
				if status == "mastered" {
					masteredPuz++
				}
				dayStr := time.Unix(upd, 0).UTC().Format("2006-01-02")
				if upd >= cut7 {
					wk.PuzzlesSolved++
					activeDays7[dayStr] = true
				}
				if upd >= cut30 {
					mo.PuzzlesSolved++
					activeDays30[dayStr] = true
					if db, ok := dailyMap[dayStr]; ok {
						db.Puzzles++
					}
				}
				if wi := weekIdxFor(upd); wi >= 0 {
					weeklyList[wi].Puzzles++
				}
			}
		}
		rows.Close()
	}

	// Completions in 7d / 30d / 8w
	for _, c := range ov.Completions {
		if c.CompletedAt >= cut7 {
			wk.Completions++
		}
		if c.CompletedAt >= cut30 {
			mo.Completions++
		}
		if wi := weekIdxFor(c.CompletedAt); wi >= 0 {
			weeklyList[wi].Completions++
		}
	}

	wk.ActiveDays = len(activeDays7)
	mo.ActiveDays = len(activeDays30)
	wk.TrendPct = computeTrendPct(wk.Sessions, wk.PrevSessions)
	mo.TrendPct = computeTrendPct(mo.Sessions, mo.PrevSessions)

	ov.Insights = AdminInsights{
		Weekly:         wk,
		Monthly:        mo,
		Daily30d:       dailyList,
		Weekly8w:       weeklyList,
		TotalPuzzles:   totalPuz,
		SolvedPuzzles:  solvedPuz,
		MasteredPuz:    masteredPuz,
		PuzzlesByGame:  puzByGame,
		RecentSessions: recent,
	}

	return ov, nil
}

// sqlNullOrStr avoids importing database/sql solely for NullString alias reuse.
type sqlNullOrStr struct {
	String string
	Valid  bool
}

func (n *sqlNullOrStr) Scan(value any) error {
	if value == nil {
		n.String, n.Valid = "", false
		return nil
	}
	switch v := value.(type) {
	case []byte:
		n.String, n.Valid = string(v), true
	case string:
		n.String, n.Valid = v, true
	default:
		n.String, n.Valid = "", false
	}
	return nil
}

// TouchUsername persists a verified ch-authd (user_id, username) mapping in player_profiles
// so Admin Insights always displays real usernames even before the user logs a full session.
func (s *Store) TouchUsername(userID uint32, username string) {
	name := strings.TrimSpace(username)
	if s == nil || s.db == nil || userID == 0 || name == "" {
		return
	}
	_, _ = s.db.Exec(
		`INSERT INTO player_profiles (user_id, username, updated_at)
		 VALUES (?, ?, ?)
		 ON DUPLICATE KEY UPDATE username = IF(VALUES(username) <> '', VALUES(username), username)`,
		userID, name, time.Now().Unix(),
	)
}

// --- HTTP Handlers ---

// GET /api/admin/users
func (s *Server) handleAdminListUsers(w http.ResponseWriter, r *http.Request) {
	admin := s.requireAdmin(w, r)
	if admin == nil {
		return
	}
	users, err := s.store.ListAdminUsers()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"admin": admin.Username,
		"users": users,
	})
}

// GET /api/admin/users/{id}/overview
func (s *Server) handleAdminUserOverview(w http.ResponseWriter, r *http.Request) {
	if s.requireAdmin(w, r) == nil {
		return
	}
	idStr := r.PathValue("id")
	uid64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil || uid64 == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "invalid_user_id"})
		return
	}
	ov, err := s.store.BuildAdminUserOverview(uint32(uid64))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"overview": ov,
	})
}
