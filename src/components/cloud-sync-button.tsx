import { useState } from "react"
import { Cloud, CloudOff, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "#components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import { syncTodos } from "#lib/sync"
import { cn } from "#lib/utils"

type Status = "idle" | "syncing" | "done" | "error"

export function CloudSyncButton() {
  const [status, setStatus] = useState<Status>("idle")
  const [lastSynced, setLastSynced] = useState<Date | null>(null)

  async function handleSync() {
    if (status === "syncing") return
    setStatus("syncing")
    try {
      await syncTodos()
      setLastSynced(new Date())
      setStatus("done")
      setTimeout(() => setStatus("idle"), 2000)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      toast.error(`Sync failed: ${msg}`)
      setStatus("error")
      setTimeout(() => setStatus("idle"), 3000)
    }
  }

  const label =
    status === "syncing"
      ? "Syncing with cloud..."
      : status === "done"
        ? "Synced"
        : status === "error"
          ? "Sync failed — click to retry"
          : lastSynced
            ? `Sync with cloud (last synced ${lastSynced.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`
            : "Sync with cloud"

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleSync}
          disabled={status === "syncing"}
          aria-label={label}
        >
          {status === "syncing" ? (
            <RefreshCw className="size-4 animate-spin" />
          ) : status === "error" ? (
            <CloudOff className="size-4 text-destructive" />
          ) : (
            <Cloud className={cn("size-4", status === "done" && "text-green-500")} />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
