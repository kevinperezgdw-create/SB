<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * Retorna una instancia PDO reutilizable conectada a MySQL en utf8mb4.
 */
function getDB(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    loadEnv();

    $host = env('DB_HOST', '127.0.0.1');
    $port = env('DB_PORT', '3306');
    $dbName = env('DB_NAME', '');
    $user = env('DB_USER', '');
    $pass = env('DB_PASS', '') ?? '';

    if ($dbName === null || $dbName === '' || $user === null || $user === '') {
        throw new RuntimeException('Faltan variables obligatorias de base de datos (DB_NAME o DB_USER).');
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $host !== null && $host !== '' ? $host : '127.0.0.1',
        $port !== null && $port !== '' ? $port : '3306',
        $dbName
    );

    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
}
