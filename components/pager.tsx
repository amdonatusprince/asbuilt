import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { hrefWith } from "@/lib/params";

function Step({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  return href ? (
    <Button asChild variant="outline" size="icon">
      <Link href={href} aria-label={label}>{children}</Link>
    </Button>
  ) : (
    <Button variant="outline" size="icon" disabled aria-label={label}>{children}</Button>
  );
}

/** Used under every list. Hidden when there is only one page. */
export function Pager({ path, params = {}, page, total, pageSize }: {
  path: string; params?: Record<string, string | undefined>; page: number; total: number; pageSize: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1 && page === 1) return null;
  const to = (next: number) => hrefWith(path, { ...params, page: next > 1 ? next : undefined });
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-3">
      <span className="tabular-nums">Page {Math.min(page, pages)} of {pages}</span>
      <Step href={page > 1 ? to(Math.min(page - 1, pages)) : null} label="Previous page"><ChevronLeftIcon /></Step>
      <Step href={page < pages ? to(page + 1) : null} label="Next page"><ChevronRightIcon /></Step>
    </nav>
  );
}
