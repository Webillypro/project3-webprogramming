<?php
/**
 * Run: php tests/adaptive_test.php
 *
 * ARCHITECTURE ANCHOR: record three completed runs and an abandoned fourth, predict the next difficulty
 * from the real rule BEFORE triggering the next puzzle, and show the abandoned run adds no adaptation input.
 * No database needed: it exercises the same functions save_run.php calls.
 */
require_once __DIR__ . '/../includes/adaptive.php';

$fail = 0;
function check(string $name, bool $ok, string $detail = ''): void
{
    global $fail;
    echo ($ok ? 'PASS  ' : 'FAIL  ') . $name . ($detail !== '' ? "\n      $detail" : '') . "\n";
    if (!$ok) {
        $fail++;
    }
}

echo "== Anchor scenario (4x4 board, current difficulty 2) ==\n";
$current = 2;
// Newest first. Three completed runs, then the abandoned fourth is the newest.
$raw = [
    ['status' => 'abandoned', 'time_ms' => 5000,  'moves' => 3],   // run 4: abandoned
    ['status' => 'completed', 'time_ms' => 80000, 'moves' => 70],  // run 3
    ['status' => 'completed', 'time_ms' => 60000, 'moves' => 55],  // run 2
    ['status' => 'completed', 'time_ms' => 45000, 'moves' => 48],  // run 1
];
$runs = [];
foreach ($raw as $i => $r) {
    $eff = $r['status'] === 'completed' ? run_efficiency(4, $r['time_ms'], $r['moves']) : null;
    $runs[] = ['status' => $r['status'], 'efficiency' => $eff];
    printf("  run %d  %-9s  time=%6d ms  moves=%3d  efficiency=%s\n", 4 - $i, $r['status'], $r['time_ms'], $r['moves'], $eff === null ? 'n/a (not recorded)' : number_format($eff, 3));
}

$withAbandoned    = adaptation_inputs($runs);
$completedOnly    = adaptation_inputs(array_values(array_filter($runs, fn($r) => $r['status'] === 'completed')));
$avg              = array_sum($completedOnly) / count($completedOnly);
$predicted        = next_difficulty($current, $withAbandoned);

printf("  adaptation inputs with the abandoned run present : [%s]\n", implode(', ', array_map(fn($x) => number_format($x, 3), $withAbandoned)));
printf("  adaptation inputs from the 3 completed runs alone: [%s]\n", implode(', ', array_map(fn($x) => number_format($x, 3), $completedOnly)));
printf("  average efficiency = %.3f  (step up at >= %.2f, step down at <= %.2f)\n", $avg, STEP_UP_THRESHOLD, STEP_DOWN_THRESHOLD);
printf("  PREDICTED next difficulty before the next puzzle: %d -> %d\n\n", $current, $predicted);

check('abandoned run adds no adaptation input', $withAbandoned === $completedOnly);
check('exactly 3 inputs (the three completed runs)', count($withAbandoned) === 3);
check('prediction identical with and without the abandoned run', $predicted === next_difficulty($current, $completedOnly));
check('prediction is a step up (2 -> 3) for this performance', $predicted === 3);

// Counter-example: if the abandoned run WERE wrongly counted, the answer could change. Show the detector works.
$wrong = [run_efficiency(4, 5000, 3)];            // a tiny time/moves would look "perfect"
$bad = next_difficulty($current, array_merge($wrong, $completedOnly));
check('(sanity) counting the abandoned run would give a different average', abs(array_sum(array_merge($wrong, $completedOnly)) / 4 - $avg) > 0.01);

echo "\n== Rule edges ==\n";
check('step down when average <= 0.45', next_difficulty(3, [0.30, 0.40, 0.50]) === 2);
check('stay when between thresholds', next_difficulty(3, [0.60, 0.70, 0.80]) === 3);
check('never above the maximum', next_difficulty(MAX_DIFFICULTY, [2.0, 2.0, 2.0]) === MAX_DIFFICULTY);
check('never below the minimum', next_difficulty(MIN_DIFFICULTY, [0.1, 0.1, 0.1]) === MIN_DIFFICULTY);
check('no completed runs: difficulty unchanged', next_difficulty(4, []) === 4);
check('only the 3 newest completed runs are used', count(adaptation_inputs(array_fill(0, 10, ['status' => 'completed', 'efficiency' => 1.0]))) === ADAPT_WINDOW);
check('efficiency of an exact-par run is 1.0', run_efficiency(4, PAR[4]['time_ms'], PAR[4]['moves']) === 1.0);
check('efficiency is capped at 2.0', run_efficiency(3, 1, 1) === 2.0);

echo "\n" . ($fail === 0 ? 'ALL PASSED' : "$fail FAILED") . "\n";
exit($fail === 0 ? 0 : 1);
