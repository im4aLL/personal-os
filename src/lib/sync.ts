import { getDb } from "#lib/db"
import { getAppMode, getTursoConfig } from "#lib/config"
import { tursoBatch, tursoExecute, tursoSelect } from "#lib/turso"
import { applyRemoteSchemaBatch } from "#lib/schema"
import type { SyncedTableName, SyncTombstone } from "#lib/tombstones.types"
import type { Todo } from "#lib/types/todo"
import type { Note, NoteTag } from "#lib/types/note"
import type { Link, LinkTag } from "#lib/types/link"
import type { WorkLog, WorkLogTag } from "#lib/types/work-log"
import type { Project, ProjectPhase, WorkItem } from "#lib/types/project"
import { useTodosStore } from "#store/todos"
import { useNotesStore } from "#store/notes"
import { useLinksStore } from "#store/links"
import { useWorkLogsStore } from "#store/work-logs"
import { useProjectsStore } from "#store/projects"
import type { NoteDbRow, SettingRow, TombstoneMap } from "./sync.types"

let schemaReadyKey: string | null = null
let schemaReadyPromise: Promise<void> | null = null
let schemaReadyPromiseKey: string | null = null

let activeSync: Promise<void> | null = null
let syncPending = false
let syncPendingNonSilent = false

/** Clears the cached remote schema status so the next sync re-applies DDL. */
export function resetRemoteSchemaCache(): void {
  schemaReadyKey = null
  schemaReadyPromise = null
  schemaReadyPromiseKey = null
}

/** Ensures the remote Turso schema exists at most once per session and config. */
async function ensureRemoteSchema(): Promise<void> {
  const config = getTursoConfig()
  if (!config) throw new Error("Turso not configured")
  const key = `${config.url}\0${config.token}`

  if (schemaReadyKey === key) return
  if (schemaReadyPromise && schemaReadyPromiseKey === key) return schemaReadyPromise

  const promise = applyRemoteSchemaBatch(tursoBatch)
    .then(() => {
      if (schemaReadyPromiseKey === key) schemaReadyKey = key
    })
    .finally(() => {
      if (schemaReadyPromise === promise) {
        schemaReadyPromise = null
        schemaReadyPromiseKey = null
      }
    })

  schemaReadyPromise = promise
  schemaReadyPromiseKey = key
  return promise
}

/** Pushes only the specified note rows to Turso in a single batched LWW upsert. */
export async function pushDirtyNotes(noteIds: string[]): Promise<void> {
  if (getAppMode() !== "cloud") return
  const uniqueIds = Array.from(new Set(noteIds)).filter(Boolean)
  if (uniqueIds.length === 0) return

  await ensureRemoteSchema()

  const db = await getDb()
  const placeholders = uniqueIds.map((_, i) => `$${i + 1}`).join(", ")
  const rows = await db.select<NoteDbRow[]>(
    `SELECT id, title, content, pinned, created_at, updated_at FROM notes WHERE id IN (${placeholders})`,
    uniqueIds
  )
  if (rows.length === 0) return

  const sql = `INSERT INTO notes (id, title, content, pinned, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      pinned = excluded.pinned,
      updated_at = excluded.updated_at
    WHERE excluded.updated_at > notes.updated_at`

  await tursoBatch(
    rows.map(row => ({
      sql,
      args: [row.id, row.title, row.content, row.pinned, row.created_at, row.updated_at],
    }))
  )
}

/** Returns true when a row is suppressed by a tombstone at or after its timestamp. */
function isTombstoned(
  tombstones: TombstoneMap,
  table: SyncedTableName,
  rowId: string,
  rowTimestamp: string
): boolean {
  const deletedAt = tombstones.get(table)?.get(rowId)
  return deletedAt !== undefined && deletedAt >= rowTimestamp
}

/** Returns the effective timestamp for a project phase row. */
function phaseTimestamp(phase: ProjectPhase): string {
  return phase.updated_at ?? phase.created_at
}

