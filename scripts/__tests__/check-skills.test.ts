import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkSkills } from "../check-skills.ts";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture(files: Readonly<Record<string, string>>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "dot-local-skills-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

const header = (name: string) => `---\nname: ${name}\ndescription: Use for a bounded task.\n---\n`;

describe("skill collection consistency", () => {
  test("checks nested references and multiline labels without treating examples as links", async () => {
    const root = await fixture({
      "dot-local/SKILL.md": `${header("dot-local")}
[Guide spread\nover lines](references/guide.md)
[External](https://example.test/docs)
[Section](#section)
\`func Map[T](collection []T)\`
\`\`\`markdown
[Template](not-created.md)
\`\`\`
`,
      "dot-local/references/guide.md": "[Skill][owner]\n\n[owner]: ../SKILL.md\n",
    });
    expect(await checkSkills(root)).toEqual({ skills: 1, documents: 2, issues: [] });
  });

  test("reports renamed skill routes and missing nested resources", async () => {
    const root = await fixture({
      "planning/SKILL.md": `${header("planning")}[Storage](../structree/SKILL.md)\n`,
      "planning/references/tasks.md": "[Template](templates/missing.md)\n",
    });
    const result = await checkSkills(root);
    expect(result.issues).toHaveLength(2);
    expect(result.issues).toContainEqual({
      file: "planning/SKILL.md",
      message: "Local resource escapes skill; load its owning skill instead: ../structree/SKILL.md",
    });
    expect(result.issues).toContainEqual({
      file: "planning/references/tasks.md",
      message: "Missing local resource: templates/missing.md",
    });
  });

  test("rejects mismatched metadata and accidentally registered nested guides", async () => {
    const root = await fixture({
      "dot-local/SKILL.md": header("structree"),
      "planning/SKILL.md": "---\nname: planning\ndescription: []\n---\n",
      "planning/details/SKILL.md": header("structree"),
    });
    const result = await checkSkills(root);
    expect(result.skills).toBe(3);
    expect(
      result.issues.some((issue) => issue.message.includes("differs from its directory")),
    ).toBe(true);
    expect(result.issues.some((issue) => issue.message.includes("nonempty description"))).toBe(
      true,
    );
    expect(result.issues.some((issue) => issue.message.includes("Nested guides"))).toBe(true);
    expect(result.issues.some((issue) => issue.message.includes("Duplicate skill name"))).toBe(
      true,
    );
  });

  test("rejects duplicate YAML keys instead of selecting an arbitrary skill name", async () => {
    const root = await fixture({
      "dot-local/SKILL.md": "---\nname: dot-local\nname: other\ndescription: test\n---\n",
    });
    expect((await checkSkills(root)).issues).toEqual([
      { file: "dot-local/SKILL.md", message: "Invalid YAML frontmatter." },
    ]);
  });

  test("resolves canonical cross-skill resources from their declared provider", async () => {
    const root = await fixture({
      "reader/SKILL.md": `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: "provider"\n---\nLoad skill \`provider\`, then read \`references/guide.md\` from its returned base.\n`,
      "provider/SKILL.md": header("provider"),
      "provider/references/guide.md": "Source contract.\n",
    });
    expect((await checkSkills(root)).issues).toEqual([]);
    await rm(join(root, "provider/references/guide.md"));
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "reader/SKILL.md",
        message: "Missing resource in skill provider: references/guide.md",
      },
    ]);
  });

  test("allows missing optional companions and optional dependency cycles", async () => {
    const root = await fixture({
      "reader/SKILL.md": `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: "provider"\n  cross-skill-refs/optional: "absent"\n---\nIf available: Load skill \`absent\`, then read \`references/guide.md\` from its returned base.\n`,
      "provider/SKILL.md": `---\nname: provider\ndescription: Own sources.\nmetadata:\n  cross-skill-refs/optional: "reader"\n---\n`,
    });
    expect((await checkSkills(root)).issues).toEqual([]);
  });

  test("rejects missing required and undeclared skill dependencies", async () => {
    const root = await fixture({
      "reader/SKILL.md": `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: "missing"\n---\nLoad skill \`provider\`, then read \`references/guide.md\` from its returned base.\n`,
      "provider/SKILL.md": header("provider"),
      "provider/references/guide.md": "Source contract.\n",
    });
    expect((await checkSkills(root)).issues).toEqual([
      { file: "reader/SKILL.md", message: "Missing required skill: missing" },
      { file: "reader/SKILL.md", message: "Undeclared cross-skill dependency: provider" },
    ]);
  });

  test("finds dependencies in nested references but ignores code and commented examples", async () => {
    const root = await fixture({
      "reader/SKILL.md": header("reader"),
      "reader/references/guide.md": `Load skill \`provider\`.\n\n\`\`\`markdown\nLoad skill \`not-a-dependency\`.\n\`\`\`\n<!-- Load skill \`commented\`. -->\n`,
      "provider/SKILL.md": header("provider"),
    });
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "reader/references/guide.md",
        message: "Undeclared cross-skill dependency: provider",
      },
    ]);
  });

  test("rejects required dependency cycles and conflicting declarations", async () => {
    const root = await fixture({
      "first/SKILL.md": `---\nname: first\ndescription: First.\nmetadata:\n  cross-skill-refs/requires: "second"\n  cross-skill-refs/optional: "second"\n---\n`,
      "second/SKILL.md": `---\nname: second\ndescription: Second.\nmetadata:\n  cross-skill-refs/requires: "first"\n---\n`,
    });
    expect((await checkSkills(root)).issues).toEqual([
      { file: "first/SKILL.md", message: "Skill second is both required and optional." },
      {
        file: "first/SKILL.md",
        message: "Required skill dependency cycle: first -> second -> first",
      },
    ]);
  });

  test("rejects invalid dependency metadata instead of guessing its meaning", async () => {
    const root = await fixture({
      "reader/SKILL.md": `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: [provider]\n  cross-skill-refs/optional: "Bad_ID provider provider"\n---\n`,
    });
    expect((await checkSkills(root)).issues.map((issue) => issue.message)).toEqual([
      "cross-skill-refs/requires must be a whitespace-separated string of skill IDs.",
      "Invalid cross-skill-refs/optional skill ID: Bad_ID",
      "Duplicate skill ID in cross-skill-refs/optional.",
    ]);
  });

  test("rejects cross-skill traversal and symlink escapes even when the target exists", async () => {
    const root = await fixture({
      "reader/SKILL.md": `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: "provider"\n---\nLoad skill \`provider\`, then read \`../shared.md\` from its returned base.\nLoad skill \`provider\`, then read \`references/escape.md\` from its returned base.\n`,
      "provider/SKILL.md": header("provider"),
      "provider/references/guide.md": "Source contract.\n",
      "shared.md": "External to the provider.\n",
    });
    await symlink(join(root, "shared.md"), join(root, "provider/references/escape.md"));
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "reader/SKILL.md",
        message: "Cross-skill resource must stay inside provider: ../shared.md",
      },
      {
        file: "reader/SKILL.md",
        message: "Cross-skill resource escapes provider: references/escape.md",
      },
    ]);
  });

  test("rejects local links that depend on a sibling installation or escaping symlink", async () => {
    const root = await fixture({
      "reader/SKILL.md": `${header("reader")}[Sibling](../provider/SKILL.md)\n[Alias](references/alias.md)\n`,
      "reader/references/guide.md": "Local guidance.\n",
      "provider/SKILL.md": header("provider"),
    });
    await symlink(join(root, "provider/SKILL.md"), join(root, "reader/references/alias.md"));
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "reader/SKILL.md",
        message:
          "Local resource escapes skill; load its owning skill instead: ../provider/SKILL.md",
      },
      {
        file: "reader/SKILL.md",
        message: "Local resource escapes skill through a symlink: references/alias.md",
      },
    ]);
  });
});
