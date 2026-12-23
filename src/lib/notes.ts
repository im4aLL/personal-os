import { getDb } from "#lib/db"
import { pushDirtyNotes } from "#lib/sync"
import { safeTursoBatch } from "#lib/turso"
import { buildRemoteTombstoneStmts, recordLocalTombstones } from "#lib/tombstones"
import { getAppMode } from "#lib/config"
import { randomUUID } from "#lib/uuid"
import type { Note, NoteTag, NoteWithTags, UpdateNoteInput } from "#lib/types/note"

const REMOTE_PUSH_DEBOUNCE_MS = 4000
const REMOTE_PUSH_MAX_WAIT_MS = 15000

const dirtyNoteIds = new Set<string>()
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let maxWaitTimer: ReturnType<typeof setTimeout> | null = null
let inFlightPush: Promise<void> | null = null

/** Clears pending debounce and max-wait push timers. */
function clearPushTimers(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  if (maxWaitTimer) {
    clearTimeout(maxWaitTimer)
    maxWaitTimer = null
  }
}

/** Cancels queued note remote pushes and clears pending push timers. */
export function cancelPendingNotePushes(): void {
  clearPushTimers()
  dirtyNoteIds.clear()
}

/** Schedules a throttled, coalesced remote push for the given note ID. */
function scheduleNoteRemotePush(noteId: string): void {
  if (getAppMode() !== "cloud") return
  dirtyNoteIds.add(noteId)

  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    void flushPendingNotePushes()
  }, REMOTE_PUSH_DEBOUNCE_MS)

  if (!maxWaitTimer) {
    maxWaitTimer = setTimeout(() => {
      void flushPendingNotePushes()
    }, REMOTE_PUSH_MAX_WAIT_MS)
  }
}

/** Reports whether any note edits are queued or actively pushing to Turso. */
export function hasPendingNotePushes(): boolean {
  return dirtyNoteIds.size > 0 || inFlightPush !== null
}

/** Immediately pushes all queued dirty notes to Turso in a single batch. */
export async function flushPendingNotePushes(): Promise<void> {
  clearPushTimers()
  if (getAppMode() !== "cloud") {
    dirtyNoteIds.clear()
    return
  }

  if (dirtyNoteIds.size === 0) {
    if (inFlightPush) await inFlightPush
    return
  }

  const ids = Array.from(dirtyNoteIds)
  dirtyNoteIds.clear()

  const prev = inFlightPush ?? Promise.resolve()
  const next = prev
    .catch(() => {})
    .then(() => pushDirtyNotes(ids))
    .catch(err => {
      console.warn("Notes targeted push failed:", err)
      for (const id of ids) dirtyNoteIds.add(id)
    })

  inFlightPush = next
  await next
  if (inFlightPush === next) inFlightPush = null
}

type NoteRow = Omit<Note, "pinned"> & { pinned: number }

/** Converts a SQLite note row with numeric pinned flag into a Note. */
function toNote(row: NoteRow): Note {
  return { ...row, pinned: row.pinned === 1 }
}

// Queries

/** Fetches all notes ordered by pinned state and recency. */
export async function getNotes(): Promise<Note[]> {
  const db = await getDb()
  const rows = await db.select<NoteRow[]>(
    "SELECT * FROM notes ORDER BY pinned DESC, updated_at DESC"
  )
  return rows.map(toNote)
}

/** Searches notes by title or content substring. */
export async function searchNotes(query: string): Promise<Note[]> {
  const db   = await getDb()
  const like = `%${query}%`
  const rows = await db.select<NoteRow[]>(
    "SELECT * FROM notes WHERE title LIKE $1 OR content LIKE $2 ORDER BY pinned DESC, updated_at DESC",
    [like, like]
  )
  return rows.map(toNote)
}

/** Fetches a single note along with its tags by ID. */
export async function getNoteById(id: string): Promise<NoteWithTags | null> {
  const db    = await getDb()
  const rows  = await db.select<NoteRow[]>("SELECT * FROM notes WHERE id = $1", [id])
  if (!rows.length) return null
  const tags  = await getTagsForNote(id)
  return { ...toNote(rows[0]), tags }
}

// Mutations

/** Creates a new empty note locally and queues a throttled remote push. */
export async function createNote(): Promise<Note> {
  const db  = await getDb()
  const id  = randomUUID()
  const now = new Date().toISOString()

  const note: Note = { id, title: null, content: "", pinned: false, created_at: now, updated_at: now }

  await db.execute(
    "INSERT INTO notes (id, title, content, pinned, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [note.id, note.title, note.content, note.pinned ? 1 : 0, note.created_at, note.updated_at]
  )

  scheduleNoteRemotePush(note.id)
  return note
}

