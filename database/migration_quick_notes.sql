SET NAMES utf8mb4;

ALTER TABLE notes
    ADD COLUMN is_quick TINYINT(1) NOT NULL DEFAULT 0 AFTER is_pinned,
    ADD KEY idx_notes_is_quick (is_quick);
