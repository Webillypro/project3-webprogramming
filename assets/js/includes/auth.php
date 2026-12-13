<?php
require_once __DIR__ . '/db.php';

function start_session(): void
{
    if (session_status() === PHP_SESSION_NONE) {
        session_set_cookie_params([
            'httponly' => true,
            'samesite' => 'Lax',
            'secure'   => !empty($_SERVER['HTTPS']),
        ]);
        session_start();
    }
}

function e(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

function csrf_token(): string
{
    start_session();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['csrf_token'];
}

function csrf_ok(?string $token): bool
{
    start_session();
    return $token !== null
        && !empty($_SESSION['csrf_token'])
        && hash_equals($_SESSION['csrf_token'], $token);
}

/** Pages: redirect to login when there is no session. */
function require_login(): void
{
    start_session();
    if (empty($_SESSION['user_id'])) {
        header('Location: login.php');
        exit;
    }
}

/** Returns null if valid, otherwise an error message. */
function validate_username(string $name): ?string
{
    if ($name === '') {
        return 'Please enter a name.';
    }
    $len = mb_strlen($name);
    if ($len < 3 || $len > 30) {
        return 'Name must be 3 to 30 characters.';
    }
    if (!preg_match('/^[A-Za-z0-9_ .-]+$/', $name)) {
        return 'Name may only use letters, numbers, spaces, and . _ -';
    }
    return null;
}

function validate_password(string $pw): ?string
{
    if (strlen($pw) < 8 || strlen($pw) > 72) {
        return 'Password must be 8 to 72 characters.';
    }
    return null;
}
