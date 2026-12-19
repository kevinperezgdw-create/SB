<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

function isHttpsRequest(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }

    if (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443) {
        return true;
    }

    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string) $_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') {
        return true;
    }

    return false;
}

function startSecureSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');

    session_name('SB_SESSID');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => isHttpsRequest(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    session_start();
}

function isAuthenticated(): bool
{
    startSecureSession();

    return isset($_SESSION['sb_auth'])
        && $_SESSION['sb_auth'] === true
        && !empty($_SESSION['sb_user']);
}

function getAuthenticatedUser(): ?string
{
    if (!isAuthenticated()) {
        return null;
    }

    return (string) $_SESSION['sb_user'];
}

function requireAuthWeb(): void
{
    if (!isAuthenticated()) {
        header('Cache-Control: no-store');
        header('Location: login.php', true, 302);
        exit;
    }
}

function requireAuthApi(): void
{
    $authenticated = isAuthenticated();

    // Liberar el bloqueo del archivo de sesión de inmediato en endpoints API
    // para que las ráfagas concurrentes de fetch no se serialicen ni se bloqueen.
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }

    if (!$authenticated) {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        http_response_code(401);
        echo json_encode([
            'status' => 'error',
            'message' => 'No autorizado',
        ], JSON_UNESCAPED_UNICODE) . PHP_EOL;
        exit;
    }
}

function getCsrfToken(): string
{
    startSecureSession();

    if (empty($_SESSION['sb_csrf']) || !is_string($_SESSION['sb_csrf'])) {
        $_SESSION['sb_csrf'] = bin2hex(random_bytes(32));
    }

    return $_SESSION['sb_csrf'];
}

function verifyCsrfToken(?string $token): bool
{
    startSecureSession();

    if ($token === null || $token === '' || empty($_SESSION['sb_csrf']) || !is_string($_SESSION['sb_csrf'])) {
        return false;
    }

    return hash_equals($_SESSION['sb_csrf'], $token);
}

function attemptLogin(string $username, string $password): bool
{
    startSecureSession();
    loadEnv();

    $expectedUser = trim((string) (env('APP_USER', '') ?? ''));
    $expectedHash = (string) (env('APP_PASS_HASH', '') ?? '');

    if ($expectedUser === '' || $expectedHash === '') {
        return false;
    }

    $userMatch = hash_equals($expectedUser, trim($username));
    $passMatch = password_verify($password, $expectedHash);

    if (!$userMatch || !$passMatch) {
        return false;
    }

    session_regenerate_id(true);
    $_SESSION['sb_auth'] = true;
    $_SESSION['sb_user'] = $expectedUser;
    $_SESSION['sb_login_at'] = time();
    $_SESSION['sb_csrf'] = bin2hex(random_bytes(32));

    return true;
}

function logoutUser(): void
{
    startSecureSession();

    $_SESSION = [];

    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'] ?: '/',
            'domain' => $params['domain'] ?: '',
            'secure' => (bool) $params['secure'],
            'httponly' => (bool) $params['httponly'],
            'samesite' => $params['samesite'] ?: 'Lax',
        ]);
    }

    session_destroy();
}
