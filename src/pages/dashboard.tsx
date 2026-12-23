import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  FolderKanban,
  Link2,
  NotebookPen,
  Plus,
  type LucideIcon,
} from "lucide-react"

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
  high:   "border-transparent bg-red-500/10 text-red-600 dark:text-red-400",
  medium: "border-transparent bg-amber-500/10 text-amber-600 dark:text-amber-400",
  low:    "border-transparent bg-sky-500/10 text-sky-600 dark:text-sky-400",
}

const activityStyle = {
  note: { icon: NotebookPen,   badge: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  link: { icon: Link2,         badge: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  work: { icon: ClipboardList, badge: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
} as const

// ── Building blocks ────────────────────────────────────────────────────────────

function Panel({
  title,
  icon: Icon,
  count,
  countTone = "neutral",
  to,
  children,
}: {
  title: string
  icon: LucideIcon
  count?: number
  countTone?: "neutral" | "destructive"
  to?: string
  children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-2xs">
      <div className="flex items-center justify-between border-b bg-muted/25 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="size-4 shrink-0 text-muted-foreground" />
          <h2 className="text-sm font-semibold tracking-tight truncate">{title}</h2>
          {count !== undefined && count > 0 && (
            <span
              className={cn(
                "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium tabular-nums",
                countTone === "destructive"
                  ? "bg-destructive/10 text-destructive"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {count}
            </span>
          )}
        </div>
        {to && (
          <Link
            to={to}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-accent-ink transition-colors shrink-0"
          >
            View all
            <ArrowRight className="size-3" />
          </Link>
        )}
      </div>
      <div>{children}</div>
    </section>
  )
}

function EmptyState({
  icon: Icon,
  title,
  description,
  iconClassName,
}: {
  icon: LucideIcon
  title: string
  description?: string
  iconClassName?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
      <div
        className={cn(
          "mb-2.5 flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground",
          iconClassName
        )}
      >
        <Icon className="size-4" />
      </div>
      <p className="text-sm font-medium text-foreground/85">{title}</p>
      {description && (
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      )}
    </div>
  )
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border/60">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-2.5 rounded-full shrink-0" />
          <Skeleton className="h-4 flex-1 max-w-[70%]" />
          <Skeleton className="h-4 w-12 shrink-0" />
        </div>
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
      ...notes.map(n => ({ id: n.id, kind: "note" as const, title: noteDisplayTitle(n), meta: "Note",              date: n.updated_at,               to: "/notes" })),
      ...links.map(l => ({ id: l.id, kind: "link" as const, title: l.title,             meta: safeHostname(l.url), date: l.created_at,               to: "/links" })),
      ...logs.map(w  => ({ id: w.id, kind: "work" as const, title: w.title,             meta: "Work log",          date: w.start_date + "T12:00:00", to: "/work-log" })),
    ]
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 7)
  }, [notes, links, logs])

  const activityLoading = notesLoading && linksLoading && logsLoading

  const stats = [
    {
      label: "In Progress",
      value: inProgress.length,
      to: "/todo",
      loading: todosLoading,
      icon: Clock,
      iconClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    },
    {
      label: "Notes",
      value: notes.length,
      to: "/notes",
      loading: notesLoading,
      icon: NotebookPen,
      iconClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    {
      label: "Saved Links",
      value: linksCount ?? links.length,
      to: "/links",
      loading: linksLoading && linksCount === null,
      icon: Link2,
      iconClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Logged this week",
      value: thisWeekCount,
      to: "/work-log",
      loading: logsLoading,
      icon: ClipboardList,
      iconClass: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
  ]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting()}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>{today}</span>
            {!todosLoading && overdue.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-destructive">{overdue.length} overdue</span>
              </>
            )}
            {!todosLoading && dueToday.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-foreground/80">{dueToday.length} due today</span>
              </>
            )}
          </p>
        </div>
        <Button onClick={openAddTodo} className="gap-1.5 shadow-2xs">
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(stat => {
          const Icon = stat.icon
          return (
            <Link
              key={stat.label}
              to={stat.to}
              className="group flex flex-col justify-between rounded-xl border bg-card p-4 shadow-2xs transition-all hover:border-foreground/20 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
                <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", stat.iconClass)}>
                  <Icon className="size-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                {stat.loading ? (
                  <Skeleton className="h-7 w-12" />
                ) : (
                  <p className="text-2xl font-semibold tracking-tight tabular-nums leading-none">
                    {stat.value}
                  </p>
                )}
                <ChevronRight className="size-3.5 text-muted-foreground/50 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
              </div>
            </Link>
          )
        })}
      </div>

      {/* Main bento grid */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left column: Focus + Projects */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          <Panel
            title="Today & Overdue"
            icon={CalendarClock}
            count={todosLoading ? undefined : focus.length}
            countTone={overdue.length > 0 ? "destructive" : "neutral"}
            to="/todo"
          >
            {todosLoading ? (
              <ListSkeleton rows={3} />
            ) : focus.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                title="All caught up"
                description="Nothing due today or overdue."
              />
            ) : (
              <div className="divide-y divide-border/60">
                {focus.map(t => {
                  const od = t.due_date! < iso
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleOpenTodo(t)}
                      className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 cursor-pointer focus-visible:outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span
                        className={cn(
                          "size-2 rounded-full shrink-0",
                          od ? "bg-destructive" : "bg-sky-500"
                        )}
                      />
                      <span className="flex-1 truncate text-sm font-medium text-foreground">
                        {t.title}
                      </span>
                      {t.priority && (
                        <Badge
                          variant="outline"
                          className={cn("h-5 px-1.5 py-0 text-[10px] font-medium capitalize", priorityTint[t.priority])}
                        >
                          {t.priority}
                        </Badge>
                      )}
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                          od
                            ? "bg-destructive/10 text-destructive"
                            : "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                        )}
                      >
                        {od ? "Overdue" : "Today"}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </Panel>

          <Panel
            title="Active Projects"
            icon={FolderKanban}
            count={projectsLoading ? undefined : projects.length}
            to="/projects"
          >
            {projectsLoading ? (
              <ListSkeleton rows={2} />
            ) : projects.length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title="No projects yet"
                description="Create a project to track milestones and progress."
              />
            ) : (
              <div className="divide-y divide-border/60">
                {projects.map(project => {
                  const { pct, isDone, detail } = getProjectCompletion(project, progress[project.id])
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => handleOpenProject(project.id)}
                      className={cn(
                        "group flex w-full flex-col gap-2.5 px-4 py-3.5 text-left transition-colors hover:bg-muted/40 cursor-pointer focus-visible:outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        isDone && "opacity-65"
                      )}
                    >
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-medium">
                          <span className="truncate">{project.name}</span>
                          {isDone && (
                            <Badge variant="secondary" className="h-4 px-1.5 py-0 text-[10px] shrink-0">
                              Done
                            </Badge>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                          <span className="text-muted-foreground">{detail}</span>
                          <span className="font-semibold text-foreground/85">{pct}%</span>
                          <ChevronRight className="size-3.5 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            isDone ? "bg-emerald-500" : "bg-accent-ink"
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </Panel>
        </div>

        {/* Right column: In Progress + Recent Activity */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <Panel
            title="In Progress"
            icon={Clock}
            count={todosLoading ? undefined : inProgress.length}
            to="/todo"
          >
            {todosLoading ? (
              <ListSkeleton rows={3} />
            ) : inProgress.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="Nothing in progress"
                description="Move a todo to In Progress to keep it front and center."
              />
            ) : (
              <div className="divide-y divide-border/60">
                {inProgress.slice(0, 6).map(todo => (
                  <button
                    key={todo.id}
                    type="button"
                    onClick={() => handleOpenTodo(todo)}
                    className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 cursor-pointer focus-visible:outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="size-2 rounded-full bg-accent-ink shrink-0" />
                    <span className="flex-1 truncate text-sm text-foreground">{todo.title}</span>
                    {todo.priority && (
                      <Badge
                        variant="outline"
                        className={cn("h-5 px-1.5 py-0 text-[10px] font-medium capitalize shrink-0", priorityTint[todo.priority])}
                      >
                        {todo.priority}
                      </Badge>
                    )}
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/40 opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Recent Activity" icon={Activity}>
            {activityLoading ? (
              <ListSkeleton rows={4} />
            ) : activity.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No activity yet"
                description="Notes, saved links, and work logs will appear here."
              />
            ) : (
              <div className="divide-y divide-border/60">
                {activity.map(item => {
                  const { icon: Icon, badge } = activityStyle[item.kind]
                  return (
                    <Link
                      key={`${item.kind}-${item.id}`}
                      to={item.to}
                      className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <div className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", badge)}>
                        <Icon className="size-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{item.meta}</p>
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/80">
                        {relativeDate(item.date)}
                      </span>
                    </Link>
                  )
                })}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
