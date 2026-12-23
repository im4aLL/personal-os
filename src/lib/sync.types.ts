import type { Note } from "#lib/types/note"

export type NoteDbRow = Omit<Note, "pinned"> & { pinned: number }
