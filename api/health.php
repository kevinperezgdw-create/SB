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
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . PHP_EOL;
    exit;
}

require_once dirname(__DIR__) . '/config/db.php';

try {
    $pdo = getDB();

    $versionStmt = $pdo->prepare('SELECT VERSION()');
    $versionStmt->execute();
    $mysqlVersion = (string) $versionStmt->fetchColumn();

    $areasStmt = $pdo->prepare('SELECT COUNT(*) FROM areas');
    $areasStmt->execute();
    $areasCount = (int) $areasStmt->fetchColumn();

    http_response_code(200);
    echo json_encode([
        'status' => 'ok',
        'php_version' => PHP_VERSION,
        'database' => [
            'connected' => true,
            'driver' => 'mysql',
            'version' => $mysqlVersion,
            'name' => env('DB_NAME'),
        ],
        'areas_count' => $areasCount,
        'timestamp' => gmdate('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . PHP_EOL;
} catch (Throwable $e) {
    error_log(sprintf(
        '[SecondBrain API %s] %s in %s:%d',
        basename(__FILE__),
        $e->getMessage(),
        $e->getFile(),
        $e->getLine()
    ));
    http_response_code(500);
    $payload = [
        'status' => 'error',
        'php_version' => PHP_VERSION,
        'database' => [
            'connected' => false,
        ],
        'message' => 'Database connection error',
    ];

    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . PHP_EOL;
}
