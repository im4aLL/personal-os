import React from "react"
import { AlertTriangle, Check, Copy, RotateCw } from "lucide-react"
import { Button } from "#components/ui/button"

interface State {
  error: Error | null
  copied: boolean
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null, copied: false }
  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  private handleCopy = async () => {
    const { error } = this.state
    if (!error) return
    const text = [error.message, error.stack].filter(Boolean).join("\n\n")
    try {
      await navigator.clipboard.writeText(text)
      this.setState({ copied: true })
      setTimeout(() => this.setState({ copied: false }), 2000)
    } catch {
      // Clipboard API may be unavailable
    }
  }

  private handleReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-full items-center justify-center bg-background p-6 text-foreground">
          <div className="w-full max-w-xl rounded-xl border border-destructive/40 bg-card p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                <AlertTriangle className="size-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-base font-semibold">Something went wrong</h2>
                <p className="text-sm text-muted-foreground">
                  An unexpected runtime error occurred. You can reload the app or copy the error details below.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-md border border-destructive/20 bg-destructive/5 p-3">
              <p className="font-mono text-xs font-medium text-destructive break-words">
                {this.state.error.message}
              </p>
              {this.state.error.stack && (
                <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
                  {this.state.error.stack}
                </pre>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={this.handleCopy}>
                {this.state.copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {this.state.copied ? "Copied" : "Copy error"}
              </Button>
              <Button size="sm" onClick={this.handleReload}>
                <RotateCw className="size-3.5" />
                Reload app
              </Button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
