<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="88" alt="Personal OS logo" />

# Personal OS

**Your personal operating system for tasks, notes, links, work logs, and project timelines - all in one local-first desktop app.**

[Website](https://personal-os.habibhadi.com/) · [Download latest release](https://github.com/im4aLL/personal-os/releases/latest)

Built with Tauri v2 · React 19 · TypeScript · Tailwind CSS v4

</div>

---

## Overview

Personal OS brings everyday work and personal productivity into one desktop app, so you stop switching between separate tools.

Data lives locally in SQLite by default, with optional cloud sync via Turso. Available for Linux, Windows, and macOS (Apple Silicon).

## Features

- **Dashboard** - overview of tasks, work logs, notes, links, and active projects.
- **Todo** - Kanban board with priorities, due dates, and search.
- **Save Links** - bookmarks with auto-fetched title and favicon, tags, and search.
- **Project Planner** - simplified Gantt chart per project with phases, resources, and Jira links.
- **Work Log** - completed work grouped by week, with tags and date-range filters.
- **Notes** - Markdown editor with live preview and auto-save.
- **Themes** - light and dark, with system-preference support.
- **Optional cloud sync** - local-first SQLite with Turso sync when enabled.

---

## Development

Prerequisites: [Node.js](https://nodejs.org/) (LTS), [Rust](https://www.rust-lang.org/tools/install), and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev      # run the desktop app in dev mode
```

Other commands:

```bash
npm run dev            # Vite dev server only (port 1420)
npm run build          # typecheck + build frontend
npm run tauri build    # build production desktop bundle
```

---

## License

Released under the [MIT License](LICENSE).
