# Ticket 006: Multi-Theme Support (Matching `personal-agent`)

- **Type:** Feature
- **Priority:** High
- **Status:** Planned
- **Area:** Theming, `ThemeProvider`, `App.css`, `index.html`, `ThemeToggle` / Appearance UI
- **Reference:** `/home/hadi/repos/personal-agent` (`src/lib/themes.ts`, `src/styles/themes.css`, `src/components/theme-provider.tsx`, `src/components/settings/appearance-tab.tsx`, `index.html`)

## Goal

Bring the exact same 10-theme system from `personal-agent` into `personal-os` so both apps share a consistent visual identity:

| ID | Label | Mode | Preview (BG / Sidebar / Accent) |
|---|---|---|---|
| `default` | Default | Light / Dark / System | `#ffffff` / `#171717` / `#737373` |
| `merino-dark` | Merino Dark | Dark only | `#0c0e11` / `#111419` / `#3485fa` |
| `cobalt-foundry` | Cobalt Foundry | Dark only | `#10151c` / `#151c26` / `#4fa8ff` |
| `misty-forest` | Misty Forest | Dark only | `#131a16` / `#18211c` / `#9dc2a0` |
| `charcoal-atelier` | Charcoal Atelier | Dark only | `#161616` / `#1d1c1b` / `#e66543` |
| `velvet-dusk` | Velvet Dusk | Dark only | `#171122` / `#1d162b` / `#c9a1f0` |
| `petrol-lagoon` | Petrol Lagoon | Dark only | `#0c1618` / `#111e21` / `#35d0c0` |
| `ember-hollow` | Ember Hollow | Dark only | `#171210` / `#1f1815` / `#f0955c` |
| `nocturne-rose` | Nocturne Rose | Dark only | `#191216` / `#21171d` / `#f27fa5` |
| `static-noir` | Static Noir | Dark only | `#0a0a0a` / `#121212` / `#ff3b30` |

## Implementation Plan

### 1. Theme Definitions & CSS Tokens
- Add `src/lib/themes.types.ts` (`ColorThemeId`, `ColorThemePreview`, `ColorThemeOption`) and `src/lib/themes.ts` (`DEFAULT_COLOR_THEME`, `COLOR_THEMES`, `isColorThemeId`, `isDarkOnlyColorTheme`).
- Add `src/themes.css` (imported at the top of `src/App.css`, per `AGENTS.md` CSS convention) containing all 9 `.dark[data-theme="<id>"]` token blocks from `personal-agent/src/styles/themes.css` (defining `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--destructive-foreground`, `--border`, `--input`, `--ring`, `--sidebar*`).
- In `src/App.css`:
  - Define `--destructive-foreground` in `:root` and `.dark` (currently missing).
  - Add `color-scheme: light;` on `:root` and `color-scheme: dark;` on `.dark` so native controls (`<input type="number">`, `<input type="color">`, scrollbars) match automatically, and remove the `.dark input[type="number"]` `filter: invert(1)` hack.

### 2. Upgrade `ThemeProvider` & Storage (`src/components/theme-provider.tsx`, `src/lib/config.ts`)
- Add `loadColorTheme()` / `saveColorTheme()` in `src/lib/config.ts` using key `personal-os:color-theme` (and validate with `isColorThemeId`).
- Upgrade `ThemeProvider` to match `personal-agent`:
  - State: `theme` (`"light" | "dark" | "system"`), `colorTheme` (`ColorThemeId`), `systemMode`, and computed `effectiveMode: "light" | "dark"`.
  - Listen to `window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", ...)` so live OS theme changes take effect immediately.
  - Apply `.dark` + `data-theme="<id>"` in `useLayoutEffect` for dark-only themes, and remove `data-theme` for `default`.
- Optional enhancement: also persist `theme` / `color_theme` to `app_settings` if desired so theme syncs across devices in cloud mode.

### 3. Pre-Paint Script & Metadata (`index.html`)
- Add the pre-paint inline `<script>` in `index.html` reading `personal-os:color-theme` and `personal-os-theme` from `localStorage` before React mounts to eliminate startup white flash (FOUC).
- Fix `<title>Tauri + React + Typescript</title>` -> `<title>Personal OS</title>` and update favicon.

### 4. Theme Picker UI (`ThemeToggle` & Appearance Dialog)
- Upgrade `src/components/theme-toggle.tsx` from a 2-state light/dark toggle to a dropdown (or popover) supporting Light / Dark / System mode (resetting dark-only themes to `default` when switching to Light/System, just like `personal-agent`).
- Add an **Appearance** dialog (or section inside a Settings/Profile dialog accessible from `NavUser` and/or `ThemeToggle`) featuring the exact swatch-card grid from `personal-agent/src/components/settings/appearance-tab.tsx` (Mode cards + 10 Color Theme swatch cards with sidebar/background/accent previews).

### 5. `personal-os`-Specific Theme Adaptations
- **Sonner Toasts (`src/components/ui/sonner.tsx`):** Replace `next-themes` `useTheme()` with `#components/theme-provider`'s `effectiveMode`.
- **App Logo (`src/components/app-sidebar.tsx:36-37`, `src/assets/logo-*.svg`):** Replace hardcoded-hex light/dark SVGs with an inline `<AppLogo>` SVG component using `currentColor` + `var(--primary)` / `var(--accent-ink)` so the brand mark adapts to every palette.
- **Syntax Highlighting (`src/hljs-theme.css`) & Markdown Preview (`src/components/notes/note-editor.tsx:433`):** Refactor `.hljs` rules to CSS variables with light/dark defaults and bind `.prose` colors to semantic theme tokens (`--foreground`, `--muted`, `--border`, `--primary`) instead of hardcoded `prose-neutral`.

## Acceptance Criteria

- [ ] All 10 themes from `personal-agent` are selectable with live swatch previews and instant application.
- [ ] Switching to Light or System resets dark-only palettes to `default`; switching to any dark-only palette forces `.dark` + `data-theme`.
- [ ] No theme flash on app startup (pre-paint script in `index.html`).
- [ ] Live OS dark/light mode changes update `"system"` mode immediately.
- [ ] Toasts, sidebar logo, markdown preview, code blocks, and native inputs all match the active theme.
