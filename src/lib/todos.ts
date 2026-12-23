import { getDb } from "#lib/db"
import { syncTodos } from "#lib/sync"
import { safeTursoBatch } from "#lib/turso"
import { buildRemoteTombstoneStmts, recordLocalTombstones } from "#lib/tombstones"
import { getAppMode } from "#lib/config"
import type { Todo, TodoStatus, CreateTodoInput, UpdateTodoInput } from "#lib/types/todo"
import { randomUUID } from "#lib/uuid"

function backgroundSync() {
  if (getAppMode() !== "cloud") return
  // silent: true — don't dispatch sync-complete, UI state is already correct
  syncTodos({ silent: true }).catch(err => console.warn("Background sync failed:", err))
}

interface TodoRow extends Omit<Todo, "archived"> {
  archived: number
}

function toTodo(row: TodoRow): Todo {
  return { ...row, archived: row.archived === 1 }
}

export async function getTopPosition(status: TodoStatus): Promise<number> {
  const db = await getDb()
  const rows = await db.select<{ min_pos: number | null }[]>(
    "SELECT MIN(position) AS min_pos FROM todos WHERE status = $1 AND archived = 0",
    [status]
  )
  const minPos = rows[0]?.min_pos ?? null
  return minPos === null ? 0 : minPos - 1
}

export async function getTodos(): Promise<Todo[]> {
  const db = await getDb()
  const rows = await db.select<TodoRow[]>(
    "SELECT * FROM todos WHERE archived = 0 ORDER BY position ASC, updated_at DESC, created_at DESC"
  )
  return rows.map(toTodo)
}

export async function getTodosByStatus(status: Todo["status"]): Promise<Todo[]> {
  const db = await getDb()
  const rows = await db.select<TodoRow[]>(
    "SELECT * FROM todos WHERE status = $1 AND archived = 0 ORDER BY position ASC, updated_at DESC, created_at DESC",
    [status]
  )
  return rows.map(toTodo)
}

export async function searchTodos(query: string): Promise<Todo[]> {
  const db = await getDb()
  const like = `%${query}%`
  const rows = await db.select<TodoRow[]>(
    "SELECT * FROM todos WHERE (title LIKE $1 OR description LIKE $2) AND archived = 0 ORDER BY position ASC, updated_at DESC, created_at DESC",
    [like, like]
  )
  return rows.map(toTodo)
}

export async function getArchivedTodos(): Promise<Todo[]> {
  const db = await getDb()
  const rows = await db.select<TodoRow[]>(
    "SELECT * FROM todos WHERE archived = 1 ORDER BY updated_at DESC"
  )
  return rows.map(toTodo)
}

