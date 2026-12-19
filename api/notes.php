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

function notebookExists(PDO $pdo, int $notebookId): bool
{
    $stmt = $pdo->prepare('SELECT 1 FROM notebooks WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $notebookId]);
    return $stmt->fetchColumn() !== false;
}

function parseNullableNotebookId(PDO $pdo, mixed $raw): ?int
{
    if ($raw === null || $raw === '') {
        return null;
    }

    $notebookId = parsePositiveInt($raw);
    if ($notebookId === null || !notebookExists($pdo, $notebookId)) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'El cuaderno seleccionado no es válido.',
        ]);
    }

    return $notebookId;
}

function parseBooleanFlag(mixed $raw, string $fieldName = 'is_pinned'): int
{
    if (is_bool($raw)) {
        return $raw ? 1 : 0;
    }

    if (is_int($raw) && ($raw === 0 || $raw === 1)) {
        return $raw;
    }

    if (is_string($raw) && ($raw === '0' || $raw === '1')) {
        return (int) $raw;
    }

    sendJson(400, [
        'status' => 'error',
        'message' => "El campo {$fieldName} debe ser booleano o 0/1.",
    ]);
}

function buildQuickNoteTitle(string $contentMd): string
{
    $lines = preg_split('/\R/u', $contentMd) ?: [];
    foreach ($lines as $line) {
        $clean = trim($line);
        if ($clean === '') {
            continue;
        }
        $clean = preg_replace('/^[#>*`\-\[\]xX\s]+/u', '', $clean) ?? $clean;
        $clean = preg_replace('/\s+/u', ' ', trim($clean)) ?? '';
        if ($clean !== '') {
            if (mb_strlen($clean) > 60) {
                return rtrim(mb_substr($clean, 0, 57)) . '...';
            }
            return $clean;
        }
    }

    return 'Nota rápida ' . date('Y-m-d H:i');
}

function escapeLike(string $value): string
{
    return str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value);
}

function slugify(string $title): string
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

    $normalized = strtr($title, $map);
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
        return 'nota';
    }

    return substr($normalized, 0, 175);
}

function slugExists(PDO $pdo, string $slug, ?int $excludeId = null): bool
{
    if ($excludeId !== null) {
        $stmt = $pdo->prepare('SELECT 1 FROM notes WHERE slug = :slug AND id <> :exclude_id LIMIT 1');
        $stmt->execute([
            ':slug' => $slug,
            ':exclude_id' => $excludeId,
        ]);
    } else {
        $stmt = $pdo->prepare('SELECT 1 FROM notes WHERE slug = :slug LIMIT 1');
        $stmt->execute([':slug' => $slug]);
    }

    return $stmt->fetchColumn() !== false;
}

function generateUniqueSlug(PDO $pdo, string $title, ?int $excludeId = null): string
{
    $base = slugify($title);
    $candidate = $base;
    $suffix = 2;

    while (slugExists($pdo, $candidate, $excludeId)) {
        $suffixStr = '-' . $suffix;
        $maxBaseLen = 191 - strlen($suffixStr);
        $candidate = substr($base, 0, $maxBaseLen) . $suffixStr;
        $suffix++;
    }

    return $candidate;
}

function fetchNoteById(PDO $pdo, int $id): ?array
{
    $sql = <<<SQL
        SELECT
            n.id,
            n.area_id,
            n.notebook_id,
            n.title,
            n.slug,
            n.content_md,
            n.is_pinned,
            n.is_quick,
            n.created_at,
            n.updated_at,
            a.name AS area_name,
            a.color AS area_color,
            a.slug AS area_slug,
            nb.title AS notebook_title
        FROM notes n
        LEFT JOIN areas a ON a.id = n.area_id
        LEFT JOIN notebooks nb ON nb.id = n.notebook_id
        WHERE n.id = :id
        LIMIT 1
    SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();

    if ($row === false) {
        return null;
    }

    $row['is_pinned'] = (int) $row['is_pinned'];
    $row['is_quick'] = (int) $row['is_quick'];
    return $row;
}

function fetchNoteBySlug(PDO $pdo, string $slug): ?array
{
    $sql = <<<SQL
        SELECT
            n.id,
            n.area_id,
            n.notebook_id,
            n.title,
            n.slug,
            n.content_md,
            n.is_pinned,
            n.is_quick,
            n.created_at,
            n.updated_at,
            a.name AS area_name,
            a.color AS area_color,
            a.slug AS area_slug,
            nb.title AS notebook_title
        FROM notes n
        LEFT JOIN areas a ON a.id = n.area_id
        LEFT JOIN notebooks nb ON nb.id = n.notebook_id
        WHERE n.slug = :slug
        LIMIT 1
    SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':slug' => $slug]);
    $row = $stmt->fetch();

    if ($row === false) {
        return null;
    }

    $row['is_pinned'] = (int) $row['is_pinned'];
    $row['is_quick'] = (int) $row['is_quick'];
    return $row;
}

