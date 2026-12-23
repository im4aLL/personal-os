import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router"
import { Plus, NotebookPen, Link as LinkIcon, ClipboardList } from "lucide-react"

import { Button } from "#components/ui/button"
import { Badge } from "#components/ui/badge"
import { Skeleton } from "#components/ui/skeleton"
import { cn } from "#lib/utils"
import { useKeyboardShortcuts } from "#hooks/use-keyboard-shortcuts"

import { useTodosStore } from "#store/todos"
import { useNotesStore } from "#store/notes"
import { useLinksStore } from "#store/links"
import { useWorkLogsStore } from "#store/work-logs"
import { useProjectsStore } from "#store/projects"
import { getLinksCount } from "#lib/links"
import { toLocalISODate } from "#lib/date-utils"
import { safeHostname } from "#lib/url"
import { noteDisplayTitle } from "#lib/types/note"
import { getProjectCompletion } from "#lib/project-progress"
import type { Todo, TodoPriority } from "#lib/types/todo"
import { createTodo, updateTodo } from "#lib/todos"
import { TodoDialog, type TodoFormValues } from "#components/todos/todo-dialog"

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Formats an ISO timestamp as a relative label, falling back to a date for future timestamps. */
function relativeDate(iso: string): string {
  const d    = new Date(iso)
  const diff = Date.now() - d.getTime()
  const sameYear = d.getFullYear() === new Date().getFullYear()
  const formatDate = () =>
    d.toLocaleDateString(undefined, sameYear
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" })

  if (diff < 0) {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    if (d.toDateString() === tomorrow.toDateString()) {
      return "Tomorrow"
    }
    return formatDate()
  }

  const mins  = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  if (mins  < 1)  return "Just now"
  if (mins  < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday"
  return formatDate()
}

function startOfWeek(): Date {
  const d = new Date(); d.setHours(0, 0, 0, 0)
  const day = d.getDay() === 0 ? 6 : d.getDay() - 1   // Mon = 0
  d.setDate(d.getDate() - day)
  return d
}

function greeting(): string {
  const h = new Date().getHours()
  if (h < 5)  return "Working late"
  if (h < 12) return "Good morning"
  if (h < 18) return "Good afternoon"
  return "Good evening"
}

const priorityTint: Record<TodoPriority, string> = {
  high:   "text-red-600 bg-red-500/10 dark:text-red-400",
  medium: "text-amber-600 bg-amber-500/10 dark:text-amber-400",
  low:    "text-sky-600 bg-sky-500/10 dark:text-sky-400",
}

// ── Building blocks ────────────────────────────────────────────────────────────

function SectionHead({ title, to }: { title: string; to?: string }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      {to && (
        <Link to={to} className="text-xs text-muted-foreground hover:text-accent-ink transition-colors">
          View all →
        </Link>
      )}
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center rounded-lg border border-dashed p-6">
      <p className="text-xs text-muted-foreground/70">{text}</p>
    </div>
  )
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-11 w-full rounded-lg" />
      ))}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const navigate = useNavigate()

  const todos           = useTodosStore(s => s.todos)
  const todosLoading    = useTodosStore(s => s.loading)
  const notes           = useNotesStore(s => s.notes)
  const notesLoading    = useNotesStore(s => s.loading)
  const links           = useLinksStore(s => s.links)
  const linksLoading    = useLinksStore(s => s.loading)
  const logs            = useWorkLogsStore(s => s.logs)
  const logsLoading     = useWorkLogsStore(s => s.loading)
  const projects        = useProjectsStore(s => s.projects)
  const projectsLoading = useProjectsStore(s => s.loading)
  const progress        = useProjectsStore(s => s.progress)

  const [todoDialogOpen, setTodoDialogOpen] = useState(false)
  const [editingTodo, setEditingTodo]       = useState<Todo | null>(null)
  const [linksCount, setLinksCount]         = useState<number | null>(null)

  const openAddTodo = useCallback(() => {
    setEditingTodo(null)
    setTodoDialogOpen(true)
  }, [])

  useKeyboardShortcuts({ onNew: openAddTodo })

  useEffect(() => {
    useTodosStore.getState().loadTodos()
    useNotesStore.getState().loadNotes()
    useLinksStore.getState().loadLinks()
    useWorkLogsStore.getState().loadWorkLogs()
    useProjectsStore.getState().loadProjects()
  }, [])

  useEffect(() => {
    let active = true
    getLinksCount()
      .then(count => {
        if (active) {
          setLinksCount(count)
        }
      })
      .catch(err => console.warn("Failed to count links:", err))
    return () => { active = false }
  }, [links])

  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
  const iso = toLocalISODate()

  const counts = useMemo(() => ({
    todo:       todos.filter(t => t.status === "todo").length,
    inProgress: todos.filter(t => t.status === "in_progress").length,
    completed:  todos.filter(t => t.status === "completed").length,
  }), [todos])

  async function handleSaveTodo(values: TodoFormValues) {
    const priority = values.priority === "none" ? null : values.priority as TodoPriority
    if (editingTodo) {
      const patch = {
        title:       values.title,
        description: values.description?.trim() || null,
        priority,
        due_date:    values.due_date?.trim() || null,
        status:      values.status ?? editingTodo.status,
      }
      await updateTodo(editingTodo.id, patch)
      useTodosStore.getState().patchTodo(editingTodo.id, patch)
      return
    }
    const created = await createTodo({
      title:       values.title,
      description: values.description?.trim() || null,
      priority,
      due_date:    values.due_date?.trim() || null,
      status:      values.status ?? "todo",
    })
    useTodosStore.getState().addTodo(created)
  }

  function handleOpenTodo(todo: Todo) {
    setEditingTodo(todo)
    setTodoDialogOpen(true)
  }

  function handleOpenProject(projectId: string) {
    void useProjectsStore.getState().selectProject(projectId)
    navigate("/projects")
  }

  const inProgress = useMemo(() => todos.filter(t => t.status === "in_progress"), [todos])

  const overdue = useMemo(() =>
    todos.filter(t => t.status !== "completed" && t.due_date && t.due_date < iso), [todos, iso])
  const dueToday = useMemo(() =>
    todos.filter(t => t.status !== "completed" && t.due_date === iso), [todos, iso])

  const focus = useMemo(() =>
    [...overdue, ...dueToday]
      .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))
      .slice(0, 6),
    [overdue, dueToday])

  const thisWeekCount = useMemo(() => {
    const start = startOfWeek().getTime()
    return logs.filter(l => new Date(l.start_date + "T00:00:00").getTime() >= start).length
  }, [logs])

  const activity = useMemo(() => {
    type Item = { id: string; kind: "note" | "link" | "work"; title: string; meta: string; date: string; to: string }
    const items: Item[] = [
      ...notes.map(n => ({ id: n.id, kind: "note" as const, title: noteDisplayTitle(n), meta: "Note",     date: n.updated_at,               to: "/notes" })),
      ...links.map(l => ({ id: l.id, kind: "link" as const, title: l.title,             meta: safeHostname(l.url), date: l.created_at,      to: "/links" })),
      ...logs.map(w  => ({ id: w.id, kind: "work" as const, title: w.title,             meta: "Work log",  date: w.start_date + "T12:00:00", to: "/work-log" })),
    ]
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 7)
  }, [notes, links, logs])

  const activityIcon = { note: NotebookPen, link: LinkIcon, work: ClipboardList }
  const activityLoading = notesLoading && linksLoading && logsLoading

  const stats = [
    { label: "In Progress",      value: counts.inProgress,          to: "/todo",     loading: todosLoading },
    { label: "Notes",            value: notes.length,               to: "/notes",    loading: notesLoading },
    { label: "Saved Links",      value: linksCount ?? links.length, to: "/links",    loading: linksLoading && linksCount === null },
    { label: "Logged this week", value: thisWeekCount,              to: "/work-log", loading: logsLoading },
  ]

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{greeting()}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {today}
            {!todosLoading && overdue.length > 0 && <span className="text-destructive"> · {overdue.length} overdue</span>}
            {!todosLoading && dueToday.length > 0 && <span> · {dueToday.length} due today</span>}
          </p>
        </div>
        <Button onClick={openAddTodo}>
          <Plus className="size-4" />
          Add todo
        </Button>
      </div>

      <TodoDialog
        open={todoDialogOpen}
        onOpenChange={(open) => {
          setTodoDialogOpen(open)
          if (!open) setEditingTodo(null)
        }}
        todo={editingTodo}
        defaultStatus="todo"
        onSave={handleSaveTodo}
      />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {stats.map(stat => (
          <Link
            key={stat.label}
            to={stat.to}
            className="rounded-lg border p-4 transition-colors hover:bg-accent/50"
          >
            {stat.loading ? (
              <Skeleton className="h-6 w-12" />
            ) : (
              <p className="text-2xl font-semibold tabular-nums leading-none">{stat.value}</p>
            )}
            <p className="text-xs text-muted-foreground mt-1.5">{stat.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
        {/* Left: focus */}
        <div className="space-y-6">
          <div>
            <SectionHead title="Today & Overdue" to="/todo" />
            <div className="mt-3 space-y-2">
              {todosLoading ? (
                <ListSkeleton rows={3} />
              ) : focus.length === 0 ? (
                <EmptyState text="Nothing due — you're all caught up" />
              ) : focus.map(t => {
                const od = t.due_date! < iso
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleOpenTodo(t)}
                    className="flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className={cn("size-2 rounded-full shrink-0", od ? "bg-destructive" : "bg-sky-500")} />
                    <span className="flex-1 text-sm truncate">{t.title}</span>
                    {t.priority && (
                      <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 h-4", priorityTint[t.priority])}>
                        {t.priority}
                      </Badge>
                    )}
                    <span className={cn("text-xs whitespace-nowrap", od ? "text-destructive font-medium" : "text-muted-foreground")}>
                      {od ? "Overdue" : "Today"}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <SectionHead title="Active Projects" to="/projects" />
            <div className="mt-3 space-y-2">
              {projectsLoading ? (
                <ListSkeleton rows={2} />
              ) : projects.length === 0 ? (
                <EmptyState text="No projects yet" />
              ) : projects.map(project => {
                const { pct, isDone, detail } = getProjectCompletion(project, progress[project.id])
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => handleOpenProject(project.id)}
                    className={cn(
                      "w-full rounded-lg border p-3 text-left transition-colors hover:bg-accent/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isDone && "opacity-60"
                    )}
                  >
                    <div className="flex items-baseline justify-between text-sm mb-2">
                      <span className="font-medium flex items-center gap-2">
                        {project.name}
                        {isDone && <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">Done</Badge>}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {detail} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-accent-ink rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right: rail */}
        <div className="space-y-6">
          <div>
            <SectionHead title="In Progress" to="/todo" />
            <div className="mt-3 space-y-2">
              {todosLoading ? (
                <ListSkeleton rows={3} />
              ) : inProgress.length === 0 ? (
                <EmptyState text="Nothing in progress right now" />
              ) : inProgress.slice(0, 6).map(todo => (
                <button
                  key={todo.id}
                  type="button"
                  onClick={() => handleOpenTodo(todo)}
                  className="flex w-full items-center gap-2.5 rounded-lg border p-3 text-left transition-colors hover:bg-accent/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="size-2 rounded-full bg-accent-ink shrink-0" />
                  <span className="text-sm truncate">{todo.title}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <SectionHead title="Recent Activity" />
            <div className="mt-3 space-y-2">
              {activityLoading ? (
                <ListSkeleton rows={4} />
              ) : activity.length === 0 ? (
                <EmptyState text="No activity yet" />
              ) : activity.map(item => {
                const Icon = activityIcon[item.kind]
                return (
                  <Link
                    key={`${item.kind}-${item.id}`}
                    to={item.to}
                    className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/50"
                  >
                    <div className="flex size-8 shrink-0 items-center justify-center rounded bg-muted">
                      <Icon className="size-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{item.meta} · {relativeDate(item.date)}</p>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
