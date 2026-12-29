import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page, PageHeader } from "@/components/page";
import { RecipeForm } from "@/components/recipe-form";
import { getRecipe } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Edit recipe" };

export default async function EditRecipe({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const recipe = user.role === "lead" ? await getRecipe(user, id) : null;
  if (!recipe) notFound();
  return (
    <Page>
      <PageHeader title="Edit recipe" back={{ href: `/recipes/${id}`, label: recipe.name }} />
      <RecipeForm key={recipe.versionId} name={recipe.name} initial={recipe.recipe} ids={{ recipeId: id, versionId: recipe.versionId }} />
    </Page>
  );
}
