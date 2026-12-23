const MS_PER_DAY = 86_400_000

/** Formats a Date as a local YYYY-MM-DD calendar string. */
export function toLocalISODate(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** Converts a YYYY-MM-DD calendar date string to a UTC midnight timestamp. */
export function isoDateToUtcMs(dateStr: string): number {
  const [year, month, day] = dateStr.split("-").map(Number)
  return Date.UTC(year, month - 1, day)
}

/** Computes the exact whole-day difference between two YYYY-MM-DD dates using UTC midnight math. */
export function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  return Math.round((isoDateToUtcMs(toDateStr) - isoDateToUtcMs(fromDateStr)) / MS_PER_DAY)
}
