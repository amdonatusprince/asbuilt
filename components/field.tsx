import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** One label and one input. Used for every form field. */
export function Field({ label, className, ...input }: { label: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...input} />
    </div>
  );
}
