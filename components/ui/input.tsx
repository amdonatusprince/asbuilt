import * as React from "react"
import { cn } from "cn"

const fieldStyles =
  "w-full min-w-0 rounded-md border border-input bg-background px-3 text-base placeholder:text-muted-foreground disabled:opacity-50 aria-invalid:border-mark"

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input data-slot="input" className={cn(fieldStyles, "h-11", className)} {...props} />
}

export { Input, fieldStyles }
