# Ticket 005: Overall UI/UX Polish, Visual Consistency & Accessibility

- **Type:** UI/UX Polish
- **Priority:** Medium (P0 items High)
- **Status:** Planned
- **Area:** App-wide UI, Theme Tokens, Layout, Dashboard, Notes, Kanban, Links, Projects, Work Log

## P0 — Broken Styling, Broken Controls & Missing Safeguards

1. **Fix Sonner `Toaster` theme (`src/components/ui/sonner.tsx:8,12`):**
   - Currently imports `useTheme` from `next-themes` (not mounted), so toasts ignore app theme toggles. Switch to `#components/theme-provider`.
2. **Define missing `--destructive-foreground` CSS token (`src/App.css:24`):**
   - Mapped in `@theme inline` but never declared in `:root` / `.dark`, breaking button text color in `note-editor.tsx:477`. Declare `--destructive-foreground` in `:root` and `.dark` and standardize destructive `AlertDialogAction` buttons with `buttonVariants({ variant: "destructive" })`.
3. **Add confirmation dialogs & toast feedback for destructive actions:**
   - `nav-user.tsx:72-83,173-179`: Confirm before "Disconnect database" / "Reset & change mode" and "Import database"; show success/error toasts for export/import.
   - `project-dialog.tsx:62-66,94`: Confirm before deleting a project (which deletes all its phases and work items).
   - `kanban-board.tsx:183-191`, `link-list-item.tsx:36-39`, `gantt-row.tsx:160-165`: Add confirmation or undo toast on delete.
4. **Fix invalid nested interactive elements:**
   - `app-sidebar.tsx:52-60`: Use `SidebarMenuButton asChild` wrapping `<NavLink>` (eliminates `<button>` inside `<a>` and double Tab stops); change brand `<a href="#">` (`:34`) to `<NavLink to="/dashboard">`.
   - `note-list-item.tsx:15-34`: Convert outer `<button>` to a container `<div>` with sibling primary and pin `<button>`s.
5. **Fix Tailwind v4 CSS-var width syntax (`src/components/nav-user.tsx:114`):**
   - Change `w-[--radix-dropdown-menu-trigger-width]` -> `w-(--radix-dropdown-menu-trigger-width)`.
6. **Fix broken favicon fallbacks:**
   - `add-link-dialog.tsx:144-150` (`[img+&]:block` shows Globe alongside loaded favicon) and `link-list-item.tsx:51-54` (`onError` never removes Tailwind `hidden` class on Globe). Track `faviconError` in React state in both components.

## P1 — High-Impact UX & Visual Hierarchy

7. **Make Dashboard rows actually interactive (`src/pages/dashboard.tsx:222,247,277`):**
   - "Today & Overdue", "Active Projects", and "In Progress" rows have `hover:bg-accent/50` but do nothing on click. Wire them to navigate to `/todo` (or open `TodoDialog`) and `/projects` (selecting that project). Rename `"Quick add"` (`:183`) to `"Add todo"`.
8. **Clarify `LinkListItem` click targets (`src/components/links/link-list-item.tsx:73-91`):**
   - Clicking the title should open the URL (matching the `<ExternalLink>` icon); add an explicit `Pencil` icon button for inline rename.
9. **Upgrade Projects Gantt chart ergonomics (`gantt-view.tsx:65-86`, `gantt-row.tsx:106-195`):**
   - Make Task (`sticky left-0`) and Resource (`sticky left-[320px]`) columns sticky on horizontal scroll with solid theme backgrounds.
   - Combine both header rows into one `sticky top-0 z-30 bg-background` container (fixes transparent bleed-through and `top: 29px` magic number).
   - Add hover tooltips (phase, status, week range) and click-to-edit on Gantt bars.
10. **Fix Jira ticket UX mismatch (`work-item-dialog.tsx:127`, `gantt-row.tsx:118-127`):**
    - Align placeholder/label (`"Jira URL (https://...)"`) and only apply `cursor-pointer hover:underline` when the value is a valid `http(s)` URL.
11. **Style `ErrorBoundary` (`src/components/error-boundary.tsx:11-16`):**
    - Replace raw inline `color: "red"` with theme-aware destructive card UI, **"Reload app"** button, and **"Copy error"** button.
