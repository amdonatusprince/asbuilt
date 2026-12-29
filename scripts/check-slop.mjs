#!/usr/bin/env node
// Finds common UI slop in source files. Usage: node check-slop.mjs <folder> [...]
// Add "slop-ok" with a reason in a comment on the same line to accept a finding.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const RULES = [
  [/\b(?:window\.)?(?:alert|confirm|prompt)\(\s*[^)\s]/, "Browser dialog. Use a toast or a dialog component"],
  [/\bIconSparkles\b|\bSparkles?\b/, "Sparkles icon. Pick one that matches the meaning"],
  [/\bborder-l-(?:[2-9]|\[)|border-left:\s*[2-9]/, "Left border accent"],
  [/\b(?:bg-(?:linear|radial|conic|gradient)-|bg-gradient)|(?:linear|radial|conic)-gradient\(/, "Gradient"],
  [/\banimate-ping\b/, "Pulsing dot"],
  [/\bdrop-shadow-\[|\bshadow-(?:\[0_0_|[a-z]+-\d{3})/, "Glow"],
  [/\buppercase\b|text-transform:\s*uppercase/, "All caps"],
  [/>[^<{]*\s[·•|]\s[^<]*</, "Separator character between words"],
  [/>\s*0\d\s*</, "Zero-padded number"],
  [/>\s*(?:Submit|Click here|Learn more|Let's go!?|Get started)\s*</i, "Vague action label"],
  [/(?:data-\[state=active\]|aria-selected|aria-\[current[^\]]*\]|hover):font-(?:medium|semibold|bold)/, "Font weight changes with state, which shifts the layout"],
  [/(?:text|bg|border)-\[#[0-9a-fA-F]{3,8}\]/, "One-off color. Use a token"],
];
const EXT = new Set([".tsx", ".jsx", ".ts", ".js", ".html", ".css", ".vue", ".svelte"]);
const SKIP = new Set(["node_modules", ".next", "dist", "build", ".git", "coverage"]);

function* walk(path) {
  if (statSync(path).isFile()) return void (yield path);
  for (const name of readdirSync(path)) {
    if (SKIP.has(name)) continue;
    const child = join(path, name);
    if (statSync(child).isDirectory()) yield* walk(child);
    else if (EXT.has(extname(name)) && !/\.(test|spec)\./.test(name)) yield child;
  }
}

const roots = process.argv.slice(2);
if (!roots.length) {
  console.error("Usage: node check-slop.mjs <folder> [...]");
  process.exit(2);
}
let found = 0;
for (const root of roots) {
  for (const file of walk(root)) {
    readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      if (line.includes("slop-ok")) return;
      for (const [pattern, message] of RULES) {
        if (pattern.test(line)) {
          found += 1;
          console.log(`${file}:${index + 1}  ${message}`);
        }
      }
    });
  }
}
console.log(found ? `\n${found} to fix` : "No slop patterns found");
process.exit(found ? 1 : 0);
