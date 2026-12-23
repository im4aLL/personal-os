import { getAppMode, getTursoConfig } from "#lib/config"
import type {
  TursoArg,
  TursoBatchOptions,
  TursoBatchResult,
  TursoColValue,
  TursoResult,
  TursoStatement,
} from "./turso.types"

export type { TursoBatchResult, TursoStatement } from "./turso.types"

/** Reads and normalizes Turso credentials for HTTP pipeline calls. */
function getConfig() {
  const config = getTursoConfig()
  if (!config) throw new Error("Turso not configured")
  // HTTP API needs https://, not libsql://
  return {
    url:   config.url.replace("libsql://", "https://"),
    token: config.token,
  }
}

const TURSO_REQUEST_TIMEOUT_MS = 15_000

/** Converts a JS value to a Turso pipeline argument object. */
function toArg(val: unknown): TursoArg {
  if (val === null || val === undefined) return { type: "null" }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) {
      throw new Error(`Invalid non-finite numeric SQL argument: ${val}`)
    }
    return { type: Number.isInteger(val) ? "integer" : "real", value: String(val) }
  }
  return { type: "text", value: String(val) }
}

/** Parses a Turso column value back into a JS primitive. */
function parseValue(val: TursoColValue): string | number | null {
  if (val === null || val.type === "null") return null
  if (val.type === "integer") return parseInt(val.value ?? "0", 10)
  if (val.type === "real")    return parseFloat(val.value ?? "0")
  return val.value ?? null
}

/** Executes one or more SQL statements in a single Turso HTTP pipeline request. */
export async function tursoBatch(
  stmts: TursoStatement[],
  options: TursoBatchOptions = {}
): Promise<TursoBatchResult[]> {
  if (stmts.length === 0) return []
  const { url, token } = getConfig()
  const requests = [
    ...stmts.map(stmt => ({
      type: "execute",
      stmt: { sql: stmt.sql, args: (stmt.args ?? []).map(toArg) },
    })),
    { type: "close" },
  ]
  const res = await fetch(`${url}/v2/pipeline`, {
    method:  "POST",
    headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
    signal: AbortSignal.timeout(TURSO_REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Turso HTTP ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const results: TursoBatchResult[] = []

  for (let i = 0; i < stmts.length; i++) {
    const entry = data.results?.[i]
    if (!entry || entry.type === "error") {
      const error = entry?.error?.message ?? "Unknown Turso error"
      if (!options.continueOnError) throw new Error(`Turso: ${error}`)
      results.push({ ok: false, error })
    } else {
      results.push({ ok: true, result: entry.response.result })
    }
  }

  return results
}

/** Runs a single SQL statement through the Turso HTTP pipeline. */
async function pipeline(sql: string, args: unknown[] = []): Promise<TursoResult> {
  const [first] = await tursoBatch([{ sql, args }])
  if (!first?.result) throw new Error(`Turso: ${first?.error ?? "Missing result"}`)
  return first.result
}

/** Executes a single write SQL statement on Turso. */
export async function tursoExecute(sql: string, args: unknown[] = []): Promise<void> {
  await pipeline(sql, args)
}

/** Executes a single SELECT SQL statement on Turso and maps rows to objects. */
export async function tursoSelect<T>(sql: string, args: unknown[] = []): Promise<T[]> {
  const result = await pipeline(sql, args)
  return result.rows.map(row => {
    const obj: Record<string, unknown> = {}
    result.cols.forEach((col, i) => { obj[col.name] = parseValue(row[i]) })
    return obj as T
  })
}

/** Executes a single Turso write, catching errors so offline local writes still succeed. */
export async function safeTursoExecute(sql: string, args: unknown[] = []): Promise<boolean> {
  if (getAppMode() !== "cloud") return false
  try {
    await tursoExecute(sql, args)
    return true
  } catch (err) {
    console.warn("Remote write failed, will reconcile on next sync:", err)
    return false
  }
}

/** Executes a Turso batch write, catching errors so offline local writes still succeed. */
export async function safeTursoBatch(
  stmts: TursoStatement[],
  options: TursoBatchOptions = {}
): Promise<boolean> {
  if (getAppMode() !== "cloud" || stmts.length === 0) return false
  try {
    await tursoBatch(stmts, options)
    return true
  } catch (err) {
    console.warn("Remote batch write failed, will reconcile on next sync:", err)
    return false
  }
}
