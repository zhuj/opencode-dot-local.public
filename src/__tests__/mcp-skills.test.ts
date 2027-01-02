import { expect, test } from "bun:test";
import { access, readdir } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import type { ObjectFacade } from "../lib/types.ts";
import { createMcpServer } from "../mcp.ts";
import { coreDefinitions } from "../registry.ts";

const unavailable = async (): Promise<never> => {
  throw new Error("Skill requests must not touch project storage.");
};
const facade: ObjectFacade = {
  definitions: coreDefinitions,
  create: unavailable,
  get: unavailable,
  update: unavailable,
  delete: unavailable,
  list: unavailable,
  search: unavailable,
  relations: unavailable,
  resync: unavailable,
  status: () => ({}),
  close: () => Promise.resolve(),
};

const localChecklistUri = "skill://checklist-conventions/SKILL.md";

test("serves every bundled skill but no project-local skills through SEP-2640", async () => {
  const server = createMcpServer(facade);
  const client = new Client(
    { name: "skills-test", version: "1" },
    { enforceStrictCapabilities: true },
  );
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const skills = new SkillsClient(client);
    expect(skills.supported).toBe(true);
    const paths = await readdir(new URL("../../skills/", import.meta.url), { recursive: true });
    const expected = paths
      .filter((path) => path.endsWith("/SKILL.md"))
      .map((path) =>
        path
          .replace(/^project-workflows\//, "")
          .replace(/^enterprise-architecture\/togaf-architecture\//, "togaf-architecture/")
          .replace(/^enterprise-architecture\//, "archimate/")
          .replace(/^dot-local-diagrams\//, "dot-local/")
          .replace(/^scalable-agile-framework\/dot-local-safe\//, "dot-local/dot-local-safe/"),
      )
      .sort();
    const { skills: entries } = await skills.list();
    expect(entries.map((entry) => entry.uri).sort()).toEqual(
      expected.map((path) => `skill://${path}`),
    );
    expect(entries.map((entry) => entry.frontmatter.name)).toEqual(
      expect.arrayContaining([
        "archimate-designer",
        "dot-local-diagram-editor",
        "dot-local-tasks",
        "memory-curator",
        "progress-tracker",
        "structree-curator",
      ]),
    );

    // Existing catalog pins survive regrouping, including renamed supporting files.
    for (const [base, reference] of [
      ["project-memory", "references/scenario.md"],
      ["project-intent", "references/compare-and-publish.md"],
      ["progress-tracking", "references/record-maintenance.md"],
      ["dot-local/dot-local", "references/task-mcp-tools.md"],
      ["dot-local/dot-local-tasks", "references/task-mcp-tools.md"],
      ["dot-local/dot-local-structree-view-structure", "references/overview.md"],
      ["dot-local/dot-local-diagrams", "references/changes.md"],
      ["dot-local/dot-local-safe", "references/workflows.md"],
      ["archimate/archimate-design", "references/layout-workflow.md"],
      ["togaf-architecture", "references/scenarios.md"],
    ]) {
      const { skill } = await skills.get(`skill://${base}/SKILL.md`);
      expect(skill.resources).toContainEqual(
        expect.objectContaining({ uri: `skill://${base}/${reference}` }),
      );
    }

    for (const entry of entries) {
      expect(entry.resources).not.toBe("dynamic");
      if (entry.resources === "dynamic") throw new Error("Expected a static skill package.");
      for (const resource of entry.resources) {
        expect((await skills.read(entry, resource.uri)).verified).toBe(true);
      }
    }

    const uri = "skill://dot-local/dot-local/SKILL.md";
    const { skill } = await skills.get(uri);
    expect(entries.find((entry) => entry.uri === uri)).toEqual(skill);
    expect(skill.resources).toContainEqual(
      expect.objectContaining({ uri: "skill://dot-local/dot-local/references/workflow-routes.md" }),
    );
    await access(new URL("../../.opencode/skills/checklist-conventions/SKILL.md", import.meta.url));
    await expect(skills.get(localChecklistUri)).rejects.toMatchObject({ code: -32602 });
    await expect(client.readResource({ uri: localChecklistUri })).rejects.toMatchObject({
      code: -32602,
    });
  } finally {
    await client.close();
    await server.close();
  }
});
