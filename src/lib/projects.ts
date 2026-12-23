import { getDb } from "#lib/db"
import { syncTodos } from "#lib/sync"
import { safeTursoBatch, safeTursoExecute } from "#lib/turso"
import { buildRemoteTombstoneStmts, recordLocalTombstones } from "#lib/tombstones"
import { getAppMode } from "#lib/config"
import { randomUUID } from "#lib/uuid"
import type {
  Project, ProjectPhase, WorkItem, WorkItemWithPhase,
  CreateProjectInput, UpdateProjectInput,
  CreatePhaseInput, UpdatePhaseInput,
  CreateWorkItemInput, UpdateWorkItemInput,
} from "#lib/types/project"

function backgroundSync() {
  if (getAppMode() !== "cloud") return
  syncTodos({ silent: true }).catch(err => console.warn("Projects background sync failed:", err))
}

// Mirrors a write to Turso without letting a flaky/unreachable remote block
// the local write that already succeeded — backgroundSync() reconciles later.
async function mirrorToCloud(sql: string, args: unknown[]): Promise<void> {
  await safeTursoExecute(sql, args)
}

// ── Raw DB row helpers ────────────────────────────────────────────────────────

interface WorkItemRow extends Omit<WorkItem, "is_separator"> {
  is_separator: number
}

function toWorkItem(row: WorkItemRow): WorkItem {
  return { ...row, is_separator: row.is_separator === 1 }
}

// ── Projects ──────────────────────────────────────────────────────────────────

export async function getProjects(): Promise<Project[]> {
  const db = await getDb()
  return db.select<Project[]>("SELECT * FROM projects ORDER BY position ASC")
}

export async function createProject(input: CreateProjectInput): Promise<Project> {
  const db  = await getDb()
  const id  = randomUUID()
  const now = new Date().toISOString()
  const [{ next_pos }] = await db.select<{ next_pos: number }[]>(
    "SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM projects"
  )
  const position = next_pos
  const project: Project = { id, ...input, position, created_at: now, updated_at: now }

  await db.execute(
    "INSERT INTO projects (id,name,start_date,week_count,position,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [id, input.name, input.start_date, input.week_count, position, now, now]
  )
  await mirrorToCloud(
    "INSERT OR IGNORE INTO projects (id,name,start_date,week_count,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
    [id, input.name, input.start_date, input.week_count, position, now, now]
  )
  backgroundSync()
  return project
}

export async function updateProject(id: string, input: UpdateProjectInput): Promise<void> {
  const fields = (Object.keys(input) as (keyof UpdateProjectInput)[]).filter(
    f => input[f] !== undefined
  )
  if (fields.length === 0) return

  const db         = await getDb()
  const updated_at = new Date().toISOString()
  const setClauses = fields.map((f, i) => `${f} = $${i + 1}`).join(", ")
  const values     = fields.map(f => input[f] ?? null)

  await db.execute(
    `UPDATE projects SET ${setClauses}, updated_at = $${fields.length + 1} WHERE id = $${fields.length + 2}`,
    [...values, updated_at, id]
  )
  const setClouds = fields.map(f => `${f} = ?`).join(", ")
  await mirrorToCloud(`UPDATE projects SET ${setClouds}, updated_at = ? WHERE id = ?`, [...values, updated_at, id])

  if (input.week_count !== undefined) {
    await db.execute(
      `UPDATE work_items
       SET start_week = MIN(start_week, $1),
           end_week   = MIN(end_week, $1),
           updated_at = $2
       WHERE project_id = $3 AND (start_week > $1 OR end_week > $1)`,
      [input.week_count, updated_at, id]
    )
    await mirrorToCloud(
      `UPDATE work_items
       SET start_week = MIN(start_week, ?),
           end_week   = MIN(end_week, ?),
           updated_at = ?
       WHERE project_id = ? AND (start_week > ? OR end_week > ?)`,
      [input.week_count, input.week_count, updated_at, id, input.week_count, input.week_count]
    )
  }

  backgroundSync()
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb()
  const deletedAt = new Date().toISOString()
  const [phaseRows, itemRows] = await Promise.all([
    db.select<{ id: string }[]>("SELECT id FROM project_phases WHERE project_id = $1", [id]),
    db.select<{ id: string }[]>("SELECT id FROM work_items WHERE project_id = $1", [id]),
  ])
  const phaseIds = phaseRows.map(p => p.id)
  const itemIds = itemRows.map(w => w.id)

  await recordLocalTombstones("projects", [id], deletedAt)
  await recordLocalTombstones("project_phases", phaseIds, deletedAt)
  await recordLocalTombstones("work_items", itemIds, deletedAt)
  await db.execute("DELETE FROM work_items WHERE project_id = $1", [id])
  await db.execute("DELETE FROM project_phases WHERE project_id = $1", [id])
  await db.execute("DELETE FROM projects WHERE id = $1", [id])

  await safeTursoBatch([
    ...buildRemoteTombstoneStmts("projects", [id], deletedAt),
    ...buildRemoteTombstoneStmts("project_phases", phaseIds, deletedAt),
    ...buildRemoteTombstoneStmts("work_items", itemIds, deletedAt),
    { sql: "DELETE FROM work_items WHERE project_id = ?", args: [id] },
    { sql: "DELETE FROM project_phases WHERE project_id = ?", args: [id] },
    { sql: "DELETE FROM projects WHERE id = ?", args: [id] },
  ])
  backgroundSync()
}

