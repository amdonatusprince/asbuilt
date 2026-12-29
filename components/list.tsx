import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

export function List({ children, label }: { children: React.ReactNode; label: string }) {
  return <ul aria-label={label} className="flex flex-col gap-0.5">{children}</ul>;
}

/** A white sheet on the ground. Rows are told apart by the gap, not a line. */
export function Row({ children, className }: { children: React.ReactNode; className?: string }) {
  return <li className={cn("flex min-h-16 gap-3 bg-background px-4 py-3", className)}>{children}</li>;
}

/** The full row is the link. The chevron shows it before hover. */
export function ListRow({ href, title, detail, end, logo }: { href: string; logo?: React.ReactNode; title: React.ReactNode; detail?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <li className="bg-background">
      <Link href={href} className="flex min-h-16 items-center gap-4 px-4 py-3 transition-colors hover:bg-muted focus-visible:outline-offset-[-2px]">
        {logo}
        <span className="flex min-w-0 flex-1 flex-col gap-x-6 gap-y-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex min-w-0 flex-col">
            <span className="font-bold break-words">{title}</span>
            {detail && <span className="break-words text-muted-foreground">{detail}</span>}
          </span>
          {end && <span className="flex shrink-0 items-center gap-4 tabular-nums">{end}</span>}
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-40 flex-col items-start justify-center gap-4 bg-background p-6">{children}</div>;
}
