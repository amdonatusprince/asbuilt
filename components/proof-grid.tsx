import type { ProofResult } from "@/lib/engine/prove";

function Row({ label, matches }: { label: string; matches: boolean[] }) {
  const matched = matches.filter(Boolean).length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4 font-bold">
        <span>{label}</span>
        <span className="tabular-nums">{matched} of {matches.length}</span>
      </div>
      <div className="flex flex-wrap gap-1" aria-hidden>
        {matches.map((match, index) => (
          <span key={index} className={match ? "size-5 bg-foreground" : "size-5 border border-input"} />
        ))}
      </div>
    </div>
  );
}

/** One square per past quote, in the same order in both rows. Filled means the version gave the approved result. */
export function ProofGrid({ results, current, proposed }: { results: ProofResult[]; current: string; proposed: string }) {
  return (
    <div className="flex flex-col gap-6">
      <Row label={current} matches={results.map((row) => row.current)} />
      <Row label={proposed} matches={results.map((row) => row.proposed)} />
    </div>
  );
}
