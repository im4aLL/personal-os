import { useEffect, useState } from "react"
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
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical, Plus } from "lucide-react"
import { Button } from "#components/ui/button"
import { Skeleton } from "#components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import { cn } from "#lib/utils"
import { ProjectDialog } from "./project-dialog"
import { useProjectsStore } from "#store/projects"
import type { Project } from "#lib/types/project"

interface ProjectListItemProps {
  project:    Project
  isSelected: boolean
  onSelect:   () => void
  isOverlay?: boolean
}

function ProjectListItem({ project, isSelected, onSelect, isOverlay }: ProjectListItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: project.id,
    disabled: isOverlay,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group flex items-center gap-1 rounded-lg transition-colors hover:bg-accent",
        isSelected && "bg-accent",
        isDragging && !isOverlay && "opacity-30",
        isOverlay && "bg-card border shadow-md cursor-grabbing",
      )}
    >
      <button
        type="button"
        aria-label="Drag project"
        className={cn(
          "shrink-0 pl-1.5 cursor-grab touch-none text-muted-foreground transition-opacity",
          isOverlay
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
        )}
        {...listeners}
        {...attributes}
      >
        <GripVertical className="size-3.5" />
      </button>
      <button type="button" onClick={onSelect} className="flex-1 min-w-0 text-left pr-3 py-2">
        <p className="text-sm font-medium truncate">{project.name}</p>
        <p className="text-xs text-muted-foreground">{project.week_count}w · {project.start_date}</p>
      </button>
    </div>
  )
}

export function ProjectList() {
  const projects   = useProjectsStore(s => s.projects)
  const selectedId = useProjectsStore(s => s.selectedId)
  const loading    = useProjectsStore(s => s.loading)
  const { loadProjects, selectProject, reorderProjects } = useProjectsStore.getState()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [activeId,   setActiveId]   = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useEffect(() => { loadProjects() }, [loadProjects])

  const activeProject = activeId ? projects.find(p => p.id === activeId) : null

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(active.id as string)
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null)
    if (!over || active.id === over.id) return
    const ids       = projects.map(p => p.id)
    const oldIndex  = ids.indexOf(active.id as string)
    const newIndex  = ids.indexOf(over.id as string)
    if (oldIndex === -1 || newIndex === -1) return
    reorderProjects(arrayMove(ids, oldIndex, newIndex))
  }

  return (
    <>
      <div className="flex flex-col shrink-0 border-r w-[200px]">
        <div className="flex items-center justify-between px-4 py-[13px] border-b">
          <span className="text-sm font-semibold">Projects</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="New project" onClick={() => setDialogOpen(true)}>
                <Plus className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>New project</TooltipContent>
          </Tooltip>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {loading ? (
            <div className="space-y-1 p-1">
              {[1, 2].map(i => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
            </div>
          ) : projects.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center pt-4">No projects yet</p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setActiveId(null)}
            >
              <SortableContext items={projects.map(p => p.id)} strategy={verticalListSortingStrategy}>
                {projects.map(project => (
                  <ProjectListItem
                    key={project.id}
                    project={project}
                    isSelected={selectedId === project.id}
                    onSelect={() => selectProject(project.id)}
                  />
                ))}
              </SortableContext>
              <DragOverlay>
                {activeProject && (
                  <ProjectListItem
                    project={activeProject}
                    isSelected={selectedId === activeProject.id}
                    onSelect={() => {}}
                    isOverlay
                  />
                )}
              </DragOverlay>
            </DndContext>
          )}
        </div>
      </div>

      <ProjectDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  )
}