export async function createTodo(input: CreateTodoInput): Promise<Todo> {
  const db       = await getDb()
  const id       = randomUUID()
  const now      = new Date().toISOString()
  const status   = input.status ?? "todo"
  const position = input.position ?? await getTopPosition(status)

  const todo: Todo = {
    id,
    title:       input.title,
    description: input.description ?? null,
    status,
    priority:    input.priority ?? null,
    due_date:    input.due_date ?? null,
    position,
    archived:    false,
    created_at:  now,
    updated_at:  now,
  }

  await db.execute(
    `INSERT INTO todos (id, title, description, status, priority, due_date, position, archived, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [todo.id, todo.title, todo.description, todo.status, todo.priority,
     todo.due_date, todo.position, todo.archived ? 1 : 0, todo.created_at, todo.updated_at]
  )

  backgroundSync()
  return todo
}

export async function updateTodo(
  id: string,
  input: UpdateTodoInput,
  options?: { moveToTop?: boolean }
): Promise<{ updated_at: string; position?: number }> {
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  const moveToTop  = options?.moveToTop ?? true

  // Filter out undefined keys so empty/no-op updates return early and never
  // accidentally overwrite columns with null.
  const payload: UpdateTodoInput = {}
  for (const key of Object.keys(input) as (keyof UpdateTodoInput)[]) {
    if (input[key] !== undefined) {
      ;(payload as Record<string, unknown>)[key] = input[key]
    }
  }

  if (Object.keys(payload).length === 0) {
    return { updated_at }
  }

  let computedPosition: number | undefined

  if (moveToTop && payload.position === undefined) {
    let targetStatus = payload.status
    if (!targetStatus) {
      const rows = await db.select<{ status: TodoStatus }[]>(
        "SELECT status FROM todos WHERE id = $1",
        [id]
      )
      targetStatus = rows[0]?.status
    }
    if (targetStatus) {
      computedPosition = await getTopPosition(targetStatus)
      payload.position = computedPosition
    }
  } else if (payload.position !== undefined) {
    computedPosition = payload.position
  }

  const fields     = Object.keys(payload) as (keyof UpdateTodoInput)[]
  const setClauses = fields.map((f, i) => `${f} = $${i + 1}`).join(", ")
  const values     = fields.map((f) => payload[f] ?? null)

  await db.execute(
    `UPDATE todos SET ${setClauses}, updated_at = $${fields.length + 1} WHERE id = $${fields.length + 2}`,
    [...values, updated_at, id]
  )

  backgroundSync()
  return { updated_at, position: computedPosition }
}

export async function deleteTodo(id: string): Promise<void> {
  await deleteTodos([id])
}

export async function deleteTodos(ids: string[]): Promise<void> {
  if (!ids.length) return
  const db = await getDb()
  const deletedAt = new Date().toISOString()
  await recordLocalTombstones("todos", ids, deletedAt)
  for (const id of ids) {
    await db.execute("DELETE FROM todos WHERE id = $1", [id])
  }
  await safeTursoBatch([
    ...buildRemoteTombstoneStmts("todos", ids, deletedAt),
    ...ids.map(id => ({ sql: "DELETE FROM todos WHERE id = ?", args: [id] })),
  ])
  backgroundSync()
}

export async function archiveTodos(ids: string[]): Promise<void> {
  if (!ids.length) return
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  for (const id of ids) {
    await db.execute(
      "UPDATE todos SET archived = 1, updated_at = $1 WHERE id = $2",
      [updated_at, id]
    )
  }
  backgroundSync()
}

export async function restoreTodos(
  ids: string[]
): Promise<Map<string, { position: number; updated_at: string }>> {
  const result = new Map<string, { position: number; updated_at: string }>()
  if (!ids.length) return result
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  const nextPosByStatus = new Map<TodoStatus, number>()

  // Iterate in reverse so the first ID (most recently archived from
  // getArchivedTodos) ends up with the smallest position (top of column).
  for (const id of [...ids].reverse()) {
    const rows = await db.select<{ status: TodoStatus }[]>(
      "SELECT status FROM todos WHERE id = $1",
      [id]
    )
    const status = rows[0]?.status
    if (!status) continue

    let position: number
    if (nextPosByStatus.has(status)) {
      position = nextPosByStatus.get(status)! - 1
    } else {
      position = await getTopPosition(status)
    }
    nextPosByStatus.set(status, position)

    await db.execute(
      "UPDATE todos SET archived = 0, position = $1, updated_at = $2 WHERE id = $3",
      [position, updated_at, id]
    )
    result.set(id, { position, updated_at })
  }
  backgroundSync()
  return result
}

export async function moveTodoAndReorder(
  id: string,
  status: TodoStatus,
  updates: { id: string; position: number }[]
): Promise<void> {
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  await db.execute(
    "UPDATE todos SET status = $1, updated_at = $2 WHERE id = $3",
    [status, updated_at, id]
  )
  for (const u of updates) {
    await db.execute(
      "UPDATE todos SET position = $1, updated_at = $2 WHERE id = $3",
      [u.position, updated_at, u.id]
    )
  }
  backgroundSync()
}

export async function updateTodoPositions(
  updates: { id: string; position: number }[]
): Promise<void> {
  if (!updates.length) return
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  for (const { id, position } of updates) {
    await db.execute(
      "UPDATE todos SET position = $1, updated_at = $2 WHERE id = $3",
      [position, updated_at, id]
    )
  }
  backgroundSync()
}
