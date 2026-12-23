import { create } from "zustand"
import { getNotes, searchNotes, createNote as createNoteDAL, setNotePinned } from "#lib/notes"
import type { Note } from "#lib/types/note"

function byPinnedThenUpdated(a: Note, b: Note): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  return b.updated_at.localeCompare(a.updated_at)
}

let listRequestGen = 0

interface NotesStore {
  notes:      Note[]
  selectedId: string | null
  loading:    boolean

  loadNotes:       () => Promise<void>
  refreshNotes:    () => Promise<void>
  searchNotes:     (query: string) => Promise<void>
  selectNote:      (id: string) => void
  clearSelection:  () => void
  createNote:      () => Promise<void>
  patchNoteInList: (id: string, patch: Partial<Note>) => void
  removeNote:      (id: string) => void
  togglePin:       (id: string) => Promise<void>
  reset:           () => void
}

export const useNotesStore = create<NotesStore>((set) => ({
  notes:      [],
  selectedId: null,
  loading:    true,

  // Initial load — shows skeleton
  loadNotes: async () => {
    const gen = ++listRequestGen
    set({ loading: true })
    try {
      const notes = await getNotes()
      if (gen !== listRequestGen) {
        return
      }
      set({ notes, loading: false })
    } catch (err) {
      console.error("Failed to load notes:", err)
      if (gen === listRequestGen) {
        set({ loading: false })
      }
    }
  },

  // Silent refresh — no skeleton, used after sync or auto-save
  refreshNotes: async () => {
    const gen = ++listRequestGen
    try {
      const notes = await getNotes()
      if (gen !== listRequestGen) {
        return
      }
      set({ notes })
    } catch (err) {
      console.error("Failed to refresh notes:", err)
    }
  },

  searchNotes: async (query: string) => {
    const gen = ++listRequestGen
    try {
      const notes = await searchNotes(query)
      if (gen !== listRequestGen) {
        return
      }
      set({ notes })
    } catch (err) {
      console.error("Failed to search notes:", err)
    }
  },

  selectNote:     (id) => set({ selectedId: id }),
  clearSelection: ()   => set({ selectedId: null }),

  createNote: async () => {
    try {
      const note = await createNoteDAL()
      set(s => ({
        notes:      [note, ...s.notes].sort(byPinnedThenUpdated),
        selectedId: note.id,
      }))
    } catch (err) {
      console.error("Failed to create note:", err)
    }
  },

  patchNoteInList: (id, patch) =>
    set(s => ({ notes: s.notes.map(n => n.id === id ? { ...n, ...patch } : n) })),

  removeNote: (id) =>
    set(s => ({
      notes:      s.notes.filter(n => n.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
    })),

  togglePin: async (id) => {
    const target = useNotesStore.getState().notes.find(n => n.id === id)
    if (!target) return
    const pinned = !target.pinned
    try {
      await setNotePinned(id, pinned)
      set(s => ({
        notes: s.notes
          .map(n => n.id === id ? { ...n, pinned } : n)
          .sort(byPinnedThenUpdated),
      }))
    } catch (err) {
      console.error("Failed to toggle note pin:", err)
    }
  },

  reset: () => set({ notes: [], selectedId: null, loading: true }),
}))
