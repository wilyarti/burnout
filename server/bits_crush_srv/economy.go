package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"
)

// CurrentEconomyVersion controls one-time versioned resets of player loot,
// passive unlocks, and power-ups. Bump this integer ONLY when you explicitly
// want to reset everyone's loot & power-ups again; normal server updates and
// restarts preserve all rows whose economy_version == CurrentEconomyVersion.
const CurrentEconomyVersion uint32 = 2

const (
	starterCoins      uint32 = 60
	starterSpins      uint32 = 1
	starterCrates     uint32 = 1
	starterPwrEMP     uint32 = 1
	starterPwrFreeze  uint32 = 1
	starterPwrZap     uint32 = 1
	starterPwrFever   uint32 = 0
	crateCostCoins    uint32 = 120
	slotSpinCostCoins uint32 = 60
)

var (
	errNoCrates       = errors.New("no crates available")
	errNotEnoughCoins = errors.New("not enough coins")
	errNoSpins        = errors.New("no free spins available")
	errNoPowerup      = errors.New("no power-up stock available")
	errInvalidKind    = errors.New("invalid power-up kind")
)

var passiveIDs = [8]string{
	"shield_plus",
	"combo_ext",
	"fever_fast",
	"gold_magnet",
	"slot_luck",
	"fast_bonus",
	"frost_cap",
	"prism_fx",
}

type UserEconomy struct {
	EconomyVersion    uint32    `json:"economy_version"`
	Coins             uint32    `json:"coins"`
	Spins             uint32    `json:"spins"`
	Crates            uint32    `json:"crates"`
	PassivesMask      uint32    `json:"passives_mask"`
	Passives          []string  `json:"passives"`
	TotalCratesOpened uint32    `json:"total_crates_opened"`
	Pwr               [4]uint32 `json:"pwr"`
	UpdatedAt         int64     `json:"updated_at"`
	WasReset          bool      `json:"was_reset,omitempty"`
}

type CrateReward struct {
	Kind         string    `json:"kind"` // "passive" or "mega_pack"
	PassiveIndex uint32    `json:"passive_index"`
	PassiveID    string    `json:"passive_id,omitempty"`
	CoinsDelta   uint32    `json:"coins_delta,omitempty"`
	SpinsDelta   uint32    `json:"spins_delta,omitempty"`
	PwrDelta     [4]uint32 `json:"pwr_delta,omitempty"`
}

type SlotResult struct {
	Syms [3]uint32 `json:"syms"`
	Tier uint32    `json:"tier"` // 0=consolation, 1=pair, 2=triple
}

func (e *UserEconomy) populatePassives() {
	list := make([]string, 0, 8)
	for i := uint32(0); i < 8; i++ {
		if (e.PassivesMask>>i)&1 == 1 {
			list = append(list, passiveIDs[i])
		}
	}
	e.Passives = list
}

func cryptoRandUint32() uint32 {
	var b [4]byte
	_, _ = rand.Read(b[:])
	return binary.LittleEndian.Uint32(b[:])
}

func cryptoRandFloat01() float64 {
	return float64(cryptoRandUint32()) / 4294967296.0
}

func freshEconomy(now int64, wasReset bool) *UserEconomy {
	e := &UserEconomy{
		EconomyVersion:    CurrentEconomyVersion,
		Coins:             starterCoins,
		Spins:             starterSpins,
		Crates:            starterCrates,
		PassivesMask:      0,
		TotalCratesOpened: 0,
		Pwr:               [4]uint32{starterPwrEMP, starterPwrFreeze, starterPwrZap, starterPwrFever},
		UpdatedAt:         now,
		WasReset:          wasReset,
	}
	e.populatePassives()
	return e
}

