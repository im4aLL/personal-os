import { useEffect, useState } from "react"
import { Button, buttonVariants } from "#components/ui/button"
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "#components/ui/dialog"
import { Input } from "#components/ui/input"
import { Label } from "#components/ui/label"
import { DatePicker } from "#components/ui/date-picker"
import { useProjectsStore } from "#store/projects"
import { updateProject, deleteProject } from "#lib/projects"
import { toLocalISODate } from "#lib/date-utils"
import type { Project } from "#lib/types/project"

interface ProjectDialogProps {
  open:         boolean
  onOpenChange: (open: boolean) => void
  project?:     Project   // present in edit mode
}

const today = () => toLocalISODate()

export function ProjectDialog({ open, onOpenChange, project }: ProjectDialogProps) {
  const { addProject, patchProject, removeProject } = useProjectsStore.getState()
  const isEdit = !!project

  const [name,      setName]      = useState("")
  const [startDate, setStartDate] = useState(today())
  const [weekCount, setWeekCount] = useState("12")
  const [saving,    setSaving]    = useState(false)
  const [error,     setError]     = useState("")
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    if (project) {
      setName(project.name)
      setStartDate(project.start_date)
      setWeekCount(String(project.week_count))
    } else {
      setName(""); setStartDate(today()); setWeekCount("12")
    }
    setError("")
    setConfirmDeleteOpen(false)
  }, [open, project])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    if (!name.trim()) { setError("Project name is required"); return }
    const wc = parseInt(weekCount)
    if (isNaN(wc) || wc < 4 || wc > 52) { setError("Weeks must be between 4 and 52"); return }

    setSaving(true)
    try {
      if (isEdit && project) {
        await updateProject(project.id, { name: name.trim(), start_date: startDate, week_count: wc })
        patchProject(project.id, { name: name.trim(), start_date: startDate, week_count: wc })
      } else {
        await addProject({ name: name.trim(), start_date: startDate, week_count: wc })
      }
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!project) return
    setConfirmDeleteOpen(false)
    await deleteProject(project.id)
    removeProject(project.id)
    onOpenChange(false)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit project" : "New project"}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-2">
              <Label>Project name</Label>
              <Input placeholder="e.g. Personal OS v2" value={name} onChange={e => { setName(e.target.value); setError("") }} autoFocus />
            </div>
            <div className="space-y-2">
              <Label>Start date</Label>
              <DatePicker value={startDate} clearable={false} onChange={v => setStartDate(v ?? today())} className="w-full" />
            </div>
            <div className="space-y-2">
              <Label>Number of weeks</Label>
              <Input type="number" min={4} max={52} value={weekCount} onChange={e => setWeekCount(e.target.value)} />
              <p className="text-xs text-muted-foreground">Between 4 and 52 weeks</p>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}

            <DialogFooter className="gap-2">
              {isEdit && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="mr-auto"
                >
                  Delete
                </Button>
              )}
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : isEdit ? "Save changes" : "Create project"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{project?.name}" along with all of its phases and work items.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => void handleDelete()}
            >
              Delete project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
