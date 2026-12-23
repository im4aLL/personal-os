import { useCallback, useEffect, useRef, useState } from "react"
import { Search, Plus, X, ClipboardList } from "lucide-react"
import { useDebounce } from "use-debounce"

import { Button } from "#components/ui/button"
import { Input } from "#components/ui/input"
import { Skeleton } from "#components/ui/skeleton"
import { DatePicker } from "#components/ui/date-picker"
import { toLocalISODate } from "#lib/date-utils"
import { cn } from "#lib/utils"
import { useKeyboardShortcuts } from "#hooks/use-keyboard-shortcuts"
import { useWorkLogsStore } from "#store/work-logs"
import { WeekGroup } from "./week-group"
import { WorkLogDialog } from "./work-log-dialog"
import type { WorkLogWithTags } from "#lib/types/work-log"

type DatePreset = "this-week" | "last-week" | "this-month"

function getPresetRange(preset: DatePreset): { from: string; to: string } {
  const now   = new Date()
  const today = toLocalISODate(now)
  if (preset === "this-week") {
    const day = now.getDay() === 0 ? 6 : now.getDay() - 1
    const mon = new Date(now); mon.setDate(now.getDate() - day)
    return { from: toLocalISODate(mon), to: today }
  }
  if (preset === "last-week") {
    const day = now.getDay() === 0 ? 6 : now.getDay() - 1
    const mon = new Date(now); mon.setDate(now.getDate() - day - 7)
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
    return { from: toLocalISODate(mon), to: toLocalISODate(sun) }
  }
  return {
    from: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`,
    to:   today,
  }
}

export function WorkLogList() {
  const groups  = useWorkLogsStore(s => s.groups)
  const loading = useWorkLogsStore(s => s.loading)
  const { loadWorkLogs, applyFilter } = useWorkLogsStore.getState()

  const searchInputRef = useRef<HTMLInputElement>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingLog, setEditingLog] = useState<WorkLogWithTags | undefined>(undefined)
  const [search,     setSearch]     = useState("")
  const [dateFrom,   setDateFrom]   = useState("")
  const [dateTo,     setDateTo]     = useState("")

  const [debouncedSearch] = useDebounce(search, 300)

  const hasFilters = !!search || !!dateFrom || !!dateTo

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus()
  }, [])

  const openCreate = useCallback(() => {
    setEditingLog(undefined)
    setDialogOpen(true)
  }, [])

  useKeyboardShortcuts({
    onSearch: focusSearch,
    onNew: openCreate,
  })

  const lastFilterRef = useRef({ query: "", dateFrom: "", dateTo: "" })

  useEffect(() => { loadWorkLogs() }, [loadWorkLogs])

  // Re-apply filter whenever search or dates actually change after initial mount
  useEffect(() => {
    const query = debouncedSearch.trim()
    const prev = lastFilterRef.current
    if (prev.query === query && prev.dateFrom === dateFrom && prev.dateTo === dateTo) {
      return
    }
    lastFilterRef.current = { query, dateFrom, dateTo }
    void applyFilter({
      query:    query    || undefined,
      dateFrom: dateFrom || undefined,
      dateTo:   dateTo   || undefined,
    })
  }, [debouncedSearch, dateFrom, dateTo, applyFilter])

  function openEdit(log: WorkLogWithTags) {
    setEditingLog(log)
    setDialogOpen(true)
  }

  function clearFilters() { setSearch(""); setDateFrom(""); setDateTo("") }

  function setPreset(preset: DatePreset) {
    const { from, to } = getPresetRange(preset)
    if (dateFrom === from && dateTo === to) {
      setDateFrom("")
      setDateTo("")
      return
    }
    setDateFrom(from)
    setDateTo(to)
  }

  function isPresetActive(preset: DatePreset): boolean {
    if (!dateFrom || !dateTo) return false
    const { from, to } = getPresetRange(preset)
    return dateFrom === from && dateTo === to
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Row 1 — Search + Add */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            className={cn("pl-8 h-9 text-sm", search && "pr-8")}
            placeholder="Search entries…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <Button className="ml-auto" onClick={openCreate}>
          <Plus className="size-4" />
          Add entry
        </Button>
      </div>

      {/* Row 2 — Date range + presets + clear */}
      <div className="flex items-center gap-2 flex-wrap">
        <DatePicker
          value={dateFrom}
          onChange={v => {
            const next = v ?? ""
            if (next && dateTo && next > dateTo) {
              setDateFrom(dateTo)
              setDateTo(next)
            } else {
              setDateFrom(next)
            }
          }}
          placeholder="From"
        />
        <span className="text-xs text-muted-foreground">→</span>
        <DatePicker
          value={dateTo}
          onChange={v => {
            const next = v ?? ""
            if (next && dateFrom && next < dateFrom) {
              setDateFrom(next)
              setDateTo(dateFrom)
            } else {
              setDateTo(next)
            }
          }}
          placeholder="To"
        />

        <div className="flex items-center gap-1 ml-1">
          {(["this-week", "last-week", "this-month"] as const).map(preset => {
            const active = isPresetActive(preset)
            return (
              <Button
                key={preset}
                variant={active ? "secondary" : "ghost"}
                size="xs"
                aria-pressed={active}
                className={cn(!active && "text-muted-foreground")}
                onClick={() => setPreset(preset)}
              >
                {preset === "this-week" ? "This week" : preset === "last-week" ? "Last week" : "This month"}
              </Button>
            )
          })}
        </div>

        {hasFilters && (
          <Button variant="ghost" size="xs" className="text-muted-foreground ml-auto" onClick={clearFilters}>
            <X className="size-3" />
            Clear
          </Button>
        )}
      </div>

      {/* Grouped list */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {loading ? (
          <div className="space-y-6">
            {[1, 2].map(g => (
              <div key={g} className="space-y-2">
                <Skeleton className="h-4 w-24" />
                {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
              </div>
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className={cn("flex flex-col items-center justify-center h-full gap-3 text-muted-foreground")}>
            <ClipboardList className="size-10 opacity-20" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium">{hasFilters ? "No entries match your filters" : "No entries yet"}</p>
              <p className="text-xs opacity-70">{hasFilters ? "Try adjusting your search or date range" : "Start logging what you work on each day"}</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {groups.map(group => (
              <WeekGroup key={group.weekKey} group={group} onEdit={openEdit} />
            ))}
          </div>
        )}
      </div>

      <WorkLogDialog open={dialogOpen} onOpenChange={setDialogOpen} log={editingLog} />
    </div>
  )
}