// ── Phases ────────────────────────────────────────────────────────────────────

export async function getPhasesForProject(projectId: string): Promise<ProjectPhase[]> {
  const db = await getDb()
  return db.select<ProjectPhase[]>(
    "SELECT * FROM project_phases WHERE project_id = $1 ORDER BY position ASC",
    [projectId]
  )
}

export async function createPhase(projectId: string, input: CreatePhaseInput, position: number): Promise<ProjectPhase> {
  const db  = await getDb()
  const id  = randomUUID()
  const now = new Date().toISOString()
  const phase: ProjectPhase = { id, project_id: projectId, ...input, position, created_at: now, updated_at: now }

  await db.execute(
    "INSERT INTO project_phases (id,project_id,name,color,position,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [id, projectId, input.name, input.color, position, now, now]
  )
  await mirrorToCloud(
    "INSERT OR IGNORE INTO project_phases (id,project_id,name,color,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
    [id, projectId, input.name, input.color, position, now, now]
  )
  backgroundSync()
  return phase
}

export async function updatePhase(id: string, input: UpdatePhaseInput): Promise<void> {
  const fields = (Object.keys(input) as (keyof UpdatePhaseInput)[]).filter(
    f => input[f] !== undefined
  )
  if (fields.length === 0) return

  const db         = await getDb()
  const updated_at = new Date().toISOString()
  const setClauses = fields.map((f, i) => `${f} = $${i + 1}`).join(", ")
  const values     = fields.map(f => input[f] ?? null)

  await db.execute(
    `UPDATE project_phases SET ${setClauses}, updated_at = $${fields.length + 1} WHERE id = $${fields.length + 2}`,
    [...values, updated_at, id]
  )
  const setClouds = fields.map(f => `${f} = ?`).join(", ")
  await mirrorToCloud(
    `UPDATE project_phases SET ${setClouds}, updated_at = ? WHERE id = ?`,
    [...values, updated_at, id]
  )
  backgroundSync()
}

export async function deletePhase(id: string): Promise<void> {
  const db = await getDb()
  const deletedAt = new Date().toISOString()

  await recordLocalTombstones("project_phases", [id], deletedAt)
  await db.execute("UPDATE work_items SET phase_id = NULL, updated_at = $1 WHERE phase_id = $2", [deletedAt, id])
  await db.execute("DELETE FROM project_phases WHERE id = $1", [id])

  await safeTursoBatch([
    ...buildRemoteTombstoneStmts("project_phases", [id], deletedAt),
    { sql: "UPDATE work_items SET phase_id = NULL, updated_at = ? WHERE phase_id = ?", args: [deletedAt, id] },
    { sql: "DELETE FROM project_phases WHERE id = ?", args: [id] },
  ])
  backgroundSync()
}

export async function reorderPhases(orderedIds: string[]): Promise<void> {
  if (orderedIds.length === 0) return
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  for (let i = 0; i < orderedIds.length; i++) {
    await db.execute(
      "UPDATE project_phases SET position = $1, updated_at = $2 WHERE id = $3",
      [i, updated_at, orderedIds[i]]
    )
  }
  await safeTursoBatch(
    orderedIds.map((id, i) => ({
      sql:  "UPDATE project_phases SET position = ?, updated_at = ? WHERE id = ?",
      args: [i, updated_at, id],
    }))
  )
  backgroundSync()
}

// ── Work items ────────────────────────────────────────────────────────────────

export interface ProjectProgress {
  project_id: string
  total:      number
  done:       number
}

export async function getProjectProgress(): Promise<ProjectProgress[]> {
  const db = await getDb()
  return db.select<ProjectProgress[]>(
    `SELECT project_id,
            COUNT(*) AS total,
            COUNT(CASE WHEN status = 'done' THEN 1 END) AS done
     FROM work_items
     WHERE is_separator = 0
     GROUP BY project_id`
  )
}