func (s *Store) getOrResetEconomyTx(tx *sql.Tx, userID uint32) (*UserEconomy, error) {
	now := time.Now().Unix()
	e := &UserEconomy{}
	err := tx.QueryRow(`
		SELECT economy_version, coins, spins, crates, passives_mask, total_crates_opened,
		       pwr_emp, pwr_freeze, pwr_zap, pwr_fever, updated_at
		FROM user_economy
		WHERE user_id = ?
		FOR UPDATE`, userID).Scan(
		&e.EconomyVersion, &e.Coins, &e.Spins, &e.Crates, &e.PassivesMask, &e.TotalCratesOpened,
		&e.Pwr[0], &e.Pwr[1], &e.Pwr[2], &e.Pwr[3], &e.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		e = freshEconomy(now, true)
		_, insErr := tx.Exec(`
			INSERT INTO user_economy (
				user_id, economy_version, coins, spins, crates, passives_mask, total_crates_opened,
				pwr_emp, pwr_freeze, pwr_zap, pwr_fever, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			userID, e.EconomyVersion, e.Coins, e.Spins, e.Crates, e.PassivesMask, e.TotalCratesOpened,
			e.Pwr[0], e.Pwr[1], e.Pwr[2], e.Pwr[3], e.UpdatedAt,
		)
		if insErr != nil {
			return nil, insErr
		}
		return e, nil
	}
	if err != nil {
		return nil, err
	}

	// One-time versioned reset when server economy version is bumped.
	if e.EconomyVersion < CurrentEconomyVersion {
		e = freshEconomy(now, true)
		if err := s.saveEconomyTx(tx, userID, e); err != nil {
			return nil, err
		}
		return e, nil
	}

	e.populatePassives()
	return e, nil
}

func (s *Store) saveEconomyTx(tx *sql.Tx, userID uint32, e *UserEconomy) error {
	e.UpdatedAt = time.Now().Unix()
	e.PassivesMask &= 0xFF
	e.populatePassives()
	_, err := tx.Exec(`
		UPDATE user_economy
		SET economy_version = ?, coins = ?, spins = ?, crates = ?, passives_mask = ?,
		    total_crates_opened = ?, pwr_emp = ?, pwr_freeze = ?, pwr_zap = ?, pwr_fever = ?,
		    updated_at = ?
		WHERE user_id = ?`,
		e.EconomyVersion, e.Coins, e.Spins, e.Crates, e.PassivesMask,
		e.TotalCratesOpened, e.Pwr[0], e.Pwr[1], e.Pwr[2], e.Pwr[3],
		e.UpdatedAt, userID,
	)
	return err
}

func (s *Store) GetOrInitEconomy(userID uint32) (*UserEconomy, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return e, nil
}

func (s *Store) OpenCrate(userID uint32) (*UserEconomy, *CrateReward, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, nil, err
	}
	if e.Crates == 0 {
		_ = tx.Commit()
		return e, nil, errNoCrates
	}

	e.Crates--
	e.TotalCratesOpened++

	locked := make([]uint32, 0, 8)
	for i := uint32(0); i < 8; i++ {
		if (e.PassivesMask>>i)&1 == 0 {
			locked = append(locked, i)
		}
	}

	var reward *CrateReward
	if len(locked) > 0 && cryptoRandFloat01() < 0.72 {
		pick := locked[cryptoRandUint32()%uint32(len(locked))]
		e.PassivesMask |= (1 << pick)
		reward = &CrateReward{
			Kind:         "passive",
			PassiveIndex: pick,
			PassiveID:    passiveIDs[pick],
		}
	} else {
		e.Pwr[0] += 1
		e.Pwr[1] += 1
		e.Pwr[2] += 1
		e.Pwr[3] += 1
		e.Coins += 45
		reward = &CrateReward{
			Kind:         "mega_pack",
			PassiveIndex: 255,
			CoinsDelta:   45,
			SpinsDelta:   0,
			PwrDelta:     [4]uint32{1, 1, 1, 1},
		}
	}

	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	return e, reward, nil
}

func (s *Store) BuyCrate(userID uint32) (*UserEconomy, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, err
	}
	if e.Coins < crateCostCoins {
		_ = tx.Commit()
		return e, errNotEnoughCoins
	}

	e.Coins -= crateCostCoins
	e.Crates++

	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return e, nil
}

func (s *Store) SpinSlots(userID uint32, useCoins bool) (*UserEconomy, *SlotResult, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, nil, err
	}
	if useCoins {
		if e.Coins < slotSpinCostCoins {
			_ = tx.Commit()
			return e, nil, errNotEnoughCoins
		}
		e.Coins -= slotSpinCostCoins
	} else {
		if e.Spins == 0 {
			_ = tx.Commit()
			return e, nil, errNoSpins
		}
		e.Spins--
	}

	luck := 0.0
	if (e.PassivesMask>>4)&1 == 1 { // slot_luck passive
		luck = 0.08
	}
	roll := cryptoRandFloat01()
	var a, b, c, tier uint32
	if roll < 0.14+luck {
		a = cryptoRandUint32() % 6
		b = a
		c = a
		tier = 2
		switch a {
		case 0:
			e.Crates += 1
			e.Coins += 120
		case 1:
			e.Crates += 1
		case 2:
			e.Pwr[0] += 2
			e.Pwr[2] += 1
		case 3:
			e.Pwr[1] += 2
			e.Pwr[3] += 1
		case 4:
			e.Coins += 110
		default:
			e.Pwr[3] += 2
			e.Coins += 80
		}
	} else if roll < 0.56+luck*0.5 {
		a = cryptoRandUint32() % 6
		b = a
		c = (a + 1 + (cryptoRandUint32() % 5)) % 6
		tier = 1
		switch a {
		case 0:
			e.Crates += 1
		case 1:
			e.Coins += 40
		case 2:
			e.Pwr[0] += 1
		case 3:
			e.Pwr[1] += 1
		case 5:
			e.Pwr[3] += 1
		default:
			e.Coins += 45
		}
	} else {
		a, b, c = 4, 2, 3
		tier = 0
		e.Coins += 10
	}

	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	return e, &SlotResult{Syms: [3]uint32{a, b, c}, Tier: tier}, nil
}

func (s *Store) UsePowerup(userID uint32, kind uint32) (*UserEconomy, error) {
	if kind >= 4 {
		return nil, errInvalidKind
	}
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, err
	}
	if e.Pwr[kind] == 0 {
		_ = tx.Commit()
		return e, errNoPowerup
	}
	e.Pwr[kind]--

	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return e, nil
}

func (s *Store) AwardRunRewards(userID uint32, coinsDelta, cratesDelta, spinsDelta uint32) (*UserEconomy, error) {
	if coinsDelta > 800 {
		coinsDelta = 800
	}
	if cratesDelta > 3 {
		cratesDelta = 3
	}
	if spinsDelta > 3 {
		spinsDelta = 3
	}
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, err
	}
	e.Coins += coinsDelta
	e.Crates += cratesDelta
	e.Spins += spinsDelta

	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return e, nil
}

// allowEconAction enforces a per-user per-action cooldown to block drag-clicking / rapid spam.
func (s *Server) allowEconAction(userID uint32, action string, minInterval time.Duration) bool {
	s.econMu.Lock()
	defer s.econMu.Unlock()
	key := fmt.Sprintf("%d:%s", userID, action)
	now := time.Now()
	if prev, ok := s.econCooldown[key]; ok && now.Sub(prev) < minInterval {
		return false
	}
	s.econCooldown[key] = now
	return true
}

func (s *Server) handleGetEconomy(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	econ, err := s.store.GetOrInitEconomy(u.ID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load economy"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"user":    u,
		"economy": econ,
	})
}

func (s *Server) handleOpenCrate(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	if !s.allowEconAction(u.ID, "crate_open", 450*time.Millisecond) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "crate open too fast"})
		return
	}
	econ, reward, err := s.store.OpenCrate(u.ID)
	if errors.Is(err, errNoCrates) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error(), "economy": econ})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to open crate"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"reward":  reward,
		"economy": econ,
	})
}

func (s *Server) handleBuyCrate(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	if !s.allowEconAction(u.ID, "crate_buy", 300*time.Millisecond) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "too fast"})
		return
	}
	econ, err := s.store.BuyCrate(u.ID)
	if errors.Is(err, errNotEnoughCoins) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error(), "economy": econ})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to buy crate"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"economy": econ,
	})
}

func (s *Server) handleSpinSlots(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	if !s.allowEconAction(u.ID, "slot_spin", 450*time.Millisecond) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "spin too fast"})
		return
	}
	var req struct {
		UseCoins bool `json:"use_coins"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req)

	econ, res, err := s.store.SpinSlots(u.ID, req.UseCoins)
	if errors.Is(err, errNotEnoughCoins) || errors.Is(err, errNoSpins) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error(), "economy": econ})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to spin slots"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"result":  res,
		"economy": econ,
	})
}

