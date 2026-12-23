# Ticket 004: Feature Bugs, Security Hardening & Codebase Cleanup

- **Type:** Bug Fix & Security
- **Priority:** Medium–High
- **Status:** Planned
- **Area:** Rust Backend, Notes, Projects, Links, Work Logs, Dashboard, PDF Export

## High-Priority Bugs & Security

### 1. Rust `extract_title` panic on multi-byte UTF-8 HTML
- **File:** `src-tauri/src/lib.rs:36-42`
- **Problem:** Computes byte indices on `html.to_lowercase()` and slices the original `html[start..end]`. Characters whose lowercase form changes byte length (e.g., `İ`, `ẞ`) cause garbled output or a Rust panic on non-char-boundary indices.
- **Fix:** Perform ASCII case-insensitive search directly on `html` bytes (and handle `<title ...>` with attributes).

### 2. Unvalidated URL schemes passed to `openUrl()` + `write_file` / CSP hardening
- **Files:** `src/components/links/add-link-dialog.tsx:29-31`, `src/components/links/link-list-item.tsx:83-87`, `src/components/projects/gantt-row.tsx:108-114`, `src-tauri/src/lib.rs:90-93`, `src-tauri/tauri.conf.json:19-21`
- **Problem:**
  - `isValidUrl` accepts any `new URL()` scheme (`file://`, `javascript:`, `smb://`, `ssh://`), and `LinkListItem` passes `link.url` directly to `openUrl()`. `GanttRow` only checks `startsWith("http")` (matches `httpfoo:`).
  - `write_file` writes arbitrary bytes to any path while `tauri.conf.json` has `"csp": null`.
- **Fix:** Enforce `parsed.protocol === "http:" || parsed.protocol === "https:"` before saving and before `openUrl()`. Tighten CSP in `tauri.conf.json` and scope file writes where feasible.

## Feature Bugs

### 3. Notes search is broken & pinned note ordering bug
- **Files:** `src/components/notes/note-list.tsx:36-58,76-87,101-106`, `src/store/notes.ts:52-66`
- **Problem:**
  - `const [search] = useState("")` has no setter, so `debouncedSearch` is always `""`. Input fires `searchNotes()` on every keystroke with no debounce and no stale-response guard. Empty search results always show `"No notes yet"`. Mount triggers `loadNotes()` twice.
  - `createNote` prepends new unpinned notes *above* pinned notes in `useNotesStore`.
- **Fix:** Wire controlled `[search, setSearch]` with debounce + generation counter in `searchNotes`, remove duplicate mount fetch, and insert new unpinned notes below pinned notes.

