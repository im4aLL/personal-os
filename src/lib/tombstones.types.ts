/** Table names tracked by sync_tombstones. */
export type SyncedTableName =
  | "todos"
  | "notes"
  | "note_tags"
  | "links"
  | "link_tags"
  | "work_logs"
  | "work_log_tags"
  | "projects"
  | "project_phases"
  | "work_items"

/** Row representation of a soft-delete tombstone entry. */
export interface SyncTombstone {
  table_name: SyncedTableName
  row_id:     string
  deleted_at: string
}
