import { create } from "zustand"
import { getWorkLogs, getAllUsedTags } from "#lib/work-logs"
import { groupByWeek, type WeekGroup } from "#lib/week-groups"
import type { WorkLogWithTags } from "#lib/types/work-log"
import type { WorkLogFilter } from "#lib/types/work-log"

interface WorkLogsStore {
  logs:       WorkLogWithTags[]
  groups:     WeekGroup[]
  allTags:    string[]
  loading:    boolean
  filter:     WorkLogFilter

  loadWorkLogs:    () => Promise<void>
  refreshWorkLogs: () => Promise<void>
  applyFilter:     (filter: WorkLogFilter) => Promise<void>
  addWorkLog:      (log: WorkLogWithTags) => void
  patchWorkLog:    (id: string, patch: Partial<WorkLogWithTags>) => void
  removeWorkLog:   (id: string) => void
  reloadTags:      () => Promise<void>
  reset:           () => void
}

/** Orders work logs by start_date descending, breaking ties by created_at descending. */
function byStartDateDesc(a: WorkLogWithTags, b: WorkLogWithTags): number {
  const byDate = b.start_date.localeCompare(a.start_date)
  if (byDate !== 0) {
    return byDate
  }
  return b.created_at.localeCompare(a.created_at)
}

function buildGroups(logs: WorkLogWithTags[]): WeekGroup[] {
  return groupByWeek(logs)
}

let workLogsGeneration = 0

function matchesWorkLogFilter(log: WorkLogWithTags, filter: WorkLogFilter): boolean {
  const q = filter.query?.trim().toLowerCase()
  if (q && !log.title.toLowerCase().includes(q)) return false
  if (filter.dateFrom && log.end_date < filter.dateFrom) return false
  if (filter.dateTo && log.start_date > filter.dateTo) return false
  return true
}

export const useWorkLogsStore = create<WorkLogsStore>((set, get) => ({
  logs:    [],
  groups:  [],
  allTags: [],
  loading: true,
  filter:  {},

  loadWorkLogs: async () => {
    const gen = ++workLogsGeneration
    set({ loading: true, filter: {} })
    try {
      const [logs, allTags] = await Promise.all([getWorkLogs(), getAllUsedTags()])
      if (gen !== workLogsGeneration) return
      set({ logs, groups: buildGroups(logs), allTags, loading: false })
    } catch (err) {
      if (gen !== workLogsGeneration) return
      console.error("Failed to load work logs:", err)
      set({ loading: false })
    }
  },

  refreshWorkLogs: async () => {
    const gen = ++workLogsGeneration
    try {
      const filter = get().filter
      const [logs, allTags] = await Promise.all([getWorkLogs(filter), getAllUsedTags()])
      if (gen !== workLogsGeneration) return
      set({ logs, groups: buildGroups(logs), allTags, loading: false })
    } catch (err) {
      if (gen !== workLogsGeneration) return
      console.error("Failed to refresh work logs:", err)
      set({ loading: false })
    }
  },

  applyFilter: async (filter: WorkLogFilter) => {
    const gen = ++workLogsGeneration
    set({ filter })
    try {
      const logs = await getWorkLogs(filter)
      if (gen !== workLogsGeneration) return
      set({ logs, groups: buildGroups(logs), loading: false })
    } catch (err) {
      if (gen !== workLogsGeneration) return
      console.error("Failed to filter work logs:", err)
      set({ loading: false })
    }
  },

  addWorkLog: (log) =>
    set(s => {
      if (!matchesWorkLogFilter(log, s.filter)) return s
      const logs = [log, ...s.logs.filter(l => l.id !== log.id)].sort(byStartDateDesc)
      return { logs, groups: buildGroups(logs) }
    }),

  patchWorkLog: (id, patch) =>
    set(s => {
      const logs = s.logs
        .map(l => l.id === id ? { ...l, ...patch } : l)
        .filter(l => matchesWorkLogFilter(l, s.filter))
        .sort(byStartDateDesc)
      return { logs, groups: buildGroups(logs) }
    }),

  removeWorkLog: (id) =>
    set(s => {
      const logs = s.logs.filter(l => l.id !== id)
      return { logs, groups: buildGroups(logs) }
    }),

  reloadTags: async () => {
    const allTags = await getAllUsedTags()
    set({ allTags })
  },

  reset: () => {
    workLogsGeneration++
    set({
      logs:    [],
      groups:  [],
      allTags: [],
      loading: true,
      filter:  {},
    })
  },
}))
