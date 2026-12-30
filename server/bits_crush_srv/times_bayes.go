// BURNOUT: TIMES BLITZ — Server-Authoritative Bayesian Times-Table Mastery Engine.
// Tracks Beta(alpha, beta), BKT P(know), response latency EMA, commutative & row/col
// hierarchical propagation, forgetting decay, and 7-stage progression in MySQL.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"time"
)

const (
	timesMaxFactor    = 20
	timesNumStages    = 7
	timesPriorAlpha   = 1.2
	timesPriorBeta    = 1.8
	timesBktPrior     = 0.35
	timesBktSlip      = 0.06
	timesBktGuess     = 0.04
	timesBktTransit   = 0.14
	timesDecayHalfSec = 14 * 86400.0 // 14-day gentle forgetting drift
)

// TimesFactWeight stores the Bayesian posterior & latency stats for a single fact "a*b".
type TimesFactWeight struct {
	A        int     `json:"a"`
	B        int     `json:"b"`
	Alpha    float64 `json:"alpha"`
	Beta     float64 `json:"beta"`
	PKnow    float64 `json:"p_know"`
	RtEmaMs  float64 `json:"rt_ema_ms"`
	FastMs   int     `json:"fast_ms"`
	Attempts int     `json:"attempts"`
	Correct  int     `json:"correct"`
	Streak   int     `json:"streak"`
	LastTs   int64   `json:"last_ts"`
}

// TimesUserState is the full server-persisted Bayesian state for one player.
type TimesUserState struct {
	Version       int                         `json:"version"`
	UnlockedStage int                         `json:"unlocked_stage"`
	BestScore     int                         `json:"best_score"`
	BestCombo     int                         `json:"best_combo"`
	TotalAttempts int                         `json:"total_attempts"`
	TotalCorrect  int                         `json:"total_correct"`
	Facts         map[string]*TimesFactWeight `json:"facts"`
	UpdatedAt     int64                       `json:"updated_at"`
}

type TimesStageSummary struct {
	Stage      int     `json:"stage"`
	Name       string  `json:"name"`
	Label      string  `json:"label"`
	FactCount  int     `json:"fact_count"`
	SeenCount  int     `json:"seen_count"`
	Mastered   int     `json:"mastered"`
	MasteryPct int     `json:"mastery_pct"`
	Unlocked   bool    `json:"unlocked"`
	Cleared    bool    `json:"cleared"`
	MeanRtMs   int     `json:"mean_rt_ms"`
}

type TimesWeakSpot struct {
	Key        string  `json:"key"`
	A          int     `json:"a"`
	B          int     `json:"b"`
	Answer     int     `json:"answer"`
	MasteryPct int     `json:"mastery_pct"`
	RtEmaMs    int     `json:"rt_ema_ms"`
	Attempts   int     `json:"attempts"`
	Weakness   float64 `json:"weakness"`
}

type timesStageSpec struct {
	Stage int
	Name  string
	Label string
	Pairs [][2]int
}

var timesStages = buildTimesStages()

func buildTimesStages() []timesStageSpec {
	makeGrid := func(aMin, aMax, bMin, bMax int) [][2]int {
		var out [][2]int
		for a := aMin; a <= aMax; a++ {
			for b := bMin; b <= bMax; b++ {
				out = append(out, [2]int{a, b})
			}
		}
		return out
	}

	// Stage 6 (Extended Core): 13..16 x 2..12 + squares 13^2..16^2
	extCore := makeGrid(13, 16, 2, 12)
	for sq := 13; sq <= 16; sq++ {
		extCore = append(extCore, [2]int{sq, sq})
	}

	// Stage 7 (Extended Overclock): 13..20 x 2..20
	extMax := makeGrid(13, 20, 2, 20)

	return []timesStageSpec{
		{Stage: 1, Name: "1–2×", Label: "Stage 1 · 1–2× Warmup", Pairs: makeGrid(1, 2, 1, 12)},
		{Stage: 2, Name: "1–5×", Label: "Stage 2 · 1–5× Core", Pairs: makeGrid(1, 5, 1, 12)},
		{Stage: 3, Name: "5–8×", Label: "Stage 3 · 5–8× Gauntlet", Pairs: makeGrid(5, 8, 1, 12)},
		{Stage: 4, Name: "9–12×", Label: "Stage 4 · 9–12× High", Pairs: makeGrid(9, 12, 1, 12)},
		{Stage: 5, Name: "1–12×", Label: "Stage 5 · 1–12× Full Grid", Pairs: makeGrid(1, 12, 1, 12)},
		{Stage: 6, Name: "13–16×", Label: "Stage 6 · Extended 13–16×", Pairs: extCore},
		{Stage: 7, Name: "13–20×", Label: "Stage 7 · Overclock 13–20×", Pairs: extMax},
	}
}

