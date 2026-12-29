/** How many requests in a row matched, out of how many are needed. */
export function RecordBar({ row, needed }: { row: number; needed: number }) {
  const done = Math.min(row, needed);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: needed }, (_, index) => <span key={index} className={index < done ? "h-5 w-3 bg-foreground" : "h-5 w-3 border border-input"} />)}
      </span>
      <span className="tabular-nums">{done} of {needed} in a row</span>
    </div>
  );
}