12. **Fix `NoteEditor` toolbar double separator & switch flicker (`note-editor.tsx:120-140,339-352`):**
    - Avoid rendering two adjacent `<Separator orientation="vertical" />` when `saveStatus === "idle"` (reserve fixed status slot so buttons don't shift).
    - Avoid flashing `"Untitled"` when switching notes while `getNoteById` loads.
13. **Replace `break-all` with `break-words`:**
    - `work-log-item.tsx:64`, `work-log-dialog.tsx:117`, `gantt-row.tsx:144` (prevents splitting English words mid-word).

## P2 — Consistency, Accessibility & Theme Polish

14. **Keyboard visibility & `aria-label` + `<Tooltip>` on icon-only buttons:**
    - Add `group-focus-within:opacity-100 focus-visible:opacity-100` to hover-only controls (`todo-card.tsx`, `link-list-item.tsx`, `work-log-item.tsx`, `project-list.tsx`, `gantt-row.tsx`, `note-list-item.tsx`).
    - Add `aria-label` and `<Tooltip>` to icon-only buttons (`note-editor.tsx`, `kanban-column.tsx`, `project-header.tsx`, `project-list.tsx`, `note-list.tsx`, `theme-toggle.tsx`, `phase-manager-dialog.tsx`).
15. **Standardize toolbars, search inputs & filter states:**
    - Add clear (`X`) buttons to search inputs across Todos, Links, Work Log, and Notes, and to `DatePicker` (`date-picker.tsx:23-30`) so due dates can be cleared easily.
    - Show active state styling on Work Log date preset buttons (`work-log-list.tsx:98-102`).
    - Show `"No matching todos"` instead of `"Drop items here"` when Kanban search returns 0 results (`kanban-column.tsx:92`).
16. **Polish form controls & overlays:**
    - Add `variant?: "default" | "ghost"` to `TagInput` (`tag-input.tsx:119-144`) so it looks properly framed inside dialogs (`AddLinkDialog`, `WorkLogDialog`) while staying borderless in `NoteEditor`.
    - Add `className="w-full"` to `<SelectTrigger>` in `todo-dialog.tsx:145,192` and `work-item-dialog.tsx:103,149`.
    - Clamp `NoteEditor`'s floating `"Add as todo"` button (`note-editor.tsx:203-204`) to viewport bounds.
17. **Typography & theme token refinement (`src/App.css`, `src/fonts.css`, `nav-user.tsx`):**
    - Use bundled `Inter` as `--font-sans` with `antialiased` body for crisp, consistent Linux desktop typography.
    - Make `--accent-ink` intentional and consistent across light and dark themes.
    - Add `text-muted-foreground` to user email in `nav-user.tsx:107,128`.

## P3 — Responsiveness & Desktop Keyboard Shortcuts

18. **Prevent narrow-window squishing:**
    - Give Kanban columns `min-w-[260px]` (`kanban-column.tsx:40`).
    - Prevent Work Log date column overflow on multi-year ranges (`work-log-item.tsx:53`).
    - Enable `collapsible="icon"` on `<Sidebar>` (`app-sidebar.tsx:29`) with `tooltip={item.title}` on nav items.
19. **Add desktop keyboard shortcuts:**
    - `Cmd/Ctrl+K` or `/` to focus page search.
    - `Cmd/Ctrl+N` to create a new todo/note/link/work-log.
    - `Cmd/Ctrl+E` to toggle Edit/Preview in `NoteEditor`.

---

## Second-Pass UI/UX Additions

### P0 — Clipping & Stuck States
20. **Tall dialogs clip off-screen on 720p/768p screens (`src/components/ui/dialog.tsx:62`, `phase-manager-dialog.tsx:46`):**
    - Add `max-h-[calc(100vh-2rem)] overflow-y-auto` to `DialogContent` and `max-h-60 overflow-y-auto` to the phases list so Save/Cancel buttons are always reachable.
21. **Note autosave error leaves `"Saving…"` spinner stuck forever (`src/components/notes/note-editor.tsx:148-162`):**
    - On `.catch`, reset `savedRef.current`, update `saveStatus` out of `"saving"`, and show `toast.error("Failed to save note")`.

### P1 — Markdown Preview, Dialog Forms, Sync Feedback & DnD Ergonomics
22. **Markdown preview polish (`src/hljs-theme.css:5-8`, `src/components/notes/note-editor.tsx:431-442`):**
    - Give `.prose :where(pre)` a subtle surface (`background-color: var(--muted); border: 1px solid var(--border); border-radius: var(--radius-md);`) so code blocks don't float invisibly.
    - Wrap GFM `<table>` in `<div className="overflow-x-auto">` to prevent horizontal overflow.
    - Remove bullet points beside GFM task-list checkboxes (`.contains-task-list { list-style: none; padding-left: 0; }`).
23. **Fix Cloud Sync feedback (`nav-user.tsx:50-62,144-156`, `cloud-sync-button.tsx:10-46`):**
    - `NavUser` closes the dropdown immediately on Sync click (hiding status/error labels) and keeps spinning 3–5s *after* completion. Move `setSyncing(false)` into `finally`, surface sync errors/success via `toast`, and upgrade `CloudSyncButton` with `<Tooltip>`, `aria-label`, and last-synced time.
24. **Dialog form UX & Enter-to-submit:**
    - Wrap `ProjectDialog`, `WorkItemDialog`, `WorkLogDialog`, and `AddLinkDialog` in `<form onSubmit={...}>` so pressing Enter submits.
    - Add a **"Change URL / Back"** button in `AddLinkDialog` (`:120`) when in `step === "confirm"`.
    - Default `customDate` to today (or disable Export until selected) when "Use a custom date" is checked in `PdfExportDialog` (`:36-65`).
    - Auto-advance `endDate` when picking a `startDate > endDate` in `WorkLogDialog` (`:126-134`).
    - Add confirmation dialogs for `ArchivedTodosDialog` permanent delete (`:46-54`) and `WorkItemDialog` delete (`:168-171`), plus a toast on archiving completed todos.
25. **Kanban & Gantt interaction polish:**
    - Make clicking a Kanban card body (`todo-card.tsx:66-146`) open `TodoDialog` directly (1 click instead of hover -> `...` -> Edit).
    - Register `KeyboardSensor` on `@dnd-kit` in Kanban, Projects, and Gantt for keyboard reordering, and add `<DragOverlay>` to `ProjectList` (`:105`) and `GanttView` (`:96`).
    - Highlight the current-week column down through Gantt task rows (not just the header) and render week grid cells in `SeparatorRow` (`gantt-row.tsx:33-59`).
26. **Phase Manager & empty-phase ergonomics (`phase-manager-dialog.tsx:48-75`, `work-item-dialog.tsx:100-117`):**
    - Add a tooltip on the disabled delete button explaining `"Remove or reassign N items before deleting"`.
    - Add `truncate min-w-0` to phase names so long names don't push action buttons out of alignment, support inline rename/recolor, and show guidance in `WorkItemDialog` when no phases exist yet.

### P2 — Focus, Loading & Breadcrumbs
27. **Interactive tag filter pills (`link-list.tsx:125`):** Render filter pills as `<button type="button">` (or `Badge asChild`) so they are keyboard-reachable.
28. **SetupPage polish (`setup.tsx:101,104,121-150,224-230`):** Fix local-only copy when cloud mode is selected, add `type="button"`, `cursor-pointer`, `focus-visible:ring-2` on mode cards, and add `py-8` vertical padding.
29. **Dashboard loading skeletons & deeper breadcrumbs (`dashboard.tsx:96-112`, `app-header.tsx:25-40`):** Show skeletons while stores load instead of flashing `0` / empty states, and include the selected note title or project name in `AppHeader` breadcrumbs.

## Acceptance Criteria

- [ ] Toasts, destructive buttons, and `ErrorBoundary` render cleanly in both light and dark modes.
- [ ] All destructive actions have confirmation dialogs or undo toasts.
- [ ] Tall dialogs scroll cleanly on 720p/768p viewports and Enter submits all form dialogs.
- [ ] Dashboard, Links, Notes, Kanban, Work Log, and Gantt interactions match visual affordances and are keyboard-accessible.
- [ ] Gantt columns and headers stay readable during both vertical and horizontal scrolling.
