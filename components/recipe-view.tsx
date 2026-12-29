import { Row, List } from "@/components/list";
import { Section } from "@/components/page";
import { isRead, type Recipe } from "@/lib/engine/types";
import { KIND_LABEL } from "@/lib/labels";

export function RecipeView({ recipe }: { recipe: Recipe }) {
  const names = new Map(recipe.sources.map((source) => [source.key, source.name]));
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {recipe.steps.length > 0 && (
        <Section title="Steps">
          <ol className="flex list-decimal flex-col gap-2 pl-6">{recipe.steps.map((step, index) => <li key={index} className="break-words">{step}</li>)}</ol>
        </Section>
      )}
      <Section title="Fields">
        <List label="Fields">
          {recipe.fields.map((field) => (
            <Row key={field.key} className="flex-col justify-center gap-1">
              <span className="flex flex-wrap justify-between gap-x-4">
                <span className="min-w-0 font-bold break-words">{field.label}</span>
                <span className="text-muted-foreground">{isRead(field) ? names.get(field.source) : KIND_LABEL[field.kind]}</span>
              </span>
              {(field.formula || field.guide) && <span className="break-words text-muted-foreground">{field.formula || field.guide}</span>}
            </Row>
          ))}
        </List>
      </Section>
      {recipe.output && <Section title="Finished work"><p className="break-words whitespace-pre-wrap">{recipe.output}</p></Section>}
    </div>
  );
}
