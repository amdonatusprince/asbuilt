import * as React from "react"
import { cn } from "cn"

/** For exceptions only. If most rows would have one, use none. */
function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn("inline-flex shrink-0 items-center font-bold whitespace-nowrap text-mark", className)}
      {...props}
    />
  )
}

export { Badge }