func timesFactKey(a, b int) string {
	return fmt.Sprintf("%dx%d", a, b)
}

func defaultTimesUserState() *TimesUserState {
	return &TimesUserState{
		Version:       1,
		UnlockedStage: 1,
		Facts:         make(map[string]*TimesFactWeight),
		UpdatedAt:     time.Now().Unix(),
	}
}

// timesFactPrior returns an empirical difficulty-weighted Beta+BKT prior (alpha, beta, pKnow)
// based on classic multiplication error-rate / latency research (easy facts start high so
// Thompson Sampling immediately focuses practice on genuinely hard facts like 7x8, 6x8, 8x9).
func timesFactPrior(a, b int) (alpha, beta, pKnow float64) {
	lo, hi := a, b
	if lo > hi {
		lo, hi = hi, lo
	}
	// Trivial: x1, x10
	if lo == 1 || lo == 10 || hi == 10 {
		return 6.5, 0.7, 0.90
	}
	// Very easy: x2 (up to 12), 11x(1..9)
	if (lo == 2 && hi <= 12) || (hi == 11 && lo <= 9) || (lo == 11 && hi <= 9) {
		return 5.2, 0.9, 0.85
	}
	// Easy: x5 (up to 12), small squares 3x3..5x5
	if (lo == 5 && hi <= 12) || (hi == 5 && lo <= 12) || (a == b && lo <= 5) {
		return 4.2, 1.1, 0.79
	}
	// Easy small products (both <= 5)
	if hi <= 5 {
		return 3.6, 1.2, 0.75
	}
	// Infamously hard core facts (6..9 x 6..9, 12 x 6..12)
	if (lo >= 6 && lo <= 9 && hi >= 6 && hi <= 9) || (hi == 12 && lo >= 6) {
		return 0.9, 2.3, 0.28
	}
	// Extended 13..20
	if hi >= 13 {
		return 0.9, 2.2, 0.29
	}
	// Medium (3s, 4s, 9x3..4, 11x11..12, 12x3..5)
	return 1.6, 1.6, 0.50
}

func ensureFact(st *TimesUserState, a, b int) *TimesFactWeight {
	k := timesFactKey(a, b)
	f, ok := st.Facts[k]
	if !ok || f == nil {
		pa, pb, pk := timesFactPrior(a, b)
		f = &TimesFactWeight{
			A:      a,
			B:      b,
			Alpha:  pa,
			Beta:   pb,
			PKnow:  pk,
			LastTs: 0,
		}
		st.Facts[k] = f
	}
	return f
}

// effectiveMastery blends Beta posterior mean, BKT P(know), latency penalty, and time decay.
func effectiveMastery(f *TimesFactWeight, now int64) float64 {
	if f == nil || f.Attempts == 0 {
		if f != nil {
			return f.Alpha / (f.Alpha + f.Beta)
		}
		return 0.50
	}
	betaMean := f.Alpha / (f.Alpha + f.Beta)
	raw := 0.55*betaMean + 0.45*f.PKnow

	// Latency penalty: slow recall (>3.2s for 1-12, >4.5s for extended) caps mastery.
	slowCapMs := 3200.0
	if f.A > 12 || f.B > 12 {
		slowCapMs = 4600.0
	}
	if f.RtEmaMs > slowCapMs {
		excess := math.Min(1.0, (f.RtEmaMs-slowCapMs)/4500.0)
		raw *= (1.0 - 0.35*excess)
	}

	// Gentle spaced-repetition forgetting drift toward 0.45 over weeks of inactivity.
	if f.LastTs > 0 && now > f.LastTs {
		age := float64(now - f.LastTs)
		retention := math.Exp(-math.Ln2 * age / timesDecayHalfSec)
		raw = 0.45 + (raw-0.45)*retention
	}

	if raw < 0.02 {
		raw = 0.02
	}
	if raw > 0.99 {
		raw = 0.99
	}
	return raw
}

