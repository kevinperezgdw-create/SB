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

function resolveNotebookId(array $body): int
{
    $rawId = $_GET['id'] ?? ($body['id'] ?? null);
    $id = parsePositiveInt($rawId);
    if ($id === null) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Se requiere un id de cuaderno válido.',
        ]);
    }

    return $id;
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

function validateNotebookTitle(mixed $raw): string
{
    $title = is_string($raw) ? trim($raw) : '';
    if ($title === '' || mb_strlen($title) > 150) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'El título del cuaderno es obligatorio y no puede superar los 150 caracteres.',
        ]);
    }

    return $title;
}

function parseNullableDescription(mixed $raw): ?string
{
    if ($raw === null || $raw === '') {
        return null;
    }

    if (!is_string($raw)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'La descripción debe ser texto.',
        ]);
    }

    $description = trim($raw);
    if ($description === '') {
        return null;
    }

    if (mb_strlen($description) > 255) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'La descripción no puede superar los 255 caracteres.',
        ]);
    }

    return $description;
}

function fetchNotebookById(PDO $pdo, int $id): ?array
{
    $sql = <<<SQL
        SELECT
            nb.id,
            nb.area_id,
            nb.title,
            nb.description,
            nb.created_at,
            nb.updated_at,
            a.name AS area_name,
            a.color AS area_color,
            a.slug AS area_slug,
            COUNT(n.id) AS pages_count
        FROM notebooks nb
        LEFT JOIN areas a ON a.id = nb.area_id
        LEFT JOIN notes n ON n.notebook_id = nb.id
        WHERE nb.id = :id
        GROUP BY
            nb.id,
            nb.area_id,
            nb.title,
            nb.description,
            nb.created_at,
            nb.updated_at,
            a.name,
            a.color,
            a.slug
        LIMIT 1
    SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();

    if ($row === false) {
        return null;
    }

    $row['pages_count'] = (int) $row['pages_count'];
    return $row;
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
            $where[] = 'nb.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        $sql = <<<SQL
            SELECT
                nb.id,
                nb.area_id,
                nb.title,
                nb.description,
                nb.created_at,
                nb.updated_at,
                a.name AS area_name,
                a.color AS area_color,
                a.slug AS area_slug,
                COUNT(n.id) AS pages_count
            FROM notebooks nb
            LEFT JOIN areas a ON a.id = nb.area_id
            LEFT JOIN notes n ON n.notebook_id = nb.id
        SQL;

        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }

        $sql .= <<<SQL
            GROUP BY
                nb.id,
                nb.area_id,
                nb.title,
                nb.description,
                nb.created_at,
                nb.updated_at,
                a.name,
                a.color,
                a.slug
            ORDER BY nb.updated_at DESC, nb.id DESC
        SQL;

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['pages_count'] = (int) $row['pages_count'];
        }
        unset($row);

        sendJson(200, [
            'status' => 'ok',
            'data' => $rows,
        ]);
    }

    if ($method === 'POST') {
        $body = readJsonBody();
        $title = validateNotebookTitle($body['title'] ?? null);
        $areaId = parseNullableAreaId($pdo, $body['area_id'] ?? null);
        $description = parseNullableDescription($body['description'] ?? null);

        $stmt = $pdo->prepare(
            'INSERT INTO notebooks (area_id, title, description)
             VALUES (:area_id, :title, :description)'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':title' => $title,
            ':description' => $description,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $created = fetchNotebookById($pdo, $newId);

        sendJson(201, [
            'status' => 'ok',
            'data' => $created,
        ]);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = readJsonBody();
        $id = resolveNotebookId($body);

        if (fetchNotebookById($pdo, $id) === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Cuaderno no encontrado.',
            ]);
        }

        $setClauses = [];
        $params = [':id' => $id];

        if (array_key_exists('title', $body)) {
            $setClauses[] = 'title = :title';
            $params[':title'] = validateNotebookTitle($body['title']);
        }

        if (array_key_exists('area_id', $body)) {
            $setClauses[] = 'area_id = :area_id';
            $params[':area_id'] = parseNullableAreaId($pdo, $body['area_id']);
        }

        if (array_key_exists('description', $body)) {
            $setClauses[] = 'description = :description';
            $params[':description'] = parseNullableDescription($body['description']);
        }

        if ($setClauses === []) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'No se enviaron campos válidos para actualizar.',
            ]);
        }

        $sql = 'UPDATE notebooks SET ' . implode(', ', $setClauses) . ' WHERE id = :id';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $updated = fetchNotebookById($pdo, $id);

        sendJson(200, [
            'status' => 'ok',
            'data' => $updated,
        ]);
    }

    if ($method === 'DELETE') {
        $body = readJsonBody();
        $id = resolveNotebookId($body);

        $stmt = $pdo->prepare('DELETE FROM notebooks WHERE id = :id');
        $stmt->execute([':id' => $id]);

        if ($stmt->rowCount() === 0) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Cuaderno no encontrado.',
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
