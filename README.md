<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="88" alt="Personal OS logo" />

# Personal OS

**Your personal operating system for tasks, notes, links, work logs, and project timelines - all in one local-first desktop app.**

Built with Tauri v2 · React 19 · TypeScript · Tailwind CSS v4

</div>

---

## Overview

Personal OS centralizes everyday work and personal productivity into a single desktop app, eliminating the constant context-switching between separate tools.
Everything lives locally in SQLite by default, with **optional cloud sync** via Turso so your data follows you across machines.
Available for Linux, Windows, and macOS (Apple Silicon).

## Features

- **First-run setup** - choose local-only or cloud-sync mode and create your profile.
- **Dashboard** - an at-a-glance overview of in-progress tasks, recent work, notes, links, and active project timelines.
- **Todo** - a drag-and-drop Kanban board (Todo / In Progress / Completed) with priorities, due dates, and search.
- **Save Links** - bookmark any URL with auto-fetched title and favicon, organize with tags, filter and search.
- **Project Planner** - a simplified Gantt chart per project with custom colour-coded phases, resources, week ranges, statuses, and Jira ticket links.
- **Work Log** - log completed work grouped by week, with start/end dates, tags, and date-range filtering.
- **Notes** - a Markdown editor with live preview, tags, and auto-save.
- **Light & dark themes** - with system-preference support.
- **Optional cloud sync** - local-first SQLite, with last-write-wins sync to Turso when enabled.

---

## Screenshots

### Dashboard
![Dashboard](screenshots/dashboard.png)

### Todo - Kanban board
![Todo](screenshots/todo.png)

### Project Planner - Gantt chart
![Project Planner](screenshots/project-planner.png)

### Work Log
![Work Log](screenshots/work-log.png)

### Notes - Markdown with live preview
![Notes](screenshots/notes.png)

### Save Links
![Save Links](screenshots/links.png)

### Light mode
![Project Planner light mode](screenshots/project-planner-light.png)

---

## Tech Stack

| Layer      | Tech                                                        |
| ---------- | ---------------------------------------------------------- |
| Desktop    | Tauri v2 (Rust, edition 2021)                              |
| Frontend   | React 19, TypeScript ~5.8, Vite 7                          |
| Styling    | Tailwind CSS v4, tw-animate-css                            |
| Components | shadcn (`new-york`), Radix, lucide-react                  |
| State      | Zustand                                                    |
| Local DB   | SQLite (`tauri-plugin-sql`)                               |
| Cloud sync | Turso (libSQL HTTP API)                                    |

---

## Download & Install

Prebuilt installers for Linux, Windows, and macOS are published on the
[GitHub Releases page](https://github.com/im4aLL/personal-os/releases).
Grab the asset that matches your platform (replace `<version>` with the release
version, e.g. `1.5.0`):

| Platform                 | Asset                                                            | Install                                                                        |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Debian / Ubuntu / Mint   | `Personal.OS_<version>_amd64.deb`                                | `sudo apt install ./Personal.OS_<version>_amd64.deb`                           |
| Fedora / RHEL / OpenSUSE | `Personal.OS-<version>-1.x86_64.rpm`                             | `sudo dnf install ./Personal.OS-<version>-1.x86_64.rpm`                        |
| Arch (local package)     | `personal-os-<version>-1-x86_64.pkg.tar.zst`                     | `sudo pacman -U ./personal-os-<version>-1-x86_64.pkg.tar.zst`                  |
| Any Linux (portable)     | `Personal.OS_<version>_amd64.AppImage`                           | `chmod +x` it, then run it                                                     |
| Windows                  | `Personal.OS_<version>_x64-setup.exe` (also `<version>_x64_en-US.msi`) | run the installer                                                         |
| macOS (Apple Silicon)    | `Personal.OS_<version>_aarch64.dmg`                              | open it and drag **Personal OS** into Applications                              |
| Snap (strict)            | build locally from the repo root                                 | `snapcraft pack`, then `sudo snap install --dangerous ./personalos_<version>_amd64.snap` |

The `.deb` / `.rpm` / `.pkg.tar.zst` assets pull in their runtime dependencies
(WebKitGTK, GTK, etc.) automatically.
The AppImage, Windows installers, and macOS dmg are self-contained and need
nothing else.
After installing on Linux, open **Personal OS** from your app menu or run
`personal-os`.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS)
- [Rust](https://www.rust-lang.org/tools/install) toolchain
- Platform dependencies for Tauri - see the [Tauri prerequisites guide](https://tauri.app/start/prerequisites/)

### Install

```bash
npm install
```

### Develop

```bash
npm run tauri dev      # full desktop app in dev mode
```

Other useful commands:

```bash
npm run dev            # Vite dev server only (port 1420)
npm run build          # typecheck + build frontend
npm run tauri build    # build production desktop bundle
```

---

## Cloud Sync (optional)

Personal OS runs fully **local-first** - no account or network needed. To sync across
machines, connect a [Turso](https://turso.tech/) database from within the app (cloud
icon in the header). Data syncs bidirectionally with last-write-wins conflict
resolution. Switch back to local mode any time.

---

## License

Released under the [MIT License](LICENSE).
