<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/config/auth.php';
requireAuthApi();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET') {
    http_response_code(405);
    echo json_encode([
        'status' => 'error',
        'message' => 'Method not allowed',
    ], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit;
}

require_once dirname(__DIR__) . '/config/db.php';

try {
    $pdo = getDB();
    $stmt = $pdo->prepare(
        'SELECT id, name, slug, color, created_at FROM areas ORDER BY id ASC'
    );
    $stmt->execute();
    $areas = $stmt->fetchAll();

    http_response_code(200);
    echo json_encode([
        'status' => 'ok',
        'data' => $areas,
    ], JSON_UNESCAPED_UNICODE) . PHP_EOL;
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => env('APP_ENV', 'production') === 'local'
            ? $e->getMessage()
            : 'Internal server error',
    ], JSON_UNESCAPED_UNICODE) . PHP_EOL;
}
