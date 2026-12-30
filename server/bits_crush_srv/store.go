package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"strings"
	"time"

	mysql "github.com/go-sql-driver/mysql"
)

type LeaderboardEntry struct {
	ID          int64  `json:"id"`
	UserID      uint32 `json:"user_id"`
	PlayerName  string `json:"player_name"`
	Mode        uint32 `json:"mode"`
	Score       uint32 `json:"score"`
	Level       uint32 `json:"level"`
	MaxCombo    uint32 `json:"max_combo"`
	Gatekeepers uint32 `json:"gatekeepers"`
	DurationMs  uint32 `json:"duration_ms"`
	CreatedAt   int64  `json:"created_at"`
}

type RunTokenRecord struct {
	RunID    string
	Seed     uint32
	Mode     uint32
	IssuedAt int64
	UsedAt   sql.NullInt64
}

type UserSaveItem struct {
	Key       string          `json:"key"`
	Payload   json.RawMessage `json:"payload"`
	Rev       uint32          `json:"rev"`
	UpdatedAt int64           `json:"updated_at"`
}

type UserSaveMeta struct {
	Key       string `json:"key"`
	Hash      string `json:"hash"`
	Rev       uint32 `json:"rev"`
	UpdatedAt int64  `json:"updated_at"`
}

type GameScoreEntry struct {
	ID        int64           `json:"id"`
	UserID    uint32          `json:"user_id"`
	Username  string          `json:"username"`
	GameID    string          `json:"game_id"`
	BoardKey  string          `json:"board_key"`
	Score     int64           `json:"score"`
	Meta      json.RawMessage `json:"meta,omitempty"`
	Verified  bool            `json:"verified"`
	CreatedAt int64           `json:"created_at"`
}

type Store struct {
	db *sql.DB
}

func firstEnv(keys ...string) string {
	for _, k := range keys {
		if v := os.Getenv(k); v != "" {
			return v
		}
	}
	return ""
}

func resolveMySQLDSN(explicitDSN string) (string, error) {
	if explicitDSN != "" {
		return explicitDSN, nil
	}
	pass := firstEnv("DB_PASSWORD", "DB_PASS", "BITS_CRUSH_DB_PASSWORD")
	user := firstEnv("DB_USERNAME", "DB_USER", "BITS_CRUSH_DB_USER")
	dbName := firstEnv("DB_DATABASE", "DB_NAME", "BITS_CRUSH_DB_NAME")
	host := firstEnv("DB_HOST", "BITS_CRUSH_DB_HOST")
	port := firstEnv("DB_PORT", "BITS_CRUSH_DB_PORT")
	if user == "" && pass == "" && dbName == "" {
		return "", errors.New("MySQL config required: set DB_USERNAME/DB_PASSWORD/DB_DATABASE (or BITS_CRUSH_MYSQL_DSN / -dsn)")
	}
	if host == "" {
		host = "127.0.0.1"
	}
	if port == "" {
		port = "3306"
	}
	if user == "" {
		user = "bitcrush"
	}
	if dbName == "" {
		dbName = "bitcrush"
	}
	cfg := mysql.NewConfig()
	cfg.User = user
	cfg.Passwd = pass
	cfg.Net = "tcp"
	cfg.Addr = net.JoinHostPort(host, port)
	cfg.DBName = dbName
	cfg.ParseTime = true
	cfg.Params = map[string]string{"charset": "utf8mb4"}
	return cfg.FormatDSN(), nil
}

