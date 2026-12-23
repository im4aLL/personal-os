import { useEffect } from "react"

export interface KeyboardShortcutHandlers {
  /** Triggered by Cmd/Ctrl+K or `/` (outside editable fields). */
  onSearch?: () => void
  /** Triggered by Cmd/Ctrl+N. */
  onNew?: () => void
  /** Triggered by Cmd/Ctrl+E. */
  onToggleEdit?: () => void
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true
  return target.isContentEditable
}

export function useKeyboardShortcuts({
  onSearch,
  onNew,
  onToggleEdit,
}: KeyboardShortcutHandlers) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()

      if (onSearch) {
        if (mod && key === "k") {
          e.preventDefault()
          onSearch()
          return
        }
        if (!mod && !e.altKey && e.key === "/" && !isEditableTarget(e.target)) {
          e.preventDefault()
          onSearch()
          return
        }
      }

      if (onNew && mod && !e.shiftKey && !e.altKey && key === "n") {
        e.preventDefault()
        onNew()
        return
      }

      if (onToggleEdit && mod && !e.shiftKey && !e.altKey && key === "e") {
        e.preventDefault()
        onToggleEdit()
        return
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onSearch, onNew, onToggleEdit])
}
