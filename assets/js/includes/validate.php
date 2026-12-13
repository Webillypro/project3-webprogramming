<?php
/**
 * Pure request validation for api/save_run.php. No database, no session, so it can be unit tested
 * from the command line (tests/validate_test.php).
 */
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/adaptive.php';

/**
 * Parse the raw request body. Returns [data, error]; exactly one of them is null.
 * @return array{0:?array,1:?string}
 */
function parse_run_json(string $raw): array
{
    if ($raw === '' || strlen($raw) > 4096) {
        return [null, 'Request body missing or too large.'];
    }
    try {
        $in = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
    } catch (JsonException $e) {
        return [null, 'Malformed JSON.'];
    }
    if (!is_array($in) || array_is_list($in)) {
        return [null, 'Body must be a JSON object.'];
    }
    return [$in, null];
}

/**
 * Solvability by parity for the goal [1..N-1, 0] (blank last).
 * Row/column chain slides are sequences of ordinary blank moves, so they never change this parity.
 */
function is_solvable_board(array $board, int $n): bool
{
    $inv = 0;
    $tiles = array_values(array_filter($board, fn($v) => $v !== 0));
    $count = count($tiles);
    for ($i = 0; $i < $count; $i++) {
        for ($j = $i + 1; $j < $count; $j++) {
            if ($tiles[$i] > $tiles[$j]) {
                $inv++;
            }
        }
    }
    if ($n % 2 === 1) {
        return $inv % 2 === 0;
    }
    $blankRowFromBottom = $n - intdiv((int)array_search(0, $board, true), $n);
    return ($inv + $blankRowFromBottom) % 2 === 1;
}

/**
 * Returns null when valid, otherwise a message. Strict: wrong types are rejected, never coerced.
 */
function validate_run(array $in): ?string
{
    $required = ['run_token', 'board_size', 'difficulty', 'image_mode', 'status', 'moves',
                 'time_ms', 'assisted', 'hints_used', 'previews_used', 'seed', 'start_board'];
    foreach ($required as $f) {
        if (!array_key_exists($f, $in)) {
            return "Missing field: $f";
        }
    }
    if (!is_string($in['run_token']) || !preg_match('/^[a-f0-9]{32}$/', $in['run_token'])) {
        return 'run_token must be 32 lowercase hex characters.';
    }
    if (!is_int($in['board_size']) || !in_array($in['board_size'], BOARD_SIZES, true)) {
        return 'board_size must be one of 3, 4, 6, 8, 10.';
    }
    if (!is_int($in['difficulty']) || $in['difficulty'] < MIN_DIFFICULTY || $in['difficulty'] > MAX_DIFFICULTY) {
        return 'difficulty must be an integer from 1 to 5.';
    }
    if (!is_string($in['image_mode']) || !in_array($in['image_mode'], IMAGE_MODES, true)) {
        return 'image_mode is not allowed.';
    }
    if (!is_string($in['status']) || !in_array($in['status'], ['completed', 'abandoned'], true)) {
        return 'status must be "completed" or "abandoned".';
    }
    if (!is_int($in['moves']) || $in['moves'] < 0 || $in['moves'] > 1000000) {
        return 'moves must be an integer from 0 to 1000000.';
    }
    if (!is_int($in['time_ms']) || $in['time_ms'] < 0 || $in['time_ms'] > 86400000) {
        return 'time_ms must be an integer from 0 to 86400000.';
    }
    if (!is_bool($in['assisted'])) {
        return 'assisted must be true or false.';
    }
    if (!is_int($in['hints_used']) || $in['hints_used'] < 0 || $in['hints_used'] > 255) {
        return 'hints_used must be an integer from 0 to 255.';
    }
    if (!is_int($in['previews_used']) || $in['previews_used'] < 0 || $in['previews_used'] > 255) {
        return 'previews_used must be an integer from 0 to 255.';
    }
    if (!is_int($in['seed']) || $in['seed'] < 0 || $in['seed'] > 4294967295) {
        return 'seed must be an integer from 0 to 4294967295.';
    }

    // The stored puzzle must be a real, solvable board for this size.
    $n = $in['board_size'];
    $cells = $n * $n;
    $b = $in['start_board'];
    if (!is_array($b) || !array_is_list($b) || count($b) !== $cells) {
        return "start_board must be a list of $cells integers.";
    }
    $seen = [];
    foreach ($b as $v) {
        if (!is_int($v) || $v < 0 || $v >= $cells || isset($seen[$v])) {
            return 'start_board must contain each of 0 to ' . ($cells - 1) . ' exactly once.';
        }
        $seen[$v] = true;
    }
    if (!is_solvable_board($b, $n)) {
        return 'start_board is not solvable.';
    }

    // Assist rules: counts within the difficulty's allowance, and the flag must agree with the counts.
    $allow = ASSIST_ALLOWANCE[$in['difficulty']];
    if ($in['hints_used'] > $allow['hints']) {
        return 'hints_used exceeds the allowance for this difficulty.';
    }
    if ($in['previews_used'] > $allow['previews']) {
        return 'previews_used exceeds the allowance for this difficulty.';
    }
    if ($in['assisted'] !== ($in['hints_used'] + $in['previews_used'] > 0)) {
        return 'assisted must be true exactly when a hint or preview was used.';
    }

    // Result eligibility: a completed run must be physically plausible.
    if ($in['status'] === 'completed') {
        if ($in['moves'] < min_plausible_moves($n)) {
            return 'moves is too low to be a completed run.';
        }
        if ($in['time_ms'] < min_plausible_time_ms($n)) {
            return 'time_ms is too low to be a completed run.';
        }
    }
    return null;
}
