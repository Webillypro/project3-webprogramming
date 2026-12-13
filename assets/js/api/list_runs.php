<?php
/**
 * GET /api/list_runs.php?board_size=4&difficulty=2&assisted=0
 *
 * Ranked completed runs. Ranking is only meaningful within ONE board size,
 * difficulty and assisted flag, so all three filters are required.
 * Order: fastest time, then fewest moves, then earliest save, then id (deterministic ties).
 *
 * Responses: 200 {"ok":true,"filters":{...},"count":N,"runs":[...]}
 *            400 bad filter, 401 not logged in, 405 wrong method, 503 database unavailable
 */
require_once __DIR__ . '/../includes/api.php';

require_method('GET');
require_login_api();

function int_param(string $key): ?int
{
    $v = $_GET[$key] ?? null;
    return (is_string($v) && preg_match('/^\d{1,2}$/', $v)) ? (int)$v : null;
}

$size = int_param('board_size');
$diff = int_param('difficulty');
$assisted = int_param('assisted');

if ($size === null || !in_array($size, BOARD_SIZES, true)) {
    json_error(400, 'board_size must be one of 3, 4, 6, 8, 10.');
}
if ($diff === null || $diff < MIN_DIFFICULTY || $diff > MAX_DIFFICULTY) {
    json_error(400, 'difficulty must be an integer from 1 to 5.');
}
if ($assisted === null || !in_array($assisted, [0, 1], true)) {
    json_error(400, 'assisted must be 0 or 1.');
}

try {
    $stmt = db()->prepare(
        "SELECT u.username, g.time_ms, g.moves, g.created_at
           FROM game_sessions g
           JOIN users u ON u.id = g.user_id
          WHERE g.status = 'completed'
            AND g.board_size = ? AND g.difficulty = ? AND g.assisted = ?
          ORDER BY g.time_ms ASC, g.moves ASC, g.created_at ASC, g.id ASC
          LIMIT 20"
    );
    $stmt->execute([$size, $diff, $assisted]);
    $rows = $stmt->fetchAll();

    $runs = [];
    foreach ($rows as $i => $r) {
        $runs[] = [
            'rank'       => $i + 1,
            'username'   => $r['username'],
            'time_ms'    => (int)$r['time_ms'],
            'moves'      => (int)$r['moves'],
            'created_at' => $r['created_at'],
        ];
    }
    json_out(200, [
        'ok'      => true,
        'filters' => ['board_size' => $size, 'difficulty' => $diff, 'assisted' => $assisted === 1],
        'count'   => count($runs),
        'runs'    => $runs,
    ]);
} catch (PDOException $ex) {
    error_log('list_runs failed: ' . $ex->getMessage());
    json_error(503, 'The database is unavailable. Leaderboard cannot be shown.');
}