// applyTimesAttempt runs latency-weighted Beta + BKT + commutative & hierarchical updates.
func applyTimesAttempt(st *TimesUserState, a, b int, correct bool, rtMs int, emp bool, now int64) {
	if a < 1 || a > timesMaxFactor || b < 1 || b > timesMaxFactor {
		return
	}
	// EMP vaporizes packets without inflating mastery.
	if emp {
		return
	}
	if rtMs < 120 {
		rtMs = 120
	}
	if rtMs > 15000 {
		rtMs = 15000
	}

	f := ensureFact(st, a, b)
	f.Attempts++
	st.TotalAttempts++

	snapMs := 1600
	normalMs := 3400
	if a > 12 || b > 12 {
		snapMs = 2600
		normalMs = 4800
	}

	var dAlpha, dBeta float64
	if correct {
		f.Correct++
		f.Streak++
		st.TotalCorrect++
		if f.FastMs == 0 || rtMs < f.FastMs {
			f.FastMs = rtMs
		}
		if f.RtEmaMs == 0 {
			f.RtEmaMs = float64(rtMs)
		} else {
			f.RtEmaMs = 0.70*f.RtEmaMs + 0.30*float64(rtMs)
		}

		// Latency-weighted evidence strength
		if rtMs <= snapMs {
			dAlpha = 1.35
		} else if rtMs <= normalMs {
			dAlpha = 1.00
		} else {
			// Slow/finger-counted: partial credit + mild uncertainty bump so it stays drilled
			dAlpha = 0.35
			dBeta = 0.35
		}

		// BKT correct update: P(L|C) = P(L)*(1-slip) / (P(L)*(1-slip) + (1-P(L))*guess)
		pL := f.PKnow
		num := pL * (1.0 - timesBktSlip)
		den := num + (1.0-pL)*timesBktGuess
		post := pL
		if den > 0 {
			post = num / den
		}
		transit := timesBktTransit
		if rtMs > normalMs {
			transit *= 0.45
		}
		f.PKnow = post + (1.0-post)*transit
	} else {
		f.Streak = 0
		if f.RtEmaMs == 0 {
			f.RtEmaMs = float64(rtMs)
		} else {
			f.RtEmaMs = 0.75*f.RtEmaMs + 0.25*float64(rtMs)
		}
		dBeta = 1.55

		// BKT miss update: P(L|M) = P(L)*slip / (P(L)*slip + (1-P(L))*(1-guess))
		pL := f.PKnow
		num := pL * timesBktSlip
		den := num + (1.0-pL)*(1.0-timesBktGuess)
		post := pL
		if den > 0 {
			post = num / den
		}
		f.PKnow = post + (1.0-post)*(timesBktTransit*0.25)
	}

	// Keep Beta parameters bounded so recent performance stays responsive (sliding window ~24)
	f.Alpha += dAlpha
	f.Beta += dBeta
	if sum := f.Alpha + f.Beta; sum > 24.0 {
		scale := 24.0 / sum
		f.Alpha *= scale
		f.Beta *= scale
	}
	if f.PKnow < 0.03 {
		f.PKnow = 0.03
	}
	if f.PKnow > 0.99 {
		f.PKnow = 0.99
	}
	f.LastTs = now

	// Commutative twin propagation (a*b <-> b*a at 35% strength)
	if a != b {
		twin := ensureFact(st, b, a)
		twin.Alpha += dAlpha * 0.35
		twin.Beta += dBeta * 0.35
		if sum := twin.Alpha + twin.Beta; sum > 24.0 {
			scale := 24.0 / sum
			twin.Alpha *= scale
			twin.Beta *= scale
		}
		if correct {
			twin.PKnow = math.Min(0.98, twin.PKnow+0.35*(f.PKnow-twin.PKnow)*0.4)
		} else {
			twin.PKnow = math.Max(0.05, twin.PKnow-0.06)
		}
	}

	// Soft hierarchical propagation across the same row (table a) at 8% strength
	// so weak tables surface quickly after just a handful of attempts.
	if !correct || rtMs > normalMs {
		maxB := 12
		if a > 12 {
			maxB = 20
		}
		for ob := 1; ob <= maxB; ob++ {
			if ob == b {
				continue
			}
			sib, exists := st.Facts[timesFactKey(a, ob)]
			if !exists || sib == nil {
				continue
			}
			sib.Beta += dBeta * 0.08
			if sum := sib.Alpha + sib.Beta; sum > 24.0 {
				scale := 24.0 / sum
				sib.Alpha *= scale
				sib.Beta *= scale
			}
		}
	}

	st.UpdatedAt = now
}

