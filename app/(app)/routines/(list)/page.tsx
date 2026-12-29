import type { Metadata } from "next";
import Link from "next/link";
import { pauseAll } from "@/app/request-actions";
import { ActionButton } from "@/components/action-form";
import { Empty, List, ListRow } from "@/components/list";
import { Live } from "@/components/live";
import { Notice } from "@/components/notice";
import { Page, PageHeader } from "@/components/page";
import { RecordBar } from "@/components/record";
import { RouteSteps } from "@/components/route-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getForm } from "@/lib/server/forms";
import { pulse } from "@/lib/server/requests";
import { listRoutines } from "@/lib/server/routines";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Routines" };

export default async function Routines() {
  const user = await requireUser();
  const [version, routines, form] = await Promise.all([pulse(user), listRoutines(user), getForm(user)]);
  const automatic = routines.some((routine) => routine.status === "automatic");
  return (
    <Page>
      <Live version={version} />
      <PageHeader title="Routines">{automatic && !form?.paused && <ActionButton action={pauseAll} fields={{ paused: "yes" }} variant="outline">Pause Asbuilt</ActionButton>}</PageHeader>
      {form?.paused && (
        <Notice action={user.role === "lead" && <ActionButton action={pauseAll} fields={{ paused: "no" }} variant="outline">Start again</ActionButton>}>Asbuilt is paused. People send every answer.</Notice>
      )}
      {routines.length ? (
        <List label="Routines">
          {routines.map((routine) => (
            <ListRow key={routine.id} href={`/routines/${routine.id}`} title={routine.name} detail={<RouteSteps teams={routine.route} />}
              end={routine.status === "proposed" ? <Badge>Check this</Badge> : routine.status === "automatic" ? "Answers alone" : <RecordBar row={routine.row} needed={routine.needed} />} />
          ))}
        </List>
      ) : (
        <Empty>
          <p className="max-w-prose text-lg text-pretty">Answer a request as you always do, and pass it between your teams. Asbuilt watches who does what, and writes the routine here for you to check.</p>
          <Button asChild variant="outline"><Link href="/requests">Open requests</Link></Button>
        </Empty>
      )}
    </Page>
  );
}
