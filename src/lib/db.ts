import Database from "@tauri-apps/plugin-sql"
import { invoke } from "@tauri-apps/api/core"
import { getAppMode } from "#lib/config"

const LOCAL_DB = "sqlite:personal-os-local.db"
const CLOUD_DB = "sqlite:personal-os-cloud.db"

let _localDb: Database | null = null
let _cloudDb: Database | null = null

/** Opens a SQLite database connection and enables connection-scoped foreign keys. */
async function openDb(url: string): Promise<Database> {
  const db = await Database.load(url)
  // Connection-scoped in tauri-plugin-sql; DAL and sync still enforce cascades explicitly.
  await db.execute("PRAGMA foreign_keys = ON").catch(() => {})
  return db
}

/** Opens (or returns the cached) SQLite database for the current app mode. */
export async function getDb(): Promise<Database> {
  if (getAppMode() === "cloud") {
    if (!_cloudDb) _cloudDb = await openDb(CLOUD_DB)
    return _cloudDb
  }
  if (!_localDb) _localDb = await openDb(LOCAL_DB)
  return _localDb
}

/** Closes any open SQLite database pools and clears cached handles. */
export async function closeDb(): Promise<void> {
  const local = _localDb
  const cloud = _cloudDb
  _localDb = null
  _cloudDb = null
  await Promise.all([
    local?.close().catch(err => console.warn("Failed to close local DB:", err)),
    cloud?.close().catch(err => console.warn("Failed to close cloud DB:", err)),
  ])
}

/** Clears cached DB handles without awaiting pool closure. */
export function resetDb(): void {
  void closeDb()
}

/** Flushes WAL frames to the main DB file and copies it to destPath. */
export async function exportDb(destPath: string): Promise<void> {
  if (!_localDb) _localDb = await openDb(LOCAL_DB)
  await _localDb.execute("PRAGMA wal_checkpoint(TRUNCATE)")
  await invoke("export_db", { dest: destPath })
}

/** Closes the open DB pool, validates and replaces the local DB file, and resets handles. */
export async function importDb(srcPath: string): Promise<void> {
  await closeDb()
  await invoke("import_db", { src: srcPath })
}
