import { ChevronRightIcon } from "lucide-react";

/** The teams a request passes through, in order. */
export function RouteSteps({ teams, current }: { teams: string[]; current?: string | null }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {teams.map((team, index) => (
        <li key={index} className="flex items-center gap-2" aria-current={team === current ? "step" : undefined}>
          {index > 0 && <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
          <span className={current && team !== current ? "text-muted-foreground" : "font-bold"}>{team}</span>
        </li>
      ))}
    </ol>
  );
}
