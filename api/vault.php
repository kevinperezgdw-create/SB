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
            'message' => 'El espacio seleccionado no es válido.',
        ]);
    }

    return $areaId;
}

function resolveItemId(array $body): int
{
    $rawId = $_GET['id'] ?? ($body['id'] ?? null);
    $id = parsePositiveInt($rawId);
    if ($id === null) {
        sendJson(400, [
            'status' => 'error',
            'message' => 'Se requiere un id de credencial válido.',
        ]);
    }

    return $id;
}

function validateBase64Field(mixed $raw, string $fieldName, int $maxLen): string
{
    if (!is_string($raw)) {
        sendJson(400, [
            'status' => 'error',
            'message' => sprintf('El campo %s es obligatorio.', $fieldName),
        ]);
    }

    $value = trim($raw);
    if ($value === '' || strlen($value) > $maxLen || !preg_match('/^[A-Za-z0-9+\/=]+$/', $value)) {
        sendJson(400, [
            'status' => 'error',
            'message' => sprintf('El campo %s no tiene un formato cifrado válido.', $fieldName),
        ]);
    }

    return $value;
}

function fetchVaultMeta(PDO $pdo): ?array
{
    $stmt = $pdo->prepare(
        'SELECT id, kdf_salt, kdf_iterations, verifier_iv, verifier_ct, updated_at
         FROM vault_meta
         WHERE id = 1
         LIMIT 1'
    );
    $stmt->execute();
    $row = $stmt->fetch();

    if ($row === false) {
        return null;
    }

    $row['id'] = (int) $row['id'];
    $row['kdf_iterations'] = (int) $row['kdf_iterations'];

    return $row;
}

function fetchVaultItemById(PDO $pdo, int $id): ?array
{
    $stmt = $pdo->prepare(
        'SELECT v.id, v.area_id, a.name AS area_name, a.color AS area_color,
                v.iv, v.ciphertext, v.created_at, v.updated_at
         FROM vault_items v
         LEFT JOIN areas a ON a.id = v.area_id
         WHERE v.id = :id
         LIMIT 1'
    );
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();

    if ($row === false) {
        return null;
    }

    $row['id'] = (int) $row['id'];
    $row['area_id'] = $row['area_id'] !== null ? (int) $row['area_id'] : null;

    return $row;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    $pdo = getDB();

    if ($method === 'GET') {
        $meta = fetchVaultMeta($pdo);
        $stmt = $pdo->prepare(
            'SELECT v.id, v.area_id, a.name AS area_name, a.color AS area_color,
                    v.iv, v.ciphertext, v.created_at, v.updated_at
             FROM vault_items v
             LEFT JOIN areas a ON a.id = v.area_id
             ORDER BY v.updated_at DESC, v.id DESC'
        );
        $stmt->execute();
        $items = $stmt->fetchAll();

        foreach ($items as &$item) {
            $item['id'] = (int) $item['id'];
            $item['area_id'] = $item['area_id'] !== null ? (int) $item['area_id'] : null;
        }
        unset($item);

        sendJson(200, [
            'status' => 'ok',
            'data' => [
                'configured' => $meta !== null,
                'meta' => $meta,
                'items' => $items,
            ],
        ]);
    }

    if ($method === 'POST') {
        $body = readJsonBody();
        $action = (string) ($body['action'] ?? ($_GET['action'] ?? ''));

        if ($action === 'setup') {
            if (fetchVaultMeta($pdo) !== null) {
                sendJson(409, [
                    'status' => 'error',
                    'message' => 'La bóveda ya fue configurada.',
                ]);
            }

            $salt = validateBase64Field($body['kdf_salt'] ?? null, 'kdf_salt', 64);
            $rawIterations = $body['kdf_iterations'] ?? 250000;
            $iterations = is_int($rawIterations)
                ? $rawIterations
                : (is_string($rawIterations) && ctype_digit($rawIterations) ? (int) $rawIterations : 0);

            if ($iterations < 100000 || $iterations > 2000000) {
                sendJson(400, [
                    'status' => 'error',
                    'message' => 'El número de iteraciones KDF no es válido.',
                ]);
            }

            $verifierIv = validateBase64Field($body['verifier_iv'] ?? null, 'verifier_iv', 64);
            $verifierCt = validateBase64Field($body['verifier_ct'] ?? null, 'verifier_ct', 4096);

            $stmt = $pdo->prepare(
                'INSERT INTO vault_meta (id, kdf_salt, kdf_iterations, verifier_iv, verifier_ct)
                 VALUES (1, :salt, :iters, :iv, :ct)'
            );
            $stmt->execute([
                ':salt' => $salt,
                ':iters' => $iterations,
                ':iv' => $verifierIv,
                ':ct' => $verifierCt,
            ]);

            sendJson(201, [
                'status' => 'ok',
                'data' => [
                    'configured' => true,
                    'meta' => fetchVaultMeta($pdo),
                ],
            ]);
        }

        if (fetchVaultMeta($pdo) === null) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'Debes configurar la contraseña maestra antes de guardar credenciales.',
            ]);
        }

        $areaId = parseNullableAreaId($pdo, $body['area_id'] ?? null);
        $iv = validateBase64Field($body['iv'] ?? null, 'iv', 64);
        $ciphertext = validateBase64Field($body['ciphertext'] ?? null, 'ciphertext', 500000);

        $stmt = $pdo->prepare(
            'INSERT INTO vault_items (area_id, iv, ciphertext)
             VALUES (:area_id, :iv, :ciphertext)'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':iv' => $iv,
            ':ciphertext' => $ciphertext,
        ]);

        $newId = (int) $pdo->lastInsertId();

        sendJson(201, [
            'status' => 'ok',
            'data' => fetchVaultItemById($pdo, $newId),
        ]);
    }

    if ($method === 'PATCH' || $method === 'PUT') {
        $body = readJsonBody();
        $id = resolveItemId($body);

        $existing = fetchVaultItemById($pdo, $id);
        if ($existing === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Credencial no encontrada.',
            ]);
        }

        $areaId = array_key_exists('area_id', $body)
            ? parseNullableAreaId($pdo, $body['area_id'])
            : $existing['area_id'];
        $iv = validateBase64Field($body['iv'] ?? null, 'iv', 64);
        $ciphertext = validateBase64Field($body['ciphertext'] ?? null, 'ciphertext', 500000);

        $stmt = $pdo->prepare(
            'UPDATE vault_items
             SET area_id = :area_id, iv = :iv, ciphertext = :ciphertext
             WHERE id = :id'
        );
        $stmt->execute([
            ':area_id' => $areaId,
            ':iv' => $iv,
            ':ciphertext' => $ciphertext,
            ':id' => $id,
        ]);

        sendJson(200, [
            'status' => 'ok',
            'data' => fetchVaultItemById($pdo, $id),
        ]);
    }

    if ($method === 'DELETE') {
        $body = readJsonBody();
        $id = resolveItemId($body);

        $existing = fetchVaultItemById($pdo, $id);
        if ($existing === null) {
            sendJson(404, [
                'status' => 'error',
                'message' => 'Credencial no encontrada.',
            ]);
        }

        $stmt = $pdo->prepare('DELETE FROM vault_items WHERE id = :id');
        $stmt->execute([':id' => $id]);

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
