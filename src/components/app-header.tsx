import { useMatches } from "react-router"
import { SidebarTrigger } from "#components/ui/sidebar"
import { Separator } from "#components/ui/separator"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "#components/ui/breadcrumb"
import { ThemeToggle } from "#components/theme-toggle"
import { CloudSyncButton } from "#components/cloud-sync-button"
import { getAppMode } from "#lib/config"
import { useNotesStore } from "#store/notes"
import { useProjectsStore } from "#store/projects"

const titles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/links":    "Save Links",
  "/todo":     "Todo",
  "/projects": "Project Planner",
  "/work-log": "Work Log",
  "/notes":    "Notes",
}

export function AppHeader() {
  const matches = useMatches()
  const last = matches[matches.length - 1]
  const pathname = last?.pathname ?? ""
  const title = titles[pathname] ?? "Personal OS"

  const selectedNoteTitle = useNotesStore(s => {
    if (pathname !== "/notes" || !s.selectedId) return null
    const note = s.notes.find(n => n.id === s.selectedId)
    return note ? (note.title || "Untitled") : null
  })

  const selectedProjectName = useProjectsStore(s => {
    if (pathname !== "/projects" || !s.selectedId) return null
    const project = s.projects.find(p => p.id === s.selectedId)
    return project?.name ?? null
  })

  const subTitle = selectedNoteTitle ?? selectedProjectName

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
      <div className="flex min-w-0 items-center gap-2 px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            <BreadcrumbItem className="shrink-0">
              {subTitle ? (
                <span className="text-muted-foreground">{title}</span>
              ) : (
                <BreadcrumbPage>{title}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
            {subTitle && (
              <>
                <BreadcrumbSeparator />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="truncate max-w-[240px] sm:max-w-[360px]">
                    {subTitle}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </>
            )}
          </BreadcrumbList>
        </Breadcrumb>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 px-4">
        {getAppMode() === "cloud" && <CloudSyncButton />}
        <ThemeToggle />
      </div>
    </header>
  )
}
