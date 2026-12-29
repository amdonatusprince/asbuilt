"use client"

import { CircleAlertIcon, CircleCheckIcon } from "lucide-react"
import { Toaster as Sonner } from "sonner"

/** Every notification appears here, at the top right. */
function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="top-right"
      closeButton
      offset={{ top: 80, right: 24 }}
      mobileOffset={{ top: 72, left: 16, right: 16 }}
      duration={6000}
      icons={{ success: <CircleCheckIcon className="size-4" />, error: <CircleAlertIcon className="size-4 text-mark" /> }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          fontFamily: "inherit",
        } as React.CSSProperties
      }
    />
  )
}

export { Toaster }
