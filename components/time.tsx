"use client";

import { useSyncExternalStore } from "react";

const options = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } as const;
const never = () => () => {};

/** Shown in the reader's own time zone. The server doesn't know it, so it starts in UTC. */
export function Time({ at }: { at: Date }) {
  const text = useSyncExternalStore(never, () => at.toLocaleString("en-GB", options), () => at.toLocaleString("en-GB", { ...options, timeZone: "UTC" }));
  return <time dateTime={at.toISOString()} className="whitespace-nowrap text-muted-foreground tabular-nums">{text}</time>;
}
