import { Pin } from "lucide-react"
import { cn } from "#lib/utils"

interface NoteListItemProps {
  title: string
  date: string
  selected?: boolean
  pinned?: boolean
  masked?: boolean
  onClick?: () => void
  onTogglePin?: () => void
}

export function NoteListItem({ title, date, selected, pinned, masked, onClick, onTogglePin }: NoteListItemProps) {
  return (
    <div
      className={cn(
        "group relative flex items-stretch rounded-lg transition-colors",
        "hover:bg-accent",
        selected && "bg-accent"
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className="w-full min-w-0 text-left px-3 py-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <p
          className={cn(
            "text-sm font-medium leading-snug truncate pr-6",
            selected ? "text-accent-foreground" : "text-foreground",
            masked && "blur-[2px] select-none"
          )}
        >
          {title}
        </p>
        <p className={cn("text-xs text-muted-foreground mt-0.5", masked && "blur-[2px] select-none")}>{date}</p>
      </button>
      {onTogglePin && (
        <button
          type="button"
          aria-label={pinned ? "Unpin note" : "Pin note"}
          onClick={onTogglePin}
          className={cn(
            "absolute right-2 top-2.5 p-1 rounded-md hover:bg-background/60 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            pinned
              ? "text-foreground opacity-100"
              : "text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
          )}
        >
          <Pin className={cn("size-3", pinned && "fill-current")} />
        </button>
      )}
    </div>
  )
}
