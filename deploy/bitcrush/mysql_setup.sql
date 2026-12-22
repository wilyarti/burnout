-- BURNOUT / Bits Crush MySQL Setup (Ubuntu 127.0.0.1:3306)
-- Run as MySQL root:
--   sudo mysql < deploy/bitcrush/mysql_setup.sql
--
-- IMPORTANT: Replace CHANGE_ME_STRONG_PASSWORD before running,
-- and put the same password into /etc/bitcrush/bitcrush.env using separate vars
-- (handles ! and other special characters safely without escaping):
--   DB_HOST=127.0.0.1
--   DB_PORT=3306
--   DB_DATABASE=bitcrush
--   DB_USERNAME=bitcrush
--   DB_PASSWORD='CHANGE_ME_STRONG_PASSWORD'
--   CH_AUTHD_URL=http://127.0.0.1:8080

CREATE DATABASE IF NOT EXISTS bitcrush
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'bitcrush'@'127.0.0.1'
  IDENTIFIED BY 'CHANGE_ME_STRONG_PASSWORD';

CREATE USER IF NOT EXISTS 'bitcrush'@'localhost'
  IDENTIFIED BY 'CHANGE_ME_STRONG_PASSWORD';

GRANT ALL PRIVILEGES ON bitcrush.* TO 'bitcrush'@'127.0.0.1';
GRANT ALL PRIVILEGES ON bitcrush.* TO 'bitcrush'@'localhost';
FLUSH PRIVILEGES;

USE bitcrush;

-- Note: Users & sessions live in your C ch-authd daemon (radio.dingbat.app).
-- All Burnout game tables below reference ch-authd's numeric user_id directly.

-- 1. Single-use HMAC run tokens for authoritative Bits Crush WASM verification
CREATE TABLE IF NOT EXISTS run_tokens (
  run_id     VARCHAR(64) NOT NULL PRIMARY KEY,
  seed       INT UNSIGNED NOT NULL,
  mode       INT UNSIGNED NOT NULL,
  issued_at  BIGINT NOT NULL,
  used_at    BIGINT NULL,
  client_ip  VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Authoritative Bits Crush leaderboard + gzipped WASM-verified replays
CREATE TABLE IF NOT EXISTS leaderboard (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Universal cloud save sync across all HTML games (gzipped JSON KV)
CREATE TABLE IF NOT EXISTS user_saves (
  user_id    INT UNSIGNED NOT NULL,
  save_key   VARCHAR(64) NOT NULL,
  payload_gz MEDIUMBLOB NOT NULL,
  rev        INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, save_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Unified multi-game leaderboards (Campaign cycles/size, Bubble Crush, Bits Blitz, etc.)
CREATE TABLE IF NOT EXISTS scores (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Unified cross-game player summary (all HTML apps on bitcrush.dingbat.app)
CREATE TABLE IF NOT EXISTS player_profiles (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Per-user, per-game aggregated statistics
CREATE TABLE IF NOT EXISTS game_stats (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Append-only gameplay session log across all HTML games
CREATE TABLE IF NOT EXISTS game_sessions (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Structured puzzle, chapter, region, skill & Morse letter mastery progress
CREATE TABLE IF NOT EXISTS puzzle_progress (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Lightweight gameplay & learning telemetry events from any HTML game
CREATE TABLE IF NOT EXISTS telemetry_events (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NOT NULL,
  game_id      VARCHAR(32) NOT NULL,
  event_type   VARCHAR(48) NOT NULL,
  payload_json JSON NULL,
  created_at   BIGINT NOT NULL,
  INDEX idx_tel_user_time (user_id, created_at DESC),
  INDEX idx_tel_game_type (game_id, event_type, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Server-authoritative Bits Crush economy, loot crates, passives & power-ups (versioned)
CREATE TABLE IF NOT EXISTS user_economy (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
