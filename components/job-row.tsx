import { ListRow } from "@/components/list";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/labels";

export function JobRow({ job, showClient = true }: {
  job: { id: string; reference: string; title: string; client: string; recipe: string; receivedAt: Date; look: boolean }; showClient?: boolean;
}) {
  return (
    <ListRow
      href={`/work/${job.id}`}
      title={job.title}
      detail={<span className="flex flex-wrap gap-x-4"><span>{job.reference}</span><span>{job.recipe}</span>{showClient && <span>{job.client}</span>}</span>}
      end={<>{job.look && <Badge>Check values</Badge>}<span className="whitespace-nowrap text-muted-foreground sm:w-28 sm:text-right">{formatDate(job.receivedAt)}</span></>}
    />
  );
}
