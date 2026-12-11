import { expect, test } from "bun:test";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const domain = path.join(root, "subsystems");
const diagrams = path.join(root, "diagrams");
const imports = /\b(?:from\s*|(?:import|require)\s*\(\s*|import\s*)["']([^"']+)["']/gu;

test("domain source, including type imports, does not depend on diagram presentation", async () => {
  const violations: string[] = [];
  for await (const relative of new Bun.Glob("**/*.ts").scan({ cwd: domain })) {
    if (relative.split(path.sep).includes("__tests__")) continue;
    const filename = path.join(domain, relative);
    const text = await Bun.file(filename).text();
    for (const [, specifier] of text.matchAll(imports)) {
      if (!specifier) continue;
      const target = path.resolve(path.dirname(filename), specifier);
      if (
        specifier.startsWith("#diagram/") ||
        specifier === "@local/object-mcp/editor" ||
        (specifier.startsWith(".") &&
          (target === diagrams || target.startsWith(`${diagrams}${path.sep}`)))
      )
        violations.push(`${relative}: ${specifier}`);
    }
  }
  expect(violations).toEqual([]);
});
