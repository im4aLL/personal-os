export type TursoArg = { type: "text" | "integer" | "real" | "null"; value?: string }
export type TursoColValue = null | { type: "text" | "integer" | "real" | "null"; value?: string }

export interface TursoResult {
  cols: { name: string }[]
  rows: TursoColValue[][]
}

export interface TursoStatement {
  sql: string
  args?: unknown[]
}

export interface TursoBatchResult {
  ok: boolean
  error?: string
  result?: TursoResult
}

export interface TursoBatchOptions {
  continueOnError?: boolean
}
