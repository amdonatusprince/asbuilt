import type { Metadata } from "next";
import Link from "next/link";
import { JobForm } from "@/components/job-form";
import { Empty, List, ListRow } from "@/components/list";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { textParam } from "@/lib/params";
import { listAccounts, listApps } from "@/lib/server/composio";
import { clientNames, getRecipe, listRecipes } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "New work" };

/** Without connected apps, people can still paste and upload. */
async function connectedApps(workspaceId: string) {
  try {
    const accounts = (await listAccounts(workspaceId)).filter((row) => row.status === "ACTIVE");
    if (!accounts.length) return [];
    const names = new Map((await listApps()).map((app) => [app.slug, app.name]));
    return [...new Set(accounts.map((row) => row.app))].map((slug) => ({ slug, name: names.get(slug) ?? slug }));
  } catch {
    return [];
  }
}

export default async function NewWork({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const recipes = await listRecipes(user);
  const chosen = await getRecipe(user, textParam(params, "recipe") || (recipes.length === 1 ? recipes[0].id : ""));
  if (chosen) {
    const [clients, apps] = await Promise.all([clientNames(user), connectedApps(user.workspaceId)]);
    const sources = chosen.recipe.sources.filter((source) => !source.text).map(({ key, name }) => ({ key, name }));
    return (
      <Page>
        <PageHeader title={chosen.name} back={recipes.length > 1 ? { href: "/work/new", label: "New work" } : { href: "/work", label: "Work" }} />
        <JobForm recipeId={chosen.id} sources={sources.length ? sources : chosen.recipe.sources} clients={clients} apps={apps} />
      </Page>
    );
  }
  return (
    <Page>
      <PageHeader title="New work" back={{ href: "/work", label: "Work" }} />
      {recipes.length ? (
        <List label="Recipes">{recipes.map((recipe) => <ListRow key={recipe.id} href={`/work/new?recipe=${recipe.id}`} title={recipe.name} />)}</List>
      ) : (
        <Empty>
          <p>{user.role === "lead" ? "Record a job once, and Asbuilt can prepare the next one." : "A lead engineer must add a recipe first."}</p>
          {user.role === "lead" && <Button asChild><Link href="/recipes/record">Record a job</Link></Button>}
        </Empty>
      )}
    </Page>
  );
}
