# Ticket 001: Todo Ordering — New & Updated Todos Go to Top

- **Type:** Feature + Bug Fix
- **Priority:** High
- **Status:** Planned
- **Area:** Todos / Kanban Board / Dashboard / Notes -> Todo

## Goal

1. When a user adds a new todo (from Kanban Board, Dashboard Quick Add, or Notes selection), it should appear at the **top** of its status column by default.
2. When a user updates any existing todo item (title, description, priority, due date, or status via dialog), it should move to the **top** of its (target) status column.
3. Manual drag-and-drop reordering must continue to place a todo at the exact drop index without unexpectedly jumping to the top.

## Current Behavior & Root Causes

- **Create appends to bottom:**
  - `src/components/todos/kanban-board.tsx:167-176` sets `position: byStatus[defaultStatus].length` and `addTodo()` appends to `useTodosStore.todos`.
  - `src/pages/dashboard.tsx:123-134` sets `position: counts.todo` and appends.
  - `src/components/notes/note-editor.tsx:222-223` omits `position` (DB stores `0`, store appends to end -> jumps to top on reload).
- **Update keeps old position:**
  - `src/components/todos/kanban-board.tsx:157-166` updates fields + `updated_at` in SQLite, leaving `position` and store array index unchanged. Changing `status` in the modal leaves it at its old column's `position` and array index.
- **Store / UI ordering:**
  - `src/lib/todos.ts:25,33,43` queries `ORDER BY position ASC, created_at ASC`.
  - `KanbanBoard` relies on `useTodosStore.todos` array order instead of sorting by `position`.

## Proposed Implementation

### 1. Use `MIN(position) - 1` instead of re-indexing `0..N`
Re-indexing every row in a column on every create/edit would trigger `N` remote HTTP writes in Turso cloud mode and bump `updated_at` on untouched sibling todos (causing LWW conflicts across devices). SQLite/Turso `INTEGER` is signed 64-bit with no `>= 0` constraint.

- Add `getTopPosition(status: TodoStatus): Promise<number>` in `src/lib/todos.ts`:
  ```sql
  SELECT MIN(position) AS min_pos FROM todos WHERE status = $1 AND archived = 0
  ```
  Return `min_pos === null ? 0 : min_pos - 1`.
- Update `ORDER BY` in `getTodos`, `getTodosByStatus`, and `searchTodos` (`src/lib/todos.ts:25,33,43`) to:
  ```sql
  ORDER BY position ASC, updated_at DESC, created_at DESC
  ```
  This provides a deterministic tie-breaker if two devices create/update concurrently at the same `min_pos - 1`.

### 2. Update `createTodo` and `updateTodo` (`src/lib/todos.ts`)
- `createTodo`: when `input.position === undefined`, compute `position = await getTopPosition(status)`. Remove manual `position` calculations from `kanban-board.tsx:173` and `dashboard.tsx:131`.
- `updateTodo(id, input, options?: { moveToTop?: boolean })`:
  - When `options?.moveToTop` is true (default for user edits) and `input.position === undefined`, compute `targetStatus = input.status ?? existing.status` and set `position = await getTopPosition(targetStatus)`.
  - Return `{ updated_at, position }` so the Zustand store stays in exact sync with SQLite.
  - Guard against empty `UpdateTodoInput` (`fields.length === 0` currently produces invalid SQL `SET , updated_at = $1`).

### 3. Keep `useTodosStore.todos` Canonically Sorted (`src/store/todos.ts`)
- Add a shared comparator `compareTodos(a, b)`:
  `(a.position - b.position) || b.updated_at.localeCompare(a.updated_at) || b.created_at.localeCompare(a.created_at)`.
- Sort on `addTodo`, `addTodos`, and `patchTodo` so `KanbanBoard` and `DashboardPage` always render the exact same order as SQLite.

### 4. Handle Edge Cases & Related Todo Bugs
- **Drag-and-drop (`kanban-board.tsx:101-143`):** Must NOT trigger `moveToTop`. Combine cross-column status + position update into a single DB helper (`moveTodoAndReorder`) so it fires one `backgroundSync()` instead of two overlapping syncs.
- **No-op edit in `TodoDialog`:** Skip `updateTodo` (or don't bump to top) if no fields actually changed (`!form.formState.isDirty`).
- **Restore from Archive (`archived-todos-dialog.tsx:35-65`):** Place restored todos at top via `getTopPosition(todo.status)`, and revert `useTodosStore` if `restoreTodos` fails.
- **Active search filter bugs (`kanban-board.tsx:76-82,117,212-236`):**
  - Disable DnD (or compute positions against unfiltered `todos`) when `search` is active so hidden cards' positions aren't corrupted.
  - Make "Archive all" / "Clear all" operate on all completed todos (or clearly scope the confirmation text to filtered items).

## Acceptance Criteria

- [ ] Creating a todo from Kanban Board, Dashboard Quick Add, or Notes places it at the top of its column immediately and after reload/sync.
- [ ] Editing a todo in `TodoDialog` (including changing its status) moves it to the top of its column immediately and after reload/sync.
- [ ] Clicking "Save changes" with no modifications does not unexpectedly reorder the todo.
- [ ] Drag-and-drop reordering places the todo at the exact drop index and persists across reload/sync.
- [ ] Searching on the Kanban board does not corrupt positions or accidentally archive/delete unintended items.