func OpenStore(mysqlDSN string) (*Store, error) {
	dsn, err := resolveMySQLDSN(mysqlDSN)
	if err != nil {
		return nil, err
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(10)
	db.SetConnMaxLifetime(5 * time.Minute)

	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("mysql ping failed: %w", err)
	}

	stmts := []string{
		`CREATE TABLE IF NOT EXISTS run_tokens (
			run_id     VARCHAR(64) NOT NULL PRIMARY KEY,
			seed       INT UNSIGNED NOT NULL,
			mode       INT UNSIGNED NOT NULL,
			issued_at  BIGINT NOT NULL,
			used_at    BIGINT NULL,
			client_ip  VARCHAR(64) NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS leaderboard (
			id          BIGINT AUTO_INCREMENT PRIMARY KEY,
			user_id     INT UNSIGNED NOT NULL DEFAULT 0,
			player_name VARCHAR(32) NOT NULL,
			mode        INT UNSIGNED NOT NULL,
			score       INT UNSIGNED NOT NULL,
			level       INT UNSIGNED NOT NULL,
			max_combo   INT UNSIGNED NOT NULL,
			gatekeepers INT UNSIGNED NOT NULL,
			duration_ms INT UNSIGNED NOT NULL,
			replay_gz   MEDIUMBLOB NOT NULL,
			created_at  BIGINT NOT NULL,
			INDEX idx_lb_mode_score (mode, score DESC, id ASC),
			INDEX idx_lb_user (user_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS user_saves (
			user_id    INT UNSIGNED NOT NULL,
			save_key   VARCHAR(64) NOT NULL,
			payload_gz MEDIUMBLOB NOT NULL,
			rev        INT UNSIGNED NOT NULL DEFAULT 1,
			updated_at BIGINT NOT NULL,
			PRIMARY KEY (user_id, save_key)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS scores (
			id         BIGINT AUTO_INCREMENT PRIMARY KEY,
			user_id    INT UNSIGNED NOT NULL,
			username   VARCHAR(32) NOT NULL,
			game_id    VARCHAR(32) NOT NULL,
			board_key  VARCHAR(64) NOT NULL,
			score      BIGINT NOT NULL,
			meta_json  JSON NULL,
			verified   TINYINT(1) NOT NULL DEFAULT 0,
			created_at BIGINT NOT NULL,
			INDEX idx_scores_board_desc (game_id, board_key, score DESC, id ASC),
			INDEX idx_scores_board_asc  (game_id, board_key, score ASC, id ASC),
			INDEX idx_scores_user       (user_id, game_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS player_profiles (
			user_id         INT UNSIGNED NOT NULL PRIMARY KEY,
			username        VARCHAR(32) NOT NULL,
			bytes_bank      BIGINT NOT NULL DEFAULT 0,
			bytes_earned    BIGINT NOT NULL DEFAULT 0,
			robot_calm      BIGINT NOT NULL DEFAULT 0,
			total_sessions  INT UNSIGNED NOT NULL DEFAULT 0,
			total_play_sec  BIGINT UNSIGNED NOT NULL DEFAULT 0,
			bit_bashes      BIGINT UNSIGNED NOT NULL DEFAULT 0,
			mastered_count  INT UNSIGNED NOT NULL DEFAULT 0,
			campaign_done   INT UNSIGNED NOT NULL DEFAULT 0,
			refresh_region  INT UNSIGNED NOT NULL DEFAULT 0,
			bits_crush_best INT UNSIGNED NOT NULL DEFAULT 0,
			last_game_id    VARCHAR(32) NOT NULL DEFAULT '',
			updated_at      BIGINT NOT NULL,
			INDEX idx_pp_bytes (bytes_earned DESC),
			INDEX idx_pp_bc_best (bits_crush_best DESC)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS game_stats (
			user_id        INT UNSIGNED NOT NULL,
			game_id        VARCHAR(32) NOT NULL,
			plays          INT UNSIGNED NOT NULL DEFAULT 0,
			wins           INT UNSIGNED NOT NULL DEFAULT 0,
			best_score     BIGINT NOT NULL DEFAULT 0,
			best_level     INT UNSIGNED NOT NULL DEFAULT 0,
			best_combo     INT UNSIGNED NOT NULL DEFAULT 0,
			total_score    BIGINT NOT NULL DEFAULT 0,
			total_play_sec BIGINT UNSIGNED NOT NULL DEFAULT 0,
			streak         INT UNSIGNED NOT NULL DEFAULT 0,
			metrics_json   JSON NULL,
			last_played_at BIGINT NOT NULL,
			PRIMARY KEY (user_id, game_id),
			INDEX idx_gs_game_score (game_id, best_score DESC)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS game_sessions (
			id          BIGINT AUTO_INCREMENT PRIMARY KEY,
			user_id     INT UNSIGNED NOT NULL,
			username    VARCHAR(32) NOT NULL,
			game_id     VARCHAR(32) NOT NULL,
			mode        VARCHAR(32) NOT NULL DEFAULT '',
			score       BIGINT NOT NULL DEFAULT 0,
			level       INT UNSIGNED NOT NULL DEFAULT 0,
			best_combo  INT UNSIGNED NOT NULL DEFAULT 0,
			duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
			completed   TINYINT(1) NOT NULL DEFAULT 0,
			meta_json   JSON NULL,
			created_at  BIGINT NOT NULL,
			INDEX idx_sess_user_game (user_id, game_id, id DESC),
			INDEX idx_sess_game_time (game_id, created_at DESC)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS puzzle_progress (
			user_id     INT UNSIGNED NOT NULL,
			game_id     VARCHAR(32) NOT NULL,
			item_id     VARCHAR(64) NOT NULL,
			status      VARCHAR(16) NOT NULL DEFAULT 'seen',
			best_cycles INT UNSIGNED NOT NULL DEFAULT 0,
			best_size   INT UNSIGNED NOT NULL DEFAULT 0,
			attempts    INT UNSIGNED NOT NULL DEFAULT 1,
			meta_json   JSON NULL,
			updated_at  BIGINT NOT NULL,
			PRIMARY KEY (user_id, game_id, item_id),
			INDEX idx_pp_user_game (user_id, game_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS telemetry_events (
			id           BIGINT AUTO_INCREMENT PRIMARY KEY,
			user_id      INT UNSIGNED NOT NULL,
			game_id      VARCHAR(32) NOT NULL,
			event_type   VARCHAR(48) NOT NULL,
			payload_json JSON NULL,
			created_at   BIGINT NOT NULL,
			INDEX idx_tel_user_time (user_id, created_at DESC),
			INDEX idx_tel_game_type (game_id, event_type, created_at DESC)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS user_economy (
			user_id             INT UNSIGNED NOT NULL PRIMARY KEY,
			economy_version     INT UNSIGNED NOT NULL DEFAULT 2,
			coins               INT UNSIGNED NOT NULL DEFAULT 60,
			spins               INT UNSIGNED NOT NULL DEFAULT 1,
			crates              INT UNSIGNED NOT NULL DEFAULT 1,
			passives_mask       INT UNSIGNED NOT NULL DEFAULT 0,
			total_crates_opened INT UNSIGNED NOT NULL DEFAULT 0,
			pwr_emp             INT UNSIGNED NOT NULL DEFAULT 1,
			pwr_freeze          INT UNSIGNED NOT NULL DEFAULT 1,
			pwr_zap             INT UNSIGNED NOT NULL DEFAULT 1,
			pwr_fever           INT UNSIGNED NOT NULL DEFAULT 0,
			updated_at          BIGINT NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS wifi_minutes (
			user_id       INT UNSIGNED NOT NULL PRIMARY KEY,
			username      VARCHAR(32) NOT NULL,
			total_minutes BIGINT UNSIGNED NOT NULL DEFAULT 0,
			total_coins   BIGINT UNSIGNED NOT NULL DEFAULT 0,
			updated_at    BIGINT NOT NULL,
			INDEX idx_wm_username (username)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS wifi_purchases (
			id            BIGINT AUTO_INCREMENT PRIMARY KEY,
			user_id       INT UNSIGNED NOT NULL,
			username      VARCHAR(32) NOT NULL,
			minutes_added INT UNSIGNED NOT NULL,
			coins_spent   INT UNSIGNED NOT NULL,
			created_at    BIGINT NOT NULL,
			INDEX idx_wp_user_time (user_id, created_at DESC)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS bayes_weights (
			user_id        INT UNSIGNED NOT NULL PRIMARY KEY,
			payload_bin    VARBINARY(256) NOT NULL,
			global_tier    INT UNSIGNED NOT NULL DEFAULT 0,
			completed_mask INT UNSIGNED NOT NULL DEFAULT 0,
			updated_at     BIGINT NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS game_completions (
			user_id         INT UNSIGNED NOT NULL,
			game_id         VARCHAR(32) NOT NULL,
			bpn_game_id     TINYINT UNSIGNED NOT NULL DEFAULT 0,
			completion_code VARCHAR(48) NOT NULL,
			stage           INT UNSIGNED NOT NULL DEFAULT 1,
			level           INT UNSIGNED NOT NULL DEFAULT 1,
			score           BIGINT NOT NULL DEFAULT 0,
			meta_json       JSON NULL,
			completed_at    BIGINT NOT NULL,
			PRIMARY KEY (user_id, game_id),
			UNIQUE KEY idx_gc_code (completion_code),
			INDEX idx_gc_game (game_id, completed_at DESC)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS times_bayes (
			user_id        INT UNSIGNED NOT NULL PRIMARY KEY,
			payload_json   MEDIUMTEXT NOT NULL,
			unlocked_stage TINYINT UNSIGNED NOT NULL DEFAULT 1,
			total_attempts INT UNSIGNED NOT NULL DEFAULT 0,
			best_score     INT UNSIGNED NOT NULL DEFAULT 0,
			updated_at     BIGINT NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS active_play_sessions (
			user_id      INT UNSIGNED NOT NULL PRIMARY KEY,
			device_id    VARCHAR(64) NOT NULL,
			device_label VARCHAR(96) NOT NULL DEFAULT '',
			claimed_at   BIGINT NOT NULL,
			last_seen_at BIGINT NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS factory_rooms (
			room_code    VARCHAR(16) NOT NULL PRIMARY KEY,
			rev          BIGINT UNSIGNED NOT NULL DEFAULT 1,
			payload_json MEDIUMTEXT NOT NULL,
			updated_at   BIGINT NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

		`CREATE TABLE IF NOT EXISTS code_snapshots (
			id           BIGINT AUTO_INCREMENT PRIMARY KEY,
			user_id      INT UNSIGNED NOT NULL,
			game_id      VARCHAR(32) NOT NULL DEFAULT 'refresh',
			label        VARCHAR(96) NOT NULL DEFAULT '',
			code_hash    CHAR(16) NOT NULL,
			line_count   INT UNSIGNED NOT NULL DEFAULT 0,
			preview      VARCHAR(240) NOT NULL DEFAULT '',
			prog_json    MEDIUMTEXT NOT NULL,
			blocks_json  MEDIUMTEXT NOT NULL,
			device_label VARCHAR(96) NOT NULL DEFAULT '',
			pinned       TINYINT(1) NOT NULL DEFAULT 0,
			created_at   BIGINT NOT NULL,
			INDEX idx_cs_user_time (user_id, game_id, created_at DESC),
			UNIQUE KEY uniq_cs_user_hash (user_id, game_id, code_hash)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
	}

	for _, q := range stmts {
		if _, err := db.Exec(q); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("schema migration failed: %w", err)
		}
	}

	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }
