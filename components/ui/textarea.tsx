import * as React from "react"
import { cn } from "cn"
import { fieldStyles } from "./input"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(fieldStyles, "min-h-24 py-2", className)} {...props} />
}

export { Textarea }
