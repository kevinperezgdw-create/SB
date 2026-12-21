CREATE DATABASE IF NOT EXISTS second_brain_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE second_brain_db;
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS areas (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(120) NOT NULL,
    color VARCHAR(20) NOT NULL DEFAULT '#6366f1',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_areas_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notebooks (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    area_id INT UNSIGNED NULL,
    title VARCHAR(150) NOT NULL,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_notebooks_area_id (area_id),
    CONSTRAINT fk_notebooks_area
        FOREIGN KEY (area_id) REFERENCES areas (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    area_id INT UNSIGNED NULL,
    notebook_id INT UNSIGNED NULL,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(191) NOT NULL,
    content_md LONGTEXT NULL,
    is_pinned TINYINT(1) NOT NULL DEFAULT 0,
    is_quick TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_notes_slug (slug),
    KEY idx_notes_area_id (area_id),
    KEY idx_notes_notebook_id (notebook_id),
    KEY idx_notes_is_pinned (is_pinned),
    KEY idx_notes_is_quick (is_quick),
    KEY idx_notes_updated_at (updated_at),
    CONSTRAINT fk_notes_area
        FOREIGN KEY (area_id) REFERENCES areas (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    CONSTRAINT fk_notes_notebook
        FOREIGN KEY (notebook_id) REFERENCES notebooks (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    area_id INT UNSIGNED NULL,
    title VARCHAR(255) NOT NULL,
    status ENUM('inbox', 'pending', 'in_progress', 'waiting', 'review', 'done') NOT NULL DEFAULT 'inbox',
    priority ENUM('high', 'medium', 'low') NOT NULL DEFAULT 'medium',
    due_date DATE NULL,
    details TEXT NULL,
    is_unplanned TINYINT(1) NOT NULL DEFAULT 0,
    focus_minutes INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_tasks_area_id (area_id),
    KEY idx_tasks_status (status),
    KEY idx_tasks_priority (priority),
    KEY idx_tasks_due_date (due_date),
    KEY idx_tasks_due_status (due_date, status),
    KEY idx_tasks_is_unplanned (is_unplanned),
    CONSTRAINT fk_tasks_area
        FOREIGN KEY (area_id) REFERENCES areas (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS links (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    area_id INT UNSIGNED NULL,
    title VARCHAR(255) NOT NULL,
    tool VARCHAR(100) NULL,
    url VARCHAR(2048) NOT NULL,
    notes TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_links_area_id (area_id),
    KEY idx_links_tool (tool),
    CONSTRAINT fk_links_area
        FOREIGN KEY (area_id) REFERENCES areas (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vault_meta (
    id TINYINT UNSIGNED NOT NULL DEFAULT 1 PRIMARY KEY,
    kdf_salt VARCHAR(64) NOT NULL,
    kdf_iterations INT UNSIGNED NOT NULL DEFAULT 250000,
    verifier_iv VARCHAR(64) NOT NULL,
    verifier_ct TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vault_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    area_id INT UNSIGNED NULL,
    iv VARCHAR(64) NOT NULL,
    ciphertext MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_vault_items_area_id (area_id),
    KEY idx_vault_items_updated_at (updated_at),
    CONSTRAINT fk_vault_items_area
        FOREIGN KEY (area_id) REFERENCES areas (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO areas (name, slug, color) VALUES
    ('Web WP/Elementor', 'web-wp-elementor', '#3b82f6'),
    ('Servidores/NOC', 'servidores-noc', '#10b981'),
    ('Clientes/Cobros', 'clientes-cobros', '#f59e0b'),
    ('Redes Sociales', 'redes-sociales', '#ec4899'),
    ('IA/Interno', 'ia-interno', '#8b5cf6');
