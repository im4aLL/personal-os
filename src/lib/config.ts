import { DEFAULT_COLOR_THEME, isColorThemeId } from "#lib/themes"
import type { ColorThemeId } from "#lib/themes.types"

const URL_KEY         = "personal-os:turso-url"
const TOKEN_KEY       = "personal-os:turso-token"
const MODE_KEY        = "personal-os:mode"
const COLOR_THEME_KEY = "personal-os:color-theme"

export type AppMode = "local" | "cloud"

export interface TursoConfig {
  url:   string
  token: string
}

// ── Mode ─────────────────────────────────────────────────────────
export function getAppMode(): AppMode | null {
  return localStorage.getItem(MODE_KEY) as AppMode | null
}

export function setAppMode(mode: AppMode): void {
  localStorage.setItem(MODE_KEY, mode)
}

// ── Color theme ──────────────────────────────────────────────────
export function loadColorTheme(): ColorThemeId {
  if (typeof window === "undefined") {
    return DEFAULT_COLOR_THEME
  }
  try {
    const stored = window.localStorage.getItem(COLOR_THEME_KEY)
    return isColorThemeId(stored) ? stored : DEFAULT_COLOR_THEME
  } catch {
    return DEFAULT_COLOR_THEME
  }
}

export function saveColorTheme(theme: ColorThemeId): void {
  try {
    window.localStorage.setItem(COLOR_THEME_KEY, theme)
  } catch {
    // Ignore storage errors (e.g. private mode).
  }
}

// ── Turso credentials ─────────────────────────────────────────────
export function getTursoConfig(): TursoConfig | null {
  const url   = localStorage.getItem(URL_KEY)
  const token = localStorage.getItem(TOKEN_KEY)
  return url && token ? { url, token } : null
}

export function saveTursoConfig(config: TursoConfig): void {
  localStorage.setItem(URL_KEY,   config.url)
  localStorage.setItem(TOKEN_KEY, config.token)
}

export function clearTursoConfig(): void {
  localStorage.removeItem(URL_KEY)
  localStorage.removeItem(TOKEN_KEY)
}

// ── Full reset ────────────────────────────────────────────────────
export function clearAll(): void {
  clearTursoConfig()
  localStorage.removeItem(MODE_KEY)
}
