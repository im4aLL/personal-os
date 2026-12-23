# Ticket 007: Deep Functional, Security & Edge-Case Fixes (Second Pass)

- **Type:** Bug Fix & Security Hardening
- **Priority:** High
- **Status:** Planned
- **Area:** Notes Preview, Rust Backend, Turso Client, SQLite Init, PDF Export, Profile/Setup, Links, Work Logs, Projects

Net-new functional, security, and edge-case bugs uncovered during the second-pass audit (not covered in Tickets 001–004).

---

## High Severity

### 1. Markdown preview links hijack the Tauri WebView
- **File:** `src/components/notes/note-editor.tsx:444`
- **Problem:** `<ReactMarkdown>` does not override the `a` component. Clicking any link (`[site](https://...)`) in preview mode navigates the privileged Tauri WebView directly away from the app with no back button.
- **Fix:** Override `components={{ a: ... }}` to `e.preventDefault()`, validate `http:`/`https:`, and open via `openUrl(href)` from `@tauri-apps/plugin-opener`.

### 2. `fetch_link_metadata` unbounded download, SSRF, credential leak & entity double-decode
- **File:** `src-tauri/src/lib.rs:9-60`
- **Problems:**
  - `resp.bytes().await` (`:23-24`) buffers the entire response into RAM before slicing to 50 KB (no `Content-Type: text/html` check) -> large files can OOM/stall.
  - Accepts any IP/host (including `127.0.0.1`, `169.254.169.254`, private LAN) and follows up to 10 redirects (SSRF).
  - `extract_domain()` (`:31,54-60`) does not strip `user:pass@`, `:port`, `?query`, or `#hash` before sending it to `https://www.google.com/s2/favicons?domain={domain}&sz=32`, leaking credentials/query params to Google.
  - `decode_html_entities()` (`:45-52`) decodes `&amp;` first (double-decoding `&amp;lt;` -> `<`) and misses common entities (`&ndash;`, `&mdash;`, `&nbsp;`, `&rsquo;`, numeric `&#x27;`).
- **Fix:** Parse with `reqwest::Url`, enforce `http`/`https`, reject loopback/private/link-local hosts (including redirects), stream chunks up to ~64 KB after checking `Content-Type`, use URL-encoded `url.host_str()` for favicon lookup, and decode HTML entities in a single pass (or `&amp;` last).

### 3. Turso `fetch()` has no timeout + `NaN`/`Infinity` SQL arg bug
- **File:** `src/lib/turso.ts:21-25,34-49`
- **Problem:** `pipeline()` calls `fetch()` with no `AbortSignal.timeout(...)`, so a stalled network connection hangs sync spinners (and any sync mutex) indefinitely. `toArg()` also sends `NaN`/`Infinity` as `{ type: "real", value: "NaN" }`, which Turso rejects.
- **Fix:** Add `signal: AbortSignal.timeout(15_000)` to `fetch()` and guard `!Number.isFinite(val)` in `toArg()`.

---

## Medium Severity

### 4. `getDb()` concurrent initialization race
- **File:** `src/lib/db.ts:10-17`
- **Problem:** `Database.load(...)` promise is not cached while in flight, so parallel startup calls (`requireConfig` + stores) invoke `Database.load()` multiple times concurrently.
- **Fix:** Cache the in-flight `Promise<Database>` and clear it in `.catch()`.

### 5. Missing single-instance guard in Tauri
- **File:** `src-tauri/src/lib.rs:95-131`, `src-tauri/Cargo.toml`
- **Problem:** Launching Personal OS twice opens two independent processes sharing the same SQLite DB files and running concurrent Turso syncs (`SQLITE_BUSY` / write conflicts).
- **Fix:** Add `tauri-plugin-single-instance` and focus the existing window on second launch.

### 6. PDF & TXT export parser, layout & filename bugs
- **Files:** `src/lib/export-note.ts`, `src/components/notes/pdf-export-dialog.tsx`
- **Problems:**
  - `snake_case` corruption (`:86,257`): `_[^_]+?_` matches mid-word underscores, turning `my_var_name` into `my`*var*`name` in PDF & `.txt` exports.
  - Long unbreakable words/URLs overflow off the right page edge (`wrapWords` only splits on `\s+`, `:289-302`).
  - `autoTable()` (`:394-404`) omits `top`/`bottom` margins, allowing multi-page tables to collide with the footer.
  - CRLF (`\r\n`) leaves trailing `\r` in `jsPDF.text()` (`:160,196`).
  - `toPdfSafeText()` runs *before* `sanitizeFilename()` (`:70-73,543`), turning non-Latin titles into `"---.pdf"`; `sanitizeFilename()` also doesn't strip control chars or cap length (<255 bytes).
  - Footer `.replace(/\{author\}/g, ...)` (`:513-516,527`) interprets `$&`/`$$`, leaves dangling `" · "` when author is unset, and has no `maxWidth` wrapping.
  - `loadPdfFontData()` (`:57-60`) omits `if (!res.ok)` check; `PdfExportDialog` (`:76`) has unhandled `.then()` without `.catch()`.
- **Fix:** Normalize `\r\n` -> `\n`; require word boundaries for `_italic_`; split overflowing tokens via `pdf.splitTextToSize`; pass `top`/`bottom` margins to `autoTable`; sanitize raw title with control-char stripping & length cap; use replacer functions + `maxWidth` in `drawFooter`; check `res.ok` and add `.catch()`.

