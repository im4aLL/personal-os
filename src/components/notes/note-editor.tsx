import { useEffect, useRef, useState } from "react"
import { Eye, Pencil, Trash2, Check, Loader2, Minus, Plus, ListTodo, Download, FileText, FileCode2, FileDown, Pin, PinOff } from "lucide-react"
import { useDebounce } from "use-debounce"
import { toast } from "sonner"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import rehypeHighlight from "rehype-highlight"
import { Button, buttonVariants } from "#components/ui/button"
import { Separator } from "#components/ui/separator"
import { Textarea } from "#components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#components/ui/dropdown-menu"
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
import { getCurrentWindow } from "@tauri-apps/api/window"
import { NoteTagInput } from "./note-tag-input"
import { PdfExportDialog } from "./pdf-export-dialog"
import {
  getNoteById,
  updateNote,
  deleteNote,
  setTagsForNote,
  flushPendingNotePushes,
  hasPendingNotePushes,
} from "#lib/notes"
import { createTodo } from "#lib/todos"
import { exportNoteAsTxt, exportNoteAsMarkdown, exportNoteAsPdf } from "#lib/export-note"
import { useNotesStore } from "#store/notes"
import { useTodosStore } from "#store/todos"
import type { NoteWithTags } from "#lib/types/note"
import { cn } from "#lib/utils"
import { openSafeUrl } from "#lib/url"
import { useKeyboardShortcuts } from "#hooks/use-keyboard-shortcuts"

const TODO_TITLE_MAX_LENGTH = 100

type Mode       = "edit" | "preview"
type SaveStatus = "idle" | "saving" | "saved"

interface NoteEditorProps {
  noteId: string
}

const FONT_SIZE_KEY = "note-editor-font-size"
const FONT_SIZE_MIN = 11
const FONT_SIZE_MAX = 24
const FONT_SIZE_DEFAULT = 14
const LOCAL_SAVE_DEBOUNCE_MS = 400
const SAVE_STATUS_IDLE_DELAY_MS = 2000
const CLOSE_FLUSH_TIMEOUT_MS = 1500

function loadFontSize(): number {
  const stored = Number(localStorage.getItem(FONT_SIZE_KEY))
  return stored >= FONT_SIZE_MIN && stored <= FONT_SIZE_MAX ? stored : FONT_SIZE_DEFAULT
}