### 4. Projects store & Gantt logic bugs
- **Files:** `src/store/projects.ts:95-106,149-185`, `src/lib/projects.ts:47-51`, `src/components/projects/project-dialog.tsx:57-62`
- **Problem:**
  - `selectProject` has no stale-request guard (fast switching can overwrite with previous project's phases/work items).
  - `addWorkItem` / `patchWorkItem` / `removeWorkItem` don't recompute `progress[selectedId]`, leaving completion bars stale until reload.
  - `removePhase` leaves stale `phase` / `phase_id` on in-memory `workItems`.
  - `createProject` uses `COUNT(*)` for `position` (creates duplicates after deletes) instead of `COALESCE(MAX(position), -1) + 1`.
  - Shrinking `week_count` doesn't clamp existing `work_items`'s `start_week`/`end_week`, causing Gantt bars to overflow.
- **Fix:** Add generation token to `selectProject`, recompute `progress` on mutations, clear deleted phases on `workItems`, use `MAX(position) + 1`, and clamp/warn on `week_count` shrink.

### 5. Timezone & DST bugs in date/week utilities
- **Files:** `src/lib/week-groups.ts:21,37,46`, `src/lib/week-utils.ts:10,17`, `src/components/work-log/work-log-list.tsx:58-72`, `work-log-dialog.tsx:24`, `project-dialog.tsx:16`, `kanban-board.tsx:189`
- **Problem:** Multiple places compute today via `new Date().toISOString().split("T")[0]` (UTC -> wrong day in evenings for negative UTC offsets). `week-utils.ts` divides local-midnight ms by `604_800_000`, which drifts by 1 week across spring-forward DST.
- **Fix:** Introduce a shared `toLocalISODate(d = new Date())` helper and compute day/week diffs using `Date.UTC(y, m, d)`.

### 6. Links robustness & sync edge cases
- **Files:** `src/components/links/link-list-item.tsx:20,51-54,86`, `src/lib/links.ts:242-246`, `src/lib/sync.ts:227-256`
- **Problem:**
  - `new URL(link.url).hostname` is unguarded (one malformed URL crashes the Links page).
  - `updateLink` passes `input.title ?? null` into a `NOT NULL` column.
  - Local `title` state in `LinkListItem` doesn't sync when `link.title` updates remotely.
  - Saving the same URL on two devices creates a `UNIQUE(url)` collision that `INSERT OR IGNORE` silently drops, permanently desyncing that link's ID/tags.
- **Fix:** Wrap `new URL()` in a safe helper, guard `input.title`, sync `title` prop changes, and reconcile URL collisions during `syncLinks`.

### 7. Dashboard stats & Work Log ordering bugs
- **Files:** `src/pages/dashboard.tsx:108-137,169`, `src/store/work-logs.ts:65-77`, `src/components/work-log/work-log-list.tsx:30-46`
- **Problem:**
  - Dashboard "Saved Links" count uses `links.length` from a paginated `loadLinks()` (capped at 50).
  - `relativeDate()` returns `"Just now"` for future work log dates (`diff < 0`).
  - `addWorkLog` / `patchWorkLog` don't re-sort by `start_date DESC` (backdated items appear above "This week").
  - `WorkLogList` runs both `loadWorkLogs()` and `applyFilter()` on mount (double DB query).
- **Fix:** Query `SELECT COUNT(*) FROM links` for Dashboard, handle negative `diff` in `relativeDate`, sort work logs on store mutations, and deduplicate mount load.

### 8. PDF export strips Unicode despite embedding Inter & JetBrains Mono
- **Files:** `src/lib/export-note.ts:17-22,55,483-507,534-535,574`, `src/lib/export-settings.ts:13-15`
- **Problem:**
  - `toPdfSafeText()` strips all characters > `0xFF` even though Inter & JetBrains Mono TTFs are embedded.
  - `pdfFontDataPromise` permanently caches a rejected promise if font fetch fails once.
  - `setPdfFooterTemplate` does not trigger `backgroundSync()` in cloud mode.
- **Fix:** Only fallback unmapped glyphs (e.g. emoji/box-drawing), clear `pdfFontDataPromise` on error, and trigger sync when footer template changes.

### 9. Stale `.getState()` reads & Dead Code Cleanup
- **Files:**
  - `src/components/links/add-link-dialog.tsx:37` & `src/components/work-log/work-log-dialog.tsx:27` -> switch `.getState().allTags` to reactive Zustand selectors.
  - `src/components/notes/note-editor.tsx:64,254-257` -> derive `pinned` from `useNotesStore` so pinning from `NoteListItem` stays in sync.
  - `src/pages/setup.tsx:147-151,226-231` -> use `openUrl()` instead of `<a target="_blank">`.
  - `src/App.tsx:34-46` -> remove redundant `requireConfig` loader on child routes (currently runs twice per navigation).
  - Delete unused `src/components/sync-button.tsx` and dead `window.addEventListener("personal-os:sync-complete", ...)` in `link-list.tsx:48-49` and `work-log-list.tsx:34-35` (and update `AGENTS.md`).

## Acceptance Criteria

- [ ] `extract_title` handles arbitrary Unicode HTML without panicking.
- [ ] Only `http:` / `https:` URLs can be saved or opened via `openUrl()`.
- [ ] Notes search is debounced, shows accurate empty-state text, and preserves pinned-note order.
- [ ] All date/week calculations use local dates and DST-safe day math.
- [ ] Dashboard stats, Projects progress, Work Log sorting, and PDF Unicode rendering all behave accurately.
- [ ] Dead code (`sync-button.tsx`, unused event listeners, duplicate loaders) is removed.
