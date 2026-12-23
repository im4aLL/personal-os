import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable"
import { Archive, Search, X } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#components/ui/alert-dialog"
import { Button, buttonVariants } from "#components/ui/button"
import { Input } from "#components/ui/input"
import { Skeleton } from "#components/ui/skeleton"
import { cn } from "#lib/utils"
import { useKeyboardShortcuts } from "#hooks/use-keyboard-shortcuts"
import { createTodo, updateTodo, updateTodoPositions, moveTodoAndReorder, deleteTodo, deleteTodos, archiveTodos } from "#lib/todos"
import type { Todo, TodoStatus } from "#lib/types/todo"
import { createWorkLog } from "#lib/work-logs"
import { toLocalISODate } from "#lib/date-utils"
import { useTodosStore } from "#store/todos"
import { useWorkLogsStore } from "#store/work-logs"
import { ArchivedTodosDialog } from "./archived-todos-dialog"
import { KanbanColumn } from "./kanban-column"
import { TodoCard } from "./todo-card"
import { TodoDialog, type TodoFormValues } from "./todo-dialog"

const COLUMNS: TodoStatus[] = ["todo", "in_progress", "completed"]

export function KanbanBoard() {
  const todos   = useTodosStore(s => s.todos)
  const loading = useTodosStore(s => s.loading)
  const { loadTodos, addTodo, patchTodo, removeTodo, removeTodos, reorderTodos } = useTodosStore.getState()

  const searchInputRef = useRef<HTMLInputElement>(null)
  const [search,        setSearch]        = useState("")
  const [activeId,      setActiveId]      = useState<string | null>(null)
  const [overStatus,    setOverStatus]    = useState<TodoStatus | null>(null)
  const [dialogOpen,    setDialogOpen]    = useState(false)
  const [editingTodo,   setEditingTodo]   = useState<Todo | null>(null)
  const [defaultStatus, setDefaultStatus] = useState<TodoStatus>("todo")
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [deletingTodo, setDeletingTodo]   = useState<Todo | null>(null)
  const [archivedOpen, setArchivedOpen]   = useState(false)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus()
  }, [])

  const openCreateTodo = useCallback(() => {
    setEditingTodo(null)
    setDefaultStatus("todo")
    setDialogOpen(true)
  }, [])

  useKeyboardShortcuts({
    onSearch: focusSearch,
    onNew: openCreateTodo,
  })

  useEffect(() => { loadTodos() }, [loadTodos])

  // Client-side search filter
  const isSearching = search.trim().length > 0

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return todos
    return todos.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.description?.toLowerCase().includes(q)
    )
  }, [todos, search])

  const allCompleted = useMemo(
    () => todos.filter(t => t.status === "completed"),
    [todos]
  )

  // Group by status
  const byStatus = useMemo(
    () => COLUMNS.reduce(
      (acc, s) => ({ ...acc, [s]: filtered.filter(t => t.status === s) }),
      {} as Record<TodoStatus, Todo[]>
    ),
    [filtered]
  )

  const activeTodo = todos.find(t => t.id === activeId)

  // ── DnD handlers ────────────────────────────────────────────────
  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(active.id as string)
    setOverStatus(todos.find(t => t.id === active.id)?.status ?? null)
  }

  function handleDragOver({ over }: DragOverEvent) {
    if (!over) { setOverStatus(null); return }
    const overId = over.id as string
    const status = COLUMNS.includes(overId as TodoStatus)
      ? (overId as TodoStatus)
      : todos.find(t => t.id === overId)?.status ?? null
    setOverStatus(status)
  }

  async function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null)
    setOverStatus(null)
    if (!over || isSearching) return

    const id         = active.id as string
    const overId     = over.id as string
    const activeTodo = todos.find(t => t.id === id)
    if (!activeTodo) return

    const overIsColumn = COLUMNS.includes(overId as TodoStatus)
    const sourceStatus  = activeTodo.status
    const targetStatus  = overIsColumn
      ? (overId as TodoStatus)
      : todos.find(t => t.id === overId)?.status ?? sourceStatus

    const targetColumnIds = byStatus[targetStatus].map(t => t.id)

    let newTargetIds: string[]
    if (sourceStatus === targetStatus) {
      const oldIndex = targetColumnIds.indexOf(id)
      const newIndex = overIsColumn ? targetColumnIds.length - 1 : targetColumnIds.indexOf(overId)
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return
      newTargetIds = arrayMove(targetColumnIds, oldIndex, newIndex)
    } else {
      const insertIndex = overIsColumn ? targetColumnIds.length : Math.max(0, targetColumnIds.indexOf(overId))
      newTargetIds = [...targetColumnIds.slice(0, insertIndex), id, ...targetColumnIds.slice(insertIndex)]
    }

    if (sourceStatus !== targetStatus) {
      patchTodo(id, { status: targetStatus })
    }
    reorderTodos(newTargetIds)

    const positionUpdates = newTargetIds.map((tid, i) => ({ id: tid, position: i }))
    try {
      if (sourceStatus !== targetStatus) {
        await moveTodoAndReorder(id, targetStatus, positionUpdates)
      } else {
        await updateTodoPositions(positionUpdates)
      }
    } catch (err) {
      console.error("Failed to update todo:", err)
      loadTodos() // revert on failure
    }
  }

  // ── Dialog handlers ──────────────────────────────────────────────
  function openCreate(status: TodoStatus) {
    setEditingTodo(null)
    setDefaultStatus(status)
    setDialogOpen(true)
  }

  function openEdit(todo: Todo) {
    setEditingTodo(todo)
    setDialogOpen(true)
  }

  async function handleSave(values: TodoFormValues) {
    const priority = values.priority === "none" ? null : values.priority as Todo["priority"]
    const due_date = values.due_date?.trim() || null

    if (editingTodo) {
      const patch = {
        title:       values.title,
        description: values.description?.trim() || null,
        priority,
        due_date,
        status:      values.status,
      }
      const { updated_at, position } = await updateTodo(editingTodo.id, patch)
      patchTodo(editingTodo.id, {
        ...patch,
        updated_at,
        ...(position !== undefined ? { position } : {}),
      })
    } else {
      const created = await createTodo({
        title:       values.title,
        description: values.description?.trim() || null,
        priority,
        due_date,
        status:      values.status ?? defaultStatus,
      })
      addTodo(created)
    }
  }

  function requestDelete(id: string) {
    const todo = todos.find(t => t.id === id) ?? null
    setDeletingTodo(todo)
  }

  async function handleConfirmDelete() {
    if (!deletingTodo) return
    const id = deletingTodo.id
    setDeletingTodo(null)
    removeTodo(id)
    try {
      await deleteTodo(id)
    } catch (err) {
      console.error("Failed to delete todo:", err)
      loadTodos() // revert on failure
    }
  }

  async function handleAddWorkLog(todo: Todo) {
    const today = toLocalISODate()
    try {
      const created = await createWorkLog({
        title:       todo.title,
        description: todo.description,
        start_date:  today,
        end_date:    today,
        tags:        [],
      })
      useWorkLogsStore.getState().addWorkLog(created)
      toast.success("Added to work log")
    } catch (err) {
      console.error("Failed to create work log from todo:", err)
      toast.error("Failed to add work log")
    }
  }

  async function handleArchiveCompleted() {
    const ids = allCompleted.map(t => t.id)
    if (!ids.length) return
    removeTodos(ids)
    try {
      await archiveTodos(ids)
      toast.success(`Archived ${ids.length} completed ${ids.length === 1 ? "todo" : "todos"}`)
    } catch (err) {
      console.error("Failed to archive completed todos:", err)
      toast.error("Failed to archive completed todos")
      loadTodos() // revert on failure
    }
  }

  async function handleClearCompleted() {
    const ids = allCompleted.map(t => t.id)
    setClearConfirmOpen(false)
    if (!ids.length) return
    removeTodos(ids)
    try {
      await deleteTodos(ids)
    } catch (err) {
      console.error("Failed to clear completed todos:", err)
      loadTodos() // revert on failure
    }
  }

  // ── Render ───────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex gap-4 h-full">
        {COLUMNS.map(s => (
          <div key={s} className="flex-1 space-y-2">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className={cn("flex flex-col gap-4 h-full")}>
      {/* Search bar */}
      <div className="flex items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            className={cn("pl-8 h-8 text-sm", search && "pr-8")}
            placeholder="Search todos..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-muted-foreground hover:text-foreground"
          onClick={() => setArchivedOpen(true)}
        >
          <Archive className="size-3.5" />
          Archived
        </Button>
      </div>

      {/* Kanban columns */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => { setActiveId(null); setOverStatus(null) }}
      >
        <div className="flex gap-4 flex-1 min-h-0 overflow-x-auto pb-2">
          {COLUMNS.map(status => (
            <KanbanColumn
              key={status}
              status={status}
              todos={byStatus[status]}
              isDropTarget={activeId !== null && overStatus === status}
              dragDisabled={isSearching}
              isSearching={isSearching}
              hideCompletedActions={isSearching}
              onAdd={() => openCreate(status)}
              onEdit={openEdit}
              onDelete={requestDelete}
              onAddWorkLog={handleAddWorkLog}
              onArchiveCompleted={handleArchiveCompleted}
              onClearCompleted={() => setClearConfirmOpen(true)}
            />
          ))}
        </div>

        <DragOverlay>
          {activeTodo && (
            <TodoCard
              todo={activeTodo}
              isOverlay
              onEdit={() => {}}
              onDelete={() => {}}
            />
          )}
        </DragOverlay>
      </DndContext>

      {/* Create / Edit dialog */}
      <TodoDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        todo={editingTodo ?? undefined}
        defaultStatus={defaultStatus}
        onSave={handleSave}
      />

      {/* Delete single todo confirmation */}
      <AlertDialog
        open={deletingTodo !== null}
        onOpenChange={(open) => { if (!open) setDeletingTodo(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete todo?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{deletingTodo?.title}". This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => void handleConfirmDelete()}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Clear completed confirmation */}
      <AlertDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear completed todos?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete {allCompleted.length} completed{" "}
              {allCompleted.length === 1 ? "todo" : "todos"}. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={handleClearCompleted}
            >
              Clear all
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Archived todos */}
      <ArchivedTodosDialog open={archivedOpen} onOpenChange={setArchivedOpen} />
    </div>
  )
}
