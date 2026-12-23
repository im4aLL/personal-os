# Ticket 003: Sync Correctness, Offline Safety & Database Integrity

- **Type:** Bug Fix (Architecture & Data Integrity)
- **Priority:** High
- **Status:** Planned
- **Area:** `src/lib/sync.ts`, `src/lib/db.ts`, `src-tauri/src/lib.rs`, DAL modules

## Issues Identified in Codebase Audit

### 1. Child records for newly pulled/pushed parents are dropped until a second sync
- **Files:** `src/lib/sync.ts:183-199` (`note_tags`), `259-275` (`link_tags`), `331-347` (`work_log_tags`), `395-452` (`project_phases`, `work_items`)
- **Problem:** `localMap` / `remoteMap` (and `localProjectMap` / `remoteProjectMap`) are built *before* parent Pull/Push loops and never updated when new parents are inserted. Child guards like `localMap.has(tag.note_id)` or `localProjectMap.has(r.project_id)` return `false` for newly synced parents. A newly pulled project arrives with 0 phases and 0 work items until a second sync runs.
- **Fix:** Update `localMap.set(remote.id, remote)` after pulling a parent and `remoteMap.set(local.id, local)` after pushing a parent in all 4 sync functions.

### 2. Hard deletes resurrect across devices & offline; tag removals & phase edits don't sync
- **Files:** `src/lib/sync.ts:62-454`, `src/lib/todos.ts`, `notes.ts`, `links.ts`, `work-logs.ts`, `projects.ts`
- **Problem:**
  - Every table uses hard `DELETE` with no tombstones. Deleting an item on Device A (or while offline) causes the next `syncTodos()` to re-insert it from the remote/other device.
  - `setTagsFor*` generates new random UUIDs and does `DELETE` + `INSERT`, while `sync.ts` only runs `INSERT OR IGNORE` on tags -> removed tags resurrect on sync.
  - `project_phases` has no `updated_at` and `syncProjects()` only runs `INSERT OR IGNORE` -> reordering or editing phases never syncs.
- **Fix:**
  - Introduce soft-delete tombstones (`deleted_at TEXT` on synced tables, or a `sync_tombstones(table_name, row_id, deleted_at)` table) and propagate deletes via LWW.
  - Add `updated_at` to `project_phases` and add LWW `UPDATE` branches in `syncProjects()`.
  - Use deterministic keys `(parent_id, name)` or tombstoned/reconciled tag sync so tag removals propagate cleanly.

### 3. Unhandled `tursoExecute` throws in cloud mode when offline
- **Files:** `src/lib/todos.ts:112-115`, `src/lib/notes.ts:137-147`, `src/lib/links.ts:219-295`, `src/lib/work-logs.ts:89-167`
- **Problem:** Unlike `projects.ts` (`mirrorToCloud`), these functions call `await tursoExecute(...)` without `try/catch` *after* writing to local SQLite. When offline, the mutation succeeds locally, throws an error to the UI (e.g., `"Failed to save link"`), and leaves UI/store desynced from local SQLite.
- **Fix:** Route all remote writes through a shared offline-safe helper (or the unified sync queue from Ticket 002) that catches network errors gracefully and lets the next sync reconcile.

### 4. `export_db` / `import_db` WAL & open-pool corruption risk
- **Files:** `src-tauri/src/lib.rs:60-87`, `src/lib/db.ts:19-32`, `src/components/nav-user.tsx:66-79`
- **Problem:**
  - `export_db` copies `personal-os-local.db` without running `PRAGMA wal_checkpoint(TRUNCATE)`, omitting recent writes still in `-wal`.
  - `import_db` overwrites the DB file on disk while `tauri-plugin-sql` still holds an open pool (`resetDb()` only nulls `_localDb` and never calls `db.close()`), and does not validate that the imported file is a valid SQLite database.
- **Fix:**
  - Run `PRAGMA wal_checkpoint(TRUNCATE)` before `export_db`.
  - Close the open SQLite pool (`await _localDb?.close()`) before `import_db`.
  - Validate the SQLite header (`"SQLite format 3\0"`) in Rust before replacing the DB file.
  - Add confirmation dialog and success/error toast feedback in `NavUser`.

### 5. Foreign keys (`ON DELETE CASCADE`) disabled + orphaned child rows
- **Files:** `src-tauri/migrations/003_notes.sql`–`006_projects.sql`, `src/lib/projects.ts:78-84,121-126`
- **Problem:** `PRAGMA foreign_keys = ON` is never executed, so `ON DELETE CASCADE` doesn't run in SQLite. Deleting a project leaves orphaned `project_phases` and `work_items` locally and remotely; deleting notes/links/work-logs leaves orphaned tags locally. Also `work_items.phase_id` lacks `ON DELETE SET NULL`.
- **Fix:** Explicitly delete child rows on parent delete (and `UPDATE work_items SET phase_id = NULL WHERE phase_id = ?` in `deletePhase`), and consider enabling `PRAGMA foreign_keys = ON` with a migration fixing `phase_id`.

### 6. Disconnecting / switching mode leaks Zustand store state & failed cloud setup persists bad config
- **Files:** `src/components/nav-user.tsx:81-84`, `src/pages/setup.tsx:66-85`
- **Problem:**
  - `handleDisconnect` calls `clearAll()` without calling `resetDb()` or clearing the 5 Zustand stores, leaking old data into the next mode/account.
  - `SetupPage.handleCloudSubmit` persists Turso config & `"cloud"` mode to `localStorage` *before* verifying connectivity; if connection/sync fails, invalid credentials remain saved.
- **Fix:** Add `reset()` to all 5 Zustand stores and call them + `resetDb()` on disconnect; roll back config in `SetupPage`'s `catch` block if connection/sync fails.

### 7. Empty `UPDATE` inputs generate invalid SQL
- **Files:** `src/lib/todos.ts:83-94`, `notes.ts:62-73`, `work-logs.ts:109-128`, `projects.ts:61-75,107-118,195-208`
- **Problem:** Calling `update*` with an empty object generates `UPDATE ... SET , updated_at = $1`.
- **Fix:** Early-return when `fields.length === 0`.

## Acceptance Criteria

- [ ] Pulling a new project/note/link/work-log on a fresh device includes all phases, work items, and tags on the **first** sync.
- [ ] Deleting items, removing tags, and reordering/editing phases propagate reliably across devices and after offline periods.
- [ ] Creating/editing/deleting items while offline in cloud mode never throws unhandled errors or desyncs UI from local SQLite.
- [ ] DB export includes all WAL-committed data; DB import safely closes the pool, validates the SQLite file, and confirms with the user.
- [ ] Disconnecting cleanly resets DB handles and all Zustand stores.
