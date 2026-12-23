import type { Note } from "#lib/types/note"
import type { SyncedTableName } from "#lib/tombstones.types"

/** Raw SQLite row shape for notes with numeric pinned flag. */
export type NoteDbRow = Omit<Note, "pinned"> & { pinned: number }

/** Key-value row shape for app_settings sync. */
export type SettingRow = { key: string; value: string; updated_at: string }

/** Tombstone lookup keyed by table name then row ID to deleted_at timestamp. */
export type TombstoneMap = Map<SyncedTableName, Map<string, string>>
