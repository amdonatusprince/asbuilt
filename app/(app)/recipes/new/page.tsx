import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page, PageHeader } from "@/components/page";
import { RecipeForm } from "@/components/recipe-form";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Write a recipe" };

export default async function NewRecipe() {
  if ((await requireUser()).role !== "lead") notFound();
  return <Page><PageHeader title="Write a recipe" back={{ href: "/recipes", label: "Recipes" }} /><RecipeForm /></Page>;
}
