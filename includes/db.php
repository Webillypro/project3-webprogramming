<?php
require_once __DIR__ . '/config.php';

/**
 * Returns a PDO connection, or throws PDOException.
 * Callers must catch the exception and report a truthful failure.
 * The message is never shown to the player (it can contain host details).
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    // Application-scoped failure switch for the resilience demo (README, "Failure fallback").
    // It only makes THIS app behave as if MySQL were unreachable; it never touches the shared server.
    if (env_value('DB_SIMULATE_FAILURE') === '1') {
        throw new PDOException('Simulated database failure (DB_SIMULATE_FAILURE=1)');
    }
    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        env_value('DB_HOST'),
        env_value('DB_PORT', '3306'),
        env_value('DB_NAME')
    );
    $pdo = new PDO($dsn, env_value('DB_USER'), env_value('DB_PASS'), [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 5,
    ]);
    return $pdo;
}
