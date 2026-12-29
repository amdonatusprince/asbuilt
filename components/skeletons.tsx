import { Page } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";

const lines = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Same shape as a list page, so nothing moves when the content arrives. */
export function ListSkeleton({ rows = 8, filters = true }: { rows?: number; filters?: boolean }) {
  return (
    <Page>
      <div role="status" aria-label="Loading" className="flex flex-col gap-6">
        <div className="flex h-11 items-center"><Skeleton className="h-6 w-40" /></div>
        {filters && <Skeleton className="h-11 w-full" />}
        <div className="flex flex-col gap-0.5">
          {lines(rows).map((row) => (
            <div key={row} className="flex min-h-16 items-center justify-between gap-4 bg-background px-4 py-3">
              <div className="flex flex-col gap-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-4 w-32" /></div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}

export function DetailSkeleton() {
  return (
    <Page>
      <div role="status" aria-label="Loading" className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <div className="flex h-11 items-center"><Skeleton className="h-4 w-24" /></div>
          <div className="flex h-11 items-center"><Skeleton className="h-6 w-64 max-w-full" /></div>
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_22rem] lg:gap-12">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    </Page>
  );
}
