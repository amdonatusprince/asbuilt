import type { Metadata } from "next";
import Link from "next/link";
import { Empty, List, ListRow } from "@/components/list";
import { Page, PageHeader, Section } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/labels";
import { listRecipes } from "@/lib/server/queries";
import { listRecordings } from "@/lib/server/recordings";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Recipes" };

export default async function Recipes() {
  const user = await requireUser();
  const [recipes, recordings] = await Promise.all([listRecipes(user), listRecordings(user)]);
  const lead = user.role === "lead";
  const actions = lead && (
    <div className="flex flex-wrap gap-2">
      <Button asChild><Link href="/recipes/record">Record a job</Link></Button>
      <Button asChild variant="outline"><Link href="/recipes/new">Write a recipe</Link></Button>
    </div>
  );
  return (
    <Page>
      <PageHeader title="Recipes">{recipes.length > 0 && actions}</PageHeader>
      {recipes.length ? (
        <List label="Recipes">
          {recipes.map((recipe) => (
            <ListRow key={recipe.id} href={`/recipes/${recipe.id}`} title={recipe.name} detail={`Version ${recipe.live}`} end={recipe.waiting > 0 && <Badge>Needs approval</Badge>} />
          ))}
        </List>
      ) : (
        <Empty>
          <p className="max-w-prose text-lg text-pretty">{lead ? "Do a job once while Asbuilt records your screen. It writes the recipe, so the next job starts nearly finished." : "A lead engineer hasn't added a recipe yet."}</p>
          {actions}
        </Empty>
      )}
      {recordings.length > 0 && (
        <Section title="Your unfinished recordings">
          <List label="Recordings">
            {recordings.map((row) => <ListRow key={row.id} href={`/recipes/record/${row.id}`} title={row.name} detail={formatDate(row.createdAt)} end={row.learned && "Ready to check"} />)}
          </List>
        </Section>
      )}
    </Page>
  );
}
