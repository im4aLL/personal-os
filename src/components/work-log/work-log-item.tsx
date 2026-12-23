import { useState } from "react"
import { Pencil, Trash2 } from "lucide-react"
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
import { TagBadge } from "#components/ui/tag-input"
import { Button, buttonVariants } from "#components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import { cn } from "#lib/utils"
import { deleteWorkLog } from "#lib/work-logs"
import { useWorkLogsStore } from "#store/work-logs"
import type { WorkLogWithTags } from "#lib/types/work-log"

const CURRENT_YEAR = new Date().getFullYear()

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month:   "short",
    day:     "numeric",
    ...(y !== CURRENT_YEAR ? { year: "numeric" } : {}),
  })
}

interface WorkLogItemProps {
  log:     WorkLogWithTags
  onEdit:  (log: WorkLogWithTags) => void
}

export function WorkLogItem({ log, onEdit }: WorkLogItemProps) {
  const { removeWorkLog, reloadTags, refreshWorkLogs } = useWorkLogsStore.getState()
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  async function handleDelete() {
    setDeleteConfirmOpen(false)
    removeWorkLog(log.id)
    try {
      await deleteWorkLog(log.id)
      await reloadTags()
    } catch (err) {
      console.error("Failed to delete work log:", err)
      toast.error("Failed to delete work log entry")
      await refreshWorkLogs()
    }
  }

  return (
    <div className={cn(
      "group flex items-start gap-6 rounded-lg px-3 py-2.5 transition-colors",
      "hover:bg-accent/50"
    )}>
      {/* Date range */}
      <span className="shrink-0 mt-0.5 text-xs font-medium text-muted-foreground w-44 pt-px leading-snug text-right">
        {log.start_date === log.end_date
          ? formatDate(log.start_date)
          : `${formatDate(log.start_date)} – ${formatDate(log.end_date)}`}
      </span>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-snug">{log.title}</p>

        {log.description && (
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2 break-words">
            {log.description}
          </p>
        )}

        {log.tags.length > 0 && (
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
            {log.tags.map(tag => (
              <TagBadge key={tag}>
                {tag}
              </TagBadge>
            ))}
          </div>
        )}
      </div>

      {/* Actions — hover & keyboard focus reveal */}
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Edit entry"
              className="focus-visible:opacity-100"
              onClick={() => onEdit(log)}
            >
              <Pencil className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Edit entry</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Delete entry"
              className="text-muted-foreground hover:text-destructive focus-visible:opacity-100"
              onClick={() => setDeleteConfirmOpen(true)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Delete entry</TooltipContent>
        </Tooltip>
      </div>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete work log entry?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{log.title}". This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={handleDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
