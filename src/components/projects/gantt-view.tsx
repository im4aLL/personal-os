import { useState } from "react"
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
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
import { buttonVariants } from "#components/ui/button"
import { cn } from "#lib/utils"
import { ProjectHeader } from "./project-header"
import { GanttRow } from "./gantt-row"
import { WorkItemDialog } from "./work-item-dialog"
import { useProjectsStore } from "#store/projects"
import { getWeekHeaders } from "#lib/week-utils"
import type { Project, WorkItemWithPhase } from "#lib/types/project"

interface GanttViewProps {
  project: Project
}

export function GanttView({ project }: GanttViewProps) {
  const workItems = useProjectsStore(s => s.workItems)

  const [editItem, setEditItem] = useState<WorkItemWithPhase | undefined>()
  const [editOpen, setEditOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [deletingItem, setDeletingItem] = useState<WorkItemWithPhase | null>(null)

  const weekHeaders    = getWeekHeaders(project.start_date, project.week_count)
  const currentWeekNum = weekHeaders.find(w => w.isCurrent)?.weekNum ?? null
  const COLS           = `320px 120px repeat(${project.week_count}, minmax(72px, 1fr))`

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const activeItem = activeId ? workItems.find(w => w.id === activeId) : null

  function handleEdit(item: WorkItemWithPhase) {
    setEditItem(item)
    setEditOpen(true)
  }

  function handleRequestDelete(id: string) {
    const target = workItems.find(w => w.id === id)
    if (!target) return
    if (target.is_separator) {
      void useProjectsStore.getState().removeWorkItem(id)
      return
    }
    setDeletingItem(target)
  }

  async function handleConfirmDelete() {
    if (!deletingItem) return
    const id = deletingItem.id
    setDeletingItem(null)
    await useProjectsStore.getState().removeWorkItem(id)
  }

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(active.id as string)
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null)
    if (!over || active.id === over.id) return

    const ids      = workItems.map(w => w.id)
    const oldIndex = ids.indexOf(active.id as string)
    const newIndex = ids.indexOf(over.id as string)
    if (oldIndex === -1 || newIndex === -1) return

    useProjectsStore.getState().reorderWorkItems(arrayMove(ids, oldIndex, newIndex))
  }

  return (
    <div className="flex flex-col h-full min-w-0">
      <ProjectHeader project={project} />

      <div className="flex-1 overflow-auto isolate min-h-0 min-w-0 w-full">
        <div className="min-w-max">
          {/* Combined sticky header (dates + week numbers) */}
          <div className="sticky top-0 z-30 bg-background">
            {/* Header row 1 — dates */}
            <div className="grid border-b bg-background" style={{ gridTemplateColumns: COLS }}>
              <div className="sticky left-0 z-40 bg-background border-r px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                Task
              </div>
              <div className="sticky left-[320px] z-40 bg-background border-r px-3 py-1.5 text-xs font-semibold text-muted-foreground text-center">
                Resource
              </div>
              {weekHeaders.map(w => (
                <div key={w.weekNum}
                  className={cn("border-r px-2 py-1.5 text-xs text-center",
                    w.isCurrent ? "font-bold text-foreground bg-primary/5" : "text-muted-foreground")}>
                  {w.date}
                </div>
              ))}
            </div>

            {/* Header row 2 — week numbers */}
            <div className="grid border-b bg-muted/30" style={{ gridTemplateColumns: COLS }}>
              <div className="sticky left-0 z-40 bg-background border-r">
                <div aria-hidden="true" className="absolute inset-0 bg-muted/30 pointer-events-none" />
              </div>
              <div className="sticky left-[320px] z-40 bg-background border-r">
                <div aria-hidden="true" className="absolute inset-0 bg-muted/30 pointer-events-none" />
              </div>
              {weekHeaders.map(w => (
                <div key={w.weekNum}
                  className={cn("border-r px-2 py-1 text-xs text-center",
                    w.isCurrent ? "font-bold text-foreground bg-primary/10" : "text-muted-foreground")}>
                  Week {w.weekNum}
                </div>
              ))}
            </div>
          </div>

          {/* Work item rows */}
          {workItems.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">
              No items yet — click "Add item" to get started
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setActiveId(null)}
            >
              <SortableContext items={workItems.map(w => w.id)} strategy={verticalListSortingStrategy}>
                {workItems.map(item => (
                  <GanttRow
                    key={item.id}
                    item={item}
                    weekCount={project.week_count}
                    currentWeekNum={currentWeekNum}
                    onEdit={handleEdit}
                    onDelete={handleRequestDelete}
                  />
                ))}
              </SortableContext>
              <DragOverlay>
                {activeItem && (
                  <div className="rounded-md border bg-card px-3 py-2 shadow-md text-sm font-medium max-w-[320px] truncate cursor-grabbing">
                    {activeItem.is_separator ? "Separator" : activeItem.title}
                  </div>
                )}
              </DragOverlay>
            </DndContext>
          )}
        </div>
      </div>

      <WorkItemDialog open={editOpen} onOpenChange={setEditOpen} item={editItem} />

      <AlertDialog
        open={deletingItem !== null}
        onOpenChange={(open) => { if (!open) setDeletingItem(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete work item?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{deletingItem?.title}". This action cannot be undone.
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
    </div>
  )
}
