SET NAMES utf8mb4;

-- 1. Unificar columna status de forma segura sin perder registros
ALTER TABLE tasks
    MODIFY COLUMN status VARCHAR(30) NOT NULL DEFAULT 'inbox';

UPDATE tasks SET status = 'pending' WHERE status IN ('week', 'todo');
UPDATE tasks SET status = 'in_progress' WHERE status = 'doing';
UPDATE tasks SET status = 'done' WHERE status = 'completed';
UPDATE tasks
    SET status = 'inbox'
    WHERE status NOT IN ('inbox', 'pending', 'in_progress', 'waiting', 'review', 'done');

ALTER TABLE tasks
    MODIFY COLUMN status ENUM('inbox', 'pending', 'in_progress', 'waiting', 'review', 'done')
    NOT NULL DEFAULT 'inbox';

-- 2. Agregar due_date si no existe
SET @col_due_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tasks'
      AND COLUMN_NAME = 'due_date'
);
SET @sql_add_due := IF(
    @col_due_exists = 0,
    'ALTER TABLE tasks ADD COLUMN due_date DATE NULL AFTER priority',
    'SELECT 1'
);
PREPARE stmt_due FROM @sql_add_due;
EXECUTE stmt_due;
DEALLOCATE PREPARE stmt_due;

-- 3. Agregar is_unplanned si no existe
SET @col_ti_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tasks'
      AND COLUMN_NAME = 'is_unplanned'
);
SET @sql_add_ti := IF(
    @col_ti_exists = 0,
    'ALTER TABLE tasks ADD COLUMN is_unplanned TINYINT(1) NOT NULL DEFAULT 0 AFTER details',
    'SELECT 1'
);
PREPARE stmt_ti FROM @sql_add_ti;
EXECUTE stmt_ti;
DEALLOCATE PREPARE stmt_ti;

-- 4. Agregar focus_minutes si no existe
SET @col_focus_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tasks'
      AND COLUMN_NAME = 'focus_minutes'
);
SET @sql_add_focus := IF(
    @col_focus_exists = 0,
    'ALTER TABLE tasks ADD COLUMN focus_minutes INT UNSIGNED NOT NULL DEFAULT 0 AFTER is_unplanned',
    'SELECT 1'
);
PREPARE stmt_focus FROM @sql_add_focus;
EXECUTE stmt_focus;
DEALLOCATE PREPARE stmt_focus;

-- 5. Índice compuesto (due_date, status) si no existe
SET @idx_due_status_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tasks'
      AND INDEX_NAME = 'idx_tasks_due_status'
);
SET @sql_idx_due_status := IF(
    @idx_due_status_exists = 0,
    'ALTER TABLE tasks ADD INDEX idx_tasks_due_status (due_date, status)',
    'SELECT 1'
);
PREPARE stmt_idx1 FROM @sql_idx_due_status;
EXECUTE stmt_idx1;
DEALLOCATE PREPARE stmt_idx1;

-- 6. Índice is_unplanned si no existe
SET @idx_ti_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tasks'
      AND INDEX_NAME = 'idx_tasks_is_unplanned'
);
SET @sql_idx_ti := IF(
    @idx_ti_exists = 0,
    'ALTER TABLE tasks ADD INDEX idx_tasks_is_unplanned (is_unplanned)',
    'SELECT 1'
);
PREPARE stmt_idx2 FROM @sql_idx_ti;
EXECUTE stmt_idx2;
DEALLOCATE PREPARE stmt_idx2;
