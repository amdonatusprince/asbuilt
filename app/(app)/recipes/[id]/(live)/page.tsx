import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { List, ListRow } from "@/components/list";
import { Page, PageHeader, Section } from "@/components/page";
import { Pager } from "@/components/pager";
import { RecipeView } from "@/components/recipe-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/labels";
import { pageParam } from "@/lib/params";
import { getRecipe, PAGE_SIZE } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Recipe" };
const STATUS = { live: "Live", retired: "Used before", rejected: "Not used", ready: null };

export default async function RecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  const page = pageParam(query);
  const recipe = await getRecipe(user, id, page);
  if (!recipe) notFound();
  return (
    <Page>
      <PageHeader title={recipe.name} back={{ href: "/recipes", label: "Recipes" }}>
        <div className="flex flex-wrap gap-2">
          {user.role === "lead" && <Button asChild variant="outline"><Link href={`/recipes/${id}/edit`}>Edit recipe</Link></Button>}
          <Button asChild><Link href={`/work/new?recipe=${id}`}>New work</Link></Button>
        </div>
      </PageHeader>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_22rem] lg:gap-12">
        <RecipeView recipe={recipe.recipe} />
        <Section title="Versions">
          <List label="Versions">
            {recipe.versions.map((version) => (
              <ListRow key={version.id} href={`/recipes/${id}/versions/${version.id}`} title={`Version ${version.number}`} detail={formatDate(version.createdAt)}
                end={version.status === "ready" ? <Badge>Needs approval</Badge> : STATUS[version.status]} />
            ))}
          </List>
          <Pager path={`/recipes/${id}`} page={page} total={recipe.total} pageSize={PAGE_SIZE} />
        </Section>
      </div>
    </Page>
  );
}
