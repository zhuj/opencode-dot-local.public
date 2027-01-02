import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  evidence,
  fieldsObject,
  withObjectFieldsClient,
} from "../../test/helpers/object-fields-fixture.ts";
import { BaseObjectSchema } from "../base-schema.ts";
import { defineConfig } from "../lib/config.ts";
import { createMcpServer } from "../mcp.ts";
import { coreDefinitions } from "../registry.ts";
import { coreSubsystems } from "../subsystems/index.ts";
import { recordSafeObservation, safeDefinitions } from "../subsystems/safe/index.ts";
import { createWorkflowRuntime } from "../subsystems/workflows/workflow-profiles.ts";

const readers = [
  "safe_context",
  "safe_pi_board",
  "safe_wsjf",
  "safe_validate",
  "safe_outcome_history",
];
const reference = new URL("../subsystems/safe/docs/mcp-tools.md", import.meta.url);

test("application SAFe registration, CRUD and documented reader arguments agree", async () => {
  const documentation = await readFile(reference, "utf8");
  expect(coreSubsystems.find((subsystem) => subsystem.id === "safe")?.definitions).toBe(
    safeDefinitions,
  );
  expect(new Set(coreDefinitions.map((definition) => definition.name)).size).toBe(
    coreDefinitions.length,
  );
  await withObjectFieldsClient(
    async ({ client, framework }) => {
      const { tools } = await client.listTools();
      const safeTools = tools.filter((tool) => tool.name.startsWith("safe_"));
      expect(safeTools).toHaveLength(60);
      expect(safeTools.map((tool) => tool.name)).not.toContain("safe_observation_update");
      expect(safeTools.map((tool) => tool.name)).toContain("safe_observation_delete");
      for (const tool of safeTools) expect(documentation).toContain(`\`${tool.name}\``);
      for (const name of readers) {
        const tool = safeTools.find((entry) => entry.name === name)!;
        expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
        const section = documentation.split(`### \`${name}\``)[1]?.split("\n### ")[0] ?? "";
        for (const argument of Object.keys(tool.inputSchema.properties ?? {}))
          expect(section, `${name}.${argument} is undocumented`).toContain(`\`${argument}\``);
      }

      const project = fieldsObject("project", { id: "canonical-project", name: "Project" });
      await framework.create("project", project, "Canonical project body.");
      const before = await framework.get("project", project.id);
      const created = await client.callTool({
        name: "safe_portfolio_create",
        arguments: {
          object: fieldsObject("safe_portfolio", {
            id: "portfolio",
            name: "Portfolio",
            relations: { projects: [project.id] },
          }),
          body: "Planning context only.",
        },
      });
      expect(created.isError).not.toBe(true);
      const source = created.structuredContent as Record<string, unknown>;
      const checksum = source.checksum;
      if (typeof checksum !== "string") throw new Error("SAFe create did not return a checksum");

      const context = await client.callTool({
        name: "safe_context",
        arguments: { projectId: project.id },
      });
      expect(context.isError).not.toBe(true);
      expect(context.structuredContent).toMatchObject({
        complete: true,
        records: [{ type: "safe_portfolio", id: "portfolio" }],
      });
      const validation = await client.callTool({
        name: "safe_validate",
        arguments: { projectId: project.id },
      });
      expect(validation.structuredContent).toMatchObject({ valid: true, errors: 0 });
      expect((await framework.get("project", project.id)).checksum).toBe(before.checksum);

      const rejected = await client.callTool({
        name: "safe_portfolio_update",
        arguments: {
          id: "portfolio",
          object: source.object,
          expectedChecksum: "stale-checksum",
        },
      });
      expect(rejected.isError).toBe(true);
      expect((await framework.get("safe_portfolio", "portfolio")).checksum).toBe(checksum);
    },
    coreDefinitions,
    createMcpServer,
    { checksumGuard: true },
  );
});

test("a custom observation type keeps its generic operations without SAFe semantics", async () => {
  const definitions = [
    ...coreDefinitions.filter(({ name }) => name !== "safe_observation"),
    {
      name: "safe_observation",
      directory: "custom-observations",
      schema: BaseObjectSchema,
      description: "An application-specific generic source.",
    },
  ];
  await withObjectFieldsClient(async ({ client, framework }) => {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    expect(names).toContain("safe_observation_update");
    expect(names).toContain("safe_observation_delete");
    expect(names).not.toContain("safe_outcome_history");
    expect(names).not.toContain("safe_record_observation");
    const { relations: _relations, ...object } = fieldsObject("custom", { id: "custom-source" });
    const created = await framework.create("safe_observation", object, "Custom body.");
    const updated = await framework.update(
      "safe_observation",
      created.object.id,
      { ...created.object, title: "Updated custom observation" },
      created.body,
      created.checksum,
    );
    expect(updated.object.title).toBe("Updated custom observation");
    await expect(
      framework.delete("safe_observation", updated.object.id, updated.checksum),
    ).resolves.toMatchObject({ deleted: true });
  }, definitions);
});

test("strict application profile exposes SAFe readers without creating caches or type directories", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "dot-local-safe-profile-"));
  const config = defineConfig({ root: "objects", embeddings: { provider: "disabled" } }, directory);
  await mkdir(config.root);
  const runtime = await createWorkflowRuntime({
    profile: "strict-read-only",
    config,
    definitions: coreDefinitions,
  });
  const handler = createMcpHandler(() => createMcpServer(runtime));
  const client = new Client(
    { name: "safe-profile-check", version: "1" },
    { versionNegotiation: { mode: "auto" } },
  );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://safe-profile.test/mcp"), {
        fetch: (url, init) => handler.fetch(new Request(url, init)),
      }),
    );
    const safeTools = (await client.listTools()).tools.filter((tool) =>
      tool.name.startsWith("safe_"),
    );
    expect(safeTools).toHaveLength(27);
    for (const tool of safeTools) expect(tool.annotations?.readOnlyHint).toBe(true);
    for (const name of readers) expect(safeTools.some((tool) => tool.name === name)).toBe(true);
    const result = await client.callTool({
      name: "safe_outcome_history",
      arguments: { objectiveId: "missing-objective" },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toHaveProperty("complete", false);
    await expect(
      recordSafeObservation(runtime, {
        requestId: "try-writing-in-read-only",
        objectiveId: "missing-objective",
        expectedObjectiveChecksum: "0".repeat(64),
        measuredValue: 0,
        observedAt: "2026-11-24T08:00:00Z",
        author: "Author",
        evidences: [evidence],
      }),
    ).rejects.toMatchObject({ code: "READ_ONLY" });
    expect(await readdir(directory)).toEqual(["objects"]);
    expect(await readdir(config.root)).toEqual([]);
  } finally {
    await client.close();
    await handler.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});
