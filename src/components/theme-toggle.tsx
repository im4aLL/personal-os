import { useState } from "react"
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react"
import { AppearanceDialog } from "#components/appearance-dialog"
import { useTheme, type Theme } from "#components/theme-provider"
import { Button } from "#components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#components/ui/dropdown-menu"
import { DEFAULT_COLOR_THEME, isDarkOnlyColorTheme } from "#lib/themes"

const MODE_ITEMS: { value: Theme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
]

export function ThemeToggle() {
  const { theme, colorTheme, setColorTheme, setTheme } = useTheme()
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const isDarkOnly = isDarkOnlyColorTheme(colorTheme)

  function handleSelectMode(mode: Theme) {
    if (mode !== "dark" && isDarkOnly) {
      setColorTheme(DEFAULT_COLOR_THEME)
    }
    setTheme(mode)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="relative" aria-label="Toggle theme">
            <Sun className="size-4 scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
            <Moon className="absolute size-4 scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
            <span className="sr-only">Toggle theme</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          {MODE_ITEMS.map(({ value, label, icon: Icon }) => {
            const isActive = isDarkOnly ? value === "dark" : theme === value
            return (
              <DropdownMenuItem key={value} onSelect={() => handleSelectMode(value)}>
                <Icon className="size-4" />
                <span>{label}</span>
                {isActive && <Check className="ml-auto size-4" />}
              </DropdownMenuItem>
            )
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setAppearanceOpen(true)}>
            <Palette className="size-4" />
            <span>Appearance…</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AppearanceDialog open={appearanceOpen} onOpenChange={setAppearanceOpen} />
    </>
  )
}
