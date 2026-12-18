SET NAMES utf8mb4;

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

ALTER TABLE notes
    ADD COLUMN notebook_id INT UNSIGNED NULL AFTER area_id,
    ADD KEY idx_notes_notebook_id (notebook_id),
    ADD CONSTRAINT fk_notes_notebook
        FOREIGN KEY (notebook_id) REFERENCES notebooks (id)
        ON DELETE SET NULL
        ON UPDATE CASCADE;
