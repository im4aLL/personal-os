import type { CSSProperties } from "react"
import { MessageSquare, Pencil, Trash2, ExternalLink, MoreHorizontal, GripVertical } from "lucide-react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import { Button } from "#components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "#components/ui/dropdown-menu"
import { isHttpUrl, openSafeUrl } from "#lib/url"
import { cn } from "#lib/utils"
import type { WorkItemWithPhase } from "#lib/types/project"

const STATUS_OPACITY = { pending: 0.4, in_progress: 0.75, done: 1 }
const STATUS_LABEL   = { pending: "Pending", in_progress: "In Progress", done: "Done" }

interface GanttRowProps {
  item:           WorkItemWithPhase
  weekCount:      number
  currentWeekNum: number | null
  onEdit:         (item: WorkItemWithPhase) => void
  onDelete:       (id: string) => void
}

interface SeparatorRowProps {
  weekCount:      number
  currentWeekNum: number | null
  onDelete:       () => void
  setNodeRef:     (node: HTMLElement | null) => void
  style:          CSSProperties
  isDragging:     boolean
  listeners:      ReturnType<typeof useSortable>["listeners"]
  attributes:     ReturnType<typeof useSortable>["attributes"]
}

function SeparatorRow({ weekCount, currentWeekNum, onDelete, setNodeRef, style, isDragging, listeners, attributes }: SeparatorRowProps) {
  const cols = `320px 120px repeat(${weekCount}, minmax(72px, 1fr))`
  return (
    <div
      ref={setNodeRef}
      style={{ ...style, gridTemplateColumns: cols, height: "40px" }}
      className={cn("group grid border-b-2 border-border/50", isDragging && "opacity-30")}
    >
      <div className="sticky left-0 z-20 bg-background border-r flex items-center gap-1 pl-1.5 pr-2">
        <button
          type="button"
          aria-label="Drag separator"
          className="shrink-0 cursor-grab touch-none text-muted-foreground/60 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="size-3.5" />
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Delete separator"
          className="ml-auto opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
          onClick={onDelete}
        >
          <Trash2 className="size-3" />
        </Button>
      </div>
      <div className="sticky left-[320px] z-20 bg-background border-r" />
      {Array.from({ length: weekCount }, (_, i) => {
        const weekNum = i + 1
        return (
          <div
            key={weekNum}
            className={cn(
              "border-r border-border/20",
              currentWeekNum === weekNum && "bg-primary/5"
            )}
          />
        )
      })}
    </div>
  )
}

export function GanttRow({ item, weekCount, currentWeekNum, onEdit, onDelete }: GanttRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  if (item.is_separator) {
    return (
      <SeparatorRow
        weekCount={weekCount}
        currentWeekNum={currentWeekNum}
        onDelete={() => onDelete(item.id)}
        setNodeRef={setNodeRef}
        style={style}
        isDragging={isDragging}
        listeners={listeners}
        attributes={attributes}
      />
    )
  }

  const safeWeeks  = Math.max(1, weekCount)
  const cols       = `320px 120px repeat(${safeWeeks}, minmax(72px, 1fr))`
  const opacity    = STATUS_OPACITY[item.status]
  const isDone     = item.status === "done"
  const startWeek  = Math.max(1, Math.min(item.start_week, safeWeeks))
  const endWeek    = Math.max(startWeek, Math.min(item.end_week, safeWeeks))
  const colStart   = startWeek + 2
  const colEnd     = endWeek   + 3
  const color      = item.phase?.color ?? "#94a3b8"
  const hasJiraUrl = !!item.jira_ticket && isHttpUrl(item.jira_ticket)
  const weekRange  = startWeek === endWeek ? `Week ${startWeek}` : `Weeks ${startWeek}–${endWeek}`

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, gridTemplateColumns: cols, gridTemplateRows: "40px" }}
      className={cn(
        "group grid border-b border-border/40 hover:bg-accent/20 transition-colors",
        isDragging && "opacity-30"
      )}
    >
      {/* Task */}
      <div className="sticky left-0 z-20 h-full flex items-center gap-1.5 border-r bg-background pl-1.5 pr-3 after:pointer-events-none after:absolute after:inset-0 after:transition-colors group-hover:after:bg-accent/20"
        style={{ gridColumn: 1, gridRow: 1 }}>
        <button
          type="button"
          aria-label="Drag work item"
          className="shrink-0 cursor-grab touch-none text-muted-foreground/60 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="size-3.5" />
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(
                "text-sm truncate flex-1 flex items-center gap-1",
                isDone && "line-through text-muted-foreground",
                hasJiraUrl && "cursor-pointer hover:underline"
              )}
              onClick={() => {
                if (hasJiraUrl && item.jira_ticket) {
                  openSafeUrl(item.jira_ticket).catch(console.error)
                }
              }}
            >
              <span className="truncate">{item.title}</span>
              {hasJiraUrl && (
                <ExternalLink className="size-3 shrink-0 text-muted-foreground/60" />
              )}
            </span>
          </TooltipTrigger>
          <TooltipContent side="right">
            <p className="text-xs">{item.title}</p>
          </TooltipContent>
        </Tooltip>
        {item.status === "in_progress" && (
          <span className="size-2 rounded-full bg-blue-400 animate-pulse shrink-0" />
        )}
        {item.comment && (
          <Tooltip>
            <TooltipTrigger asChild>
              <MessageSquare className="size-3.5 shrink-0 text-muted-foreground/60" />
            </TooltipTrigger>
            <TooltipContent side="right" className="max-w-[200px]">
              <p className="text-xs break-words">{item.comment}</p>
            </TooltipContent>
          </Tooltip>
        )}
        <div className="flex shrink-0 gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" aria-label="Work item actions" className="focus-visible:opacity-100">
                <MoreHorizontal className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEdit(item)}>
                <Pencil className="size-3.5" />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => onDelete(item.id)}
              >
                <Trash2 className="size-3.5" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Person */}
      <div className="sticky left-[320px] z-20 h-full flex items-center justify-center border-r bg-background px-3 after:pointer-events-none after:absolute after:inset-0 after:transition-colors group-hover:after:bg-accent/20"
        style={{ gridColumn: 2, gridRow: 1 }}>
        <span className="text-xs text-muted-foreground truncate">{item.person ?? ""}</span>
      </div>

      {/* Week cell borders */}
      {Array.from({ length: weekCount }, (_, i) => {
        const weekNum = i + 1
        return (
          <div
            key={weekNum}
            className={cn(
              "border-r border-border/20",
              currentWeekNum === weekNum && "bg-primary/5"
            )}
            style={{ gridColumn: i + 3, gridRow: 1 }}
          />
        )
      })}

      {/* Gantt bar */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`Edit ${item.title} (${weekRange})`}
            onClick={() => onEdit(item)}
            className="z-10 self-center mx-0.5 rounded-sm cursor-pointer transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{
              gridColumn: `${colStart} / ${colEnd}`,
              gridRow: 1,
              height: "26px",
              background: color,
              opacity,
            }}
          />
        </TooltipTrigger>
        <TooltipContent>
          <div className="space-y-0.5 text-xs">
            <p className="font-medium">{item.title}</p>
            <p className="opacity-80">
              {item.phase?.name ?? "No phase"} · {STATUS_LABEL[item.status]} · {weekRange}
            </p>
          </div>
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
