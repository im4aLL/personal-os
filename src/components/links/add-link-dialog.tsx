import { useRef, useState } from "react"
import { Globe, Loader2 } from "lucide-react"
import { invoke } from "@tauri-apps/api/core"

import { Button } from "#components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#components/ui/dialog"
import { Input } from "#components/ui/input"
import { Label } from "#components/ui/label"
import { LinkTagInput } from "./link-tag-input"
import { checkDuplicateUrl, createLink } from "#lib/links"
import { isHttpUrl, safeHostname } from "#lib/url"
import { useLinksStore } from "#store/links"

type Step = "url" | "fetching" | "confirm"

interface FetchedMeta {
  title:       string
  favicon_url: string
}

interface AddLinkDialogProps {
  open:         boolean
  onOpenChange: (open: boolean) => void
}

export function AddLinkDialog({ open, onOpenChange }: AddLinkDialogProps) {
  const allTags = useLinksStore(s => s.allTags)
  const { addLink, reloadTags } = useLinksStore.getState()

  const [step,         setStep]         = useState<Step>("url")
  const [url,          setUrl]          = useState("")
  const [meta,         setMeta]         = useState<FetchedMeta | null>(null)
  const [faviconError, setFaviconError] = useState(false)
  const [editTitle,    setEditTitle]    = useState("")
  const [tags,         setTags]         = useState<string[]>([])
  const [error,        setError]        = useState("")
  const [saving,       setSaving]       = useState(false)
  const urlInputRef = useRef<HTMLInputElement>(null)
  const openRef = useRef(open)
  openRef.current = open
  const fetchRequestIdRef = useRef(0)

  function handleOpenChange(val: boolean) {
    if (!val) reset()
    onOpenChange(val)
  }

  function reset() {
    fetchRequestIdRef.current++
    setStep("url"); setUrl(""); setMeta(null); setFaviconError(false)
    setEditTitle(""); setTags([]); setError(""); setSaving(false)
  }

  function handleChangeUrl() {
    fetchRequestIdRef.current++
    setStep("url")
    setMeta(null)
    setFaviconError(false)
    setError("")
    requestAnimationFrame(() => urlInputRef.current?.focus())
  }

  async function handleFetch() {
    setError("")
    const trimmedUrl = url.trim()
    if (!isHttpUrl(trimmedUrl)) { setError("Enter a valid http:// or https:// URL"); return }

    const reqId = ++fetchRequestIdRef.current
    const isDupe = await checkDuplicateUrl(trimmedUrl)
    if (reqId !== fetchRequestIdRef.current || !openRef.current) return
    if (isDupe) { setError("This link is already saved"); return }

    setUrl(trimmedUrl)
    setFaviconError(false)
    setStep("fetching")
    try {
      const fetched = await invoke<FetchedMeta>("fetch_link_metadata", { url: trimmedUrl })
      if (reqId !== fetchRequestIdRef.current || !openRef.current) return
      setMeta(fetched)
      setEditTitle(fetched.title)
      setStep("confirm")
    } catch {
      if (reqId !== fetchRequestIdRef.current || !openRef.current) return
      // Fetch failed - let user proceed with domain as title
      const domain = safeHostname(trimmedUrl)
      setMeta({ title: domain, favicon_url: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32` })
      setEditTitle(domain)
      setStep("confirm")
    }
  }

  async function handleSave() {
    if (!meta) return
    const trimmedUrl = url.trim()
    if (!isHttpUrl(trimmedUrl)) {
      setError("Enter a valid http:// or https:// URL")
      return
    }
    setSaving(true)
    try {
      const link = await createLink({
        url:         trimmedUrl,
        title:       editTitle.trim() || safeHostname(trimmedUrl),
        favicon_url: meta.favicon_url,
        tags,
      })
      addLink(link)
      await reloadTags()
      handleOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg.includes("UNIQUE") ? "This link is already saved" : "Failed to save link")
    } finally {
      setSaving(false)
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (step === "url") {
      void handleFetch()
    } else if (step === "confirm" && !saving) {
      void handleSave()
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save link</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          {/* URL input */}
          <div className="space-y-2">
            <Label>URL</Label>
            <div className="flex gap-2">
              <Input
                ref={urlInputRef}
                placeholder="https://example.com/article"
                value={url}
                onChange={e => { setUrl(e.target.value); setError("") }}
                readOnly={step !== "url"}
                autoFocus
              />
              {step === "url" && (
                <Button type="submit" variant="secondary" className="shrink-0">
                  Fetch
                </Button>
              )}
              {step === "confirm" && (
                <Button type="button" variant="outline" className="shrink-0" onClick={handleChangeUrl}>
                  Change URL
                </Button>
              )}
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          {step === "fetching" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Fetching title…
            </div>
          )}

          {step === "confirm" && meta && (
            <>
              {/* Preview card */}
              <div className="flex items-center gap-2.5 rounded-lg border p-2.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded bg-muted overflow-hidden">
                  {meta.favicon_url && !faviconError ? (
                    <img
                      src={meta.favicon_url}
                      alt=""
                      className="size-4"
                      onError={() => setFaviconError(true)}
                    />
                  ) : (
                    <Globe className="size-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words">{editTitle || safeHostname(url)}</p>
                  <p className="text-xs text-muted-foreground break-words">{safeHostname(url)}</p>
                </div>
              </div>

              {/* Editable title */}
              <div className="space-y-2">
                <Label>Title</Label>
                <Input
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  placeholder="Page title"
                />
              </div>

              {/* Tags */}
              <div className="space-y-2">
                <Label>
                  Tags <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <LinkTagInput tags={tags} suggestions={allTags} onChange={setTags} />
              </div>
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            {step === "confirm" && (
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save link"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
