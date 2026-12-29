import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/public-page";
import { RequestForm } from "@/components/request-form";
import { getPublicForm } from "@/lib/server/forms";

/** Reading the request carries on after the customer has their answer. */
export const maxDuration = 300;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const form = await getPublicForm((await params).slug);
  return { title: { absolute: form ? `${form.title} – ${form.company}` : "Form" }, description: form?.intro, robots: { index: false } };
}

export default async function FormPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const form = await getPublicForm(slug);
  if (!form) notFound();
  if (!form.open) return <PublicPage company={form.company} title="This form is closed"><p className="text-lg">Contact {form.company} another way for now.</p></PublicPage>;
  return (
    <PublicPage company={form.company} title={form.title}>
      {form.intro && <p className="text-lg text-pretty whitespace-pre-wrap text-muted-foreground">{form.intro}</p>}
      <RequestForm slug={slug} />
    </PublicPage>
  );
}
