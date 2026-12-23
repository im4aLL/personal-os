import { useCallback, useEffect, useRef, useState } from "react"
import { Search, Plus, Eye, EyeOff, X } from "lucide-react"
import { useDebounce } from "use-debounce"
import { Button } from "#components/ui/button"
import { Input } from "#components/ui/input"
import { Skeleton } from "#components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "#components/ui/tooltip"
import { NoteListItem } from "./note-list-item"
import { useNotesStore } from "#store/notes"
import { noteDisplayTitle } from "#lib/types/note"
import { cn } from "#lib/utils"
import { useKeyboardShortcuts } from "#hooks/use-keyboard-shortcuts"

const PRIVACY_MODE_KEY = "personal-os-notes-privacy-mode"

function relativeDate(iso: string): string {
  const now   = Date.now()
  const then  = new Date(iso).getTime()
  const diff  = now - then
  const mins  = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  if (mins  < 1)  return "Just now"
  if (mins  < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1)
  const d = new Date(iso)
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday"
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString(undefined, sameYear
    ? { month: "short", day: "numeric" }
    : { month: "short", day: "numeric", year: "numeric" })
}

export function NoteList() {
  const notes      = useNotesStore(s => s.notes)
  const selectedId = useNotesStore(s => s.selectedId)
  const loading    = useNotesStore(s => s.loading)
  const { loadNotes, selectNote, createNote, searchNotes } = useNotesStore.getState()

  const searchInputRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState("")
  const [debouncedSearch]   = useDebounce(search, 300)
  const [privacyMode, setPrivacyMode] = useState(
    () => localStorage.getItem(PRIVACY_MODE_KEY) === "true"
  )

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus()
  }, [])

  const handleCreateNote = useCallback(() => {
    void createNote()
  }, [createNote])

  useKeyboardShortcuts({
    onSearch: focusSearch,
    onNew: handleCreateNote,
  })

  function togglePrivacyMode() {
    const next = !privacyMode
    localStorage.setItem(PRIVACY_MODE_KEY, String(next))
    setPrivacyMode(next)
  }

  useEffect(() => {
    const trimmed = debouncedSearch.trim()
    if (trimmed) {
      searchNotes(trimmed)
    } else {
      loadNotes()
    }
  }, [debouncedSearch, loadNotes, searchNotes])

  const privacyLabel = privacyMode ? "Show note titles" : "Hide note titles"

  return (
    <div className={cn("flex flex-col shrink-0 border-r w-[280px]")}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <span className="text-sm font-semibold">Notes</span>
        <div className="flex items-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={togglePrivacyMode}
                aria-label={privacyLabel}
              >
                {privacyMode ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{privacyLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={createNote} aria-label="New note">
                <Plus className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>New note</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            className={cn("pl-8 h-8 text-sm", search && "pr-8")}
            placeholder="Search notes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {loading ? (
          <div className="space-y-1 p-1">
            {[1, 2, 3].map(i => (
              <div key={i} className="space-y-1 px-2 py-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center pt-6">
            {debouncedSearch.trim() ? "No notes match your search" : "No notes yet"}
          </p>
        ) : (
          notes.map(note => (
            <NoteListItem
              key={note.id}
              title={noteDisplayTitle(note)}
              date={relativeDate(note.updated_at)}
              selected={selectedId === note.id}
              pinned={note.pinned}
              masked={privacyMode && selectedId !== note.id}
              onClick={() => selectNote(note.id)}
              onTogglePin={() => useNotesStore.getState().togglePin(note.id)}
            />
          ))
        )}
      </div>
    </div>
  )
}