/** Updates a note locally and queues a throttled remote push. */
export async function updateNote(id: string, input: UpdateNoteInput): Promise<void> {
  const fields = (Object.keys(input) as (keyof UpdateNoteInput)[]).filter(
    f => input[f] !== undefined
  )
  if (fields.length === 0) return

  const db         = await getDb()
  const updated_at = new Date().toISOString()
  const setClauses = fields.map((f, i) => `${f} = $${i + 1}`).join(", ")
  const values     = fields.map(f => input[f] ?? null)

  await db.execute(
    `UPDATE notes SET ${setClauses}, updated_at = $${fields.length + 1} WHERE id = $${fields.length + 2}`,
    [...values, updated_at, id]
  )

  scheduleNoteRemotePush(id)
}

/** Updates a note's pinned state locally and queues a throttled remote push. */
export async function setNotePinned(id: string, pinned: boolean): Promise<void> {
  const db         = await getDb()
  const updated_at = new Date().toISOString()

  await db.execute(
    "UPDATE notes SET pinned = $1, updated_at = $2 WHERE id = $3",
    [pinned ? 1 : 0, updated_at, id]
  )

  scheduleNoteRemotePush(id)
}

/** Deletes a note locally and removes it remotely in a single batched request. */
export async function deleteNote(id: string): Promise<void> {
  dirtyNoteIds.delete(id)
  const db = await getDb()
  const deletedAt = new Date().toISOString()
  const tagRows = await db.select<{ id: string }[]>(
    "SELECT id FROM note_tags WHERE note_id = $1",
    [id]
  )
  const tagIds = tagRows.map(t => t.id)

  await recordLocalTombstones("notes", [id], deletedAt)
  await recordLocalTombstones("note_tags", tagIds, deletedAt)
  await db.execute("DELETE FROM note_tags WHERE note_id = $1", [id])
  await db.execute("DELETE FROM notes WHERE id = $1", [id])

  if (getAppMode() === "cloud") {
    if (inFlightPush) {
      await inFlightPush.catch(() => {})
      dirtyNoteIds.delete(id)
    }
    await safeTursoBatch([
      ...buildRemoteTombstoneStmts("notes", [id], deletedAt),
      ...buildRemoteTombstoneStmts("note_tags", tagIds, deletedAt),
      { sql: "DELETE FROM note_tags WHERE note_id = ?", args: [id] },
      { sql: "DELETE FROM notes WHERE id = ?", args: [id] },
    ])
  }
}

// Tags

/** Fetches all tag names for a note ordered by creation time. */
export async function getTagsForNote(noteId: string): Promise<string[]> {
  const db   = await getDb()
  const rows = await db.select<NoteTag[]>(
    "SELECT * FROM note_tags WHERE note_id = $1 ORDER BY created_at ASC",
    [noteId]
  )
  return rows.map(r => r.name)
}

/** Replaces a note's tags locally and batches the remote diff in one request. */
export async function setTagsForNote(noteId: string, tags: string[]): Promise<void> {
  const db  = await getDb()
  const now = new Date().toISOString()

  const existing = await db.select<NoteTag[]>(
    "SELECT id, note_id, name, created_at FROM note_tags WHERE note_id = $1",
    [noteId]
  )
  const desiredNames = new Set(tags)
  const keptNames = new Set<string>()
  const removedIds: string[] = []

  for (const row of existing) {
    if (desiredNames.has(row.name) && !keptNames.has(row.name)) {
      keptNames.add(row.name)
    } else {
      removedIds.push(row.id)
    }
  }

  const addedRows: { id: string; name: string }[] = []
  const seenAdded = new Set<string>()
  for (const name of tags) {
    if (!keptNames.has(name) && !seenAdded.has(name)) {
      seenAdded.add(name)
      addedRows.push({ id: randomUUID(), name })
    }
  }

  if (removedIds.length === 0 && addedRows.length === 0) return

  await recordLocalTombstones("note_tags", removedIds, now)
  for (const id of removedIds) {
    await db.execute("DELETE FROM note_tags WHERE id = $1", [id])
  }
  for (const { id, name } of addedRows) {
    await db.execute(
      "INSERT INTO note_tags (id, note_id, name, created_at) VALUES ($1, $2, $3, $4)",
      [id, noteId, name, now]
    )
  }

  if (getAppMode() === "cloud") {
    if (dirtyNoteIds.has(noteId) || inFlightPush !== null) {
      await flushPendingNotePushes()
    }
    await safeTursoBatch([
      ...buildRemoteTombstoneStmts("note_tags", removedIds, now),
      ...removedIds.map(id => ({ sql: "DELETE FROM note_tags WHERE id = ?", args: [id] })),
      ...addedRows.map(({ id, name }) => ({
        sql: "INSERT OR IGNORE INTO note_tags (id, note_id, name, created_at) VALUES (?,?,?,?)",
        args: [id, noteId, name, now],
      })),
    ])
  }
}
