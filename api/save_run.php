<?php
/**
 * POST /api/save_run.php   (JSON body, logged-in session, header X-CSRF-Token)
 *
 * Request fields (all required, strict types, no coercion; see includes/validate.php):
 *   run_token      string  32 lowercase hex chars, unique per run (duplicate protection)
 *   board_size     int     3, 4, 6, 8 or 10
 *   difficulty     int     1..5
 *   image_mode     string  one of IMAGE_MODES
 *   status         string  "completed" | "abandoned"
 *   moves          int     0..1000000 (one per legal row/column slide)
 *   time_ms        int     0..86400000
 *   assisted       bool    true exactly when a hint or preview was used
 *   hints_used     int     <= allowance for the difficulty
 *   previews_used  int     <= allowance for the difficulty
 *   seed           int     0..4294967295 (reproduces the shuffle)
 *   start_board    int[]   permutation of 0..size*size-1 (0 = blank), must be solvable
 *
 * Responses (JSON):
 *   201 {"ok":true,"session_id":N,"status":"completed|abandoned","efficiency":F|null,
 *        "adapted":bool,"previous_difficulty":N,"next_difficulty":N}
 *   400 invalid or malformed input    401 not logged in
 *   403 bad CSRF token                405 wrong method
 *   409 duplicate run_token           503 database unavailable (the run was NOT saved)
 */
require_once __DIR__ . '/../includes/api.php';
require_once __DIR__ . '/../includes/validate.php';

require_method('POST');
require_login_api();

if (!csrf_ok($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null)) {
    json_error(403, 'Invalid or missing security token.');
}

[$in, $parseError] = parse_run_json((string)file_get_contents('php://input'));
if ($in === null) {
    json_error(400, $parseError);
}
if (($msg = validate_run($in)) !== null) {
    json_error(400, $msg);
}

$size = $in['board_size'];
$completed = $in['status'] === 'completed';
$efficiency = $completed ? run_efficiency($size, $in['time_ms'], $in['moves']) : null;
$uid = (int)$_SESSION['user_id'];

try {
    $pdo = db();
    $pdo->beginTransaction();

    // Stored puzzle configuration (same seed + settings share one row).
    $pdo->prepare(
        'INSERT INTO puzzle_configs (board_size, difficulty, image_mode, seed, start_board)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)'
    )->execute([$size, $in['difficulty'], $in['image_mode'], $in['seed'], json_encode($in['start_board'])]);
    $puzzleId = (int)$pdo->lastInsertId();

    $pdo->prepare(
        'INSERT INTO game_sessions
            (user_id, puzzle_id, run_token, board_size, difficulty, image_mode, status,
             moves, time_ms, assisted, hints_used, previews_used, efficiency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $uid, $puzzleId, $in['run_token'], $size, $in['difficulty'], $in['image_mode'], $in['status'],
        $in['moves'], $in['time_ms'], $in['assisted'] ? 1 : 0, $in['hints_used'], $in['previews_used'], $efficiency,
    ]);
    $sessionId = (int)$pdo->lastInsertId();

    // Lock the profile row so two simultaneous saves cannot both adapt from stale data.
    $stmt = $pdo->prepare('SELECT skill_level FROM profiles WHERE user_id = ? FOR UPDATE');
    $stmt->execute([$uid]);
    $profile = $stmt->fetch();
    if (!$profile) {
        throw new RuntimeException('Profile row missing.');
    }
    $skill = (int)$profile['skill_level'];
    $next = $skill;

    // Adaptation happens ONLY here, at the completion boundary. Abandoned runs skip this block,
    // and the query below only ever reads completed runs, so they add no adaptation input.
    if ($completed) {
        $stmt = $pdo->prepare(
            "SELECT efficiency FROM game_sessions
              WHERE user_id = ? AND status = 'completed'
              ORDER BY created_at DESC, id DESC
              LIMIT " . ADAPT_WINDOW
        );
        $stmt->execute([$uid]);
        $effs = array_map('floatval', array_column($stmt->fetchAll(), 'efficiency'));
        $next = next_difficulty($skill, $effs);

        $pdo->prepare('UPDATE profiles SET skill_level = ? WHERE user_id = ?')->execute([$next, $uid]);
        $pdo->prepare(
            'INSERT INTO analytics_events (user_id, session_id, skill_before, skill_after, window_size, avg_efficiency)
             VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([$uid, $sessionId, $skill, $next, count($effs), round(array_sum($effs) / count($effs), 3)]);
    }

    $pdo->commit();
    $_SESSION['current_difficulty'] = $next;
    json_out(201, [
        'ok'                  => true,
        'session_id'          => $sessionId,
        'status'              => $in['status'],
        'efficiency'          => $efficiency,
        'adapted'             => $completed,
        'previous_difficulty' => $skill,
        'next_difficulty'     => $next,
    ]);
} catch (PDOException $ex) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    // MySQL error 1062 = duplicate key (the run_token was already saved).
    if (isset($ex->errorInfo[1]) && (int)$ex->errorInfo[1] === 1062 && stripos($ex->getMessage(), 'run_token') !== false) {
        json_error(409, 'This run was already saved.');
    }
    error_log('save_run failed: ' . $ex->getMessage());
    json_error(503, 'The database is unavailable. This run was NOT saved.');
} catch (RuntimeException $ex) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('save_run failed: ' . $ex->getMessage());
    json_error(503, 'Could not save this run. It was NOT saved.');
}
