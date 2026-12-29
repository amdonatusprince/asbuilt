import * as React from "react"
import { cn } from "cn"
import { ChevronDownIcon } from "lucide-react"
import { fieldStyles } from "@/components/ui/input"

/** The browser's own menu, with our chevron so the padding matches every other field. */
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span className={cn("relative block w-full shrink-0", className)}>
      <select data-slot="select" className={cn(fieldStyles, "h-11 appearance-none truncate pr-9")} {...props} />
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
    </span>
  )
}

export { Select }