export function NoteEditor({ noteId }: NoteEditorProps) {
  const { patchNoteInList, removeNote } = useNotesStore.getState()

  const titleInputRef  = useRef<HTMLInputElement>(null)
  const textareaRef    = useRef<HTMLTextAreaElement>(null)
  const previewRef     = useRef<HTMLDivElement>(null)
  const scrollRatioRef = useRef(0)

  const [title,      setTitle]      = useState("")
  const [content,    setContent]    = useState("")
  const [tags,       setTags]       = useState<string[]>([])
  const [mode,       setMode]       = useState<Mode>("edit")
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle")
  const [loaded,     setLoaded]     = useState(false)
  const pinned = useNotesStore(s => s.notes.find(n => n.id === noteId)?.pinned ?? false)
  const [fontSize,   setFontSize]   = useState(loadFontSize)
  const [selectionButton, setSelectionButton] = useState<{ top: number; left: number; text: string } | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [pdfExportDialogOpen, setPdfExportDialogOpen] = useState(false)

  const selectionButtonRef = useRef<HTMLButtonElement>(null)

  const [debouncedTitle]   = useDebounce(title,   LOCAL_SAVE_DEBOUNCE_MS)
  const [debouncedContent] = useDebounce(content, LOCAL_SAVE_DEBOUNCE_MS)

  // Track last-saved values to avoid redundant writes
  const savedRef  = useRef({ title: "", content: "", tags: [] as string[] })
  // Track latest values for flush-on-note-change / blur / unmount / close
  const latestRef = useRef({ title: "", content: "", tags: [] as string[] })
  const noteIdRef = useRef(noteId)
  const isMountedRef = useRef(true)
  const saveStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Serialize note and tag writes per note so rapid edits/switches cannot interleave.
  const noteWritesRef = useRef(new Map<string, Promise<void>>())
  const tagWritesRef  = useRef(new Map<string, Promise<void>>())

  /** Clears any pending saved-to-idle status timer. */
  function clearSaveStatusTimer(): void {
    if (saveStatusTimerRef.current) {
      clearTimeout(saveStatusTimerRef.current)
      saveStatusTimerRef.current = null
    }
  }

  /** Serializes note update writes per note ID and clears completed entries. */
  function queueNoteWrite(targetId: string, titleValue: string, contentValue: string): Promise<void> {
    const prev = noteWritesRef.current.get(targetId) ?? Promise.resolve()
    const next = prev
      .catch(() => {})
      .then(() => updateNote(targetId, {
        title:   titleValue.trim() || null,
        content: contentValue,
      }))
    const tracked = next.catch(() => {}).finally(() => {
      if (noteWritesRef.current.get(targetId) === tracked) {
        noteWritesRef.current.delete(targetId)
      }
    })
    noteWritesRef.current.set(targetId, tracked)
    return next
  }

  /** Serializes tag replacement writes per note ID and clears completed entries. */
  function queueTagWrite(targetId: string, tagsToWrite: string[]): Promise<void> {
    const prev = tagWritesRef.current.get(targetId) ?? Promise.resolve()
    const next = prev.catch(() => {}).then(() => setTagsForNote(targetId, tagsToWrite))
    const tracked = next.catch(() => {}).finally(() => {
      if (tagWritesRef.current.get(targetId) === tracked) {
        tagWritesRef.current.delete(targetId)
      }
    })
    tagWritesRef.current.set(targetId, tracked)
    return next
  }

  /** Compares two tag lists for positional equality. */
  function tagsEqual(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((v, i) => v === b[i])
  }

  /** Reports whether the current editor refs hold unsaved edits. */
  function hasUnsavedEdits(): boolean {
    const latest = latestRef.current
    const saved  = savedRef.current
    return (
      latest.title !== saved.title ||
      latest.content !== saved.content ||
      !tagsEqual(latest.tags, saved.tags)
    )
  }

  /** Reports whether any local note or tag write is still in flight. */
  function hasPendingLocalWrites(): boolean {
    return noteWritesRef.current.size > 0 || tagWritesRef.current.size > 0
  }

  /** Flushes unsaved title, content, and tags for the given note ID. */
  function flushNote(targetId: string, options: { flushRemote?: boolean; showStatus?: boolean } = {}): Promise<void> {
    const tasks: Promise<void>[] = []
    const existingNoteWrite = noteWritesRef.current.get(targetId)
    const existingTagWrite  = tagWritesRef.current.get(targetId)
    if (existingNoteWrite) tasks.push(existingNoteWrite)
    if (existingTagWrite) tasks.push(existingTagWrite)

    const latest = latestRef.current
    const saved  = savedRef.current

    if (targetId && (latest.title !== saved.title || latest.content !== saved.content)) {
      const prevTitle   = saved.title
      const prevContent = saved.content
      const nextTitle   = latest.title
      const nextContent = latest.content
      savedRef.current = { ...saved, title: nextTitle, content: nextContent }

      if (options.showStatus && isMountedRef.current && noteIdRef.current === targetId) {
        setSaveStatus("saving")
      }

      const now = new Date().toISOString()
      const write = queueNoteWrite(targetId, nextTitle, nextContent)
        .then(() => {
          patchNoteInList(targetId, {
            title:      nextTitle.trim() || null,
            updated_at: now,
          })
          if (options.showStatus && isMountedRef.current && noteIdRef.current === targetId) {
            setSaveStatus("saved")
            clearSaveStatusTimer()
            saveStatusTimerRef.current = setTimeout(() => {
              if (isMountedRef.current) setSaveStatus("idle")
              saveStatusTimerRef.current = null
            }, SAVE_STATUS_IDLE_DELAY_MS)
          }
        })
        .catch(err => {
          console.error(err)
          if (
            noteIdRef.current === targetId &&
            savedRef.current.title === nextTitle &&
            savedRef.current.content === nextContent
          ) {
            savedRef.current = { ...savedRef.current, title: prevTitle, content: prevContent }
          }
          if (options.showStatus && isMountedRef.current && noteIdRef.current === targetId) {
            clearSaveStatusTimer()
            setSaveStatus("idle")
            toast.error("Failed to save note")
          }
        })

      tasks.push(write)
    }

    if (targetId && !tagsEqual(latest.tags, saved.tags)) {
      const prevTags = saved.tags
      const nextTags = [...latest.tags]
      savedRef.current = { ...savedRef.current, tags: nextTags }
      const tagWrite = queueTagWrite(targetId, nextTags).catch(err => {
        console.error(err)
        if (noteIdRef.current === targetId && savedRef.current.tags === nextTags) {
          savedRef.current = { ...savedRef.current, tags: prevTags }
        }
      })
      tasks.push(tagWrite)
    }

    const done = Promise.all(tasks).then(() => {})
    if (options.flushRemote) {
      return done.then(() => flushPendingNotePushes())
    }
    return done
  }

  useEffect(() => {
    let cancelled = false
    const prevId = noteIdRef.current

    if (prevId && prevId !== noteId) {
      void flushNote(prevId, { flushRemote: true })
    }

    noteIdRef.current = noteId
    clearSaveStatusTimer()
    setLoaded(false)
    setSaveStatus("idle")
    // Pre-populate title from store cache so switching notes never flashes "Untitled".
    const cachedTitle = useNotesStore.getState().notes.find(n => n.id === noteId)?.title ?? ""
    savedRef.current  = { title: cachedTitle, content: "", tags: [] }
    latestRef.current = { title: cachedTitle, content: "", tags: [] }
    setTitle(cachedTitle)
    setContent("")
    setTags([])

    const pendingWrites = Promise.all([
      noteWritesRef.current.get(noteId) ?? Promise.resolve(),
      tagWritesRef.current.get(noteId) ?? Promise.resolve(),
    ])
    pendingWrites
      .catch(() => {})
      .then(() => getNoteById(noteId))
      .then((note: NoteWithTags | null) => {
        if (cancelled || noteIdRef.current !== noteId || !note) return
        setTitle(note.title ?? "")
        setContent(note.content)
        setTags(note.tags)
        savedRef.current  = { title: note.title ?? "", content: note.content, tags: [...note.tags] }
        latestRef.current = { title: note.title ?? "", content: note.content, tags: [...note.tags] }
        setLoaded(true)
        requestAnimationFrame(() => {
          titleInputRef.current?.focus()
        })
      })
      .catch(console.error)

    return () => {
      cancelled = true
    }
  }, [noteId])

  // Flush unsaved edits and clear timers on unmount / route change.
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      clearSaveStatusTimer()
      const currentId = noteIdRef.current
      if (currentId) {
        void flushNote(currentId, { flushRemote: true })
      }
    }
  }, [])

  // Flush on page hide, beforeunload, and Tauri window close.
  useEffect(() => {
    /** Flushes pending note edits when the document becomes hidden. */
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden" && noteIdRef.current) {
        void flushNote(noteIdRef.current, { flushRemote: true })
      }
    }

    /** Flushes pending note edits right before window unload. */
    function handleBeforeUnload() {
      if (noteIdRef.current) {
        void flushNote(noteIdRef.current, { flushRemote: true })
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("beforeunload", handleBeforeUnload)

    let unlistenClose: (() => void) | null = null
    let disposed = false
    let closing = false

    try {
      const appWindow = getCurrentWindow()
      appWindow.onCloseRequested(async (event) => {
        if (closing) return
        if (!hasUnsavedEdits() && !hasPendingLocalWrites() && !hasPendingNotePushes()) return
        closing = true
        event.preventDefault()
        try {
          const currentId = noteIdRef.current
          if (currentId) {
            await flushNote(currentId, { flushRemote: false })
          }
          await Promise.race([
            flushPendingNotePushes(),
            new Promise<void>(resolve => setTimeout(resolve, CLOSE_FLUSH_TIMEOUT_MS)),
          ])
        } catch (err) {
          console.error("Failed to flush note on close:", err)
        } finally {
          await appWindow.destroy().catch(console.error)
        }
      }).then(unlisten => {
        if (disposed) {
          unlisten()
        } else {
          unlistenClose = unlisten
        }
      }).catch(() => {})
    } catch {
      // Plain browser dev mode without Tauri runtime.
    }

    return () => {
      disposed = true
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("beforeunload", handleBeforeUnload)
      unlistenClose?.()
    }
  }, [])

  // Auto-save when debounced values settle
  useEffect(() => {
    if (!loaded) return
    // Guard: skip until debounce catches up with the active note's content.
    if (debouncedTitle !== latestRef.current.title || debouncedContent !== latestRef.current.content) return
    const s = savedRef.current
    if (debouncedTitle === s.title && debouncedContent === s.content) return

    void flushNote(noteId, { showStatus: true })
  }, [debouncedTitle, debouncedContent, loaded, noteId, patchNoteInList])

  function handleScroll(e: React.UIEvent<HTMLElement>) {
    const el = e.currentTarget
    const maxScroll = el.scrollHeight - el.clientHeight
    scrollRatioRef.current = maxScroll > 0 ? el.scrollTop / maxScroll : 0
    setSelectionButton(null)
  }

  /** Switches between edit and preview modes while flushing edits to storage. */
  function handleModeChange(next: Mode) {
    if (mode === "edit" && next === "preview" && noteIdRef.current) {
      void flushNote(noteIdRef.current, { flushRemote: true, showStatus: true })
    }
    setMode(next)
    setSelectionButton(null)
    requestAnimationFrame(() => {
      const el = next === "edit" ? textareaRef.current : previewRef.current
      if (!el) return
      const maxScroll = el.scrollHeight - el.clientHeight
      el.scrollTop = scrollRatioRef.current * maxScroll
    })
  }

  useKeyboardShortcuts({
    onToggleEdit: () => handleModeChange(mode === "edit" ? "preview" : "edit"),
  })

  // Dismiss the floating "Add as todo" button on any click outside of it.
  useEffect(() => {
    if (!selectionButton) return
    function handleDocMouseDown(e: MouseEvent) {
      if (selectionButtonRef.current?.contains(e.target as Node)) return
      setSelectionButton(null)
    }
    document.addEventListener("mousedown", handleDocMouseDown)
    return () => document.removeEventListener("mousedown", handleDocMouseDown)
  }, [selectionButton])

  function handlePreviewSelect() {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || !previewRef.current) return

    const text = selection.toString()
    if (!text.trim()) return
    if (!selection.anchorNode || !previewRef.current.contains(selection.anchorNode)) return

    const rect = selection.getRangeAt(0).getBoundingClientRect()
    const top  = Math.max(8, Math.min(window.innerHeight - 44, rect.top - 40))
    const left = Math.max(72, Math.min(window.innerWidth - 72, rect.left + rect.width / 2))
    setSelectionButton({ top, left, text })
  }

  async function handleAddSelectionAsTodo(text: string) {
    const trimmed = text.trim().replace(/\s+/g, " ")
    setSelectionButton(null)
    if (!trimmed) return

    const title = trimmed.length > TODO_TITLE_MAX_LENGTH
      ? trimmed.slice(0, TODO_TITLE_MAX_LENGTH).trimEnd() + "…"
      : trimmed
    const description = trimmed.length > TODO_TITLE_MAX_LENGTH ? trimmed : null

    try {
      const created = await createTodo({ title, description })
      useTodosStore.getState().addTodo(created)
      toast.success("Added to todo")
    } catch (err) {
      console.error("Failed to create todo from selection:", err)
      toast.error("Failed to add todo")
    }
  }

  function changeFontSize(delta: number) {
    setFontSize(prev => {
      const next = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, prev + delta))
      localStorage.setItem(FONT_SIZE_KEY, String(next))
      return next
    })
  }

  function handleTitleChange(v: string) {
    setTitle(v)
    latestRef.current.title = v
  }

  function handleContentChange(v: string) {
    setContent(v)
    latestRef.current.content = v
  }

  function handleTagsChange(next: string[]) {
    setTags(next)
    latestRef.current.tags = next
    void queueTagWrite(noteId, next).then(() => {
      if (noteIdRef.current === noteId) {
        savedRef.current.tags = next
      }
    }).catch(console.error)
  }

  async function handleTogglePin() {
    await useNotesStore.getState().togglePin(noteId)
  }

  async function handleDelete() {
    setDeleteDialogOpen(false)
    try {
      await Promise.all([
        noteWritesRef.current.get(noteId) ?? Promise.resolve(),
        tagWritesRef.current.get(noteId) ?? Promise.resolve(),
      ])
      await deleteNote(noteId)
      savedRef.current = { ...latestRef.current }
      removeNote(noteId)
    } catch (err) {
      console.error("Failed to delete note:", err)
      toast.error(err instanceof Error ? err.message : "Failed to delete note")
    }
  }

  async function handleExportTxt() {
    try {
      const exported = await exportNoteAsTxt(title, content)
      if (exported) toast.success("Exported as .txt")
    } catch (err) {
      console.error("Failed to export note as txt:", err)
      toast.error("Failed to export note")
    }
  }

  async function handleExportMarkdown() {
    try {
      const exported = await exportNoteAsMarkdown(title, content)
      if (exported) toast.success("Exported as .md")
    } catch (err) {
      console.error("Failed to export note as markdown:", err)
      toast.error("Failed to export note")
    }
  }

  async function handleExportPdf(footerTemplate: string, dateOverride: string | undefined) {
    try {
      const exported = await exportNoteAsPdf(title, content, { footerTemplate, dateOverride })
      if (exported) toast.success("Exported as PDF")
    } catch (err) {
      console.error("Failed to export note as PDF:", err)
      toast.error("Failed to export note")
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-5 py-3 border-b shrink-0">
        <div className="flex items-center gap-1">
          <Button
            variant={mode === "edit" ? "secondary" : "ghost"}
            size="xs"
            onClick={() => handleModeChange("edit")}
          >
            <Pencil className="size-3" />
            Edit
          </Button>
          <Button
            variant={mode === "preview" ? "secondary" : "ghost"}
            size="xs"
            onClick={() => handleModeChange("preview")}
          >
            <Eye className="size-3" />
            Preview
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Decrease font size"
                  onClick={() => changeFontSize(-1)}
                  disabled={fontSize <= FONT_SIZE_MIN}
                >
                  <Minus className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Decrease font size</TooltipContent>
            </Tooltip>
            <span className="w-6 text-center text-xs text-muted-foreground tabular-nums">{fontSize}</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Increase font size"
                  onClick={() => changeFontSize(1)}
                  disabled={fontSize >= FONT_SIZE_MAX}
                >
                  <Plus className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Increase font size</TooltipContent>
            </Tooltip>
          </div>

          <div className="flex w-16 items-center justify-end" aria-live="polite">
            {saveStatus === "saving" && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                Saving…
              </span>
            )}
            {saveStatus === "saved" && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Check className="size-3" />
                Saved
              </span>
            )}
          </div>

          <Separator orientation="vertical" className="h-4" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={pinned ? "Unpin note" : "Pin note"}
                className={cn("text-muted-foreground", pinned && "text-foreground")}
                onClick={handleTogglePin}
              >
                {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{pinned ? "Unpin note" : "Pin note"}</TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Export note"
                    className="text-muted-foreground"
                  >
                    <Download className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Export note</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={handleExportTxt}>
                <FileText />
                Save as .txt
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleExportMarkdown}>
                <FileCode2 />
                Save as .md
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setPdfExportDialogOpen(true)}>
                <FileDown />
                Export as PDF
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Delete note"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete note</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Title + Tags */}
      <div className="px-5 pt-4 pb-2 shrink-0 space-y-2">
        <input
          ref={titleInputRef}
          className="w-full bg-transparent text-xl font-semibold outline-none placeholder:text-muted-foreground/40"
          placeholder={loaded ? "Untitled" : ""}
          value={title}
          onChange={e => handleTitleChange(e.target.value)}
          onBlur={() => {
            if (noteIdRef.current) void flushNote(noteIdRef.current, { flushRemote: true, showStatus: true })
          }}
        />
        <NoteTagInput tags={tags} onChange={handleTagsChange} />
      </div>

      <Separator />

      {/* Body */}
      <div className="flex-1 overflow-hidden">
        {mode === "edit" ? (
          <Textarea
            ref={textareaRef}
            className={cn(
              "h-full w-full resize-none rounded-none border-none shadow-none",
              "px-5 py-4 font-note-mono leading-relaxed",
              "focus-visible:ring-0"
            )}
            style={{ fontSize }}
            value={content}
            onChange={e => handleContentChange(e.target.value)}
            onBlur={() => {
              if (noteIdRef.current) void flushNote(noteIdRef.current, { flushRemote: true, showStatus: true })
            }}
            onScroll={handleScroll}
            placeholder="Start writing in markdown…"
          />
        ) : (
          <div
            ref={previewRef}
            onScroll={handleScroll}
            onMouseDown={() => setSelectionButton(null)}
            onMouseUp={handlePreviewSelect}
            style={{ fontSize }}
            className={cn(
              "h-full overflow-y-auto px-5 py-4 prose max-w-none",
              "font-note-sans prose-code:font-note-mono prose-pre:font-note-mono"
            )}
          >

            {content.trim() ? (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeHighlight]}
                components={{
                  a: ({ href, children, onClick, ...props }) => (
                    <a
                      {...props}
                      href={href}
                      onClick={e => {
                        onClick?.(e)
                        e.preventDefault()
                        if (href) {
                          void openSafeUrl(href).catch(err => {
                            console.error("Failed to open link:", err)
                            toast.error("Failed to open link")
                          })
                        }
                      }}
                    >
                      {children}
                    </a>
                  ),
                  table: ({ children, ...props }) => (
                    <div className="overflow-x-auto">
                      <table {...props}>{children}</table>
                    </div>
                  ),
                }}
              >
                {content}
              </ReactMarkdown>
            ) : (
              <p className="text-muted-foreground italic text-sm">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>

      {selectionButton && (
        <Button
          ref={selectionButtonRef}
          size="xs"
          className="fixed z-50 -translate-x-1/2 shadow-md"
          style={{ top: selectionButton.top, left: selectionButton.left }}
          onClick={() => handleAddSelectionAsTodo(selectionButton.text)}
        >
          <ListTodo className="size-3" />
          Add as todo
        </Button>
      )}

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{title.trim() || "Untitled"}". This action cannot be undone.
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

      <PdfExportDialog
        open={pdfExportDialogOpen}
        onOpenChange={setPdfExportDialogOpen}
        onConfirm={handleExportPdf}
      />
    </div>
  )
}
