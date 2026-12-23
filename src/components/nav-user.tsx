import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { ChevronsUpDown, RefreshCw, Unplug, Download, Upload, UserPen, Palette } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "#components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "#components/ui/sidebar"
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
import { buttonVariants } from "#components/ui/button"
import { clearAll, getAppMode } from "#lib/config"
import { getProfile, gravatarUrl, type UserProfile } from "#lib/profile"
import { syncTodos, resetRemoteSchemaCache } from "#lib/sync"
import { cancelPendingNotePushes } from "#lib/notes"
import { closeDb, exportDb, importDb } from "#lib/db"
import { useTodosStore } from "#store/todos"
import { useNotesStore } from "#store/notes"
import { useLinksStore } from "#store/links"
import { useWorkLogsStore } from "#store/work-logs"
import { useProjectsStore } from "#store/projects"
import { cn } from "#lib/utils"
import { save, open } from "@tauri-apps/plugin-dialog"
import { ProfileDialog } from "#components/profile-dialog"
import { AppearanceDialog } from "#components/appearance-dialog"

export function NavUser() {
  const { isMobile } = useSidebar()
  const navigate     = useNavigate()
  const isCloud      = getAppMode() === "cloud"

  const [profile,   setProfile]   = useState<UserProfile | null>(null)
  const [avatarSrc, setAvatarSrc] = useState("")
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)
  const [appearanceDialogOpen, setAppearanceDialogOpen] = useState(false)
  const [pendingImportPath, setPendingImportPath] = useState<string | null>(null)
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false)

  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    let cancelled = false
    const loadProfile = () => {
      getProfile()
        .then(next => {
          if (!cancelled) setProfile(next)
        })
        .catch(err => console.warn("Failed to load profile:", err))
    }

    loadProfile()
    window.addEventListener("personal-os:synced", loadProfile)
    return () => {
      cancelled = true
      window.removeEventListener("personal-os:synced", loadProfile)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (profile?.email) {
      gravatarUrl(profile.email)
        .then(url => {
          if (!cancelled) setAvatarSrc(url)
        })
        .catch(() => {
          if (!cancelled) setAvatarSrc("")
        })
    } else {
      setAvatarSrc("")
    }
    return () => {
      cancelled = true
    }
  }, [profile])

  async function handleSync() {
    if (syncing) return
    setSyncing(true)
    try {
      await syncTodos()
      toast.success("Synced with cloud")
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error("Sync error:", msg)
      toast.error(`Sync failed: ${msg}`)
    } finally {
      setSyncing(false)
    }
  }

  async function handleExport() {
    try {
      const dest = await save({
        defaultPath: "personal-os-backup.db",
        filters: [{ name: "SQLite Database", extensions: ["db"] }],
      })
      if (!dest) return
      await exportDb(dest)
      toast.success("Database exported successfully")
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      toast.error(`Export failed: ${msg}`)
    }
  }

  async function handleImport() {
    try {
      const src = await open({
        multiple: false,
        filters: [{ name: "SQLite Database", extensions: ["db"] }],
      })
      if (!src) return
      setPendingImportPath(src as string)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      toast.error(`Could not open file dialog: ${msg}`)
    }
  }

  async function confirmImport() {
    if (!pendingImportPath) return
    const src = pendingImportPath
    setPendingImportPath(null)
    try {
      await importDb(src)
      toast.success("Database imported successfully")
      window.location.reload()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      toast.error(`Import failed: ${msg}`)
    }
  }

  async function handleDisconnect() {
    setConfirmDisconnectOpen(false)
    cancelPendingNotePushes()
    resetRemoteSchemaCache()
    clearAll()
    await closeDb()
    useTodosStore.getState().reset()
    useNotesStore.getState().reset()
    useLinksStore.getState().reset()
    useWorkLogsStore.getState().reset()
    useProjectsStore.getState().reset()
    navigate("/setup", { replace: true })
  }

  const name     = profile?.name  ?? "—"
  const email    = profile?.email ?? "—"
  const initials = name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              >
                <Avatar className="h-8 w-8 rounded-lg">
                  <AvatarImage src={avatarSrc} alt={name} />
                  <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{name}</span>
                  <span className="truncate text-xs text-muted-foreground">{email}</span>
                </div>
                <ChevronsUpDown className="ml-auto size-4" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>

            <DropdownMenuContent
              className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
              side={isMobile ? "bottom" : "right"}
              align="end"
              sideOffset={4}
            >
              {/* User info header */}
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar className="h-8 w-8 rounded-lg">
                    <AvatarImage src={avatarSrc} alt={name} />
                    <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">{name}</span>
                    <span className="truncate text-xs text-muted-foreground">{email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>

              <DropdownMenuSeparator />

              <DropdownMenuItem onSelect={() => setProfileDialogOpen(true)}>
                <UserPen />
                Edit profile
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setAppearanceDialogOpen(true)}>
                <Palette />
                Appearance
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              {/* Cloud: Sync */}
              {isCloud && (
                <DropdownMenuItem onSelect={handleSync} disabled={syncing}>
                  <RefreshCw className={cn("size-4", syncing && "animate-spin")} />
                  {syncing ? "Syncing..." : "Sync now"}
                </DropdownMenuItem>
              )}

              {/* Local: Export / Import */}
              {!isCloud && (
                <>
                  <DropdownMenuItem onSelect={handleExport}>
                    <Download />
                    Export database
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleImport}>
                    <Upload />
                    Import database
                  </DropdownMenuItem>
                </>
              )}

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onSelect={() => setConfirmDisconnectOpen(true)}
                className="text-destructive focus:text-destructive"
              >
                <Unplug />
                {isCloud ? "Disconnect database" : "Reset & change mode"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>

      <ProfileDialog
        open={profileDialogOpen}
        onOpenChange={setProfileDialogOpen}
        onSaved={setProfile}
      />

      <AppearanceDialog
        open={appearanceDialogOpen}
        onOpenChange={setAppearanceDialogOpen}
      />

      <AlertDialog
        open={pendingImportPath !== null}
        onOpenChange={(open) => { if (!open) setPendingImportPath(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Import database?</AlertDialogTitle>
            <AlertDialogDescription>
              This will replace your current local database with the selected file and reload the app.
              Export a backup first if you want to keep your existing data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => void confirmImport()}
            >
              Import
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmDisconnectOpen}
        onOpenChange={setConfirmDisconnectOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isCloud ? "Disconnect cloud database?" : "Reset & change storage mode?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isCloud
                ? "This will clear your Turso connection settings and return to the setup screen. Your remote data will remain intact in Turso."
                : "This will return to the setup screen so you can switch between local and cloud storage. Your local database file will not be deleted."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => void handleDisconnect()}
            >
              {isCloud ? "Disconnect" : "Reset & change mode"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
