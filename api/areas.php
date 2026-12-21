<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/config/auth.php';
requireAuthApi();

require_once dirname(__DIR__) . '/config/db.php';

function sendJson(int $code, array $payload): never
{
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit;
}

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded) || json_last_error() !== JSON_ERROR_NONE) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'JSON inválido en el cuerpo de la petición.',
        ]);
    }

    return $decoded;
}

function parsePositiveInt(mixed $value): ?int
{
    if (is_int($value)) {
        return $value > 0 ? $value : null;
    }

    if (is_string($value) && ctype_digit($value)) {
        $intVal = (int) $value;
        return $intVal > 0 ? $intVal : null;
    }

    return null;
}

function resolveAreaId(array $body): int
{
    $rawId = $_GET['id'] ?? ($body['id'] ?? null);
    $id = parsePositiveInt($rawId);
    if ($id === null) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Se requiere un id de espacio válido.',
        ]);
    }

    return $id;
}

function validateAreaName(mixed $raw): string
{
    $name = is_string($raw) ? trim($raw) : '';
    if ($name === '' || mb_strlen($name) > 100) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'El nombre del espacio es obligatorio y no puede superar los 100 caracteres.',
        ]);
    }

    return $name;
}

function validateAreaColor(mixed $raw, bool $allowDefault = false): string
{
    if ($allowDefault && ($raw === null || $raw === '')) {
        return '#6366f1';
    }

    if (!is_string($raw)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'El color debe ser un código hexadecimal válido (#RRGGBB).',
        ]);
    }

    $color = strtolower(trim($raw));
    if (!preg_match('/^#[0-9a-f]{6}$/', $color)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'El color debe tener formato hexadecimal #RRGGBB.',
        ]);
    }

    return $color;
}

function slugifyArea(string $name): string
{
    $map = [
        'á' => 'a', 'à' => 'a', 'ä' => 'a', 'â' => 'a', 'ã' => 'a', 'å' => 'a',
        'Á' => 'a', 'À' => 'a', 'Ä' => 'a', 'Â' => 'a', 'Ã' => 'a', 'Å' => 'a',
        'é' => 'e', 'è' => 'e', 'ë' => 'e', 'ê' => 'e',
        'É' => 'e', 'È' => 'e', 'Ë' => 'e', 'Ê' => 'e',
        'í' => 'i', 'ì' => 'i', 'ï' => 'i', 'î' => 'i',
        'Í' => 'i', 'Ì' => 'i', 'Ï' => 'i', 'Î' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ö' => 'o', 'ô' => 'o', 'õ' => 'o',
        'Ó' => 'o', 'Ò' => 'o', 'Ö' => 'o', 'Ô' => 'o', 'Õ' => 'o',
        'ú' => 'u', 'ù' => 'u', 'ü' => 'u', 'û' => 'u',
        'Ú' => 'u', 'Ù' => 'u', 'Ü' => 'u', 'Û' => 'u',
        'ñ' => 'n', 'Ñ' => 'n', 'ç' => 'c', 'Ç' => 'c',
    ];

    $normalized = strtr($name, $map);
    if (function_exists('iconv')) {
        $converted = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $normalized);
        if (is_string($converted) && $converted !== '') {
            $normalized = $converted;
        }
    }

    $normalized = strtolower($normalized);
    $normalized = preg_replace('/[^a-z0-9]+/', '-', $normalized) ?? '';
    $normalized = trim($normalized, '-');

    if ($normalized === '') {
        return 'area';
    }

    return substr($normalized, 0, 105);
}

function areaSlugExists(PDO $pdo, string $slug, ?int $excludeId = null): bool
{
    if ($excludeId !== null) {
        $stmt = $pdo->prepare('SELECT 1 FROM areas WHERE slug = :slug AND id <> :exclude_id LIMIT 1');
        $stmt->execute([
            ':slug' => $slug,
            ':exclude_id' => $excludeId,
        ]);
    } else {
        $stmt = $pdo->prepare('SELECT 1 FROM areas WHERE slug = :slug LIMIT 1');
        $stmt->execute([':slug' => $slug]);
    }

    return $stmt->fetchColumn() !== false;
}

