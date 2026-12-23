CREATE TABLE IF NOT EXISTS sync_tombstones (
  table_name TEXT NOT NULL,
  row_id     TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (table_name, row_id)
);

ALTER TABLE project_phases ADD COLUMN updated_at TEXT;

UPDATE project_phases SET updated_at = created_at WHERE updated_at IS NULL;

UPDATE work_items
SET phase_id = NULL
WHERE phase_id IS NOT NULL
  AND phase_id NOT IN (SELECT id FROM project_phases);
