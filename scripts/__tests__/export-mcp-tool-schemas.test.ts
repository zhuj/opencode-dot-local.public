import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";

test("the skill index links every advertised tool to its exact subsystem schema", async () => {
  const root = new URL("../../skills/dot-local/dot-local/references/", import.meta.url);
  const index = await readFile(new URL("tool-schemas.md", root), "utf8");
  const { listReferenceTools } = await import("../export-mcp-tool-schemas.ts");
  const advertised = await listReferenceTools();
  const byName = new Map(advertised.map((tool) => [tool.name, tool]));

  expect(/^```/m.test(index)).toBe(false);
  expect(index.includes('"inputSchema":')).toBe(false);
  expect(index).toContain("[diagram operation schemas](diagram-operation-schemas.md)");
  const toolsByFile = new Map<string, string[]>();
  const fileByTool = new Map<string, string>();
  const links = index.matchAll(
    /^- \[`([a-z0-9_]+)`\]\((tool-schemas-[a-z-]+\.md)#([a-z0-9_]+)\)$/gm,
  );
  for (const [, name, file, anchor] of links) {
    if (name === undefined || file === undefined) throw new Error("Malformed tool index link.");
    expect(anchor).toBe(name);
    expect(fileByTool.has(name)).toBe(false);
    fileByTool.set(name, file);
    const names = toolsByFile.get(file) ?? [];
    names.push(name);
    toolsByFile.set(file, names);
  }
  const subsystemHeadings = Array.from(index.matchAll(/^## (.+)$/gm), (match) => match[1]);
  expect(subsystemHeadings).toHaveLength(toolsByFile.size);
  expect(new Set(subsystemHeadings).size).toBe(subsystemHeadings.length);
  expect([...fileByTool.keys()].sort()).toEqual([...byName.keys()].sort());
  expect(Object.fromEntries(fileByTool)).toMatchObject({
    dot_local_capabilities: "tool-schemas-objects.md",
    objects_write: "tool-schemas-objects.md",
    objects_list_hidden: "tool-schemas-objects.md",
    objects_archive: "tool-schemas-objects.md",
    objects_doctor: "tool-schemas-objects.md",
    objects_repair_rollback: "tool-schemas-objects.md",
    intent_apply: "tool-schemas-workflows.md",
    adr_get: "tool-schemas-structree.md",
    archimate_schema: "tool-schemas-archimate.md",
    memory_recall: "tool-schemas-memory.md",
    memory_files_create: "tool-schemas-memory-files.md",
    progress_resume: "tool-schemas-progress.md",
    work_item_get: "tool-schemas-progress.md",
    progress_files_create: "tool-schemas-progress-files.md",
    tasks_queue_create: "tool-schemas-tasks.md",
    task_queue_get: "tool-schemas-tasks.md",
    planning_scope_get: "tool-schemas-planning.md",
    semantic_resolve: "tool-schemas-semantics.md",
    safe_record_observation: "tool-schemas-safe.md",
    diagram_list_models: "tool-schemas-diagrams.md",
    diagram_planning_get: "tool-schemas-diagrams.md",
    read_graph: "tool-schemas-knowledge-graph.md",
  });

  const detailFiles = (await readdir(root)).filter((name) => /^tool-schemas-.*\.md$/.test(name));
  const expectedFiles: string[] = [];
  const readSections = async (file: string, names: string[]) => {
    expectedFiles.push(file);
    const markdown = await readFile(new URL(file, root), "utf8");
    const headings = Array.from(markdown.matchAll(/^## `([^`]+)`$/gm), (match) => match[1]);
    const sections = [...markdown.matchAll(/^## `([^`]+)`\n\n```json\n([\s\S]+?)\n```$/gm)];
    expect(headings).toEqual(names);
    expect([...markdown.matchAll(/^```json$/gm)]).toHaveLength(names.length);
    expect(sections.map((section) => section[1])).toEqual(names);
    const values = sections.map((section): unknown => JSON.parse(section[2] ?? "null"));
    return { markdown, values };
  };
  for (const [file, names] of toolsByFile) {
    expect(names).toEqual([...names].sort());
    const summaries = await readSections(file, names);
    const inputs = file.replace(".md", "-inputs.md");
    const outputs = file.replace(".md", "-outputs.md");
    const outputNames = names.filter((name) => byName.get(name)?.outputSchema !== undefined);
    const tools = names.map((name) => {
      const tool = byName.get(name);
      if (!tool) throw new Error(`Missing advertised tool: ${name}`);
      return tool;
    });
    expect(summaries.markdown.includes('"inputSchema":')).toBe(false);
    expect(summaries.markdown.includes('"outputSchema":')).toBe(false);
    expect(summaries.values).toEqual(
      tools.map(({ inputSchema, outputSchema, ...summary }) => summary),
    );
    const links = [
      ...summaries.markdown.matchAll(/^\[Input\]\((.+?)\)(?: · \[Output\]\((.+?)\))?$/gm),
    ];
    expect(links.map((match) => match[1])).toEqual(names.map((name) => `${inputs}#${name}`));
    expect(links.map((match) => match[2])).toEqual(
      names.map((name) => (outputNames.includes(name) ? `${outputs}#${name}` : undefined)),
    );
    expect((await readSections(inputs, names)).values).toEqual(tools.map((t) => t.inputSchema));
    if (outputNames.length) {
      expect((await readSections(outputs, outputNames)).values).toEqual(
        outputNames.map((name) => byName.get(name)?.outputSchema),
      );
    }
    if (names.includes("diagram_apply_changes")) {
      expect(summaries.markdown).toContain("`diagram_apply_changes(...)`");
      expect(summaries.markdown).toContain("`diagram_list_models()`");
    }
    if (names.includes("memory_list")) {
      expect(summaries.markdown).toContain("`memory_get(id)`");
      expect(summaries.markdown).toContain("`memory_list(limit?, offset?, cursor?, includeBody?)`");
    }
  }
  expect(detailFiles.sort()).toEqual(expectedFiles.sort());
  expect(advertised.some((tool) => tool.outputSchema !== undefined)).toBe(true);
  expect(advertised.some((tool) => tool.outputSchema === undefined)).toBe(true);
});

test("the schema exporter routes new tools in known families and rejects unknown families", async () => {
  const { toolSchemaSubsystem } = await import("../export-mcp-tool-schemas.ts");
  expect(toolSchemaSubsystem("memory_files_reference_probe")).toBe("memory-files");
  expect(toolSchemaSubsystem("memory_reference_probe")).toBe("memory");
  expect(toolSchemaSubsystem("progress_files_reference_probe")).toBe("progress-files");
  expect(toolSchemaSubsystem("progress_reference_probe")).toBe("progress");
  expect(() => toolSchemaSubsystem("new_family_probe")).toThrow(
    "Unclassified MCP tool: new_family_probe. Add its subsystem to toolSubsystems.",
  );
});

test("diagram reference provides one heading per exact operation schema", async () => {
  const artifact = new URL(
    "../../skills/dot-local/dot-local/references/diagram-operation-schemas.md",
    import.meta.url,
  );
  const markdown = await readFile(artifact, "utf8");
  const { withReferenceClient } = await import("../export-mcp-tool-schemas.ts");
  const result = await withReferenceClient((client) =>
    client.callTool({
      name: "diagram_get_operation_schema",
      arguments: { kinds: ["createEntity"], sections: ["operations"] },
    }),
  );
  expect(result.isError).not.toBe(true);
  const section = markdown.match(/^## `createEntity`\n\n```json\n(.+)\n```$/m);
  expect(JSON.parse(section?.[1] ?? "null")).toEqual(
    expect.objectContaining({ oneOf: [expect.any(Object)] }),
  );
  expect(result.structuredContent).toMatchObject({
    operationSchema: JSON.parse(section?.[1] ?? "null"),
  });
  const headings = [...markdown.matchAll(/^## `([^`]+)`$/gm)].map((match) => match[1]);
  expect(result.structuredContent).toMatchObject({
    availableKinds: expect.arrayContaining(["createEntity", "addNodeOccurrence"]),
  });
  const content = result.structuredContent as { availableKinds: string[] };
  expect(headings.slice(0, content.availableKinds.length)).toEqual(content.availableKinds);
  expect(headings).toContain("layoutOptionsSchema");
});