func (s *Server) handleUsePowerup(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	if !s.allowEconAction(u.ID, "pwr_use", 120*time.Millisecond) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "too fast"})
		return
	}
	var req struct {
		Kind uint32 `json:"kind"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid payload"})
		return
	}
	econ, err := s.store.UsePowerup(u.ID, req.Kind)
	if errors.Is(err, errInvalidKind) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if errors.Is(err, errNoPowerup) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error(), "economy": econ})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to use power-up"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"kind":    req.Kind,
		"economy": econ,
	})
}

func (s *Server) handleClaimRunReward(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	if !s.allowEconAction(u.ID, "run_reward", 8*time.Second) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "reward cooldown active"})
		return
	}
	var req struct {
		Mode        string `json:"mode"`
		Score       uint32 `json:"score"`
		Level       uint32 `json:"level"`
		Gatekeepers uint32 `json:"gatekeepers"`
		RunCoins    uint32 `json:"run_coins"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid payload"})
		return
	}
	if !s.isCoinModeEnabled(req.Mode) {
		econ, err := s.store.GetOrInitEconomy(u.ID)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load economy"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":           true,
			"coins_award":  0,
			"crates_award": 0,
			"spins_award":  0,
			"economy":      econ,
		})
		return
	}
	// Server-bounded reward calculation so clients cannot mint arbitrary coins/crates
	maxCoins := req.Score/120 + req.Level*18 + req.Gatekeepers*25
	if maxCoins > 400 {
		maxCoins = 400
	}
	coinsAward := req.RunCoins
	if coinsAward > maxCoins {
		coinsAward = maxCoins
	}
	cratesAward := req.Gatekeepers
	if cratesAward > 2 {
		cratesAward = 2
	}
	spinsAward := uint32(0)
	if req.Gatekeepers >= 1 {
		spinsAward = 1
	} else if req.Level >= 3 && req.Score >= 1500 {
		spinsAward = 1
	}
	if coinsAward == 0 && cratesAward == 0 && spinsAward == 0 {
		econ, err := s.store.GetOrInitEconomy(u.ID)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load economy"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "economy": econ})
		return
	}
	econ, err := s.store.AwardRunRewards(u.ID, coinsAward, cratesAward, spinsAward)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to award run rewards"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"coins_award":  coinsAward,
		"crates_award": cratesAward,
		"spins_award":  spinsAward,
		"economy":      econ,
	})
}