function generateUniqueAreaSlug(PDO $pdo, string $name, ?int $excludeId = null): string
{
    $base = slugifyArea($name);
    $candidate = $base;
    $suffix = 2;

    while (areaSlugExists($pdo, $candidate, $excludeId)) {
        $suffixStr = '-' . $suffix;
        $maxBaseLen = 120 - strlen($suffixStr);
        $candidate = substr($base, 0, $maxBaseLen) . $suffixStr;
        $suffix++;
    }

    return $candidate;
}

function fetchAreaById(PDO $pdo, int $id): ?array
{
    $stmt = $pdo->prepare('SELECT id, name, slug, color, created_at FROM areas WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();

    return $row !== false ? $row : null;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    $pdo = getDB();

    if ($method === 'GET') {
        $stmt = $pdo->prepare(
            'SELECT id, name, slug, color, created_at FROM areas ORDER BY id ASC'
        );
        $stmt->execute();

        sendJson(200, [
            'status' => 'ok',
            'data' => $stmt->fetchAll(),
        ]);
    }

    if ($method === 'POST') {
        $body = readJsonBody();
        $name = validateAreaName($body['name'] ?? null);
        $color = validateAreaColor($body['color'] ?? null, true);
        $slug = generateUniqueAreaSlug($pdo, $name);

        $stmt = $pdo->prepare(
            'INSERT INTO areas (name, slug, color) VALUES (:name, :slug, :color)'
        );
        $stmt->execute([
            ':name' => $name,
            ':slug' => $slug,
            ':color' => $color,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $createdArea = fetchAreaById($pdo, $newId);

        sendJson(201, [
            'status' => 'ok',
            'data' => $createdArea,
        ]);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = readJsonBody();
        $id = resolveAreaId($body);

        $existing = fetchAreaById($pdo, $id);
        if ($existing === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Espacio no encontrado.',
            ]);
        }

        $name = validateAreaName($body['name'] ?? null);
        $color = array_key_exists('color', $body)
            ? validateAreaColor($body['color'], false)
            : (string) $existing['color'];
        $slug = generateUniqueAreaSlug($pdo, $name, $id);

        $stmt = $pdo->prepare(
            'UPDATE areas SET name = :name, slug = :slug, color = :color WHERE id = :id'
        );
        $stmt->execute([
            ':name' => $name,
            ':slug' => $slug,
            ':color' => $color,
            ':id' => $id,
        ]);

        $updatedArea = fetchAreaById($pdo, $id);

        sendJson(200, [
            'status' => 'ok',
            'data' => $updatedArea,
        ]);
    }

    if ($method === 'DELETE') {
        $body = readJsonBody();
        $id = resolveAreaId($body);

        $existing = fetchAreaById($pdo, $id);
        if ($existing === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Espacio no encontrado.',
            ]);
        }

        $pdo->beginTransaction();

        foreach (['tasks', 'notebooks', 'notes', 'links'] as $table) {
            $stmt = $pdo->prepare("UPDATE {$table} SET area_id = NULL WHERE area_id = :id");
            $stmt->execute([':id' => $id]);
        }

        $stmt = $pdo->prepare('DELETE FROM areas WHERE id = :id');
        $stmt->execute([':id' => $id]);

        $pdo->commit();

        sendJson(200, [
            'status' => 'ok',
            'data' => ['id' => $id],
        ]);
    }

    sendJson(405, [
        'status' => 'error',
        'message' => 'Method not allowed',
    ]);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log(sprintf(
        '[SecondBrain API %s] %s in %s:%d',
        basename(__FILE__),
        $e->getMessage(),
        $e->getFile(),
        $e->getLine()
    ));
    sendJson(500, [
        'status' => 'error',
        'message' => 'Internal server error',
    ]);
}
