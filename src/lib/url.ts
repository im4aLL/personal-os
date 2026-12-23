import { openUrl } from "@tauri-apps/plugin-opener"

/** Returns true when the given string is a valid HTTP or HTTPS URL. */
export function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

/** Extracts a display hostname from a URL without throwing on malformed input. */
export function safeHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

/** Opens a URL externally only if it uses an HTTP or HTTPS scheme. */
export async function openSafeUrl(url: string): Promise<void> {
  if (!isHttpUrl(url)) {
    return
  }

  await openUrl(url)
}
