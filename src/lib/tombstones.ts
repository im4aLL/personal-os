import { getDb } from "#lib/db"
import type { TursoStatement } from "#lib/turso"
import type { SyncedTableName } from "./tombstones.types"

export type { SyncedTableName, SyncTombstone } from "./tombstones.types"

const UPSERT_LOCAL_SQL = `INSERT INTO sync_tombstones (table_name, row_id, deleted_at)
  VALUES ($1, $2, $3)
  ON CONFLICT(table_name, row_id) DO UPDATE SET deleted_at = excluded.deleted_at
  WHERE excluded.deleted_at > sync_tombstones.deleted_at`

const UPSERT_REMOTE_SQL = `INSERT INTO sync_tombstones (table_name, row_id, deleted_at)
  VALUES (?, ?, ?)
  ON CONFLICT(table_name, row_id) DO UPDATE SET deleted_at = excluded.deleted_at
  WHERE excluded.deleted_at > sync_tombstones.deleted_at`

/** Records tombstones for deleted rows in local SQLite. */
export async function recordLocalTombstones(
  tableName: SyncedTableName,
  rowIds: string[],
  deletedAt = new Date().toISOString()
): Promise<void> {
  if (rowIds.length === 0) return
  const db = await getDb()
  for (const rowId of rowIds) {
    await db.execute(UPSERT_LOCAL_SQL, [tableName, rowId, deletedAt])
  }
}

/** Builds remote Turso statements to upsert tombstones for deleted rows. */
export function buildRemoteTombstoneStmts(
  tableName: SyncedTableName,
  rowIds: string[],
  deletedAt = new Date().toISOString()
): TursoStatement[] {
  return rowIds.map(rowId => ({
    sql: UPSERT_REMOTE_SQL,
    args: [tableName, rowId, deletedAt],
  }))
}
