-- BURNOUT / Bits Crush MySQL Setup (Ubuntu 127.0.0.1:3306)
-- Run as MySQL root:
--   sudo mysql < deploy/bitcrush/mysql_setup.sql
--
-- IMPORTANT: Replace CHANGE_ME_STRONG_PASSWORD before running,
-- and put the same password into /etc/bitcrush/bitcrush.env:
--   BITS_CRUSH_MYSQL_DSN=bitcrush:CHANGE_ME_STRONG_PASSWORD@tcp(127.0.0.1:3306)/bitcrush?parseTime=true&charset=utf8mb4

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

-- 3. Universal cloud save sync across all 17 Burnout games (gzipped JSON KV)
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
