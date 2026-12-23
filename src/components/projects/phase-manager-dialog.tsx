import { useState } from "react"
import { Trash2, ChevronUp, ChevronDown, Plus, Pencil, Check } from "lucide-react"
import { Button } from "#components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "#components/ui/dialog"
import { Input } from "#components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import { cn } from "#lib/utils"
import { updatePhase } from "#lib/projects"
import { useProjectsStore } from "#store/projects"
import type { ProjectPhase } from "#lib/types/project"

interface PhaseManagerDialogProps {
  open:         boolean
  onOpenChange: (open: boolean) => void
}

export function PhaseManagerDialog({ open, onOpenChange }: PhaseManagerDialogProps) {
  const phases    = useProjectsStore(s => s.phases)
  const workItems = useProjectsStore(s => s.workItems)
  const { addPhase, patchPhase, removePhase, movePhase } = useProjectsStore.getState()

  const [newName,  setNewName]  = useState("")
  const [newColor, setNewColor] = useState("#93C5FD")
  const [saving,   setSaving]   = useState(false)

  const [editingId,   setEditingId]   = useState<string | null>(null)
  const [editingName, setEditingName] = useState("")

  function itemCountForPhase(phaseId: string) {
    return workItems.filter(w => !w.is_separator && w.phase_id === phaseId).length
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim() || saving) return
    setSaving(true)
    try {
      await addPhase({ name: newName.trim(), color: newColor })
      setNewName(""); setNewColor("#93C5FD")
    } finally {
      setSaving(false)
    }
  }

  function startRename(phase: ProjectPhase) {
    setEditingId(phase.id)
    setEditingName(phase.name)
  }

  async function commitRename(phase: ProjectPhase) {
    const trimmed = editingName.trim()
    setEditingId(null)
    if (!trimmed || trimmed === phase.name) return
    patchPhase(phase.id, { name: trimmed })
    try {
      await updatePhase(phase.id, { name: trimmed })
    } catch (err) {
      console.error("Failed to rename phase:", err)
      patchPhase(phase.id, { name: phase.name })
    }
  }

  async function handleColorChange(phase: ProjectPhase, color: string) {
    patchPhase(phase.id, { color })
    try {
      await updatePhase(phase.id, { color })
    } catch (err) {
      console.error("Failed to recolor phase:", err)
      patchPhase(phase.id, { color: phase.color })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Manage phases</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
            {phases.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-2">No phases yet</p>
            )}
            {phases.map((phase, i) => {
              const count = itemCountForPhase(phase.id)
              const isEditing = editingId === phase.id
              return (
                <div key={phase.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <input
                        type="color"
                        aria-label={`Change color for ${phase.name}`}
                        value={phase.color}
                        onChange={e => void handleColorChange(phase, e.target.value)}
                        className="size-5 shrink-0 rounded-sm cursor-pointer border border-input bg-transparent p-0"
                      />
                    </TooltipTrigger>
                    <TooltipContent>Change color</TooltipContent>
                  </Tooltip>

                  {isEditing ? (
                    <div className="flex flex-1 min-w-0 items-center gap-1">
                      <Input
                        value={editingName}
                        onChange={e => setEditingName(e.target.value)}
                        onBlur={() => void commitRename(phase)}
                        onKeyDown={e => {
                          if (e.key === "Enter") { e.preventDefault(); void commitRename(phase) }
                          if (e.key === "Escape") { setEditingId(null) }
                        }}
                        className="h-6 px-1.5 text-sm"
                        autoFocus
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Save phase name"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => void commitRename(phase)}
                      >
                        <Check className="size-3" />
                      </Button>
                    </div>
                  ) : (
                    <span className="flex-1 min-w-0 truncate text-sm">{phase.name}</span>
                  )}

                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {count} item{count !== 1 ? "s" : ""}
                  </span>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {!isEditing && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Rename ${phase.name}`}
                            onClick={() => startRename(phase)}
                          >
                            <Pencil className="size-3" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Rename phase</TooltipContent>
                      </Tooltip>
                    )}

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Move ${phase.name} up`}
                          disabled={i === 0}
                          onClick={() => movePhase(phase.id, "up")}
                        >
                          <ChevronUp className="size-3" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Move up</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Move ${phase.name} down`}
                          disabled={i === phases.length - 1}
                          onClick={() => movePhase(phase.id, "down")}
                        >
                          <ChevronDown className="size-3" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Move down</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={count > 0 ? 0 : undefined} className="inline-flex">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={
                              count > 0
                                ? `Cannot delete ${phase.name}: remove or reassign ${count} ${count === 1 ? "item" : "items"} first`
                                : `Delete ${phase.name}`
                            }
                            disabled={count > 0}
                            className={cn(count > 0 ? "opacity-30 pointer-events-none" : "text-muted-foreground hover:text-destructive")}
                            onClick={() => removePhase(phase.id)}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        {count > 0
                          ? `Remove or reassign ${count} ${count === 1 ? "item" : "items"} before deleting`
                          : "Delete phase"}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              )
            })}
          </div>

          <form onSubmit={handleAdd} className="flex items-center gap-2 border-t pt-4">
            <input
              type="color"
              aria-label="New phase color"
              value={newColor}
              onChange={e => setNewColor(e.target.value)}
              className="size-8 shrink-0 rounded cursor-pointer border border-input"
            />
            <Input
              placeholder="Phase name…"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              className="flex-1"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newName.trim() || saving}>
              <Plus className="size-3.5" />
              Add
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  )
}
