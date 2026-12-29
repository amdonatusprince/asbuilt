import { createServer } from "node:http";

/** A local stand-in for Gemini, used only by tests. Each test says what it should answer. */
type Request = { model: string; system: string; text: string; images: number };
export const gemini = { answer: (() => ({})) as (request: Request) => unknown, requests: [] as Request[], fail: 0 };

export const geminiServer = createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const input = JSON.parse(body) as { model: string; system_instruction: string; input: { type: string; text?: string }[] };
  const seen = { model: input.model, system: input.system_instruction, text: input.input.map((part) => part.text ?? "").join("\n"), images: input.input.filter((part) => part.type !== "text").length };
  gemini.requests.push(seen);
  response.writeHead(gemini.fail || 200, { "content-type": "application/json" });
  const answer = gemini.answer(seen);
  response.end(JSON.stringify(gemini.fail ? { error: { message: "secret-detail" } } : { steps: [{ type: "model_output", content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }] }] }));
});
