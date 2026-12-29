import { comparable, same } from "./work";
import type { Field } from "./types";

/** One signed-off job: what the person approved, and what each version of the field gives. */
export type PastJob = { id: string; reference: string; approved: string; current: string | undefined; proposed: string | undefined };
export type ProofResult = { jobId: string; reference: string; current: boolean; proposed: boolean };
export type Proof = {
  results: ProofResult[];
  currentMatches: number;
  proposedMatches: number;
  /** Jobs the live version got right and the proposed one gets wrong. */
  broken: number;
  passes: boolean;
};

/** Below this, a result is shown as a small sample. */
export const SMALL_SAMPLE = 10;

/** Replays one changed field on past work. A change that breaks anything that was right does not pass. */
export function prove(field: Field, jobs: PastJob[]): Proof {
  const results = jobs.filter((job) => comparable(field, job.approved)).map((job) => ({
    jobId: job.id, reference: job.reference,
    current: same(field.kind, job.current, job.approved), proposed: same(field.kind, job.proposed, job.approved),
  }));
  const currentMatches = results.filter((row) => row.current).length;
  const proposedMatches = results.filter((row) => row.proposed).length;
  const broken = results.filter((row) => row.current && !row.proposed).length;
  return { results, currentMatches, proposedMatches, broken, passes: broken === 0 };
}