func (s *Store) Ping() error  { return s.db.Ping() }

func (s *Store) SaveRunToken(runID string, seed, mode uint32, issuedAt int64, ip string) error {
	_, err := s.db.Exec(
		`INSERT INTO run_tokens (run_id, seed, mode, issued_at, client_ip) VALUES (?, ?, ?, ?, ?)`,
		runID, seed, mode, issuedAt, ip,
	)
	return err
}

// ConsumeRunToken atomically locks, verifies, and marks a run token used once.
func (s *Store) ConsumeRunToken(runID string) (*RunTokenRecord, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var rec RunTokenRecord
	err = tx.QueryRow(
		`SELECT run_id, seed, mode, issued_at, used_at FROM run_tokens WHERE run_id = ? FOR UPDATE`,
		runID,
	).Scan(&rec.RunID, &rec.Seed, &rec.Mode, &rec.IssuedAt, &rec.UsedAt)
	if err != nil {
		return nil, errors.New("unknown run token")
	}
	if rec.UsedAt.Valid {
		return nil, errors.New("run token already submitted")
	}
	now := time.Now().Unix()
	if _, err := tx.Exec(`UPDATE run_tokens SET used_at = ? WHERE run_id = ?`, now, runID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &rec, nil
}

func gzipBytes(raw []byte) ([]byte, error) {
	var gzBuf bytes.Buffer
	gw := gzip.NewWriter(&gzBuf)
	if _, err := gw.Write(raw); err != nil {
		return nil, err
	}
	if err := gw.Close(); err != nil {
		return nil, err
	}
	return gzBuf.Bytes(), nil
}

func gunzipBytes(gz []byte, maxBytes int64) ([]byte, error) {
	gr, err := gzip.NewReader(bytes.NewReader(gz))
	if err != nil {
		return nil, err
	}
	defer gr.Close()
	return io.ReadAll(io.LimitReader(gr, maxBytes))
}

func (s *Store) SaveVerifiedRun(userID uint32, playerName string, r *ReplayV1, res *VerifiedResult) (int64, error) {
	raw, err := json.Marshal(r)
	if err != nil {
		return 0, err
	}
	gz, err := gzipBytes(raw)
	if err != nil {
		return 0, err
	}
	result, err := s.db.Exec(
		`INSERT INTO leaderboard (user_id, player_name, mode, score, level, max_combo, gatekeepers, duration_ms, replay_gz, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		userID, playerName, r.Mode, res.Score, res.Level, res.MaxCombo, res.Gatekeepers, res.DurationMs, gz, time.Now().Unix(),
	)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

func (s *Store) TopLeaderboard(mode uint32, limit int) ([]LeaderboardEntry, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	rows, err := s.db.Query(
		`SELECT id, user_id, player_name, mode, score, level, max_combo, gatekeepers, duration_ms, created_at
		 FROM leaderboard WHERE mode = ? ORDER BY score DESC, id ASC LIMIT ?`,
		mode, limit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []LeaderboardEntry
	for rows.Next() {
		var e LeaderboardEntry
		if err := rows.Scan(&e.ID, &e.UserID, &e.PlayerName, &e.Mode, &e.Score, &e.Level, &e.MaxCombo, &e.Gatekeepers, &e.DurationMs, &e.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) GetReplay(id int64) (*ReplayV1, error) {
	var gzBytes []byte
	err := s.db.QueryRow(`SELECT replay_gz FROM leaderboard WHERE id = ?`, id).Scan(&gzBytes)
	if err != nil {
		return nil, fmt.Errorf("replay not found: %w", err)
	}
	raw, err := gunzipBytes(gzBytes, 2<<20)
	if err != nil {
		return nil, err
	}
	var r ReplayV1
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, err
	}
	return &r, nil
}

// PullUserSaveManifest returns lightweight key/hash/rev metadata without transferring payloads.
func (s *Store) PullUserSaveManifest(userID uint32) ([]UserSaveMeta, error) {
	rows, err := s.db.Query(
		`SELECT save_key, payload_gz, rev, updated_at FROM user_saves WHERE user_id = ? ORDER BY save_key ASC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []UserSaveMeta
	for rows.Next() {
		var m UserSaveMeta
		var gz []byte
		if err := rows.Scan(&m.Key, &gz, &m.Rev, &m.UpdatedAt); err != nil {
			return nil, err
		}
		raw, err := gunzipBytes(gz, 512<<10)
		if err != nil {
			continue
		}
		sum := sha256.Sum256(raw)
		m.Hash = hex.EncodeToString(sum[:])
		out = append(out, m)
	}
	return out, rows.Err()
}

// PullUserSaves returns cloud-synced game save keys for a ch-authd user_id (optionally filtered by keys).
func (s *Store) PullUserSaves(userID uint32, keys ...string) ([]UserSaveItem, error) {
	var (
		rows *sql.Rows
		err  error
	)
	if len(keys) > 0 {
		placeholders := strings.Repeat("?,", len(keys))
		placeholders = placeholders[:len(placeholders)-1]
		args := make([]any, 0, len(keys)+1)
		args = append(args, userID)
		for _, k := range keys {
			args = append(args, k)
		}
		rows, err = s.db.Query(
			`SELECT save_key, payload_gz, rev, updated_at FROM user_saves WHERE user_id = ? AND save_key IN (`+placeholders+`) ORDER BY save_key ASC`,
			args...,
		)
	} else {
		rows, err = s.db.Query(
			`SELECT save_key, payload_gz, rev, updated_at FROM user_saves WHERE user_id = ? ORDER BY save_key ASC`,
			userID,
		)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []UserSaveItem
	for rows.Next() {
		var item UserSaveItem
		var gz []byte
		if err := rows.Scan(&item.Key, &gz, &item.Rev, &item.UpdatedAt); err != nil {
			return nil, err
		}
		raw, err := gunzipBytes(gz, 512<<10)
		if err != nil {
			continue
		}
		item.Payload = json.RawMessage(raw)
		out = append(out, item)
	}
	return out, rows.Err()
}

// PushUserSaves upserts one or more Burnout localStorage keys for a user_id.
func (s *Store) PushUserSaves(userID uint32, items []UserSaveItem) (map[string]uint32, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	now := time.Now().Unix()
	revs := make(map[string]uint32, len(items))
	for _, it := range items {
		gz, err := gzipBytes(it.Payload)
		if err != nil {
			return nil, err
		}
		_, err = tx.Exec(
			`INSERT INTO user_saves (user_id, save_key, payload_gz, rev, updated_at)
			 VALUES (?, ?, ?, 1, ?)
			 ON DUPLICATE KEY UPDATE payload_gz = VALUES(payload_gz), rev = rev + 1, updated_at = VALUES(updated_at)`,
			userID, it.Key, gz, now,
		)
		if err != nil {
			return nil, err
		}
		var newRev uint32
		if err := tx.QueryRow(`SELECT rev FROM user_saves WHERE user_id = ? AND save_key = ?`, userID, it.Key).Scan(&newRev); err != nil {
			return nil, err
		}
		revs[it.Key] = newRev
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return revs, nil
}


// DeleteUserSaves removes selected or all cloud save keys for a user_id (and optionally clears stats/progress).
func (s *Store) DeleteUserSaves(userID uint32, keys []string, deleteAll bool, includeStats bool) (int64, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	var total int64
	if deleteAll {
		res, err := tx.Exec(`DELETE FROM user_saves WHERE user_id = ?`, userID)
		if err != nil {
			return 0, err
		}
		if n, err := res.RowsAffected(); err == nil {
			total += n
		}
	} else if len(keys) > 0 {
		placeholders := strings.Repeat("?,", len(keys))
		placeholders = placeholders[:len(placeholders)-1]
		args := make([]any, 0, len(keys)+1)
		args = append(args, userID)
		for _, k := range keys {
			args = append(args, k)
		}
		res, err := tx.Exec(`DELETE FROM user_saves WHERE user_id = ? AND save_key IN (`+placeholders+`)`, args...)
		if err != nil {
			return 0, err
		}
		if n, err := res.RowsAffected(); err == nil {
			total += n
		}
	}

	if includeStats {
		for _, q := range []string{
			`DELETE FROM game_stats WHERE user_id = ?`,
			`DELETE FROM puzzle_progress WHERE user_id = ?`,
			`DELETE FROM player_profiles WHERE user_id = ?`,
		} {
			res, err := tx.Exec(q, userID)
			if err != nil {
				return 0, err
			}
			if n, err := res.RowsAffected(); err == nil {
				total += n
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return total, nil
}

// SaveScore stores a score entry for any Burnout game & board.
func (s *Store) SaveScore(userID uint32, username, gameID, boardKey string, score int64, meta json.RawMessage, verified bool) (int64, error) {
	var metaArg any
	if len(meta) > 0 && json.Valid(meta) {
		metaArg = string(meta)
	}
	vFlag := 0
	if verified {
		vFlag = 1
	}
	res, err := s.db.Exec(
		`INSERT INTO scores (user_id, username, game_id, board_key, score, meta_json, verified, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		userID, username, gameID, boardKey, score, metaArg, vFlag, time.Now().Unix(),
	)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// TopScores queries top leaderboard entries for any game & board (desc by default, asc for cycles/size).
func (s *Store) TopScores(gameID, boardKey string, orderAsc bool, limit int) ([]GameScoreEntry, error) {
	if limit <= 0 || limit > 100 {
		limit = 25
	}
	q := `SELECT id, user_id, username, game_id, board_key, score, meta_json, verified, created_at
	      FROM scores WHERE game_id = ? AND board_key = ? ORDER BY score DESC, id ASC LIMIT ?`
	if orderAsc {
		q = `SELECT id, user_id, username, game_id, board_key, score, meta_json, verified, created_at
		     FROM scores WHERE game_id = ? AND board_key = ? ORDER BY score ASC, id ASC LIMIT ?`
	}
	rows, err := s.db.Query(q, gameID, boardKey, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []GameScoreEntry
	for rows.Next() {
		var e GameScoreEntry
		var meta sql.NullString
		var ver int
		if err := rows.Scan(&e.ID, &e.UserID, &e.Username, &e.GameID, &e.BoardKey, &e.Score, &meta, &ver, &e.CreatedAt); err != nil {
			return nil, err
		}
		if meta.Valid {
			e.Meta = json.RawMessage(meta.String)
		}
		e.Verified = ver != 0
		out = append(out, e)
	}
	return out, rows.Err()
}