function fetchBacklinks(PDO $pdo, int $noteId, string $title, string $slug): array
{
    $escapedTitle = escapeLike($title);
    $escapedSlug = escapeLike($slug);

    $sql = <<<SQL
        SELECT id, title, slug
        FROM notes
        WHERE id <> :self_id
          AND (
              content_md LIKE :p_title ESCAPE '!'
              OR content_md LIKE :p_title_alias ESCAPE '!'
              OR content_md LIKE :p_slug ESCAPE '!'
              OR content_md LIKE :p_slug_alias ESCAPE '!'
          )
        ORDER BY is_pinned DESC, updated_at DESC, id DESC
    SQL;

    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':self_id' => $noteId,
        ':p_title' => '%[[' . $escapedTitle . ']]%',
        ':p_title_alias' => '%[[' . $escapedTitle . '|%',
        ':p_slug' => '%[[' . $escapedSlug . ']]%',
        ':p_slug_alias' => '%[[' . $escapedSlug . '|%',
    ]);

    return $stmt->fetchAll();
}

function resolveNoteId(array $body): int
{
    $rawId = $_GET['id'] ?? ($body['id'] ?? null);
    $id = parsePositiveInt($rawId);
    if ($id === null) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Se requiere un id de nota válido.',
        ]);
    }

    return $id;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    $pdo = getDB();

    if ($method === 'GET') {
        if (array_key_exists('id', $_GET)) {
            $id = parsePositiveInt($_GET['id']);
            if ($id === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El parámetro id debe ser un entero positivo.',
                ]);
            }

            $note = fetchNoteById($pdo, $id);
            if ($note === null) {
                sendJson(404, [
                    'status' => 'error',
                    'message' => 'Nota no encontrada.',
                ]);
            }

            $note['backlinks'] = fetchBacklinks(
                $pdo,
                (int) $note['id'],
                (string) $note['title'],
                (string) $note['slug']
            );

            sendJson(200, [
                'status' => 'ok',
                'data' => $note,
            ]);
        }

        if (array_key_exists('slug', $_GET)) {
            $slug = trim((string) $_GET['slug']);
            if ($slug === '') {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El parámetro slug no puede estar vacío.',
                ]);
            }

            $note = fetchNoteBySlug($pdo, $slug);
            if ($note === null) {
                sendJson(404, [
                    'status' => 'error',
                    'message' => 'Nota no encontrada.',
                ]);
            }

            $note['backlinks'] = fetchBacklinks(
                $pdo,
                (int) $note['id'],
                (string) $note['title'],
                (string) $note['slug']
            );

            sendJson(200, [
                'status' => 'ok',
                'data' => $note,
            ]);
        }

        $where = [];
        $params = [];

        $isQuickFilter = 0;
        if (isset($_GET['is_quick']) && $_GET['is_quick'] !== '') {
            $rawQuick = (string) $_GET['is_quick'];
            if ($rawQuick !== '0' && $rawQuick !== '1') {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro is_quick debe ser 0 o 1.',
                ]);
            }
            $isQuickFilter = (int) $rawQuick;
        }
        $where[] = 'n.is_quick = :is_quick';
        $params[':is_quick'] = $isQuickFilter;

        if (isset($_GET['area_id']) && $_GET['area_id'] !== '') {
            $areaId = parsePositiveInt($_GET['area_id']);
            if ($areaId === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro area_id debe ser un entero positivo.',
                ]);
            }
            $where[] = 'n.area_id = :area_id';
            $params[':area_id'] = $areaId;
        }

        if (isset($_GET['notebook_id']) && $_GET['notebook_id'] !== '') {
            $notebookId = parsePositiveInt($_GET['notebook_id']);
            if ($notebookId === null) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El filtro notebook_id debe ser un entero positivo.',
                ]);
            }
            $where[] = 'n.notebook_id = :notebook_id';
            $params[':notebook_id'] = $notebookId;
        }

        if (isset($_GET['q']) && trim((string) $_GET['q']) !== '') {
            $pattern = '%' . escapeLike(trim((string) $_GET['q'])) . '%';
            $where[] = "(n.title LIKE :q_title ESCAPE '!' OR n.content_md LIKE :q_content ESCAPE '!')";
            $params[':q_title'] = $pattern;
            $params[':q_content'] = $pattern;
        }

        $sql = <<<SQL
            SELECT
                n.id,
                n.area_id,
                n.notebook_id,
                n.title,
                n.slug,
                n.content_md,
                n.is_pinned,
                n.is_quick,
                n.created_at,
                n.updated_at,
                a.name AS area_name,
                a.color AS area_color,
                a.slug AS area_slug,
                nb.title AS notebook_title
            FROM notes n
            LEFT JOIN areas a ON a.id = n.area_id
            LEFT JOIN notebooks nb ON nb.id = n.notebook_id
        SQL;

        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }

        $sql .= $isQuickFilter === 1
            ? ' ORDER BY n.created_at DESC, n.id DESC'
            : ' ORDER BY n.is_pinned DESC, n.updated_at DESC, n.id DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['is_pinned'] = (int) $row['is_pinned'];
            $row['is_quick'] = (int) $row['is_quick'];
        }
        unset($row);

        sendJson(200, [
            'status' => 'ok',
            'data' => $rows,
        ]);
    }

    if ($method === 'POST') {
        $body = readJsonBody();

        $isQuick = array_key_exists('is_quick', $body)
            ? parseBooleanFlag($body['is_quick'], 'is_quick')
            : 0;

        $contentMd = '';
        if (array_key_exists('content_md', $body) && $body['content_md'] !== null) {
            if (!is_string($body['content_md'])) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El contenido Markdown debe ser texto.',
                ]);
            }
            $contentMd = $body['content_md'];
        }

        $title = isset($body['title']) && is_string($body['title']) ? trim($body['title']) : '';

        if ($isQuick === 1) {
            if ($title === '' && trim($contentMd) === '') {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'Escribe al menos un título o contenido para la nota rápida.',
                ]);
            }
            if ($title === '') {
                $title = buildQuickNoteTitle($contentMd);
            }
        }

        if ($title === '' || mb_strlen($title) > 255) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'El título es obligatorio y no puede superar los 255 caracteres.',
            ]);
        }

        $areaId = parseNullableAreaId($pdo, $body['area_id'] ?? null);
        $notebookId = parseNullableNotebookId($pdo, $body['notebook_id'] ?? null);

        $isPinned = array_key_exists('is_pinned', $body)
            ? parseBooleanFlag($body['is_pinned'], 'is_pinned')
            : 0;

        $slug = generateUniqueSlug($pdo, $title);

        $stmt = $pdo->prepare(
            'INSERT INTO notes (area_id, notebook_id, title, slug, content_md, is_pinned, is_quick)
             VALUES (:area_id, :notebook_id, :title, :slug, :content_md, :is_pinned, :is_quick)'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':notebook_id' => $notebookId,
            ':title' => $title,
            ':slug' => $slug,
            ':content_md' => $contentMd,
            ':is_pinned' => $isPinned,
            ':is_quick' => $isQuick,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $createdNote = fetchNoteById($pdo, $newId);
        if ($createdNote !== null) {
            $createdNote['backlinks'] = fetchBacklinks(
                $pdo,
                $newId,
                (string) $createdNote['title'],
                (string) $createdNote['slug']
            );
        }

        sendJson(201, [
            'status' => 'ok',
            'data' => $createdNote,
        ]);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = readJsonBody();
        $id = resolveNoteId($body);

        $existing = fetchNoteById($pdo, $id);
        if ($existing === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Nota no encontrada.',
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

            if ($title !== $existing['title']) {
                $setClauses[] = 'slug = :slug';
                $params[':slug'] = generateUniqueSlug($pdo, $title, $id);
            }
        }

        if (array_key_exists('area_id', $body)) {
            $setClauses[] = 'area_id = :area_id';
            $params[':area_id'] = parseNullableAreaId($pdo, $body['area_id']);
        }

        if (array_key_exists('notebook_id', $body)) {
            $setClauses[] = 'notebook_id = :notebook_id';
            $params[':notebook_id'] = parseNullableNotebookId($pdo, $body['notebook_id']);
        }

        if (array_key_exists('content_md', $body)) {
            if ($body['content_md'] !== null && !is_string($body['content_md'])) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El contenido Markdown debe ser texto.',
                ]);
            }
            $setClauses[] = 'content_md = :content_md';
            $params[':content_md'] = $body['content_md'] ?? '';
        }

        if (array_key_exists('is_pinned', $body)) {
            $setClauses[] = 'is_pinned = :is_pinned';
            $params[':is_pinned'] = parseBooleanFlag($body['is_pinned'], 'is_pinned');
        }

        if (array_key_exists('is_quick', $body)) {
            $setClauses[] = 'is_quick = :is_quick';
            $params[':is_quick'] = parseBooleanFlag($body['is_quick'], 'is_quick');
        }

        if ($setClauses === []) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'No se enviaron campos válidos para actualizar.',
            ]);
        }

        $sql = 'UPDATE notes SET ' . implode(', ', $setClauses) . ' WHERE id = :id';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        $updatedNote = fetchNoteById($pdo, $id);
        if ($updatedNote !== null) {
            $updatedNote['backlinks'] = fetchBacklinks(
                $pdo,
                $id,
                (string) $updatedNote['title'],
                (string) $updatedNote['slug']
            );
        }

        sendJson(200, [
            'status' => 'ok',
            'data' => $updatedNote,
        ]);
    }

    if ($method === 'DELETE') {
        $body = readJsonBody();
        $id = resolveNoteId($body);

        $stmt = $pdo->prepare('DELETE FROM notes WHERE id = :id');
        $stmt->execute([':id' => $id]);

        if ($stmt->rowCount() === 0) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Nota no encontrada.',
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
