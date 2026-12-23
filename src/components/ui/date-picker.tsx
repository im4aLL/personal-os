import { useState } from "react"
import { CalendarIcon, X } from "lucide-react"
import { format, parseISO } from "date-fns"

import { Button } from "#components/ui/button"
import { Calendar } from "#components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "#components/ui/popover"
import { cn } from "#lib/utils"

interface DatePickerProps {
  value?:       string           // YYYY-MM-DD
  onChange?:    (val: string | undefined) => void
  placeholder?: string
  className?:   string
  clearable?:   boolean
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  clearable = true,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const selected = value ? parseISO(value) : undefined
  const showClear = clearable && Boolean(value) && Boolean(onChange)

  return (
    <div className={cn("relative inline-flex items-center", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn(
              "w-[160px] justify-start text-left font-normal",
              !value && "text-muted-foreground",
              showClear && "pr-7",
              className
            )}
          >
            <CalendarIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              {value ? format(parseISO(value), "MMM d, yyyy") : placeholder}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            onSelect={(d) => {
              onChange?.(d ? format(d, "yyyy-MM-dd") : undefined)
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
      {showClear && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange?.(undefined)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}
