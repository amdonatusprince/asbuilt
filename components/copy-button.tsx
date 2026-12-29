"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyButton({ text }: { text: string }) {
  return (
    <Button variant="outline" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied."), () => toast.error("The browser blocked copying. Select the text instead."))}>
      Copy
    </Button>
  );
}
