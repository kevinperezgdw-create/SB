<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/config/auth.php';
requireAuthApi();

require_once dirname(__DIR__) . '/config/db.php';

const ALLOWED_STATUSES = ['inbox', 'pending', 'in_progress', 'waiting', 'review', 'done'];
const ALLOWED_PRIORITIES = ['high', 'medium', 'low'];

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

function isValidDate(string $value): bool
{
    $dt = DateTimeImmutable::createFromFormat('Y-m-d', $value);
    return $dt !== false && $dt->format('Y-m-d') === $value;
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

function parseBoolFlag(mixed $raw): ?int
{
    if (is_bool($raw)) {
        return $raw ? 1 : 0;
    }

    if (is_int($raw)) {
        return ($raw === 0 || $raw === 1) ? $raw : null;
    }

    if (is_string($raw)) {
        $trimmed = strtolower(trim($raw));
        if ($trimmed === '1' || $trimmed === 'true') {
            return 1;
        }
        if ($trimmed === '0' || $trimmed === 'false') {
            return 0;
        }
    }

    return null;
}

function parseNonNegativeInt(mixed $raw): ?int
{
    if (is_int($raw)) {
        return $raw >= 0 ? $raw : null;
    }

    if (is_string($raw) && ctype_digit(trim($raw))) {
        return (int) trim($raw);
    }

    return null;
}

function normalizeTaskRow(array $row): array
{
    $row['id'] = (int) $row['id'];
    $row['area_id'] = $row['area_id'] !== null ? (int) $row['area_id'] : null;
    $row['is_unplanned'] = (int) ($row['is_unplanned'] ?? 0);
    $row['focus_minutes'] = (int) ($row['focus_minutes'] ?? 0);
    return $row;
}

function fetchTaskById(PDO $pdo, int $id): ?array
{
    $sql = <<<SQL
        SELECT
            t.id,
            t.area_id,
            t.title,
            t.status,
            t.priority,
            t.due_date,
            t.details,
            t.is_unplanned,
            t.focus_minutes,
            t.created_at,
            t.updated_at,
            a.name AS area_name,
            a.color AS area_color,
            a.slug AS area_slug
        FROM tasks t
        LEFT JOIN areas a ON a.id = t.area_id
        WHERE t.id = :id
        LIMIT 1
    SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();

    return $row !== false ? normalizeTaskRow($row) : null;
}

function resolveTaskId(array $body): int
{
    $rawId = $_GET['id'] ?? ($body['id'] ?? null);
    $id = parsePositiveInt($rawId);
    if ($id === null) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Se requiere un id de tarea válido.',
        ]);
    }

    return $id;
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
            'message' => 'El espacio seleccionado no es válido.',
        ]);
    }

    return $areaId;
}