// isCoinEarningBitsCrushMode restricts Bits Crush coin/crate/spin payouts to:
// 3 = MORSE RX, 4 = QUICK FOX (pangram), 5 = SKY STRIKE.
// Classic (0), Morse TX (1), SHIFT ASM (2), and Echo CW (6) do not award coins.
func isCoinEarningBitsCrushMode(mode uint32) bool {
	return mode == 3 || mode == 4 || mode == 5
}

func isCoinEarningModeName(mode string) bool {
	switch mode {
	case "morse_rx", "pangram", "sky_strike", "3", "4", "5":
		return true
	default:
		return false
	}
}

func isAsmLearningGame(gameID string) bool {
	switch gameID {
	case "campaign", "bit_puzzle", "chains", "bridge", "refresh", "mg_fde", "mg_shelf", "mg_mc":
		return true
	default:
		return false
	}
}

func (s *Store) SpendBytes(userID uint32, amount uint32) (*UserEconomy, error) {
	if amount == 0 || amount > 1_000_000 {
		return nil, errors.New("invalid spend amount")
	}
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, err
	}
	if e.Coins < amount {
		_ = tx.Commit()
		return e, errNotEnoughCoins
	}
	e.Coins -= amount
	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return e, nil
}

func (s *Server) handleSpendBytes(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		Amount uint32 `json:"amount"`
		Reason string `json:"reason"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil || req.Amount == 0 || req.Amount > 1_000_000 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid bytes amount"})
		return
	}
	econ, err := s.store.SpendBytes(u.ID, req.Amount)
	if errors.Is(err, errNotEnoughCoins) {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "insufficient bytes", "economy": econ})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to spend bytes"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"spent":   req.Amount,
		"economy": econ,
	})
}

func (s *Store) EarnBytes(userID uint32, amount uint32) (*UserEconomy, error) {
	if amount == 0 || amount > 5000 {
		return nil, errors.New("invalid earn amount")
	}
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	e, err := s.getOrResetEconomyTx(tx, userID)
	if err != nil {
		return nil, err
	}
	e.Coins += amount
	if err := s.saveEconomyTx(tx, userID, e); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return e, nil
}

func (s *Server) handleEarnBytes(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("economy", clientIP(r), 120) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
		return
	}
	var req struct {
		Amount uint32 `json:"amount"`
		Source string `json:"source"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil || req.Amount == 0 || req.Amount > 5000 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid bytes amount (1..5000)"})
		return
	}
	econ, err := s.store.EarnBytes(u.ID, req.Amount)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to credit bytes"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"earned":  req.Amount,
		"economy": econ,
	})
}