func summarizeTimesStages(st *TimesUserState, now int64) []TimesStageSummary {
	out := make([]TimesStageSummary, 0, len(timesStages))
	highestUnlocked := st.UnlockedStage
	if highestUnlocked < 1 {
		highestUnlocked = 1
	}

	for _, sp := range timesStages {
		seen := 0
		mastered := 0
		sumMastery := 0.0
		rtSum := 0.0
		rtCount := 0
		for _, pair := range sp.Pairs {
			f := st.Facts[timesFactKey(pair[0], pair[1])]
			var m float64
			if f != nil {
				m = effectiveMastery(f, now)
			} else {
				pa, pb, _ := timesFactPrior(pair[0], pair[1])
				m = pa / (pa + pb)
			}
			sumMastery += m
			if f != nil && f.Attempts > 0 {
				seen++
				if m >= 0.78 {
					mastered++
				}
				if f.RtEmaMs > 0 {
					rtSum += f.RtEmaMs
					rtCount++
				}
			}
		}
		pct := 0
		if len(sp.Pairs) > 0 {
			pct = int(math.Round((sumMastery / float64(len(sp.Pairs))) * 100.0))
		}
		meanRt := 0
		if rtCount > 0 {
			meanRt = int(math.Round(rtSum / float64(rtCount)))
		}
		// Stage clears when mastery >= 76% AND at least 60% of facts in stage have been seen
		cleared := pct >= 76 && seen*100 >= len(sp.Pairs)*60
		if cleared && sp.Stage+1 > highestUnlocked && sp.Stage+1 <= timesNumStages {
			highestUnlocked = sp.Stage + 1
		}
		out = append(out, TimesStageSummary{
			Stage:      sp.Stage,
			Name:       sp.Name,
			Label:      sp.Label,
			FactCount:  len(sp.Pairs),
			SeenCount:  seen,
			Mastered:   mastered,
			MasteryPct: pct,
			Unlocked:   sp.Stage <= highestUnlocked,
			Cleared:    cleared,
			MeanRtMs:   meanRt,
		})
	}
	st.UnlockedStage = highestUnlocked
	return out
}

func computeWeakSpots(st *TimesUserState, stage int, limit int, now int64) []TimesWeakSpot {
	if stage < 1 || stage > len(timesStages) {
		stage = 5
	}
	sp := timesStages[stage-1]
	list := make([]TimesWeakSpot, 0, len(sp.Pairs))
	for _, pair := range sp.Pairs {
		k := timesFactKey(pair[0], pair[1])
		f := st.Facts[k]
		var m float64
		if f != nil {
			m = effectiveMastery(f, now)
		} else {
			pa, pb, _ := timesFactPrior(pair[0], pair[1])
			m = pa / (pa + pb)
		}
		attempts := 0
		rt := 0
		if f != nil {
			attempts = f.Attempts
			rt = int(math.Round(f.RtEmaMs))
		}
		// Weakness prioritizes seen shaky/slow facts first, then unseen facts
		weak := 1.0 - m
		if attempts > 0 && m < 0.75 {
			weak += 0.25
		}
		if rt > 3400 {
			weak += 0.15
		}
		list = append(list, TimesWeakSpot{
			Key:        k,
			A:          pair[0],
			B:          pair[1],
			Answer:     pair[0] * pair[1],
			MasteryPct: int(math.Round(m * 100.0)),
			RtEmaMs:    rt,
			Attempts:   attempts,
			Weakness:   math.Round(weak*1000) / 1000,
		})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].Weakness != list[j].Weakness {
			return list[i].Weakness > list[j].Weakness
		}
		return list[i].MasteryPct < list[j].MasteryPct
	})
	if limit > 0 && len(list) > limit {
		list = list[:limit]
	}
	return list
}

// --- MySQL Persistence ---

func (s *Store) GetTimesBayes(userID uint32) (*TimesUserState, error) {
	var raw string
	err := s.db.QueryRow(`SELECT payload_json FROM times_bayes WHERE user_id = ?`, userID).Scan(&raw)
	if err == sql.ErrNoRows {
		return defaultTimesUserState(), nil
	}
	if err != nil {
		return defaultTimesUserState(), err
	}
	st := defaultTimesUserState()
	if err := json.Unmarshal([]byte(raw), st); err != nil {
		return defaultTimesUserState(), nil
	}
	if st.Facts == nil {
		st.Facts = make(map[string]*TimesFactWeight)
	}
	if st.UnlockedStage < 1 {
		st.UnlockedStage = 1
	}
	return st, nil
}

func (s *Store) SaveTimesBayes(userID uint32, st *TimesUserState) error {
	raw, err := json.Marshal(st)
	if err != nil {
		return err
	}
	now := time.Now().Unix()
	st.UpdatedAt = now
	_, err = s.db.Exec(
		`INSERT INTO times_bayes (user_id, payload_json, unlocked_stage, total_attempts, best_score, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
		   payload_json = VALUES(payload_json),
		   unlocked_stage = VALUES(unlocked_stage),
		   total_attempts = VALUES(total_attempts),
		   best_score = GREATEST(best_score, VALUES(best_score)),
		   updated_at = VALUES(updated_at)`,
		userID, string(raw), st.UnlockedStage, st.TotalAttempts, st.BestScore, now,
	)
	return err
}