function parseNullableDueDate(mixed $raw): ?string
{
    if ($raw === null || $raw === '') {
        return null;
    }

    if (!is_string($raw) || !isValidDate(trim($raw))) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'La fecha límite debe tener formato YYYY-MM-DD.',
        ]);
    }

    return trim($raw);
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
            $where[] = 't.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        if (isset($_GET['status']) && $_GET['status'] !== '') {
            $status = (string) $_GET['status'];
            if (!in_array($status, ALLOWED_STATUSES, true)) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro status no es válido.',
                ]);
            }
            $where[] = 't.status = :status';
            $params[':status'] = $status;
        }

        if (isset($_GET['priority']) && $_GET['priority'] !== '') {
            $priority = (string) $_GET['priority'];
            if (!in_array($priority, ALLOWED_PRIORITIES, true)) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro priority no es válido.',
                ]);
            }
            $where[] = 't.priority = :priority';
            $params[':priority'] = $priority;
        }

        if (isset($_GET['is_unplanned']) && $_GET['is_unplanned'] !== '') {
            $isUnplanned = parseBoolFlag($_GET['is_unplanned']);
            if ($isUnplanned === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro is_unplanned debe ser 0 o 1.',
                ]);
            }
            $where[] = 't.is_unplanned = :is_unplanned';
            $params[':is_unplanned'] = $isUnplanned;
        }

        $sql = <<<SQL
            SELECT
                t.id,
                t.area_id,
                t.title,
                t.status,
                t.priority,
                t.due_date,
                t.details,
                t.is_unplanned,
                t.focus_minutes,
                t.created_at,
                t.updated_at,
                a.name AS area_name,
                a.color AS area_color,
                a.slug AS area_slug
            FROM tasks t
            LEFT JOIN areas a ON a.id = t.area_id
        SQL;

        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }

        $sql .= " ORDER BY (t.due_date IS NULL) ASC, t.due_date ASC, FIELD(t.priority, 'high', 'medium', 'low') ASC, t.updated_at DESC, t.id DESC";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = array_map('normalizeTaskRow', $stmt->fetchAll());

        sendJson(200, [
            'status' => 'ok',
            'data' => $rows,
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

        $areaId = parseNullableAreaId($pdo, $body['area_id'] ?? null);

        $status = isset($body['status']) && is_string($body['status']) && $body['status'] !== ''
            ? $body['status']
            : 'pending';
        if (!in_array($status, ALLOWED_STATUSES, true)) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'El estado de la tarea no es válido.',
            ]);
        }

        $priority = isset($body['priority']) && is_string($body['priority']) && $body['priority'] !== ''
            ? $body['priority']
            : 'medium';
        if (!in_array($priority, ALLOWED_PRIORITIES, true)) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'La prioridad de la tarea no es válida.',
            ]);
        }

        $dueDate = parseNullableDueDate($body['due_date'] ?? null);

        $details = null;
        if (array_key_exists('details', $body) && $body['details'] !== null) {
            if (!is_string($body['details'])) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'Los detalles deben ser texto.',
                ]);
            }
            $trimmedDetails = trim($body['details']);
            $details = $trimmedDetails !== '' ? $trimmedDetails : null;
        }

        $isUnplanned = 0;
        if (array_key_exists('is_unplanned', $body)) {
            $parsedFlag = parseBoolFlag($body['is_unplanned']);
            if ($parsedFlag === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El campo is_unplanned debe ser 0 o 1.',
                ]);
            }
            $isUnplanned = $parsedFlag;
        }

        $focusMinutes = 0;
        if (array_key_exists('focus_minutes', $body)) {
            $parsedMinutes = parseNonNegativeInt($body['focus_minutes']);
            if ($parsedMinutes === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El campo focus_minutes debe ser un entero mayor o igual a 0.',
                ]);
            }
            $focusMinutes = $parsedMinutes;
        }

        $stmt = $pdo->prepare(
            'INSERT INTO tasks (area_id, title, status, priority, due_date, details, is_unplanned, focus_minutes)
             VALUES (:area_id, :title, :status, :priority, :due_date, :details, :is_unplanned, :focus_minutes)'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':title' => $title,
            ':status' => $status,
            ':priority' => $priority,
            ':due_date' => $dueDate,
            ':details' => $details,
            ':is_unplanned' => $isUnplanned,
            ':focus_minutes' => $focusMinutes,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $createdTask = fetchTaskById($pdo, $newId);

        sendJson(201, [
            'status' => 'ok',
            'data' => $createdTask,
        ]);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = readJsonBody();
        $id = resolveTaskId($body);

        if (fetchTaskById($pdo, $id) === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Tarea no encontrada.',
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

        if (array_key_exists('area_id', $body)) {
            $setClauses[] = 'area_id = :area_id';
            $params[':area_id'] = parseNullableAreaId($pdo, $body['area_id']);
        }

        if (array_key_exists('status', $body)) {
            $status = is_string($body['status']) ? $body['status'] : '';
            if (!in_array($status, ALLOWED_STATUSES, true)) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El estado de la tarea no es válido.',
                ]);
            }
            $setClauses[] = 'status = :status';
            $params[':status'] = $status;
        }

        if (array_key_exists('priority', $body)) {
            $priority = is_string($body['priority']) ? $body['priority'] : '';
            if (!in_array($priority, ALLOWED_PRIORITIES, true)) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'La prioridad de la tarea no es válida.',
                ]);
            }
            $setClauses[] = 'priority = :priority';
            $params[':priority'] = $priority;
        }

        if (array_key_exists('due_date', $body)) {
            $setClauses[] = 'due_date = :due_date';
            $params[':due_date'] = parseNullableDueDate($body['due_date']);
        }

        if (array_key_exists('details', $body)) {
            if ($body['details'] !== null && !is_string($body['details'])) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'Los detalles deben ser texto.',
                ]);
            }
            $trimmedDetails = $body['details'] !== null ? trim($body['details']) : '';
            $setClauses[] = 'details = :details';
            $params[':details'] = $trimmedDetails !== '' ? $trimmedDetails : null;
        }

        if (array_key_exists('is_unplanned', $body)) {
            $parsedFlag = parseBoolFlag($body['is_unplanned']);
            if ($parsedFlag === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El campo is_unplanned debe ser 0 o 1.',
                ]);
            }
            $setClauses[] = 'is_unplanned = :is_unplanned';
            $params[':is_unplanned'] = $parsedFlag;
        }

        if (array_key_exists('add_focus_minutes', $body)) {
            $delta = parsePositiveInt($body['add_focus_minutes']);
            if ($delta === null || $delta > 1440) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El incremento add_focus_minutes debe estar entre 1 y 1440.',
                ]);
            }
            $setClauses[] = 'focus_minutes = focus_minutes + :add_focus_minutes';
            $params[':add_focus_minutes'] = $delta;
        } elseif (array_key_exists('focus_minutes', $body)) {
            $parsedMinutes = parseNonNegativeInt($body['focus_minutes']);
            if ($parsedMinutes === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El campo focus_minutes debe ser un entero mayor o igual a 0.',
                ]);
            }
            $setClauses[] = 'focus_minutes = :focus_minutes';
            $params[':focus_minutes'] = $parsedMinutes;
        }

        if ($setClauses === []) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'No se enviaron campos válidos para actualizar.',
            ]);
        }

        $sql = 'UPDATE tasks SET ' . implode(', ', $setClauses) . ' WHERE id = :id';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $updatedTask = fetchTaskById($pdo, $id);

        sendJson(200, [
            'status' => 'ok',
            'data' => $updatedTask,
        ]);
    }

    if ($method === 'DELETE') {
        $body = readJsonBody();
        $id = resolveTaskId($body);

        $stmt = $pdo->prepare('DELETE FROM tasks WHERE id = :id');
        $stmt->execute([':id' => $id]);

        if ($stmt->rowCount() === 0) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Tarea no encontrada.',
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
