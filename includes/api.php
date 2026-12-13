<?php
require_once __DIR__ . '/auth.php';

function json_out(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

function json_error(int $status, string $message): void
{
    json_out($status, ['ok' => false, 'error' => $message]);
}

function require_method(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        header('Allow: ' . $method);
        json_error(405, 'Method not allowed. Use ' . $method . '.');
    }
}

/** API version of require_login: 401 JSON instead of a redirect. */
function require_login_api(): void
{
    start_session();
    if (empty($_SESSION['user_id'])) {
        json_error(401, 'Please log in first.');
    }
}
