import { getAppMode } from "#lib/config"
import { getSetting, setSetting } from "#lib/profile"
import { syncTodos } from "#lib/sync"

const FOOTER_TEMPLATE_KEY = "pdf_footer_template"

export const DEFAULT_PDF_FOOTER_TEMPLATE = "Exported from Personal OS  ·  {date}  ·  {author}"

/** Triggers a silent cloud sync after updating export settings. */
function backgroundSync(): void {
  if (getAppMode() !== "cloud") {
    return
  }
  syncTodos({ silent: true }).catch(err => console.warn("Export settings sync failed:", err))
}

// Empty string means "no footer" - distinct from unset, which falls back to the default.
/** Returns the saved PDF footer template, or the default template when unset. */
export async function getPdfFooterTemplate(): Promise<string> {
  const stored = await getSetting(FOOTER_TEMPLATE_KEY)
  return stored ?? DEFAULT_PDF_FOOTER_TEMPLATE
}

/** Persists the PDF footer template and syncs it in cloud mode. */
export async function setPdfFooterTemplate(
  template: string,
  options: { sync?: boolean } = {}
): Promise<void> {
  await setSetting(FOOTER_TEMPLATE_KEY, template)
  if (options.sync !== false) {
    backgroundSync()
  }
}
