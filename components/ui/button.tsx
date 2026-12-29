import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { LoaderCircleIcon } from "lucide-react"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-transparent font-bold whitespace-nowrap transition-colors select-none active:opacity-75 disabled:pointer-events-none disabled:opacity-50 aria-busy:relative aria-busy:opacity-100 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        outline: "border-input bg-background hover:bg-muted",
        ghost: "hover:bg-muted",
      },
      size: {
        default: "px-4",
        icon: "w-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  children,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const styles = cn(buttonVariants({ variant, size, className }))
  if (asChild) return <Slot.Root data-slot="button" className={styles} {...props}>{children}</Slot.Root>
  const busy = props["aria-busy"] === true
  return (
    <button data-slot="button" className={styles} {...props}>
      {/* The label keeps its space, so the button never changes width. */}
      <span className={cn("inline-flex min-w-0 items-center gap-2", busy && "opacity-0")}>{children}</span>
      {busy && <span className="absolute inset-0 flex items-center justify-center"><LoaderCircleIcon className="animate-spin" aria-hidden /></span>}
    </button>
  )
}

export { Button, buttonVariants }