/** Syncs sync_tombstones bidirectionally using LWW on deleted_at. */
async function syncTombstones(): Promise<TombstoneMap> {
  const db = await getDb()
  const [remote, local] = await Promise.all([
    tursoSelect<SyncTombstone>("SELECT table_name, row_id, deleted_at FROM sync_tombstones"),
    db.select<SyncTombstone[]>("SELECT table_name, row_id, deleted_at FROM sync_tombstones"),
  ])

  const key = (t: SyncTombstone) => `${t.table_name}\0${t.row_id}`
  const remoteMap = new Map(remote.map(t => [key(t), t]))
  const localMap = new Map(local.map(t => [key(t), t]))
  const merged: TombstoneMap = new Map()

  const recordMerged = (t: SyncTombstone) => {
    let tableMap = merged.get(t.table_name)
    if (!tableMap) {
      tableMap = new Map()
      merged.set(t.table_name, tableMap)
    }
    const existing = tableMap.get(t.row_id)
    if (!existing || t.deleted_at > existing) {
      tableMap.set(t.row_id, t.deleted_at)
    }
  }

  for (const r of remote) {
    recordMerged(r)
    const l = localMap.get(key(r))
    if (!l || r.deleted_at > l.deleted_at) {
      await db.execute(
        `INSERT INTO sync_tombstones (table_name, row_id, deleted_at) VALUES ($1, $2, $3)
         ON CONFLICT(table_name, row_id) DO UPDATE SET deleted_at = excluded.deleted_at
         WHERE excluded.deleted_at > sync_tombstones.deleted_at`,
        [r.table_name, r.row_id, r.deleted_at]
      )
    }
  }

  for (const l of local) {
    recordMerged(l)
    const r = remoteMap.get(key(l))
    if (!r || l.deleted_at > r.deleted_at) {
      await tursoExecute(
        `INSERT INTO sync_tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)
         ON CONFLICT(table_name, row_id) DO UPDATE SET deleted_at = excluded.deleted_at
         WHERE excluded.deleted_at > sync_tombstones.deleted_at`,
        [l.table_name, l.row_id, l.deleted_at]
      )
    }
  }

  return merged
}

/** Syncs app_settings bidirectionally using LWW on updated_at. */
async function syncAppSettings(): Promise<void> {
  const db = await getDb()
  const [remote, local] = await Promise.all([
    tursoSelect<SettingRow>("SELECT * FROM app_settings"),
    db.select<SettingRow[]>("SELECT * FROM app_settings"),
  ])

  const remoteMap = new Map(remote.map(r => [r.key, r]))
  const localMap = new Map(local.map(r => [r.key, r]))

  for (const r of remote) {
    const l = localMap.get(r.key)
    if (!l) {
      await db.execute(
        "INSERT OR IGNORE INTO app_settings (key,value,updated_at) VALUES ($1,$2,$3)",
        [r.key, r.value, r.updated_at]
      )
    } else if (r.updated_at > l.updated_at) {
      await db.execute(
        "UPDATE app_settings SET value=$1,updated_at=$2 WHERE key=$3",
        [r.value, r.updated_at, r.key]
      )
    }
  }

  for (const l of local) {
    const r = remoteMap.get(l.key)
    if (!r) {
      await tursoExecute(
        "INSERT OR IGNORE INTO app_settings (key,value,updated_at) VALUES (?,?,?)",
        [l.key, l.value, l.updated_at]
      )
    } else if (l.updated_at > r.updated_at) {
      await tursoExecute(
        "UPDATE app_settings SET value=?,updated_at=? WHERE key=?",
        [l.value, l.updated_at, l.key]
      )
    }
  }
}

/** Runs a full bidirectional sync with single-flight serialization and coalescing. */
export async function syncTodos(options: { silent?: boolean } = {}): Promise<void> {
  if (activeSync) {
    syncPending = true
    if (!options.silent) syncPendingNonSilent = true
    return activeSync
  }

  const runLoop = async () => {
    let silent = Boolean(options.silent)
    try {
      while (true) {
        await runFullSync({ silent })
        if (!syncPending) break
        syncPending = false
        silent = !syncPendingNonSilent
        syncPendingNonSilent = false
      }
    } finally {
      activeSync = null
      syncPending = false
      syncPendingNonSilent = false
    }
  }

  activeSync = runLoop()
  return activeSync
}

/** Executes one full multi-table bidirectional sync cycle. */
async function runFullSync(options: { silent?: boolean } = {}): Promise<void> {
  if (getAppMode() !== "cloud") return
  await ensureRemoteSchema()
  const tombstones = await syncTombstones()
  await syncAppSettings()
  await syncTodosTable(tombstones)
  await syncNotes(tombstones)
  await syncLinks(tombstones)
  await syncWorkLogs(tombstones)
  await syncProjects(tombstones)

  if (!options.silent && getAppMode() === "cloud") {
    useTodosStore.getState().refreshTodos()
    useNotesStore.getState().refreshNotes()
    useLinksStore.getState().refreshLinks()
    useWorkLogsStore.getState().refreshWorkLogs()
    useProjectsStore.getState().refreshProjects()
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("personal-os:synced"))
    }
  }
}

