<?php
/**
 * Run: php tests/validate_test.php [boards.json]
 * Tests api/save_run.php's request validation (includes/validate.php) with no database.
 * The optional boards.json (from tests/gen_boards.js) checks that PHP and JavaScript agree on solvability.
 */
require_once __DIR__ . '/../includes/validate.php';

$fail = 0;
function check(string $name, bool $ok, string $detail = ''): void
{
    global $fail;
    echo ($ok ? 'PASS  ' : 'FAIL  ') . $name . ($detail !== '' ? "\n      $detail" : '') . "\n";
    if (!$ok) {
        $fail++;
    }
}
/** Expect validate_run to reject with a message containing $needle. */
function rejects(string $name, array $payload, string $needle): void
{
    $msg = validate_run($payload);
    check($name, $msg !== null && stripos($msg, $needle) !== false, 'server said: ' . var_export($msg, true));
}

$good = [
    'run_token' => str_repeat('ab', 16), 'board_size' => 3, 'difficulty' => 2, 'image_mode' => 'workshop',
    'status' => 'completed', 'moves' => 18, 'time_ms' => 21000, 'assisted' => false,
    'hints_used' => 0, 'previews_used' => 0, 'seed' => 12345,
    'start_board' => [0, 1, 6, 4, 3, 5, 7, 8, 2],
];

echo "== Accepted ==\n";
check('a valid completed run is accepted', validate_run($good) === null, (string)validate_run($good));
check('a valid abandoned run is accepted', validate_run(array_merge($good, ['status' => 'abandoned', 'moves' => 0, 'time_ms' => 0])) === null);
check('assisted run with 1 hint is accepted', validate_run(array_merge($good, ['assisted' => true, 'hints_used' => 1])) === null);

echo "\n== Malformed JSON and bodies ==\n";
[$d, $e] = parse_run_json('{"board_size": 4,');
check('malformed JSON is rejected', $d === null && $e === 'Malformed JSON.', "error: $e");
[$d, $e] = parse_run_json('[1,2,3]');
check('a JSON list (not an object) is rejected', $d === null && $e !== null, "error: $e");
[$d, $e] = parse_run_json('');
check('an empty body is rejected', $d === null && $e !== null);
[$d, $e] = parse_run_json(str_repeat('x', 5000));
check('an oversized body is rejected', $d === null && $e !== null);
[$d, $e] = parse_run_json(json_encode($good));
check('a valid body parses', $d !== null && $e === null);

echo "\n== Invalid scores and fields (never coerced into accepted records) ==\n";
rejects('negative time', array_merge($good, ['time_ms' => -5]), 'time_ms');
rejects('negative moves', array_merge($good, ['moves' => -1]), 'moves');
rejects('time as a string ("21000")', array_merge($good, ['time_ms' => '21000']), 'time_ms');
rejects('moves as a float (18.5)', array_merge($good, ['moves' => 18.5]), 'moves');
rejects('moves as a string', array_merge($good, ['moves' => '18']), 'moves');
rejects('completed run with 0 moves', array_merge($good, ['moves' => 0]), 'too low');
rejects('completed run in 50 ms', array_merge($good, ['time_ms' => 50]), 'too low');
rejects('absurd time (> 24 h)', array_merge($good, ['time_ms' => 90000000]), 'time_ms');
rejects('board size 5 is not offered', array_merge($good, ['board_size' => 5]), 'board_size');
rejects('difficulty 9', array_merge($good, ['difficulty' => 9]), 'difficulty');
rejects('unknown image mode', array_merge($good, ['image_mode' => 'beach']), 'image_mode');
rejects('unknown status', array_merge($good, ['status' => 'won']), 'status');
rejects('bad run_token', array_merge($good, ['run_token' => 'nothex']), 'run_token');
rejects('assisted must be a boolean', array_merge($good, ['assisted' => 'no']), 'assisted');
$missing = $good; unset($missing['seed']);
rejects('missing field', $missing, 'Missing field: seed');

echo "\n== Assist rules ==\n";
rejects('hints above the difficulty allowance (d2 allows 4)', array_merge($good, ['assisted' => true, 'hints_used' => 5]), 'allowance');
rejects('previews above the allowance', array_merge($good, ['difficulty' => 5, 'assisted' => true, 'previews_used' => 2]), 'allowance');
rejects('assisted=false but a hint was used', array_merge($good, ['hints_used' => 1]), 'assisted');
rejects('assisted=true but nothing was used', array_merge($good, ['assisted' => true]), 'assisted');

echo "\n== Stored puzzle must be a real, solvable board ==\n";
rejects('start_board with the wrong length', array_merge($good, ['start_board' => [0, 1, 2]]), 'start_board');
rejects('start_board with a duplicate tile', array_merge($good, ['start_board' => [0, 1, 1, 4, 3, 5, 7, 8, 2]]), 'start_board');
rejects('start_board with a tile out of range', array_merge($good, ['start_board' => [0, 1, 6, 4, 3, 5, 7, 8, 9]]), 'start_board');
rejects('start_board with two tiles swapped (unsolvable)', array_merge($good, ['start_board' => [2, 1, 3, 4, 5, 6, 7, 8, 0]]), 'not solvable');
rejects('a swapped solved 4x4 is unsolvable', array_merge($good, ['board_size' => 4, 'start_board' => [2, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]]), 'not solvable');

echo "\n== PHP and JavaScript agree on solvability ==\n";
$path = $argv[1] ?? null;
if ($path && is_readable($path)) {
    $boards = json_decode(file_get_contents($path), true);
    $bad = 0;
    foreach ($boards as $b) {
        if (!is_solvable_board($b['board'], $b['n'])) {
            $bad++;
        }
    }
    check(count($boards) . ' JS-generated boards (all sizes, difficulties) are solvable according to PHP', $bad === 0, "$bad disagreed");
} else {
    echo "SKIP  (no boards.json given; run tests/run_tests.sh for the cross-check)\n";
}

echo "\n" . ($fail === 0 ? 'ALL PASSED' : "$fail FAILED") . "\n";
exit($fail === 0 ? 0 : 1);
