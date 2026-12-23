import { useEffect, useRef, useState } from "react"
import { Globe, Trash2, ExternalLink, Pencil } from "lucide-react"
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
import { isHttpUrl, openSafeUrl, safeHostname } from "#lib/url"
import { cn } from "#lib/utils"
import { updateLink, deleteLink } from "#lib/links"
import { useLinksStore } from "#store/links"
import type { LinkWithTags } from "#lib/types/link"

interface LinkListItemProps {
  link:       LinkWithTags
  onTagClick: (tag: string) => void
}

export function LinkListItem({ link, onTagClick }: LinkListItemProps) {
  const { patchLinkInList, removeLink, reloadTags, refreshLinks } = useLinksStore.getState()

  const [isEditing, setIsEditing] = useState(false)
  const [title,     setTitle]     = useState(link.title)
  const [faviconError, setFaviconError] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const canOpenUrl = isHttpUrl(link.url)

  useEffect(() => {
    if (!isEditing) {
      setTitle(link.title)
    }
  }, [link.title, isEditing])

  useEffect(() => {
    setFaviconError(false)
  }, [link.favicon_url])

  function handleStartRename() {
    setIsEditing(true)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  function handleOpenUrl() {
    if (canOpenUrl) {
      openSafeUrl(link.url).catch(console.error)
    }
  }

  async function commitTitle() {
    setIsEditing(false)
    const trimmed = title.trim()
    if (!trimmed || trimmed === link.title) { setTitle(link.title); return }
    const previousTitle = link.title
    patchLinkInList(link.id, { title: trimmed })
    try {
      await updateLink(link.id, { title: trimmed })
    } catch (err) {
      console.error("Failed to rename link:", err)
      patchLinkInList(link.id, { title: previousTitle })
      setTitle(previousTitle)
      toast.error("Failed to rename link")
    }
  }

  async function handleDelete() {
    setDeleteConfirmOpen(false)
    removeLink(link.id)
    try {
      await deleteLink(link.id)
      await reloadTags()
    } catch (err) {
      console.error("Failed to delete link:", err)
      toast.error("Failed to delete link")
      await refreshLinks()
    }
  }

  return (
    <>
      <div className="group flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/50">
        {/* Favicon */}
        <div className="flex size-8 shrink-0 items-center justify-center rounded bg-muted overflow-hidden mt-0.5">
          {link.favicon_url && !faviconError ? (
            <img
              src={link.favicon_url}
              alt=""
              className="size-4"
              onError={() => setFaviconError(true)}
            />
          ) : (
            <Globe className="size-4 text-muted-foreground" />
          )}
        </div>

        {/* Main content */}
        <div className="min-w-0 flex-1">
          {/* Title — opens URL; explicit Pencil button renames inline */}
          {isEditing ? (
            <input
              ref={inputRef}
              className="w-full text-sm font-medium bg-transparent outline-none border-b border-ring pb-0.5"
              value={title}
              onChange={e => setTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={e => {
                if (e.key === "Enter") { e.currentTarget.blur() }
                if (e.key === "Escape") { setTitle(link.title); setIsEditing(false) }
              }}
            />
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={!canOpenUrl}
                onClick={handleOpenUrl}
                className={cn(
                  "text-left text-sm font-medium leading-snug truncate focus-visible:outline-none focus-visible:underline",
                  canOpenUrl && "cursor-pointer hover:underline"
                )}
              >
                {link.title}
              </button>
              {canOpenUrl && (
                <ExternalLink className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" />
              )}
            </div>
          )}

          {/* Domain */}
          <p
            className={cn(
              "text-xs text-muted-foreground truncate w-fit",
              canOpenUrl && "hover:underline cursor-pointer"
            )}
            onClick={handleOpenUrl}
          >
            {safeHostname(link.url)}
          </p>

          {/* Tags */}
          {link.tags.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              {link.tags.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onTagClick(tag)}
                  className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <TagBadge className="cursor-pointer hover:bg-secondary/80">
                    {tag}
                  </TagBadge>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Actions + date */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex items-center gap-0.5 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 transition-opacity">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Rename link"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={handleStartRename}
                >
                  <Pencil className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Rename link</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Delete link"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Delete link</TooltipContent>
            </Tooltip>
          </div>
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {new Date(link.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
        </div>
      </div>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete link?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{link.title}". This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => void handleDelete()}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