// --- HTTP Handlers ---

// GET /api/times/state?stage=5
func (s *Server) handleGetTimesState(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	stage, _ := strconv.Atoi(r.URL.Query().Get("stage"))
	if stage < 1 || stage > timesNumStages {
		stage = 5
	}
	now := time.Now().Unix()
	if u == nil {
		st := defaultTimesUserState()
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":            true,
			"authenticated": false,
			"state":         st,
			"stages":        summarizeTimesStages(st, now),
			"weak_spots":    computeWeakSpots(st, stage, 12, now),
			"server_time":   now,
		})
		return
	}
	st, err := s.store.GetTimesBayes(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	stages := summarizeTimesStages(st, now)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            true,
		"authenticated": true,
		"username":      u.Username,
		"state":         st,
		"stages":        stages,
		"weak_spots":    computeWeakSpots(st, stage, 12, now),
		"server_time":   now,
	})
}

type timesAttemptItem struct {
	A       int  `json:"a"`
	B       int  `json:"b"`
	Correct bool `json:"correct"`
	RtMs    int  `json:"rt_ms"`
	Emp     bool `json:"emp"`
}

type timesAttemptReq struct {
	Stage      int                `json:"stage"`
	Score      int                `json:"score"`
	BestCombo  int                `json:"best_combo"`
	BossClear  bool               `json:"boss_clear"`
	Attempts   []timesAttemptItem `json:"attempts"`
}

// POST /api/times/attempt
func (s *Server) handlePostTimesAttempt(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "authenticated": false, "saved": false})
		return
	}
	if !s.allowBucket("times", clientIP(r), 240) {
		writeJSON(w, http.StatusTooManyRequests, map[string]any{"ok": false, "error": "rate_limited"})
		return
	}
	var req timesAttemptReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "bad_json"})
		return
	}
	if len(req.Attempts) > 64 {
		req.Attempts = req.Attempts[:64]
	}
	st, err := s.store.GetTimesBayes(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	now := time.Now().Unix()
	prevUnlocked := st.UnlockedStage

	for _, it := range req.Attempts {
		applyTimesAttempt(st, it.A, it.B, it.Correct, it.RtMs, it.Emp, now)
	}
	if req.Score > st.BestScore {
		st.BestScore = req.Score
	}
	if req.BestCombo > st.BestCombo {
		st.BestCombo = req.BestCombo
	}
	// Boss clear in current stage unlocks the next stage immediately
	if req.BossClear && req.Stage >= 1 && req.Stage < timesNumStages && req.Stage+1 > st.UnlockedStage {
		st.UnlockedStage = req.Stage + 1
	}

	stages := summarizeTimesStages(st, now)
	if err := s.store.SaveTimesBayes(u.ID, st); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "save_failed"})
		return
	}

	activeStage := req.Stage
	if activeStage < 1 || activeStage > timesNumStages {
		activeStage = st.UnlockedStage
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":             true,
		"authenticated":  true,
		"saved":          true,
		"newly_unlocked": st.UnlockedStage > prevUnlocked,
		"unlocked_stage": st.UnlockedStage,
		"state":          st,
		"stages":         stages,
		"weak_spots":     computeWeakSpots(st, activeStage, 12, now),
		"server_time":    now,
	})
}

// POST /api/times/reset
func (s *Server) handleResetTimesState(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"ok": false, "error": "auth_required"})
		return
	}
	st := defaultTimesUserState()
	if err := s.store.SaveTimesBayes(u.ID, st); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "save_failed"})
		return
	}
	now := time.Now().Unix()
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"state":      st,
		"stages":     summarizeTimesStages(st, now),
		"weak_spots": computeWeakSpots(st, 1, 12, now),
	})
}

// GET /api/admin/times/{id} — Admin inspector for any user's Bayesian times table weights
func (s *Server) handleAdminGetTimes(w http.ResponseWriter, r *http.Request) {
	if s.requireAdmin(w, r) == nil {
		return
	}
	id64, err := strconv.ParseUint(r.PathValue("id"), 10, 32)
	if err != nil || id64 == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "bad_user_id"})
		return
	}
	st, err := s.store.GetTimesBayes(uint32(id64))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "db_error"})
		return
	}
	now := time.Now().Unix()
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"user_id":    uint32(id64),
		"state":      st,
		"stages":     summarizeTimesStages(st, now),
		"weak_spots": computeWeakSpots(st, 5, 15, now),
	})
}
