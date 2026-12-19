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

function areaExists(PDO $pdo, int $areaId): bool
{
    $stmt = $pdo->prepare('SELECT 1 FROM areas WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $areaId]);
    return $stmt->fetchColumn() !== false;
}

function parseNullableAreaId(PDO $pdo, mixed $raw): ?int
{
    if ($raw === null || $raw === '') {
        return null;
    }

    $areaId = parsePositiveInt($raw);
    if ($areaId === null || !areaExists($pdo, $areaId)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'El área seleccionada no es válida.',
        ]);
    }

    return $areaId;
}

function resolveLinkId(array $body): int
{
    $rawId = $_GET['id'] ?? ($body['id'] ?? null);
    $id = parsePositiveInt($rawId);
    if ($id === null) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Se requiere un id de enlace válido.',
        ]);
    }

    return $id;
}

function escapeLike(string $value): string
{
    return str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value);
}

function validateUrl(mixed $raw): string
{
    $url = is_string($raw) ? trim($raw) : '';
    if ($url === '' || mb_strlen($url) > 2048 || filter_var($url, FILTER_VALIDATE_URL) === false) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'La URL no es válida. Debe incluir http:// o https://.',
        ]);
    }

    $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
    $host = (string) parse_url($url, PHP_URL_HOST);

    if (!in_array($scheme, ['http', 'https'], true) || $host === '') {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Solo se permiten URLs válidas con protocolo http:// o https://.',
        ]);
    }

    return $url;
}

function parseNullableTool(mixed $raw): ?string
{
    if ($raw === null || $raw === '') {
        return null;
    }

    if (!is_string($raw)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'La herramienta debe ser texto.',
        ]);
    }

    $tool = trim($raw);
    if ($tool === '') {
        return null;
    }

    if (mb_strlen($tool) > 100) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'La herramienta no puede superar los 100 caracteres.',
        ]);
    }

    return $tool;
}

function parseNullableNotes(mixed $raw): ?string
{
    if ($raw === null || $raw === '') {
        return null;
    }

    if (!is_string($raw)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Las notas deben ser texto.',
        ]);
    }

    $notes = trim($raw);
    return $notes !== '' ? $notes : null;
}

function fetchLinkById(PDO $pdo, int $id): ?array
{
    $sql = <<<SQL
        SELECT
            l.id,
            l.area_id,
            l.title,
            l.tool,
            l.url,
            l.notes,
            l.created_at,
            a.name AS area_name,
            a.color AS area_color,
            a.slug AS area_slug
        FROM links l
        LEFT JOIN areas a ON a.id = l.area_id
        WHERE l.id = :id
        LIMIT 1
    SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();

    return $row !== false ? $row : null;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    $pdo = getDB();

    if ($method === 'GET') {
        $where = [];
        $params = [];

        if (isset($_GET['area_id']) && $_GET['area_id'] !== '') {
            $areaId = parsePositiveInt($_GET['area_id']);
            if ($areaId === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro area_id debe ser un entero positivo.',
                ]);
            }
            $where[] = 'l.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        if (isset($_GET['tool']) && trim((string) $_GET['tool']) !== '') {
            $where[] = 'l.tool = :tool';
            $params[':tool'] = trim((string) $_GET['tool']);
        }

        if (isset($_GET['q']) && trim((string) $_GET['q']) !== '') {
            $pattern = '%' . escapeLike(trim((string) $_GET['q'])) . '%';
            $where[] = "(l.title LIKE :q_title ESCAPE '!' OR l.tool LIKE :q_tool ESCAPE '!' OR l.url LIKE :q_url ESCAPE '!' OR l.notes LIKE :q_notes ESCAPE '!')";
            $params[':q_title'] = $pattern;
            $params[':q_tool'] = $pattern;
            $params[':q_url'] = $pattern;
            $params[':q_notes'] = $pattern;
        }

        $sql = <<<SQL
            SELECT
                l.id,
                l.area_id,
                l.title,
                l.tool,
                l.url,
                l.notes,
                l.created_at,
                a.name AS area_name,
                a.color AS area_color,
                a.slug AS area_slug
            FROM links l
            LEFT JOIN areas a ON a.id = l.area_id
        SQL;

        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }

        $sql .= ' ORDER BY l.created_at DESC, l.id DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        sendJson(200, [
            'status' => 'ok',
            'data' => $stmt->fetchAll(),
        ]);
    }

    if ($method === 'POST') {
        $body = readJsonBody();
        $title = isset($body['title']) && is_string($body['title']) ? trim($body['title']) : '';

        if ($title === '' || mb_strlen($title) > 255) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'El título es obligatorio y no puede superar los 255 caracteres.',
            ]);
        }

        $url = validateUrl($body['url'] ?? null);
        $areaId = parseNullableAreaId($pdo, $body['area_id'] ?? null);
        $tool = parseNullableTool($body['tool'] ?? null);
        $notes = parseNullableNotes($body['notes'] ?? null);

        $stmt = $pdo->prepare(
            'INSERT INTO links (area_id, title, tool, url, notes)
             VALUES (:area_id, :title, :tool, :url, :notes)'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':title' => $title,
            ':tool' => $tool,
            ':url' => $url,
            ':notes' => $notes,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $createdLink = fetchLinkById($pdo, $newId);

        sendJson(201, [
            'status' => 'ok',
            'data' => $createdLink,
        ]);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = readJsonBody();
        $id = resolveLinkId($body);

        if (fetchLinkById($pdo, $id) === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Enlace no encontrado.',
            ]);
        }

        $setClauses = [];
        $params = [':id' => $id];

        if (array_key_exists('title', $body)) {
            $title = is_string($body['title']) ? trim($body['title']) : '';
            if ($title === '' || mb_strlen($title) > 255) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El título es obligatorio y no puede superar los 255 caracteres.',
                ]);
            }
            $setClauses[] = 'title = :title';
            $params[':title'] = $title;
        }

        if (array_key_exists('url', $body)) {
            $setClauses[] = 'url = :url';
            $params[':url'] = validateUrl($body['url']);
        }

        if (array_key_exists('area_id', $body)) {
            $setClauses[] = 'area_id = :area_id';
            $params[':area_id'] = parseNullableAreaId($pdo, $body['area_id']);
        }

        if (array_key_exists('tool', $body)) {
            $setClauses[] = 'tool = :tool';
            $params[':tool'] = parseNullableTool($body['tool']);
        }

        if (array_key_exists('notes', $body)) {
            $setClauses[] = 'notes = :notes';
            $params[':notes'] = parseNullableNotes($body['notes']);
        }

        if ($setClauses === []) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'No se enviaron campos válidos para actualizar.',
            ]);
        }

        $sql = 'UPDATE links SET ' . implode(', ', $setClauses) . ' WHERE id = :id';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $updatedLink = fetchLinkById($pdo, $id);

        sendJson(200, [
            'status' => 'ok',
            'data' => $updatedLink,
        ]);
    }

    if ($method === 'DELETE') {
        $body = readJsonBody();
        $id = resolveLinkId($body);

        $stmt = $pdo->prepare('DELETE FROM links WHERE id = :id');
        $stmt->execute([':id' => $id]);

        if ($stmt->rowCount() === 0) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Enlace no encontrado.',
            ]);
        }

        sendJson(200, [
            'status' => 'ok',
            'data' => [
                'id' => $id,
                'deleted' => true,
            ],
        ]);
    }

    sendJson(405, [
        'status' => 'error',
        'message' => 'Method not allowed',
    ]);
} catch (Throwable $e) {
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