### 7. Profile, Setup & Routing edge cases
- **Files:** `src/components/profile-dialog.tsx:54-64`, `src/components/nav-user.tsx:38-63,142-151`, `src/pages/setup.tsx:61-63,89-92`, `src/App.tsx:27-50`, `src/lib/config.ts:1-2`
- **Problems:**
  - `ProfileDialog` runs `saveProfile` (triggers sync) and `setPdfFooterTemplate` in `Promise.all` (race) with no `try/catch` or `isSubmitting` guard.
  - `NavUser` only loads `getProfile()` once on mount (doesn't refresh after remote sync) and leaves `setTimeout`s uncleaned on unmount.
  - `SetupPage.handleLocalOnly()` persists `"local"` mode *before* the profile step; clicking Back leaves `"local"` stuck in `localStorage`.
  - No catch-all `*` route in `App.tsx` (unknown hash URL renders raw React Router 404).
  - Turso auth token is stored in plaintext `localStorage` (evaluate OS keyring/stronghold alongside adding CSP).
- **Fix:** Write all profile/footer settings before one sync with `try/catch`; refresh `NavUser` profile after sync & clean timers; defer `setAppMode("local")` until profile submission; add `{ path: "*", element: <Navigate to="/dashboard" replace /> }`.

### 8. Links edge cases
- **Files:** `src/components/links/add-link-dialog.tsx:61-79`, `src/store/links.ts:161`, `src/components/links/link-list.tsx:100-108`, `src/components/links/link-list-item.tsx:37-40`
- **Problems:**
  - Untrimmed `url` bypasses `checkDuplicateUrl` and saves whitespace-padded duplicates.
  - Closing `AddLinkDialog` during `fetching` lets the late `fetch_link_metadata` response leave the dialog stuck on `step = "confirm"` next time it opens.
  - `addLink()` prepends into filtered lists even when the new link doesn't match active search/tag.
  - Clicking a tag pill fires two duplicate DB queries (`handleTagClick` + `useEffect`).
  - `handleDelete()` doesn't call `reloadTags()` (orphan tag pills) and has no `try/catch` rollback.
- **Fix:** Trim `url`; guard `handleFetch` with request-ID/open ref; refresh or filter-check on `addLink`; let `useEffect` own tag fetches; call `reloadTags()` + rollback on delete error.

### 9. Work Logs edge cases
- **Files:** `src/store/work-logs.ts:55-69`, `src/components/work-log/work-log-list.tsx:103-105`, `src/components/work-log/work-log-item.tsx:42-46`
- **Problems:**
  - `applyFilter()` has no generation token (stale response race on fast typing/preset switching).
  - `addWorkLog()` inserts into `logs` even when it doesn't match active search/date filter.
  - Inverted filter range (`dateFrom > dateTo`) silently shows empty state with no warning.
  - `handleDelete()` has no rollback on error and doesn't call `reloadTags()`.
- **Fix:** Add generation counter to `applyFilter`; refresh/filter-check on `addWorkLog`; auto-swap or warn on inverted filter dates; add rollback + `reloadTags()` on delete.

### 10. Projects & Gantt edge cases
- **Files:** `src/components/projects/work-item-dialog.tsx:41-58,83`, `gantt-row.tsx:89-90,188`, `resource-name-input.tsx:22-25,35`, `project-header.tsx:50`, `src/store/projects.ts:116-120,146,154-169,193`
- **Problems:**
  - `WorkItemDialog` reset `useEffect` depends on `phases` -> background sync wipes unsaved edits while the modal is open.
  - `addWorkItem`, `addSeparator`, and `addPhase` use `items.length` instead of `max(position) + 1` (position collisions after deletes / rapid double-clicks on "Separator").
  - `GanttRow` doesn't clamp `colStart`/`colEnd` to `[1, weekCount]`, generating implicit CSS Grid columns on out-of-range items.
  - Pressing Escape in `ResourceNameInput` dropdown closes the entire `WorkItemDialog` (missing capture-phase Escape handler) and leaks a blur `setTimeout`.
  - `removeProject` leaves stale `phases`, `workItems`, and `progress[id]` in the store.
  - `movePhase` fires `N` concurrent `updatePhase` + `backgroundSync()` calls with no error rollback.
- **Fix:** Remove `phases` from `WorkItemDialog` reset deps; use `max(position) + 1` + in-flight guard on Separator; clamp `colStart`/`colEnd` to `weekCount`; add capture-phase Escape + timer cleanup in `ResourceNameInput`; clear child state in `removeProject`; batch phase reorders into one DAL call with rollback.

## Acceptance Criteria

- [ ] Clicking links inside Note Markdown preview opens the OS browser via `openUrl()` instead of navigating the WebView.
- [ ] `fetch_link_metadata` streams bounded HTML, blocks SSRF/private IPs, avoids leaking credentials/queries to Google, and decodes HTML entities cleanly.
- [ ] Turso requests time out after 15s and reject non-finite numbers.
- [ ] `getDb()` caches its in-flight load promise and only one app instance can run at a time.
- [ ] PDF/TXT exports preserve `snake_case`, wrap long words, respect footer margins, and sanitize filenames safely.
- [ ] Links, Work Logs, Projects, Setup, and Profile flows handle races, filters, and errors cleanly.
