import { CircleAlertIcon, InfoIcon } from "lucide-react";

/** Use `info` unless something stops work. Red is only for what a person must fix. */
export function Notice({ children, action, info = false }: { children: React.ReactNode; action?: React.ReactNode; info?: boolean }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 bg-background px-4 py-3">
      <span className="flex items-center gap-2">
        {info ? <InfoIcon className="size-4 shrink-0" aria-hidden /> : <CircleAlertIcon className="size-4 shrink-0 text-mark" aria-hidden />}
        <span>{children}</span>
      </span>
      {action}
    </div>
  );
}
