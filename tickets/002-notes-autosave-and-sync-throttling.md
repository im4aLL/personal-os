# Ticket 002: Balance Notes Autosave & Remote Turso HTTP Calls

- **Type:** Performance / Architecture / Bug Fix
- **Priority:** High
- **Status:** Planned
- **Area:** Notes Editor / Local SQLite / Turso Cloud Sync

## Problem Summary

Currently, editing a note in cloud mode generates **at least 40 sequential HTTP `POST /v2/pipeline` requests to Turso on every 1-second typing pause**, and downloads the entire remote database every time:

1. `src/components/notes/note-editor.tsx:77-78,138-163`: `useDebounce(title, 1000)` and `useDebounce(content, 1000)` call `updateNote()` after every 1s pause.
2. `src/lib/notes.ts:8-11,66-79`: `updateNote()` immediately calls `backgroundSync()` -> `syncTodos({ silent: true })`.
3. `src/lib/sync.ts:15-17,62-128`: `syncTodos()` unconditionally runs:
   - `ensureRemoteSchema()` (`src/lib/schema.ts:5-141`) -> **28 sequential HTTP POSTs** (24 `CREATE TABLE/INDEX IF NOT EXISTS` + 4 `ALTER TABLE` statements that fail & get swallowed every single time).
   - Full-table `SELECT *` on **all 11 tables** (`app_settings`, `todos`, `notes`, `note_tags`, `links`, `link_tags`, `work_logs`, `work_log_tags`, `projects`, `project_phases`, `work_items`) -> **11 HTTP POSTs** downloading all note bodies and all app data.
   - Row-level push (`UPDATE notes ...`) -> **≥ 1 HTTP POST**.
4. **No concurrency lock:** Pausing, typing, and pausing again launches overlapping 40-request sync cycles.
5. **Tag edits (`src/lib/notes.ts:122-147`)**: Un-debounced `1 + N` sequential `tursoExecute` calls with no `try/catch`.

### Additional Correctness Bugs in `NoteEditor`
- **Silent data loss on unmount / route change / window close (`note-editor.tsx:99-135`):** Pending edits are only flushed when `noteId` changes while mounted. Switching to `/todo` or closing the app within the 1s debounce window drops edits completely (even from local SQLite).
- **Stale `getNoteById` race (`note-editor.tsx:121-134`):** Rapidly switching Note A -> Note B can let A's slower query overwrite B's state and `savedRef`/`latestRef`, potentially autosaving A's content into B.
- **Uncleaned `setTimeout` (`note-editor.tsx:161`):** The 2s `"Saved"` -> `"idle"` timer isn't cleared on subsequent saves or unmount.

## Proposed Architecture

### 1. Decouple Fast Local SQLite Durability from Throttled Remote Sync
- **Local SQLite save:** Fast debounce (**400–500ms**) writing only to local SQLite (`updateNote` does not directly trigger a full 11-table sync).
- **Immediate local flush** on:
  - `noteId` change (await flush before loading or serialize per `noteId`)
  - Component unmount (`useEffect` cleanup)
  - Title/content `onBlur` and Edit -> Preview switch
  - `document` `visibilitychange` (`hidden`) and `window` `beforeunload` / Tauri `onCloseRequested`
- **Remote Turso sync (throttled & coalesced):**
  - Schedule a **debounced push** (**3–5 seconds** after last local write, with a **15s max-wait** so continuous typing still syncs periodically).
  - Flush pending remote push immediately on note switch, blur, unmount, or window close.

### 2. Targeted Push-Only Note Sync During Editing
- Instead of running full 11-table `syncTodos()` on every note save, push only the dirty note(s) via a single LWW upsert:
  ```sql
  INSERT INTO notes (id, title, content, pinned, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    title = excluded.title,
    content = excluded.content,
    pinned = excluded.pinned,
    updated_at = excluded.updated_at
  WHERE excluded.updated_at > notes.updated_at
  ```
- Reserve full multi-table `syncTodos()` for app startup, manual sync button, and optional low-frequency / window-focus pull.

### 3. Eliminate Wasteful HTTP Calls Across the Sync Layer
- **Memoize `ensureRemoteSchema()` (`src/lib/sync.ts:15-17`):** Run once per session (reset when Turso config changes or `clearAll()` is called). Cuts **28 HTTP requests -> 0** on every sync after startup.
- **Add `tursoBatch(stmts)` (`src/lib/turso.ts`):** Use Turso `/v2/pipeline`'s native batch array so multi-statement operations (`applyRemoteSchema`, `setTagsForNote`, `deleteNote`) execute in **1 HTTP request** instead of `N`.
- **Single-flight sync mutex (`src/lib/sync.ts`):** Serialize sync runs; if a sync is requested while one is in flight, set a `pending` flag to run once more after the current run finishes.

### 4. Fix `NoteEditor` Lifecycle Bugs
- Guard `getNoteById(noteId).then(...)` with a `let cancelled = false` flag in `useEffect` cleanup.
- Flush unsaved `title`/`content`/`tags` in unmount cleanup using `latestRef`/`savedRef`/`noteIdRef`.
- Store the `setSaveStatus("idle")` timer ID in a ref and clear it on each save and unmount.
- Wrap `setTagsForNote` remote writes in `try/catch` (and batch via `tursoBatch`).

## Expected Impact

| Metric | Before | After |
|---|---|---|
| Local durability | 1000ms debounce, lost on unmount/close | ~400ms debounce + flush on blur/unmount/close |
| HTTP requests per note edit | **≥ 40 sequential POSTs** | **1 batched POST** (throttled every 3–5s) |
| Data transferred per edit | Full DB (`SELECT *` × 11 tables) | Only the single modified note row |
| Overlapping sync runs | Unbounded concurrent runs | Single-flight mutex + coalescing |

## Acceptance Criteria

- [ ] Typing continuously in Notes writes locally within ~400–500ms without freezing UI.
- [ ] Remote Turso HTTP calls during note editing are reduced to 1 targeted push every 3–5s (plus flush on blur/note-switch/unmount).
- [ ] `ensureRemoteSchema()` runs at most once per session.
- [ ] Navigating away from `/notes` or closing the app within the debounce window does not lose edits.
- [ ] Rapidly switching between notes never overwrites one note's content with another's.
