-- Santa's Workshop schema (MySQL, InnoDB, utf8mb4)
-- Run from the MySQL CLI on Codd:  mysql -u <user> -p <database> < schema.sql
-- Re-runnable: tables are created only if missing.

SET NAMES utf8mb4;

-- Users, authentication, profiles, preferences ---------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
    username      VARCHAR(30)  NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS profiles (
    user_id      INT UNSIGNED NOT NULL,
    display_name VARCHAR(50)  NULL,
    skill_level  TINYINT UNSIGNED NOT NULL DEFAULT 1,  -- current adaptive difficulty (1..5)
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT ck_profiles_skill CHECK (skill_level BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS preferences (
    user_id        INT UNSIGNED NOT NULL,
    theme          ENUM('day','night') NOT NULL DEFAULT 'day',
    reduced_motion TINYINT(1) NOT NULL DEFAULT 0,
    music_enabled  TINYINT(1) NOT NULL DEFAULT 0,  -- never auto-plays; user action still required
    default_size   TINYINT UNSIGNED NOT NULL DEFAULT 4,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_prefs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT ck_prefs_size CHECK (default_size IN (3,4,6,8,10))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Stored puzzle configurations, difficulty, solution paths ---------------------
CREATE TABLE IF NOT EXISTS puzzle_configs (
    id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    board_size  TINYINT UNSIGNED NOT NULL,
    difficulty  TINYINT UNSIGNED NOT NULL,
    image_mode  VARCHAR(30) NOT NULL,                -- e.g. snowy-village, workshop, northern-lights
    seed        BIGINT UNSIGNED NOT NULL,            -- reproduces the shuffle
    start_board JSON NOT NULL,                       -- tile order at start (0 = blank)
    solution_path JSON NULL,                         -- optional known solving moves
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_puzzle_seed (board_size, difficulty, image_mode, seed),
    CONSTRAINT ck_puzzle_size CHECK (board_size IN (3,4,6,8,10)),
    CONSTRAINT ck_puzzle_diff CHECK (difficulty BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Game sessions (one row per run) ----------------------------------------------
-- status: 'completed' runs feed adaptation and the leaderboard; 'abandoned' runs never do.
CREATE TABLE IF NOT EXISTS game_sessions (
    id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id       INT UNSIGNED NOT NULL,
    puzzle_id     INT UNSIGNED NULL,
    run_token     CHAR(32) NOT NULL,                 -- client-generated id; blocks duplicate saves
    board_size    TINYINT UNSIGNED NOT NULL,
    difficulty    TINYINT UNSIGNED NOT NULL,
    image_mode    VARCHAR(30) NOT NULL,
    status        ENUM('completed','abandoned') NOT NULL,
    moves         INT UNSIGNED NOT NULL,
    time_ms       INT UNSIGNED NOT NULL,
    assisted      TINYINT(1) NOT NULL DEFAULT 0,     -- hint or preview used
    hints_used    TINYINT UNSIGNED NOT NULL DEFAULT 0,
    previews_used TINYINT UNSIGNED NOT NULL DEFAULT 0,
    efficiency    DECIMAL(6,3) NULL,                 -- computed server-side, completed runs only
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_run_token (run_token),
    KEY idx_sessions_user_time (user_id, created_at),
    KEY idx_sessions_rank (status, board_size, difficulty, assisted, time_ms, moves),
    CONSTRAINT fk_sessions_user   FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_sessions_puzzle FOREIGN KEY (puzzle_id) REFERENCES puzzle_configs (id) ON DELETE SET NULL,
    CONSTRAINT ck_sessions_size CHECK (board_size IN (3,4,6,8,10)),
    CONSTRAINT ck_sessions_diff CHECK (difficulty BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Analytics: one row per completed run, written in the same transaction --------
CREATE TABLE IF NOT EXISTS analytics_events (
    id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id       INT UNSIGNED NOT NULL,
    session_id    INT UNSIGNED NOT NULL,
    skill_before  TINYINT UNSIGNED NOT NULL,
    skill_after   TINYINT UNSIGNED NOT NULL,
    window_size   TINYINT UNSIGNED NOT NULL,         -- completed runs averaged (<= 3)
    avg_efficiency DECIMAL(6,3) NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_analytics_session (session_id),
    KEY idx_analytics_user_time (user_id, created_at),
    CONSTRAINT fk_analytics_user    FOREIGN KEY (user_id)    REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_analytics_session FOREIGN KEY (session_id) REFERENCES game_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