export async function getWorkItemsForProject(projectId: string): Promise<WorkItemWithPhase[]> {
  const db    = await getDb()
  const rows  = await db.select<WorkItemRow[]>(
    "SELECT * FROM work_items WHERE project_id = $1 ORDER BY position ASC",
    [projectId]
  )
  const phases = await getPhasesForProject(projectId)
  const phaseMap = new Map(phases.map(p => [p.id, p]))

  return rows.map(row => ({
    ...toWorkItem(row),
    phase: row.phase_id ? (phaseMap.get(row.phase_id) ?? null) : null,
  }))
}

export async function createWorkItem(projectId: string, input: CreateWorkItemInput): Promise<WorkItemWithPhase> {
  const db  = await getDb()
  const id  = randomUUID()
  const now = new Date().toISOString()

  const item: WorkItem = {
    id, project_id: projectId, ...input,
    created_at: now, updated_at: now,
  }

  await db.execute(
    `INSERT INTO work_items (id,project_id,phase_id,title,person,comment,jira_ticket,status,start_week,end_week,position,is_separator,created_at,updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [id, projectId, input.phase_id, input.title, input.person, input.comment, input.jira_ticket,
     input.status, input.start_week, input.end_week, input.position,
     input.is_separator ? 1 : 0, now, now]
  )
  await mirrorToCloud(
    `INSERT OR IGNORE INTO work_items (id,project_id,phase_id,title,person,comment,jira_ticket,status,start_week,end_week,position,is_separator,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, projectId, input.phase_id, input.title, input.person, input.comment, input.jira_ticket,
     input.status, input.start_week, input.end_week, input.position,
     input.is_separator ? 1 : 0, now, now]
  )
  backgroundSync()

  const phases = await getPhasesForProject(projectId)
  const phase  = input.phase_id ? (phases.find(p => p.id === input.phase_id) ?? null) : null
  return { ...item, phase }
}

export async function updateWorkItem(id: string, input: UpdateWorkItemInput): Promise<void> {
  const fields = (Object.keys(input) as (keyof UpdateWorkItemInput)[]).filter(
    f => input[f] !== undefined
  )
  if (fields.length === 0) return

  const db         = await getDb()
  const updated_at = new Date().toISOString()
  const setClauses = fields.map((f, i) => `${f} = $${i + 1}`).join(", ")
  const values     = fields.map(f => input[f] ?? null)

  await db.execute(
    `UPDATE work_items SET ${setClauses}, updated_at = $${fields.length + 1} WHERE id = $${fields.length + 2}`,
    [...values, updated_at, id]
  )
  const setClouds = fields.map(f => `${f} = ?`).join(", ")
  await mirrorToCloud(`UPDATE work_items SET ${setClouds}, updated_at = ? WHERE id = ?`, [...values, updated_at, id])
  backgroundSync()
}

export async function deleteWorkItem(id: string): Promise<void> {
  const db = await getDb()
  const deletedAt = new Date().toISOString()
  await recordLocalTombstones("work_items", [id], deletedAt)
  await db.execute("DELETE FROM work_items WHERE id = $1", [id])
  await safeTursoBatch([
    ...buildRemoteTombstoneStmts("work_items", [id], deletedAt),
    { sql: "DELETE FROM work_items WHERE id = ?", args: [id] },
  ])
  backgroundSync()
}

export async function reorderWorkItems(_projectId: string, orderedIds: string[]): Promise<void> {
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  for (let i = 0; i < orderedIds.length; i++) {
    await db.execute(
      "UPDATE work_items SET position = $1, updated_at = $2 WHERE id = $3",
      [i, updated_at, orderedIds[i]]
    )
    await mirrorToCloud(
      "UPDATE work_items SET position = ?, updated_at = ? WHERE id = ?",
      [i, updated_at, orderedIds[i]]
    )
  }
  backgroundSync()
}

export async function reorderProjects(orderedIds: string[]): Promise<void> {
  const db         = await getDb()
  const updated_at = new Date().toISOString()
  for (let i = 0; i < orderedIds.length; i++) {
    await db.execute(
      "UPDATE projects SET position = $1, updated_at = $2 WHERE id = $3",
      [i, updated_at, orderedIds[i]]
    )
    await mirrorToCloud(
      "UPDATE projects SET position = ?, updated_at = ? WHERE id = ?",
      [i, updated_at, orderedIds[i]]
    )
  }
  backgroundSync()
}
