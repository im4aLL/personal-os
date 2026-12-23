import { diffCalendarDays, toLocalISODate } from "#lib/date-utils"
import type { WorkLogWithTags } from "#lib/types/work-log"

export interface WeekGroup {
  label:   string   // "This week" | "Last week" | "Week of Jul 7"
  weekKey: string   // "2026-W28" for stable React keys
  logs:    WorkLogWithTags[]
}

/** Returns the ISO week key "YYYY-Www" for a YYYY-MM-DD date string. */
function getWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))

  // ISO week: Thursday of the week determines the year
  const day = date.getUTCDay() === 0 ? 7 : date.getUTCDay()
  const thursday = new Date(date)
  thursday.setUTCDate(date.getUTCDate() + (4 - day))

  const thursdayStr = `${thursday.getUTCFullYear()}-${String(thursday.getUTCMonth() + 1).padStart(2, "0")}-${String(thursday.getUTCDate()).padStart(2, "0")}`
  const yearStartStr = `${thursday.getUTCFullYear()}-01-01`
  const weekNum = Math.ceil((diffCalendarDays(yearStartStr, thursdayStr) + 1) / 7)

  return `${thursday.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`
}

/** Returns the local Monday Date of the week containing dateStr. */
function getMondayOf(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  const date = new Date(y, m - 1, d)
  const day  = date.getDay() === 0 ? 6 : date.getDay() - 1
  const mon  = new Date(date)
  mon.setDate(date.getDate() - day)
  return mon
}

/** Returns a human-readable week label for a YYYY-MM-DD date string. */
function getWeekLabel(dateStr: string): string {
  const thisWeekKey = getWeekKey(toLocalISODate())
  const weekKey     = getWeekKey(dateStr)

  if (weekKey === thisWeekKey) {
    return "This week"
  }

  const lastMonday = new Date()
  const todayDay   = lastMonday.getDay() === 0 ? 6 : lastMonday.getDay() - 1
  lastMonday.setDate(lastMonday.getDate() - todayDay - 7)
  const lastWeekKey = getWeekKey(toLocalISODate(lastMonday))

  if (weekKey === lastWeekKey) {
    return "Last week"
  }

  const monday    = getMondayOf(dateStr)
  const thisYear  = new Date().getFullYear()
  const formatted = monday.toLocaleDateString(undefined, {
    month: "short",
    day:   "numeric",
    ...(monday.getFullYear() !== thisYear ? { year: "numeric" } : {}),
  })
  return `Week of ${formatted}`
}

export function groupByWeek(logs: WorkLogWithTags[]): WeekGroup[] {
  const map = new Map<string, WeekGroup>()

  for (const log of logs) {
    const key = getWeekKey(log.start_date)
    if (!map.has(key)) {
      map.set(key, {
        label:   getWeekLabel(log.start_date),
        weekKey: key,
        logs:    [],
      })
    }
    map.get(key)!.logs.push(log)
  }

  // Groups already ordered newest-first because logs come in start_date DESC order
  return Array.from(map.values())
}
