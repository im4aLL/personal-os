import Database from "@tauri-apps/plugin-sql"
import { invoke } from "@tauri-apps/api/core"
import { getAppMode } from "#lib/config"

const LOCAL_DB = "sqlite:personal-os-local.db"
const CLOUD_DB = "sqlite:personal-os-cloud.db"

let _localDbPromise: Promise<Database> | null = null
let _cloudDbPromise: Promise<Database> | null = null

/** Opens a SQLite database connection and enables connection-scoped foreign keys. */
async function openDb(url: string): Promise<Database> {
  const db = await Database.load(url)
  // Connection-scoped in tauri-plugin-sql; DAL and sync still enforce cascades explicitly.
  await db.execute("PRAGMA foreign_keys = ON").catch(() => {})
  return db
}

function getLocalDb(): Promise<Database> {
  if (!_localDbPromise) {
    const p = openDb(LOCAL_DB).catch(err => {
      if (_localDbPromise === p) _localDbPromise = null
      throw err
    })
    _localDbPromise = p
  }
  return _localDbPromise
}

function getCloudDb(): Promise<Database> {
  if (!_cloudDbPromise) {
    const p = openDb(CLOUD_DB).catch(err => {
      if (_cloudDbPromise === p) _cloudDbPromise = null
      throw err
    })
    _cloudDbPromise = p
  }
  return _cloudDbPromise
}

/** Opens (or returns the cached) SQLite database for the current app mode. */
export function getDb(): Promise<Database> {
  return getAppMode() === "cloud" ? getCloudDb() : getLocalDb()
}

/** Closes any open SQLite database pools and clears cached handles. */
export async function closeDb(): Promise<void> {
  const localPromise = _localDbPromise
  const cloudPromise = _cloudDbPromise
  _localDbPromise = null
  _cloudDbPromise = null

  const closeHandle = async (promise: Promise<Database> | null, label: string) => {
    if (!promise) return
    try {
      const db = await promise
      await db.close()
    } catch (err) {
      console.warn(`Failed to close ${label} DB:`, err)
    }
  }

  await Promise.all([
    closeHandle(localPromise, "local"),
    closeHandle(cloudPromise, "cloud"),
  ])
}

/** Clears cached DB handles without awaiting pool closure. */
export function resetDb(): void {
  void closeDb()
}

/** Flushes WAL frames to the main DB file and copies it to destPath. */
export async function exportDb(destPath: string): Promise<void> {
  const db = await getLocalDb()
  await db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
  await invoke("export_db", { dest: destPath })
}

/** Closes the open DB pool, validates and replaces the local DB file, and resets handles. */
export async function importDb(srcPath: string): Promise<void> {
  await closeDb()
  await invoke("import_db", { src: srcPath })
}
