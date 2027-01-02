import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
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

## Section
`,
      "dot-local/references/guide.md": "[Skill][owner]\n\n[owner]: ../SKILL.md\n",
    });
    expect(await checkSkills(root)).toEqual({
      skills: 1,
      documents: 2,
      issues: [],
      advisories: [],
    });
  });

  test("accepts skill roots under multiple levels of grouping folders", async () => {
    const root = await fixture({
      "group/area/reader/SKILL.md": `${header("reader")}[Guide](references/guide.md)\n`,
      "group/area/reader/references/guide.md": "[Entry](../SKILL.md)\n",
      "group/area/provider/SKILL.md": header("provider"),
    });
    expect(await checkSkills(root)).toEqual({
      skills: 2,
      documents: 3,
      issues: [],
      advisories: [],
    });
  });

  test("rejects duplicate exact IDs in separate grouping folders", async () => {
    const root = await fixture({
      "first/shared/SKILL.md": header("shared"),
      "second/shared/SKILL.md": header("shared"),
    });
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "second/shared/SKILL.md",
        message: "Duplicate skill name shared; also declared by first/shared/SKILL.md.",
      },
    ]);
  });

  test("does not register an entrypoint beneath a grouped skill root", async () => {
    const root = await fixture({
      "group/owner/SKILL.md": `---\nname: owner\ndescription: Own sources.\nmetadata:\n  cross-skill-refs/requires: nested\n---\n`,
      "group/owner/references/nested/SKILL.md": header("nested"),
    });
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "group/owner/references/nested/SKILL.md",
        message: "Nested guides must use REFERENCE.md, not a skill entrypoint.",
      },
      { file: "group/owner/SKILL.md", message: "Missing required skill: nested" },
    ]);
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

  test("resolves required and optional grouped resources from the exact provider", async () => {
    const root = await fixture({
      "group/reader/SKILL.md": `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: "provider"\n  cross-skill-refs/optional: "companion"\n---\n`,
      "group/reader/references/load.md":
        "Load skill `provider`, then read `references/guide.md` from its returned base.\nIf available: Load skill `companion`, then read `references/guide.md` from its returned base.\n",
      "another/area/provider/SKILL.md": header("provider"),
      "another/area/provider/references/other.md": "Not the referenced resource.\n",
      "another/area/companion/SKILL.md": header("companion"),
      "another/area/companion/references/other.md": "Not the referenced resource.\n",
      "another/area/references/guide.md": "Outside the actual skill.\n",
    });
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "group/reader/references/load.md",
        message: "Missing resource in skill provider: references/guide.md",
      },
      {
        file: "group/reader/references/load.md",
        message: "Missing resource in skill companion: references/guide.md",
      },
    ]);
    await writeFile(join(root, "another/area/provider/references/guide.md"), "Source contract.\n");
    await writeFile(join(root, "another/area/companion/references/guide.md"), "Source contract.\n");
    expect((await checkSkills(root)).issues).toEqual([]);
  });

  test("checks qualified dot-local dependencies against their bundled skills", async () => {
    await withTmpDir("skill-mcp-reference-", async (root) => {
      await mkdir(join(root, "reader"));
      await mkdir(join(root, "group/provider/references"), { recursive: true });
      const reader = join(root, "reader/SKILL.md");
      const provider = join(root, "group/provider/SKILL.md");
      const guide = join(root, "group/provider/references/guide.md");
      const reference =
        "Load skill `dot-local:provider`, then read `references/guide.md` from its returned base.\n";
      await writeFile(
        reader,
        `---\nname: reader\ndescription: Read sources.\nmetadata:\n  cross-skill-refs/requires: "dot-local:provider"\n---\n${reference}`,
      );
      await writeFile(provider, header("provider"));
      expect((await checkSkills(root)).issues).toEqual([
        {
          file: "reader/SKILL.md",
          message: "Missing resource in skill dot-local:provider: references/guide.md",
        },
      ]);
      await writeFile(guide, "Source contract.\n");
      expect((await checkSkills(root)).issues).toEqual([]);

      await writeFile(
        provider,
        `---\nname: provider\ndescription: Provide sources.\nmetadata:\n  cross-skill-refs/requires: "reader"\n---\n`,
      );
      expect((await checkSkills(root)).issues).toEqual([
        {
          file: "group/provider/SKILL.md",
          message: "Required skill dependency cycle: provider -> reader -> provider",
        },
      ]);
      await writeFile(provider, header("provider"));

      await writeFile(reader, `${header("reader")}${reference}`);
      expect((await checkSkills(root)).issues).toEqual([
        {
          file: "reader/SKILL.md",
          message: "Undeclared cross-skill dependency: dot-local:provider",
        },
      ]);
    });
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
      "group/first/SKILL.md": `---\nname: first\ndescription: First.\nmetadata:\n  cross-skill-refs/requires: "second"\n  cross-skill-refs/optional: "second"\n---\n`,
      "group/second/SKILL.md": `---\nname: second\ndescription: Second.\nmetadata:\n  cross-skill-refs/requires: "first"\n---\n`,
    });
    expect((await checkSkills(root)).issues).toEqual([
      { file: "group/first/SKILL.md", message: "Skill second is both required and optional." },
      {
        file: "group/first/SKILL.md",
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
      "group/provider/SKILL.md": header("provider"),
      "group/provider/references/guide.md": "Source contract.\n",
      "group/shared.md": "External to the provider.\n",
    });
    await symlink(join(root, "group/shared.md"), join(root, "group/provider/references/escape.md"));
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
      "group/reader/SKILL.md": `${header("reader")}[Sibling](../provider/SKILL.md)\n[Alias](references/alias.md)\n`,
      "group/reader/references/guide.md": "Local guidance.\n",
      "group/provider/SKILL.md": header("provider"),
    });
    await symlink(
      join(root, "group/provider/SKILL.md"),
      join(root, "group/reader/references/alias.md"),
    );
    expect((await checkSkills(root)).issues).toEqual([
      {
        file: "group/reader/SKILL.md",
        message:
          "Local resource escapes skill; load its owning skill instead: ../provider/SKILL.md",
      },
      {
        file: "group/reader/SKILL.md",
        message: "Local resource escapes skill through a symlink: references/alias.md",
      },
    ]);
  });

  test("checks explicit companion loads and packaged registered selectors", async () => {
    await withTmpDir("skill-companion-", async (root) => {
      await mkdir(join(root, "reader"));
      await mkdir(join(root, "provider"));
      await writeFile(join(root, "provider/SKILL.md"), header("provider"));
      await writeFile(
        join(root, "reader/SKILL.md"),
        [
          "---",
          "name: reader",
          "description: Read sources.",
          "metadata:",
          '  cross-skill-refs/requires: "dot-local:missing provider"',
          '  cross-skill-refs/optional: "dot-local:misspelled checklist-conventions"',
          "---",
          "Load the companion skill `dot-local:provider`.",
          "Load the companion skill `Bad_ID`.",
          "",
        ].join("\n"),
      );
      expect(
        (await checkSkills(root, { bundled: true })).issues.map(({ message }) => message),
      ).toEqual(
        expect.arrayContaining([
          "Missing required skill: dot-local:missing",
          "Expected registered skill ID dot-local:provider, got provider.",
          "Unknown registered skill: dot-local:misspelled",
          "Undeclared cross-skill dependency: dot-local:provider",
          "Invalid loaded skill ID: Bad_ID",
        ]),
      );
      expect((await checkSkills(root)).issues.map(({ message }) => message)).toEqual([
        "Missing required skill: dot-local:missing",
        "Undeclared cross-skill dependency: dot-local:provider",
        "Invalid loaded skill ID: Bad_ID",
      ]);
    });
  });

  test("validates local fragments and allows formatted, repeated and explicit anchors", async () => {
    await withTmpDir("skill-anchor-", async (root) => {
      await mkdir(join(root, "reader"));
      await writeFile(
        join(root, "reader/SKILL.md"),
        [
          header("reader"),
          "## Intro & Scope",
          "[Same file](#intro--scope)",
          "[Formatted](guide.md#run_tool-caf%C3%A9)",
          "[Duplicate](guide.md#run_tool-café-1)",
          "[Explicit](guide.md#original)",
          "[Setext](guide.md#setext-heading)",
          "[Code placeholder](guide.md#type_list)",
          "[HTML formatting](guide.md#normal)",
          "[Broken](guide.md#missing)",
          "[Not a heading](guide.md#fake)",
          "[Broken definition][guide]",
          "[guide]: #wrong",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(root, "reader/guide.md"),
        [
          "## `run_tool` Café",
          "## `run_tool` Café",
          '<a name="original"></a>',
          "### `<type>_list`",
          "### <em>Normal</em>",
          "Setext heading",
          "--------------",
          "```markdown",
          "## Fake",
          "```",
          "",
        ].join("\n"),
      );
      expect((await checkSkills(root)).issues.map(({ message }) => message)).toEqual([
        "Missing local fragment: guide.md#missing",
        "Missing local fragment: guide.md#fake",
        "Missing local fragment: #wrong",
      ]);
    });
  });

  test("checks instructional tool calls only when a local schema catalog is present", async () => {
    await withTmpDir("skill-tool-prose-", async (root) => {
      await mkdir(join(root, "reader/references"), { recursive: true });
      await writeFile(
        join(root, "reader/SKILL.md"),
        [
          header("reader"),
          "Use `good_tool` to start.",
          "Use `good_tool` / `change_impact` as advertised.",
          "Call `missing_tool({ id })` before saving.",
          "Use the `work_item` type.",
          "For example, call `example_tool`.",
          "Never call `legacy_tool`.",
          "Historically, use `historical_tool` for this step.",
          "```",
          "Use `sample_tool`.",
          "```",
          "",
          "## Worked example",
          "Call `example_only_tool`.",
          "",
          "## Instructions",
          "Call the `unknown_tool` tool.",
          "",
        ].join("\n"),
      );
      expect((await checkSkills(root)).issues).toEqual([]);
      await writeFile(
        join(root, "reader/references/tool-schemas.md"),
        "- [`good_tool`](tool-schemas-part.md#good_tool)\n",
      );
      await writeFile(join(root, "reader/references/tool-schemas-part.md"), "## `good_tool`\n");
      expect((await checkSkills(root)).issues.map(({ message }) => message)).toEqual([
        "Unsupported executable tool reference: change_impact",
        "Unsupported executable tool reference: missing_tool",
        "Unsupported executable tool reference: unknown_tool",
      ]);
    });
  });

  test("measures linked input and output sections without registering schema-only tools", async () => {
    await withTmpDir("skill-split-schemas-", async (root) => {
      const references = join(root, "reader/references");
      await mkdir(references, { recursive: true });
      await writeFile(
        join(root, "reader/SKILL.md"),
        `${header("reader")}Call \`good_tool\`. Call \`schema_only\`. Call \`unlinked_heading\`.\n`,
      );
      await writeFile(
        join(references, "tool-schemas.md"),
        "- [`good_tool`](tool-schemas-part.md#good_tool)\n- [`small_tool`](tool-schemas-part.md#small_tool)\n",
      );
      await writeFile(
        join(references, "tool-schemas-part.md"),
        [
          "## `good_tool`",
          "[Input](tool-schemas-part-inputs.md#good_tool) · [Output](tool-schemas-part-outputs.md#good_tool)",
          "## `small_tool`",
          "[Input](tool-schemas-part-inputs.md#small_tool)",
          "## `unlinked_heading`",
        ].join("\n"),
      );
      const large = "x".repeat(12_000);
      await writeFile(
        join(references, "tool-schemas-part-inputs.md"),
        ["## `good_tool`", large, "## `small_tool`", "{}", "## Notes", large].join("\n"),
      );
      await writeFile(
        join(references, "tool-schemas-part-outputs.md"),
        ["## `good_tool`", large, "## `schema_only`", large].join("\n"),
      );

      const result = await checkSkills(root);
      expect(result.issues.map(({ message }) => message)).toEqual([
        "Unsupported executable tool reference: schema_only",
        "Unsupported executable tool reference: unlinked_heading",
      ]);
      expect(result.advisories.filter(({ kind }) => kind === "schema-section-size")).toEqual([
        {
          kind: "schema-section-size",
          file: "reader/references/tool-schemas-part-inputs.md",
          message: expect.stringMatching(/^Schema for good_tool is /),
        },
        {
          kind: "schema-section-size",
          file: "reader/references/tool-schemas-part-outputs.md",
          message: expect.stringMatching(/^Schema for good_tool is /),
        },
      ]);
    });
  });

  test("advises only above 500 entrypoint words and 250 discovery characters", async () => {
    await withTmpDir("skill-advisory-budgets-", async (root) => {
      await mkdir(join(root, "reader"));
      const path = join(root, "reader/SKILL.md");
      for (const extra of [0, 1]) {
        await writeFile(
          path,
          `---\nname: reader\ndescription: ${"x".repeat(250 + extra)}\n---\n${"word ".repeat(500 + extra)}`,
        );
        const { issues, advisories } = await checkSkills(root);
        expect(issues).toEqual([]);
        expect(advisories.map(({ kind }) => kind)).toEqual(
          extra === 0 ? [] : ["entrypoint-size", "discovery-length"],
        );
      }
    });
  });

  test("reports quality heuristics separately from blocking issues", async () => {
    await withTmpDir("skill-advisories-", async (root) => {
      const repeated =
        "Record a scoped immutable evidence summary and verify that the original source is still accessible before you hand off any work.";
      const chain = ["first", "second", "third", "fourth", "fifth"];
      for (const [index, name] of chain.entries()) {
        await mkdir(join(root, name));
        const next = chain[index + 1];
        const metadata = next ? `metadata:\n  cross-skill-refs/requires: "${next}"\n` : "";
        const description =
          "Inspect source evidence, review acceptance requirements and verify traceability before saving changes. "
            .repeat(6)
            .trim();
        const body = index === 0 ? `${repeated}\n\n${"detail ".repeat(3000)}` : repeated;
        await writeFile(
          join(root, name, "SKILL.md"),
          `---\nname: ${name}\ndescription: ${description}\n${metadata}---\n${body}`,
        );
      }
      await mkdir(join(root, "first/references"));
      await writeFile(
        join(root, "first/references/tool-schemas.md"),
        `## \`good_tool\`\n${"detail ".repeat(2500)}`,
      );
      const result = await checkSkills(root);
      expect(result.issues).toEqual([]);
      expect(new Set(result.advisories.map(({ kind }) => kind))).toEqual(
        new Set([
          "entrypoint-size",
          "discovery-length",
          "discovery-overlap",
          "repeated-instructions",
          "required-chain",
          "schema-section-size",
        ]),
      );
    });
  });
});
