<?php
// Loads DB settings from environment variables, falling back to a local .env file.
// Never hard-code credentials here.

function env_value(string $key, string $default = ''): string
{
    static $file = null;
    if ($file === null) {
        $file = [];
        $path = __DIR__ . '/../.env';
        if (is_readable($path)) {
            foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                $line = trim($line);
                if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) {
                    continue;
                }
                [$k, $v] = explode('=', $line, 2);
                $file[trim($k)] = trim($v);
            }
        }
    }
    $fromEnv = getenv($key);
    if ($fromEnv !== false && $fromEnv !== '') {
        return $fromEnv;
    }
    return $file[$key] ?? $default;
}

const BOARD_SIZES = [3, 4, 6, 8, 10];
const IMAGE_MODES = ['snowy-village', 'workshop', 'northern-lights'];
const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 5;

/**
 * Assist allowance per difficulty (hints and previews per run).
 * MUST match allowance() in assets/js/game-logic.js.
 */
const ASSIST_ALLOWANCE = [
    1 => ['hints' => 5, 'previews' => 3],
    2 => ['hints' => 4, 'previews' => 3],
    3 => ['hints' => 3, 'previews' => 2],
    4 => ['hints' => 2, 'previews' => 2],
    5 => ['hints' => 1, 'previews' => 1],
];
