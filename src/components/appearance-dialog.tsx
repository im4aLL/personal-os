import { Monitor, Moon, Sun } from "lucide-react"
import { useTheme, type Theme } from "#components/theme-provider"
import { Button } from "#components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#components/ui/dialog"
import {
  COLOR_THEMES,
  DEFAULT_COLOR_THEME,
  isDarkOnlyColorTheme,
} from "#lib/themes"
import { cn } from "#lib/utils"

interface ModeOption {
  value: Theme
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const MODE_OPTIONS: ModeOption[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
]

interface AppearanceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AppearanceDialog({ open, onOpenChange }: AppearanceDialogProps) {
  const { theme, setTheme, colorTheme, setColorTheme } = useTheme()
  const isDarkOnly = isDarkOnlyColorTheme(colorTheme)

  function handleSelectMode(mode: Theme) {
    if (mode !== "dark" && isDarkOnly) {
      setColorTheme(DEFAULT_COLOR_THEME)
    }
    setTheme(mode)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Appearance</DialogTitle>
          <DialogDescription>
            Customize the mode and color theme of Personal OS.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">Mode</h3>
              <p className="text-xs text-muted-foreground">
                {isDarkOnly
                  ? "Light and System modes switch back to the Default color theme."
                  : "Choose the light or dark appearance for the interface."}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {MODE_OPTIONS.map(({ value, label, icon: Icon }) => {
                const isActive = isDarkOnly ? value === "dark" : theme === value

                return (
                  <Button
                    key={value}
                    type="button"
                    variant="outline"
                    className={cn(
                      "flex h-auto flex-col items-center justify-center gap-2 py-3.5 transition-colors",
                      isActive && "border-primary bg-primary/5 ring-1 ring-primary",
                    )}
                    onClick={() => handleSelectMode(value)}
                    aria-pressed={isActive}
                  >
                    <Icon className={cn("size-5", isActive && "text-primary")} />
                    <span className="text-sm font-medium">{label}</span>
                  </Button>
                )
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">Color theme</h3>
              <p className="text-xs text-muted-foreground">
                Choose a palette. Custom palettes are dark only.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {COLOR_THEMES.map((option) => {
                const isSelected = colorTheme === option.id

                return (
                  <Button
                    key={option.id}
                    type="button"
                    variant="outline"
                    className={cn(
                      "flex h-auto flex-col items-start gap-2.5 p-3 text-left transition-colors",
                      isSelected && "border-primary bg-primary/5 ring-1 ring-primary",
                    )}
                    onClick={() => setColorTheme(option.id)}
                    aria-pressed={isSelected}
                  >
                    <span
                      className="flex h-8 w-full overflow-hidden rounded-md border border-border/60"
                      aria-hidden="true"
                    >
                      <span
                        className="w-1/4 shrink-0"
                        style={{ backgroundColor: option.preview.sidebar }}
                      />
                      <span
                        className="flex flex-1 items-center justify-end px-2"
                        style={{ backgroundColor: option.preview.background }}
                      >
                        <span
                          className="size-3 rounded-full"
                          style={{ backgroundColor: option.preview.accent }}
                        />
                      </span>
                    </span>
                    <span className="text-sm font-medium leading-none">{option.label}</span>
                  </Button>
                )
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
