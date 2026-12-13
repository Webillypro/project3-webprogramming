<?php
require_once __DIR__ . '/config.php';

/**
 * Adaptive difficulty rule (see README "Adaptive rule").
 * PAR values are PLACEHOLDERS: tune them from real runs before relying on them.
 */

/** Par solve time in ms and par moves, by board size. */
const PAR = [
    3  => ['time_ms' => 30000,   'moves' => 25],
    4  => ['time_ms' => 90000,   'moves' => 70],
    6  => ['time_ms' => 300000,  'moves' => 250],
    8  => ['time_ms' => 700000,  'moves' => 600],
    10 => ['time_ms' => 1500000, 'moves' => 1200],
];

const STEP_UP_THRESHOLD   = 0.85;  // average efficiency at or above: harder
const STEP_DOWN_THRESHOLD = 0.45;  // average efficiency at or below: easier
const ADAPT_WINDOW        = 3;     // last N completed runs

/**
 * Efficiency of one completed run: 1.0 = exactly par, higher is better, capped at 2.0.
 * Average of the time ratio and the move ratio.
 */
function run_efficiency(int $boardSize, int $timeMs, int $moves): float
{
    $par = PAR[$boardSize];
    $timeScore  = $par['time_ms'] / max($timeMs, 1);
    $movesScore = $par['moves'] / max($moves, 1);
    $score = ($timeScore + $movesScore) / 2;
    return round(min($score, 2.0), 3);
}

/**
 * @param float[] $efficiencies efficiencies of the last completed runs (newest first)
 */
function next_difficulty(int $current, array $efficiencies): int
{
    $window = array_slice($efficiencies, 0, ADAPT_WINDOW);
    if (count($window) === 0) {
        return $current;
    }
    $avg = array_sum($window) / count($window);
    if ($avg >= STEP_UP_THRESHOLD) {
        return min($current + 1, MAX_DIFFICULTY);
    }
    if ($avg <= STEP_DOWN_THRESHOLD) {
        return max($current - 1, MIN_DIFFICULTY);
    }
    return $current;
}

/**
 * A shuffled board is never already solved, and one row/column slide counts as one move,
 * so the smallest legitimate completed run is 1 move.
 */
function min_plausible_moves(int $boardSize): int
{
    return 1;
}

/** Humans cannot finish a puzzle in under 200 ms (rejects scripted or impossible results). */
function min_plausible_time_ms(int $boardSize): int
{
    return 200;
}

/**
 * The ONLY inputs adaptation may use: efficiencies of COMPLETED runs, newest first.
 * Abandoned runs (and anything else) contribute nothing.
 * save_run.php applies the same filter in SQL (status = 'completed').
 *
 * @param array<int, array{status:string, efficiency:?float}> $runs newest first
 * @return float[]
 */
function adaptation_inputs(array $runs): array
{
    $out = [];
    foreach ($runs as $r) {
        if (($r['status'] ?? '') === 'completed' && $r['efficiency'] !== null) {
            $out[] = (float)$r['efficiency'];
        }
    }
    return array_slice($out, 0, ADAPT_WINDOW);
}
