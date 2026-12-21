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

function areaExists(PDO $pdo, int $areaId): ?array
{
    $stmt = $pdo->prepare('SELECT id, name, color FROM areas WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $areaId]);
    $row = $stmt->fetch();

    if ($row === false) {
        return null;
    }

    $row['id'] = (int) $row['id'];
    return $row;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method !== 'GET') {
    sendJson(405, [
        'status' => 'error',
        'message' => 'Method not allowed',
    ]);
}

try {
    $pdo = getDB();

    $areaFilterId = null;
    $areaFilterRow = null;
    if (isset($_GET['area_id']) && $_GET['area_id'] !== '') {
        $parsedAreaId = parsePositiveInt($_GET['area_id']);
        if ($parsedAreaId === null) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'El parámetro area_id no es válido.',
            ]);
        }

        $areaFilterRow = areaExists($pdo, $parsedAreaId);
        if ($areaFilterRow === null) {
            sendJson(400, [
                'status' => 'error',
                'message' => 'El espacio seleccionado no existe.',
            ]);
        }
        $areaFilterId = $parsedAreaId;
    }

    $areaWhere = $areaFilterId !== null ? ' WHERE area_id = :area_id' : '';
    $areaAnd = $areaFilterId !== null ? ' AND area_id = :area_id' : '';
    $areaParams = $areaFilterId !== null ? [':area_id' => $areaFilterId] : [];

    // 1. Tareas
    $statusLabels = [
        'inbox' => 'Bandeja de entrada',
        'pending' => 'Pendiente',
        'in_progress' => 'En progreso',
        'waiting' => 'En espera',
        'review' => 'Requiere revisión',
        'done' => 'Terminada',
    ];
    $statusCounts = array_fill_keys(array_keys($statusLabels), 0);

    $stmt = $pdo->prepare("SELECT status, COUNT(*) AS cnt FROM tasks{$areaWhere} GROUP BY status");
    $stmt->execute($areaParams);
    foreach ($stmt->fetchAll() as $row) {
        $st = (string) $row['status'];
        if (array_key_exists($st, $statusCounts)) {
            $statusCounts[$st] = (int) $row['cnt'];
        }
    }

    $tasksTotal = array_sum($statusCounts);
    $tasksDone = $statusCounts['done'];
    $tasksActive = $tasksTotal - $tasksDone;
    $tasksCompletionPct = $tasksTotal > 0 ? round(($tasksDone / $tasksTotal) * 100, 1) : 0.0;

    $byStatus = [];
    foreach ($statusLabels as $key => $label) {
        $cnt = $statusCounts[$key];
        $byStatus[] = [
            'status' => $key,
            'label' => $label,
            'count' => $cnt,
            'percent' => $tasksTotal > 0 ? round(($cnt / $tasksTotal) * 100, 1) : 0.0,
        ];
    }

    $stmt = $pdo->prepare(
        "SELECT
            SUM(CASE WHEN status <> 'done' AND priority = 'high' THEN 1 ELSE 0 END) AS high_active,
            SUM(CASE WHEN area_id IS NULL THEN 1 ELSE 0 END) AS without_space,
            SUM(CASE WHEN is_unplanned = 1 THEN 1 ELSE 0 END) AS unplanned_total,
            SUM(CASE WHEN status <> 'done' AND is_unplanned = 1 THEN 1 ELSE 0 END) AS unplanned_active,
            SUM(CASE WHEN status = 'done' AND is_unplanned = 1 THEN 1 ELSE 0 END) AS unplanned_done,
            SUM(CASE WHEN is_unplanned = 1 THEN focus_minutes ELSE 0 END) AS unplanned_focus_minutes
         FROM tasks{$areaWhere}"
    );
    $stmt->execute($areaParams);
    $taskExtras = $stmt->fetch() ?: [];
    $tasksHighActive = (int) ($taskExtras['high_active'] ?? 0);
    $tasksWithoutSpace = (int) ($taskExtras['without_space'] ?? 0);
    $tasksUnplannedTotal = (int) ($taskExtras['unplanned_total'] ?? 0);
    $tasksUnplannedActive = (int) ($taskExtras['unplanned_active'] ?? 0);
    $tasksUnplannedDone = (int) ($taskExtras['unplanned_done'] ?? 0);
    $tasksUnplannedFocusMinutes = (int) ($taskExtras['unplanned_focus_minutes'] ?? 0);

    // 2. Cuadernos y desglose por Espacio (consultas separadas para evitar producto cartesiano)
    $stmt = $pdo->prepare(
        "SELECT COUNT(*) AS total,
                SUM(CASE WHEN area_id IS NULL THEN 1 ELSE 0 END) AS without_space
         FROM notebooks{$areaWhere}"
    );
    $stmt->execute($areaParams);
    $nbExtras = $stmt->fetch() ?: [];
    $notebooksTotal = (int) ($nbExtras['total'] ?? 0);
    $notebooksWithoutSpace = (int) ($nbExtras['without_space'] ?? 0);

    if ($areaFilterRow !== null) {
        $spaces = [$areaFilterRow];
    } else {
        $stmt = $pdo->prepare('SELECT id, name, color FROM areas ORDER BY id ASC');
        $stmt->execute();
        $spaces = $stmt->fetchAll();
    }

    $nbByArea = [];
    $nbNullCount = 0;
    $stmt = $pdo->prepare("SELECT area_id, COUNT(*) AS cnt FROM notebooks{$areaWhere} GROUP BY area_id");
    $stmt->execute($areaParams);
    foreach ($stmt->fetchAll() as $row) {
        if ($row['area_id'] === null) {
            $nbNullCount = (int) $row['cnt'];
        } else {
            $nbByArea[(int) $row['area_id']] = (int) $row['cnt'];
        }
    }

    $pagesByArea = [];
    $pagesNullCount = 0;
    $stmt = $pdo->prepare(
        "SELECT area_id, COUNT(*) AS cnt FROM notes WHERE is_quick = 0{$areaAnd} GROUP BY area_id"
    );
    $stmt->execute($areaParams);
    foreach ($stmt->fetchAll() as $row) {
        if ($row['area_id'] === null) {
            $pagesNullCount = (int) $row['cnt'];
        } else {
            $pagesByArea[(int) $row['area_id']] = (int) $row['cnt'];
        }
    }

    $bySpace = [];
    foreach ($spaces as $space) {
        $sid = (int) $space['id'];
        $bySpace[] = [
            'id' => $sid,
            'name' => (string) $space['name'],
            'color' => (string) $space['color'],
            'notebooks_count' => $nbByArea[$sid] ?? 0,
            'pages_count' => $pagesByArea[$sid] ?? 0,
        ];
    }

    if ($areaFilterId === null && ($nbNullCount > 0 || $pagesNullCount > 0)) {
        $bySpace[] = [
            'id' => null,
            'name' => 'Sin espacio',
            'color' => '#64748b',
            'notebooks_count' => $nbNullCount,
            'pages_count' => $pagesNullCount,
        ];
    }

    // 3. Notas y páginas
    $stmt = $pdo->prepare(
        "SELECT
            SUM(CASE WHEN is_quick = 0 THEN 1 ELSE 0 END) AS total_pages,
            SUM(CASE WHEN is_quick = 0 AND notebook_id IS NULL THEN 1 ELSE 0 END) AS loose_pages,
            SUM(CASE WHEN is_quick = 1 THEN 1 ELSE 0 END) AS quick_notes
         FROM notes{$areaWhere}"
    );
    $stmt->execute($areaParams);
    $noteExtras = $stmt->fetch() ?: [];
    $totalPages = (int) ($noteExtras['total_pages'] ?? 0);
    $loosePages = (int) ($noteExtras['loose_pages'] ?? 0);
    $quickNotes = (int) ($noteExtras['quick_notes'] ?? 0);

    $areaAndNotes = $areaFilterId !== null ? ' AND n.area_id = :area_id' : '';

    $stmt = $pdo->prepare(
        "SELECT n.id, n.title, n.notebook_id, nb.title AS notebook_title,
                n.area_id, a.name AS area_name, a.color AS area_color,
                n.is_pinned, n.updated_at
         FROM notes n
         LEFT JOIN areas a ON a.id = n.area_id
         LEFT JOIN notebooks nb ON nb.id = n.notebook_id
         WHERE n.is_quick = 0 AND n.is_pinned = 1{$areaAndNotes}
         ORDER BY n.updated_at DESC, n.id DESC
         LIMIT 5"
    );
    $stmt->execute($areaParams);
    $pinnedPages = array_map(static function (array $row): array {
        return [
            'id' => (int) $row['id'],
            'title' => (string) $row['title'],
            'notebook_id' => $row['notebook_id'] !== null ? (int) $row['notebook_id'] : null,
            'notebook_title' => $row['notebook_title'] !== null ? (string) $row['notebook_title'] : null,
            'area_id' => $row['area_id'] !== null ? (int) $row['area_id'] : null,
            'area_name' => $row['area_name'] !== null ? (string) $row['area_name'] : null,
            'area_color' => $row['area_color'] !== null ? (string) $row['area_color'] : null,
            'is_pinned' => (int) $row['is_pinned'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }, $stmt->fetchAll());

    $stmt = $pdo->prepare(
        "SELECT n.id, n.title, n.notebook_id, nb.title AS notebook_title,
                n.area_id, a.name AS area_name, a.color AS area_color,
                n.is_pinned, n.updated_at
         FROM notes n
         LEFT JOIN areas a ON a.id = n.area_id
         LEFT JOIN notebooks nb ON nb.id = n.notebook_id
         WHERE n.is_quick = 0{$areaAndNotes}
         ORDER BY n.updated_at DESC, n.id DESC
         LIMIT 5"
    );
    $stmt->execute($areaParams);
    $recentPages = array_map(static function (array $row): array {
        return [
            'id' => (int) $row['id'],
            'title' => (string) $row['title'],
            'notebook_id' => $row['notebook_id'] !== null ? (int) $row['notebook_id'] : null,
            'notebook_title' => $row['notebook_title'] !== null ? (string) $row['notebook_title'] : null,
            'area_id' => $row['area_id'] !== null ? (int) $row['area_id'] : null,
            'area_name' => $row['area_name'] !== null ? (string) $row['area_name'] : null,
            'area_color' => $row['area_color'] !== null ? (string) $row['area_color'] : null,
            'is_pinned' => (int) $row['is_pinned'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }, $stmt->fetchAll());

    // 4. Enlaces
    $stmt = $pdo->prepare(
        "SELECT COUNT(*) AS total,
                SUM(CASE WHEN area_id IS NULL THEN 1 ELSE 0 END) AS without_space
         FROM links{$areaWhere}"
    );
    $stmt->execute($areaParams);
    $linkExtras = $stmt->fetch() ?: [];
    $linksTotal = (int) ($linkExtras['total'] ?? 0);
    $linksWithoutSpace = (int) ($linkExtras['without_space'] ?? 0);

    // 5. Bóveda (solo conteo y estado, nunca iv ni ciphertext)
    $stmt = $pdo->prepare('SELECT 1 FROM vault_meta WHERE id = 1 LIMIT 1');
    $stmt->execute();
    $vaultConfigured = $stmt->fetchColumn() !== false;

    $stmt = $pdo->prepare("SELECT COUNT(*) FROM vault_items{$areaWhere}");
    $stmt->execute($areaParams);
    $vaultTotal = (int) $stmt->fetchColumn();

    // 6. Índice de organización
    $totalItems = $tasksTotal + $notebooksTotal + $totalPages + $quickNotes + $linksTotal;
    $unorganizedItems = $quickNotes + $loosePages + $notebooksWithoutSpace + $tasksWithoutSpace + $linksWithoutSpace;
    $scorePercent = $totalItems > 0
        ? (int) round(max(0, min(100, (1 - ($unorganizedItems / $totalItems)) * 100)))
        : 100;

    sendJson(200, [
        'status' => 'ok',
        'data' => [
            'area_filter' => $areaFilterRow,
            'tasks' => [
                'total' => $tasksTotal,
                'active' => $tasksActive,
                'done' => $tasksDone,
                'completion_percent' => $tasksCompletionPct,
                'high_priority_active' => $tasksHighActive,
                'without_space' => $tasksWithoutSpace,
                'unplanned_total' => $tasksUnplannedTotal,
                'unplanned_active' => $tasksUnplannedActive,
                'unplanned_done' => $tasksUnplannedDone,
                'unplanned_focus_minutes' => $tasksUnplannedFocusMinutes,
                'by_status' => $byStatus,
            ],
            'notebooks' => [
                'total' => $notebooksTotal,
                'without_space' => $notebooksWithoutSpace,
                'by_space' => $bySpace,
            ],
            'notes' => [
                'total_pages' => $totalPages,
                'loose_pages' => $loosePages,
                'quick_notes' => $quickNotes,
                'pinned_pages' => $pinnedPages,
                'recent_pages' => $recentPages,
            ],
            'links' => [
                'total' => $linksTotal,
                'without_space' => $linksWithoutSpace,
            ],
            'vault' => [
                'configured' => $vaultConfigured,
                'total' => $vaultTotal,
            ],
            'organization' => [
                'total_items' => $totalItems,
                'unorganized_items' => $unorganizedItems,
                'score_percent' => $scorePercent,
            ],
        ],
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
