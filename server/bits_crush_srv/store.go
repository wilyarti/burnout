package main

import (
	"bytes"
	"compress/gzip"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"time"

	_ "modernc.org/sqlite"
)

type LeaderboardEntry struct {
	ID          int64  `json:"id"`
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

type Store struct {
	db *sql.DB
}

func OpenStore(dbPath string) (*Store, error) {
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, err
	}
	schema := `
	PRAGMA journal_mode=WAL;
	CREATE TABLE IF NOT EXISTS run_tokens (
		run_id TEXT PRIMARY KEY,
		seed INTEGER NOT NULL,
		mode INTEGER NOT NULL,
		issued_at INTEGER NOT NULL,
		used_at INTEGER,
		client_ip TEXT NOT NULL
	);
	CREATE TABLE IF NOT EXISTS leaderboard (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		player_name TEXT NOT NULL,
		mode INTEGER NOT NULL,
		score INTEGER NOT NULL,
		level INTEGER NOT NULL,
		max_combo INTEGER NOT NULL,
		gatekeepers INTEGER NOT NULL,
		duration_ms INTEGER NOT NULL,
		replay_gz BLOB NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_lb_mode_score ON leaderboard (mode, score DESC);
	`
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, err
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) SaveRunToken(runID string, seed, mode uint32, issuedAt int64, ip string) error {
	_, err := s.db.Exec(
		`INSERT INTO run_tokens (run_id, seed, mode, issued_at, client_ip) VALUES (?, ?, ?, ?, ?)`,
		runID, seed, mode, issuedAt, ip,
	)
	return err
}

// ConsumeRunToken atomically verifies a run token exists and marks it used once.
func (s *Store) ConsumeRunToken(runID string) (*RunTokenRecord, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var rec RunTokenRecord
	err = tx.QueryRow(
		`SELECT run_id, seed, mode, issued_at, used_at FROM run_tokens WHERE run_id = ?`,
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

func (s *Store) SaveVerifiedRun(playerName string, r *ReplayV1, res *VerifiedResult) (int64, error) {
	raw, err := json.Marshal(r)
	if err != nil {
		return 0, err
	}
	var gzBuf bytes.Buffer
	gw := gzip.NewWriter(&gzBuf)
	if _, err := gw.Write(raw); err != nil {
		return 0, err
	}
	if err := gw.Close(); err != nil {
		return 0, err
	}
	result, err := s.db.Exec(
		`INSERT INTO leaderboard (player_name, mode, score, level, max_combo, gatekeepers, duration_ms, replay_gz, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		playerName, r.Mode, res.Score, res.Level, res.MaxCombo, res.Gatekeepers, res.DurationMs, gzBuf.Bytes(), time.Now().Unix(),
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
		`SELECT id, player_name, mode, score, level, max_combo, gatekeepers, duration_ms, created_at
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
		if err := rows.Scan(&e.ID, &e.PlayerName, &e.Mode, &e.Score, &e.Level, &e.MaxCombo, &e.Gatekeepers, &e.DurationMs, &e.CreatedAt); err != nil {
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
	gr, err := gzip.NewReader(bytes.NewReader(gzBytes))
	if err != nil {
		return nil, err
	}
	defer gr.Close()
	raw, err := io.ReadAll(io.LimitReader(gr, 2<<20))
	if err != nil {
		return nil, err
	}
	var r ReplayV1
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, err
	}
	return &r, nil
}
