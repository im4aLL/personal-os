import { cn } from "#lib/utils"

interface AppLogoProps {
  className?: string
}

export function AppLogo({ className }: AppLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      role="img"
      aria-label="Personal OS"
      className={cn("size-5", className)}
    >
      <rect
        x="58"
        y="30"
        width="12"
        height="68"
        rx="6"
        fill="currentColor"
        opacity="0.32"
        transform="rotate(-45 64 64)"
      />
      <rect x="20" y="20" width="40" height="40" rx="10" fill="currentColor" />
      <rect x="68" y="68" width="40" height="40" rx="10" fill="var(--accent-ink)" />
    </svg>
  )
}