/** Syncs the todos table bidirectionally with tombstone suppression. */
async function syncTodosTable(tombstones: TombstoneMap): Promise<void> {
  const db = await getDb()
  const [remoteTodos, localTodos] = await Promise.all([
    tursoSelect<Todo>("SELECT * FROM todos"),
    db.select<Todo[]>("SELECT * FROM todos"),
  ])

  const remoteMap = new Map(remoteTodos.map(t => [t.id, t]))
  const localMap = new Map(localTodos.map(t => [t.id, t]))

  for (const local of localTodos) {
    if (isTombstoned(tombstones, "todos", local.id, local.updated_at)) {
      await db.execute("DELETE FROM todos WHERE id = $1", [local.id])
      localMap.delete(local.id)
    }
  }
  for (const remote of remoteTodos) {
    if (isTombstoned(tombstones, "todos", remote.id, remote.updated_at)) {
      await tursoExecute("DELETE FROM todos WHERE id = ?", [remote.id])
      remoteMap.delete(remote.id)
    }
  }

  // Pull: remote -> local
  for (const remote of remoteMap.values()) {
    const local = localMap.get(remote.id)
    if (!local) {
      await db.execute(
        `INSERT OR IGNORE INTO todos
           (id,title,description,status,priority,due_date,position,archived,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [remote.id, remote.title, remote.description, remote.status,
         remote.priority, remote.due_date, remote.position, remote.archived, remote.created_at, remote.updated_at]
      )
      localMap.set(remote.id, remote)
    } else if (remote.updated_at > local.updated_at) {
      await db.execute(
        `UPDATE todos SET title=$1,description=$2,status=$3,priority=$4,
         due_date=$5,position=$6,archived=$7,updated_at=$8 WHERE id=$9`,
        [remote.title, remote.description, remote.status, remote.priority,
         remote.due_date, remote.position, remote.archived, remote.updated_at, remote.id]
      )
    }
  }

  // Push: local -> remote
  for (const local of localMap.values()) {
    const remote = remoteMap.get(local.id)
    if (!remote) {
      await tursoExecute(
        `INSERT OR IGNORE INTO todos
           (id,title,description,status,priority,due_date,position,archived,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [local.id, local.title, local.description, local.status,
         local.priority, local.due_date, local.position, local.archived, local.created_at, local.updated_at]
      )
      remoteMap.set(local.id, local)
    } else if (local.updated_at > remote.updated_at) {
      await tursoExecute(
        `UPDATE todos SET title=?,description=?,status=?,priority=?,
         due_date=?,position=?,archived=?,updated_at=? WHERE id=?`,
        [local.title, local.description, local.status, local.priority,
         local.due_date, local.position, local.archived, local.updated_at, local.id]
      )
    }
  }
}

/** Syncs notes and note_tags bidirectionally with tombstones and live parent maps. */
async function syncNotes(tombstones: TombstoneMap): Promise<void> {
  const db = await getDb()

  const [remoteNotes, localNotes] = await Promise.all([
    tursoSelect<Note>("SELECT * FROM notes"),
    db.select<Note[]>("SELECT * FROM notes"),
  ])

  const remoteMap = new Map(remoteNotes.map(n => [n.id, n]))
  const localMap = new Map(localNotes.map(n => [n.id, n]))

  for (const local of localNotes) {
    if (isTombstoned(tombstones, "notes", local.id, local.updated_at)) {
      await db.execute("DELETE FROM note_tags WHERE note_id = $1", [local.id])
      await db.execute("DELETE FROM notes WHERE id = $1", [local.id])
      localMap.delete(local.id)
    }
  }
  for (const remote of remoteNotes) {
    if (isTombstoned(tombstones, "notes", remote.id, remote.updated_at)) {
      await tursoExecute("DELETE FROM note_tags WHERE note_id = ?", [remote.id])
      await tursoExecute("DELETE FROM notes WHERE id = ?", [remote.id])
      remoteMap.delete(remote.id)
    }
  }

  // Pull: remote -> local
  for (const remote of remoteMap.values()) {
    const local = localMap.get(remote.id)
    if (!local) {
      await db.execute(
        `INSERT OR IGNORE INTO notes (id,title,content,pinned,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [remote.id, remote.title, remote.content, remote.pinned, remote.created_at, remote.updated_at]
      )
      localMap.set(remote.id, remote)
    } else if (remote.updated_at > local.updated_at) {
      await db.execute(
        "UPDATE notes SET title=$1,content=$2,pinned=$3,updated_at=$4 WHERE id=$5",
        [remote.title, remote.content, remote.pinned, remote.updated_at, remote.id]
      )
    }
  }

  // Push: local -> remote
  for (const local of localMap.values()) {
    const remote = remoteMap.get(local.id)
    if (!remote) {
      await tursoExecute(
        `INSERT OR IGNORE INTO notes (id,title,content,pinned,created_at,updated_at)
         VALUES (?,?,?,?,?,?)`,
        [local.id, local.title, local.content, local.pinned, local.created_at, local.updated_at]
      )
      remoteMap.set(local.id, local)
    } else if (local.updated_at > remote.updated_at) {
      await tursoExecute(
        "UPDATE notes SET title=?,content=?,pinned=?,updated_at=? WHERE id=?",
        [local.title, local.content, local.pinned, local.updated_at, local.id]
      )
    }
  }

  const [remoteTags, localTags] = await Promise.all([
    tursoSelect<NoteTag>("SELECT * FROM note_tags"),
    db.select<NoteTag[]>("SELECT * FROM note_tags"),
  ])

  const remoteTagIds = new Set(remoteTags.map(t => t.id))
  const localTagIds = new Set(localTags.map(t => t.id))

  for (const tag of localTags) {
    if (isTombstoned(tombstones, "note_tags", tag.id, tag.created_at)) {
      await db.execute("DELETE FROM note_tags WHERE id = $1", [tag.id])
      localTagIds.delete(tag.id)
    }
  }
  for (const tag of remoteTags) {
    if (isTombstoned(tombstones, "note_tags", tag.id, tag.created_at)) {
      await tursoExecute("DELETE FROM note_tags WHERE id = ?", [tag.id])
      remoteTagIds.delete(tag.id)
    }
  }

  for (const tag of remoteTags) {
    if (!remoteTagIds.has(tag.id)) continue
    if (!localTagIds.has(tag.id) && localMap.has(tag.note_id)) {
      await db.execute(
        "INSERT OR IGNORE INTO note_tags (id,note_id,name,created_at) VALUES ($1,$2,$3,$4)",
        [tag.id, tag.note_id, tag.name, tag.created_at]
      )
      localTagIds.add(tag.id)
    }
  }

  for (const tag of localTags) {
    if (!localTagIds.has(tag.id)) continue
    if (!remoteTagIds.has(tag.id) && remoteMap.has(tag.note_id)) {
      await tursoExecute(
        "INSERT OR IGNORE INTO note_tags (id,note_id,name,created_at) VALUES (?,?,?,?)",
        [tag.id, tag.note_id, tag.name, tag.created_at]
      )
      remoteTagIds.add(tag.id)
    }
  }
}

/** Syncs links and link_tags bidirectionally with tombstones and live parent maps. */
async function syncLinks(tombstones: TombstoneMap): Promise<void> {
  const db = await getDb()

  const [remoteLinks, localLinks] = await Promise.all([
    tursoSelect<Link>("SELECT * FROM links"),
    db.select<Link[]>("SELECT * FROM links"),
  ])

  const remoteMap = new Map(remoteLinks.map(l => [l.id, l]))
  const localMap = new Map(localLinks.map(l => [l.id, l]))

  for (const local of localLinks) {
    if (isTombstoned(tombstones, "links", local.id, local.updated_at)) {
      await db.execute("DELETE FROM link_tags WHERE link_id = $1", [local.id])
      await db.execute("DELETE FROM links WHERE id = $1", [local.id])
      localMap.delete(local.id)
    }
  }
  for (const remote of remoteLinks) {
    if (isTombstoned(tombstones, "links", remote.id, remote.updated_at)) {
      await tursoExecute("DELETE FROM link_tags WHERE link_id = ?", [remote.id])
      await tursoExecute("DELETE FROM links WHERE id = ?", [remote.id])
      remoteMap.delete(remote.id)
    }
  }

  // Reconcile UNIQUE(url) collisions where two devices created different IDs for the same URL.
  const localByUrl = new Map<string, Link>()
  for (const local of localMap.values()) {
    localByUrl.set(local.url, local)
  }

  for (const remote of remoteMap.values()) {
    if (localMap.has(remote.id)) continue
    const collidingLocal = localByUrl.get(remote.url)
    if (!collidingLocal || collidingLocal.id === remote.id) continue

    const localWins = collidingLocal.updated_at > remote.updated_at
    const merged: Link = {
      id:          remote.id,
      url:         remote.url,
      title:       localWins ? collidingLocal.title : remote.title,
      favicon_url: localWins ? collidingLocal.favicon_url : remote.favicon_url,
      created_at:  collidingLocal.created_at < remote.created_at ? collidingLocal.created_at : remote.created_at,
      updated_at:  localWins ? collidingLocal.updated_at : remote.updated_at,
    }

    const oldLocalTags = await db.select<LinkTag[]>(
      "SELECT id, link_id, name, created_at FROM link_tags WHERE link_id = $1",
      [collidingLocal.id]
    )

    await db.execute("DELETE FROM link_tags WHERE link_id = $1", [collidingLocal.id])
    await db.execute("DELETE FROM links WHERE id = $1", [collidingLocal.id])
    await db.execute(
      `INSERT OR REPLACE INTO links (id,url,title,favicon_url,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [merged.id, merged.url, merged.title, merged.favicon_url, merged.created_at, merged.updated_at]
    )

    for (const tag of oldLocalTags) {
      await db.execute(
        "INSERT OR IGNORE INTO link_tags (id,link_id,name,created_at) VALUES ($1,$2,$3,$4)",
        [tag.id, merged.id, tag.name, tag.created_at]
      )
    }

    if (localWins) {
      await tursoExecute(
        "UPDATE links SET title=?,favicon_url=?,updated_at=? WHERE id=?",
        [merged.title, merged.favicon_url, merged.updated_at, merged.id]
      )
    }

    localMap.delete(collidingLocal.id)
    localMap.set(merged.id, merged)
    localByUrl.set(merged.url, merged)
    remoteMap.set(merged.id, merged)
  }

  // Pull: remote -> local
  for (const remote of remoteMap.values()) {
    const local = localMap.get(remote.id)
    if (!local) {
      await db.execute(
        `INSERT OR IGNORE INTO links (id,url,title,favicon_url,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [remote.id, remote.url, remote.title, remote.favicon_url, remote.created_at, remote.updated_at]
      )
      localMap.set(remote.id, remote)
    } else if (remote.updated_at > local.updated_at) {
      await db.execute(
        "UPDATE links SET title=$1,favicon_url=$2,updated_at=$3 WHERE id=$4",
        [remote.title, remote.favicon_url, remote.updated_at, remote.id]
      )
    }
  }

  // Push: local -> remote
  for (const local of localMap.values()) {
    const remote = remoteMap.get(local.id)
    if (!remote) {
      await tursoExecute(
        `INSERT OR IGNORE INTO links (id,url,title,favicon_url,created_at,updated_at)
         VALUES (?,?,?,?,?,?)`,
        [local.id, local.url, local.title, local.favicon_url, local.created_at, local.updated_at]
      )
      remoteMap.set(local.id, local)
    } else if (local.updated_at > remote.updated_at) {
      await tursoExecute(
        "UPDATE links SET title=?,favicon_url=?,updated_at=? WHERE id=?",
        [local.title, local.favicon_url, local.updated_at, local.id]
      )
    }
  }

  const [remoteTags, localTags] = await Promise.all([
    tursoSelect<LinkTag>("SELECT * FROM link_tags"),
    db.select<LinkTag[]>("SELECT * FROM link_tags"),
  ])

  const remoteTagIds = new Set(remoteTags.map(t => t.id))
  const localTagIds = new Set(localTags.map(t => t.id))

  for (const tag of localTags) {
    if (isTombstoned(tombstones, "link_tags", tag.id, tag.created_at)) {
      await db.execute("DELETE FROM link_tags WHERE id = $1", [tag.id])
      localTagIds.delete(tag.id)
    }
  }
  for (const tag of remoteTags) {
    if (isTombstoned(tombstones, "link_tags", tag.id, tag.created_at)) {
      await tursoExecute("DELETE FROM link_tags WHERE id = ?", [tag.id])
      remoteTagIds.delete(tag.id)
    }
  }

  for (const tag of remoteTags) {
    if (!remoteTagIds.has(tag.id)) continue
    if (!localTagIds.has(tag.id) && localMap.has(tag.link_id)) {
      await db.execute(
        "INSERT OR IGNORE INTO link_tags (id,link_id,name,created_at) VALUES ($1,$2,$3,$4)",
        [tag.id, tag.link_id, tag.name, tag.created_at]
      )
      localTagIds.add(tag.id)
    }
  }

  for (const tag of localTags) {
    if (!localTagIds.has(tag.id)) continue
    if (!remoteTagIds.has(tag.id) && remoteMap.has(tag.link_id)) {
      await tursoExecute(
        "INSERT OR IGNORE INTO link_tags (id,link_id,name,created_at) VALUES (?,?,?,?)",
        [tag.id, tag.link_id, tag.name, tag.created_at]
      )
      remoteTagIds.add(tag.id)
    }
  }
}

/** Syncs work_logs and work_log_tags bidirectionally with tombstones and live parent maps. */
async function syncWorkLogs(tombstones: TombstoneMap): Promise<void> {
  const db = await getDb()

  const [remoteLogs, localLogs] = await Promise.all([
    tursoSelect<WorkLog>("SELECT * FROM work_logs"),
    db.select<WorkLog[]>("SELECT * FROM work_logs"),
  ])

  const remoteMap = new Map(remoteLogs.map(l => [l.id, l]))
  const localMap = new Map(localLogs.map(l => [l.id, l]))

  for (const local of localLogs) {
    if (isTombstoned(tombstones, "work_logs", local.id, local.updated_at)) {
      await db.execute("DELETE FROM work_log_tags WHERE work_log_id = $1", [local.id])
      await db.execute("DELETE FROM work_logs WHERE id = $1", [local.id])
      localMap.delete(local.id)
    }
  }
  for (const remote of remoteLogs) {
    if (isTombstoned(tombstones, "work_logs", remote.id, remote.updated_at)) {
      await tursoExecute("DELETE FROM work_log_tags WHERE work_log_id = ?", [remote.id])
      await tursoExecute("DELETE FROM work_logs WHERE id = ?", [remote.id])
      remoteMap.delete(remote.id)
    }
  }

  for (const remote of remoteMap.values()) {
    const local = localMap.get(remote.id)
    if (!local) {
      await db.execute(
        `INSERT OR IGNORE INTO work_logs (id,title,description,start_date,end_date,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [remote.id, remote.title, remote.description, remote.start_date, remote.end_date, remote.created_at, remote.updated_at]
      )
      localMap.set(remote.id, remote)
    } else if (remote.updated_at > local.updated_at) {
      await db.execute(
        `UPDATE work_logs SET title=$1,description=$2,start_date=$3,end_date=$4,updated_at=$5 WHERE id=$6`,
        [remote.title, remote.description, remote.start_date, remote.end_date, remote.updated_at, remote.id]
      )
    }
  }

  for (const local of localMap.values()) {
    const remote = remoteMap.get(local.id)
    if (!remote) {
      await tursoExecute(
        `INSERT OR IGNORE INTO work_logs (id,title,description,start_date,end_date,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?)`,
        [local.id, local.title, local.description, local.start_date, local.end_date, local.created_at, local.updated_at]
      )
      remoteMap.set(local.id, local)
    } else if (local.updated_at > remote.updated_at) {
      await tursoExecute(
        `UPDATE work_logs SET title=?,description=?,start_date=?,end_date=?,updated_at=? WHERE id=?`,
        [local.title, local.description, local.start_date, local.end_date, local.updated_at, local.id]
      )
    }
  }

  const [remoteTags, localTags] = await Promise.all([
    tursoSelect<WorkLogTag>("SELECT * FROM work_log_tags"),
    db.select<WorkLogTag[]>("SELECT * FROM work_log_tags"),
  ])

  const remoteTagIds = new Set(remoteTags.map(t => t.id))
  const localTagIds = new Set(localTags.map(t => t.id))

  for (const tag of localTags) {
    if (isTombstoned(tombstones, "work_log_tags", tag.id, tag.created_at)) {
      await db.execute("DELETE FROM work_log_tags WHERE id = $1", [tag.id])
      localTagIds.delete(tag.id)
    }
  }
  for (const tag of remoteTags) {
    if (isTombstoned(tombstones, "work_log_tags", tag.id, tag.created_at)) {
      await tursoExecute("DELETE FROM work_log_tags WHERE id = ?", [tag.id])
      remoteTagIds.delete(tag.id)
    }
  }

  for (const tag of remoteTags) {
    if (!remoteTagIds.has(tag.id)) continue
    if (!localTagIds.has(tag.id) && localMap.has(tag.work_log_id)) {
      await db.execute(
        "INSERT OR IGNORE INTO work_log_tags (id,work_log_id,name,created_at) VALUES ($1,$2,$3,$4)",
        [tag.id, tag.work_log_id, tag.name, tag.created_at]
      )
      localTagIds.add(tag.id)
    }
  }

  for (const tag of localTags) {
    if (!localTagIds.has(tag.id)) continue
    if (!remoteTagIds.has(tag.id) && remoteMap.has(tag.work_log_id)) {
      await tursoExecute(
        "INSERT OR IGNORE INTO work_log_tags (id,work_log_id,name,created_at) VALUES (?,?,?,?)",
        [tag.id, tag.work_log_id, tag.name, tag.created_at]
      )
      remoteTagIds.add(tag.id)
    }
  }
}

/** Syncs projects, project_phases (LWW), and work_items with tombstones and live parent maps. */
async function syncProjects(tombstones: TombstoneMap): Promise<void> {
  const db = await getDb()

  // projects
  const [remoteProjects, localProjects] = await Promise.all([
    tursoSelect<Project>("SELECT * FROM projects"),
    db.select<Project[]>("SELECT * FROM projects"),
  ])
  const remoteProjectMap = new Map(remoteProjects.map(p => [p.id, p]))
  const localProjectMap = new Map(localProjects.map(p => [p.id, p]))

  for (const l of localProjects) {
    if (isTombstoned(tombstones, "projects", l.id, l.updated_at)) {
      await db.execute("DELETE FROM work_items WHERE project_id = $1", [l.id])
      await db.execute("DELETE FROM project_phases WHERE project_id = $1", [l.id])
      await db.execute("DELETE FROM projects WHERE id = $1", [l.id])
      localProjectMap.delete(l.id)
    }
  }
  for (const r of remoteProjects) {
    if (isTombstoned(tombstones, "projects", r.id, r.updated_at)) {
      await tursoExecute("DELETE FROM work_items WHERE project_id = ?", [r.id])
      await tursoExecute("DELETE FROM project_phases WHERE project_id = ?", [r.id])
      await tursoExecute("DELETE FROM projects WHERE id = ?", [r.id])
      remoteProjectMap.delete(r.id)
    }
  }

  for (const r of remoteProjectMap.values()) {
    const l = localProjectMap.get(r.id)
    if (!l) {
      await db.execute(
        "INSERT OR IGNORE INTO projects (id,name,start_date,week_count,position,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [r.id, r.name, r.start_date, r.week_count, r.position, r.created_at, r.updated_at]
      )
      localProjectMap.set(r.id, r)
    } else if (r.updated_at > l.updated_at) {
      await db.execute(
        "UPDATE projects SET name=$1,start_date=$2,week_count=$3,position=$4,updated_at=$5 WHERE id=$6",
        [r.name, r.start_date, r.week_count, r.position, r.updated_at, r.id]
      )
    }
  }
  for (const l of localProjectMap.values()) {
    const r = remoteProjectMap.get(l.id)
    if (!r) {
      await tursoExecute(
        "INSERT OR IGNORE INTO projects (id,name,start_date,week_count,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
        [l.id, l.name, l.start_date, l.week_count, l.position, l.created_at, l.updated_at]
      )
      remoteProjectMap.set(l.id, l)
    } else if (l.updated_at > r.updated_at) {
      await tursoExecute(
        "UPDATE projects SET name=?,start_date=?,week_count=?,position=?,updated_at=? WHERE id=?",
        [l.name, l.start_date, l.week_count, l.position, l.updated_at, l.id]
      )
    }
  }

  // project_phases (LWW using updated_at, falling back to created_at)
  const [remotePhases, localPhases] = await Promise.all([
    tursoSelect<ProjectPhase>("SELECT * FROM project_phases"),
    db.select<ProjectPhase[]>("SELECT * FROM project_phases"),
  ])
  const remotePhaseMap = new Map(remotePhases.map(p => [p.id, p]))
  const localPhaseMap = new Map(localPhases.map(p => [p.id, p]))

  for (const l of localPhases) {
    if (isTombstoned(tombstones, "project_phases", l.id, phaseTimestamp(l))) {
      await db.execute("UPDATE work_items SET phase_id = NULL WHERE phase_id = $1", [l.id])
      await db.execute("DELETE FROM project_phases WHERE id = $1", [l.id])
      localPhaseMap.delete(l.id)
    }
  }
  for (const r of remotePhases) {
    if (isTombstoned(tombstones, "project_phases", r.id, phaseTimestamp(r))) {
      await tursoExecute("UPDATE work_items SET phase_id = NULL WHERE phase_id = ?", [r.id])
      await tursoExecute("DELETE FROM project_phases WHERE id = ?", [r.id])
      remotePhaseMap.delete(r.id)
    }
  }

  for (const r of remotePhaseMap.values()) {
    const l = localPhaseMap.get(r.id)
    const rUpdatedAt = phaseTimestamp(r)
    if (!l && localProjectMap.has(r.project_id)) {
      await db.execute(
        "INSERT OR IGNORE INTO project_phases (id,project_id,name,color,position,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [r.id, r.project_id, r.name, r.color, r.position, r.created_at, rUpdatedAt]
      )
      localPhaseMap.set(r.id, { ...r, updated_at: rUpdatedAt })
    } else if (l && rUpdatedAt > phaseTimestamp(l)) {
      await db.execute(
        "UPDATE project_phases SET name=$1,color=$2,position=$3,updated_at=$4 WHERE id=$5",
        [r.name, r.color, r.position, rUpdatedAt, r.id]
      )
    }
  }
  for (const l of localPhaseMap.values()) {
    const r = remotePhaseMap.get(l.id)
    const lUpdatedAt = phaseTimestamp(l)
    if (!r && remoteProjectMap.has(l.project_id)) {
      await tursoExecute(
        "INSERT OR IGNORE INTO project_phases (id,project_id,name,color,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
        [l.id, l.project_id, l.name, l.color, l.position, l.created_at, lUpdatedAt]
      )
      remotePhaseMap.set(l.id, { ...l, updated_at: lUpdatedAt })
    } else if (r && lUpdatedAt > phaseTimestamp(r)) {
      await tursoExecute(
        "UPDATE project_phases SET name=?,color=?,position=?,updated_at=? WHERE id=?",
        [l.name, l.color, l.position, lUpdatedAt, l.id]
      )
    }
  }

  // work_items
  const [remoteItems, localItems] = await Promise.all([
    tursoSelect<WorkItem>("SELECT * FROM work_items"),
    db.select<WorkItem[]>("SELECT * FROM work_items"),
  ])
  const remoteItemMap = new Map(remoteItems.map(i => [i.id, i]))
  const localItemMap = new Map(localItems.map(i => [i.id, i]))

  for (const l of localItems) {
    if (isTombstoned(tombstones, "work_items", l.id, l.updated_at)) {
      await db.execute("DELETE FROM work_items WHERE id = $1", [l.id])
      localItemMap.delete(l.id)
    }
  }
  for (const r of remoteItems) {
    if (isTombstoned(tombstones, "work_items", r.id, r.updated_at)) {
      await tursoExecute("DELETE FROM work_items WHERE id = ?", [r.id])
      remoteItemMap.delete(r.id)
    }
  }

  for (const r of remoteItemMap.values()) {
    const l = localItemMap.get(r.id)
    const rPhaseId = r.phase_id && localPhaseMap.has(r.phase_id) ? r.phase_id : null
    if (!l && localProjectMap.has(r.project_id)) {
      await db.execute(
        `INSERT OR IGNORE INTO work_items (id,project_id,phase_id,title,person,comment,jira_ticket,status,start_week,end_week,position,is_separator,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [r.id, r.project_id, rPhaseId, r.title, r.person, r.comment, r.jira_ticket,
         r.status, r.start_week, r.end_week, r.position, r.is_separator, r.created_at, r.updated_at]
      )
      localItemMap.set(r.id, { ...r, phase_id: rPhaseId })
    } else if (l && r.updated_at > l.updated_at) {
      await db.execute(
        `UPDATE work_items SET phase_id=$1,title=$2,person=$3,comment=$4,jira_ticket=$5,status=$6,start_week=$7,end_week=$8,position=$9,updated_at=$10 WHERE id=$11`,
        [rPhaseId, r.title, r.person, r.comment, r.jira_ticket, r.status, r.start_week, r.end_week, r.position, r.updated_at, r.id]
      )
    }
  }
  for (const l of localItemMap.values()) {
    const r = remoteItemMap.get(l.id)
    const lPhaseId = l.phase_id && remotePhaseMap.has(l.phase_id) ? l.phase_id : null
    if (!r && remoteProjectMap.has(l.project_id)) {
      await tursoExecute(
        `INSERT OR IGNORE INTO work_items (id,project_id,phase_id,title,person,comment,jira_ticket,status,start_week,end_week,position,is_separator,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [l.id, l.project_id, lPhaseId, l.title, l.person, l.comment, l.jira_ticket,
         l.status, l.start_week, l.end_week, l.position, l.is_separator, l.created_at, l.updated_at]
      )
      remoteItemMap.set(l.id, { ...l, phase_id: lPhaseId })
    } else if (r && l.updated_at > r.updated_at) {
      await tursoExecute(
        `UPDATE work_items SET phase_id=?,title=?,person=?,comment=?,jira_ticket=?,status=?,start_week=?,end_week=?,position=?,updated_at=? WHERE id=?`,
        [lPhaseId, l.title, l.person, l.comment, l.jira_ticket, l.status, l.start_week, l.end_week, l.position, l.updated_at, l.id]
      )
    }
  }
}
