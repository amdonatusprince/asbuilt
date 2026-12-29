import { ChevronLeftIcon } from "lucide-react";
import Link from "next/link";

export function Page({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 md:px-8 md:pt-10 md:pb-16">{children}</main>;
}

export function PageHeader({ title, back, children }: { title: string; back?: { href: string; label: string }; children?: React.ReactNode }) {
  return (
    <header className="flex flex-col gap-1">
      {back && (
        <Link href={back.href} className="-ml-1 inline-flex h-11 items-center gap-1 self-start text-muted-foreground hover:text-foreground">
          <ChevronLeftIcon className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="min-w-0 font-serif text-title text-balance break-words">{title}</h1>
        {children}
      </div>
    </header>
  );
}

/** White paper for the one thing on a page that matters most. */
export function Sheet({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-4 bg-background p-5">{children}</div>;
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}
