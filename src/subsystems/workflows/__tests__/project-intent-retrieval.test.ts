import { expect, spyOn, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import {
  decision,
  evidence,
  fieldsObject,
  timestamp,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { structreeDefinitions } from "../../structree/registry.ts";

const query = { projectId: "delivery", includeIntent: true, observedAt: timestamp };
const create = (facade: ObjectFacade, type: string, id: string, fields: Record<string, unknown>) =>
  facade.create(type, fieldsObject(type, { id, name: id, title: id, ...fields }));
type Entry = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const recordSource = (entry: Entry): Entry => (isRecord(entry.source) ? entry.source : {});
const sections = (result: CallToolResult, kind: string) => {
  expect(result.isError).not.toBe(true);
  const payload = result.structuredContent;
  const value = isRecord(payload) ? payload.sections : undefined;
  expect(Array.isArray(value)).toBe(true);
  return Array.isArray(value)
    ? value.filter(
        (section: unknown): section is Entry => isRecord(section) && section.kind === kind,
      )
    : [];
};
const hierarchy = { partOf: null, dependsOn: [] };

test("MCP retrieves project and ancestor commitments without a registered work owner", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    await create(framework, "project", "platform", { relations: { partOf: null } });
    await create(framework, "project", "delivery", { relations: { partOf: "platform" } });
    await create(framework, "project", "other", { relations: { partOf: null } });
    await create(framework, "project_goal", "restore", {
      relations: { project: "platform", partOf: null },
    });
    await create(framework, "prr", "old", {
      requirements: { scope: "Earlier scope", status: "superseded" },
      relations: { ...hierarchy, project: "platform" },
    });
    const requirement = await create(framework, "prr", "recovery", {
      requirements: {
        scope: "Recover safely",
        status: "accepted",
        acceptedAt: timestamp,
        source: decision.source,
      },
      evidences: [evidence],
      relations: {
        ...hierarchy,
        project: "platform",
        supersedes: ["old"],
        commitment: { goals: ["restore"] },
      },
    });
    for (const [id, project] of [
      ["retry", "delivery"],
      ["foreign", "other"],
    ] as const) {
      await create(framework, "feature", id, {
        relations: { project, commitment: { goals: [], requirements: ["recovery"] } },
      });
    }
    await create(framework, "scenario", "restart", {
      relations: {
        ...hierarchy,
        project: "delivery",
        commitment: { features: ["retry"], requirements: ["recovery"] },
      },
    });
    await create(framework, "scenario_acceptance_criteria", "recover-once", {
      relations: { scenario: "restart", dependsOn: [], requirements: ["recovery"] },
    });
    await create(framework, "adr", "chosen", {
      decision,
      relations: { ...hierarchy, commitment: { scenarios: ["restart"] } },
    });
    await create(framework, "adr", "legacy", {
      tags: { state: "accepted" },
      metadata: { status: "accepted" },
      relations: { ...hierarchy, commitment: { requirements: ["recovery"], scenarios: [] } },
    });
    await create(framework, "contract", "retry-api", {
      relations: { ...hierarchy, commitsTo: ["chosen"] },
    });
    await create(framework, "interface", "retry-interface", {
      relations: { ...hierarchy, commitsTo: [], usedBy: ["retry-api"] },
    });
    await create(framework, "entity", "retry-entity", {
      relations: { ...hierarchy, commitsTo: [], usedBy: [], usedIn: ["retry-interface"] },
    });
    await create(framework, "acceptance_test", "restart-fixture", {
      relations: { ...hierarchy, commitsTo: ["recover-once"] },
    });
    await create(framework, "scenario_test", "scenario-fixture", {
      relations: { ...hierarchy, relatesTo: [], commitsTo: ["retry-interface"] },
    });
    await create(framework, "unit_test", "unit-fixture", {
      relations: { ...hierarchy, relatesTo: [], commitsTo: ["retry-entity"] },
    });

    const result = await client.callTool({ name: "context_bundle", arguments: query });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toHaveProperty("coverage.intent.complete", true);
    expect(result.structuredContent).toHaveProperty("coverage.intent.index", {
      used: false,
      freshness: "not-assessed",
    });
    expect(sections(result, "work-owner")).toHaveLength(0);
    expect(sections(result, "intent-scope-project")).toContainEqual(
      expect.objectContaining({
        scope: "ancestor",
        source: expect.objectContaining({ type: "project", id: "platform" }),
      }),
    );
    const records = sections(result, "intent-record");
    expect(records.map((entry) => recordSource(entry).type).sort()).toEqual([
      "acceptance_test",
      "adr",
      "adr",
      "contract",
      "entity",
      "feature",
      "interface",
      "project_goal",
      "prr",
      "prr",
      "scenario",
      "scenario_acceptance_criteria",
      "scenario_test",
      "unit_test",
    ]);
    expect(records.find((entry) => recordSource(entry).id === "recovery")).toMatchObject({
      source: { type: "prr", checksum: requirement.checksum },
      agreement: {
        status: "accepted",
        provenance: "authored",
        acceptedAt: timestamp,
        source: decision.source,
        verified: false,
      },
      evidences: [evidence],
    });
    expect(records.find((entry) => recordSource(entry).id === "chosen")?.agreement).toMatchObject({
      status: "accepted",
      provenance: "authored",
      verified: false,
    });
    expect(records.find((entry) => recordSource(entry).id === "legacy")?.agreement).toEqual({
      status: "unknown",
      provenance: "missing",
      verified: false,
    });
    expect(sections(result, "intent-relation")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "supersedes",
          from: { type: "prr", id: "recovery" },
          to: { type: "prr", id: "old" },
          direction: "both",
        }),
        expect.objectContaining({
          field: "commitment.requirements",
          from: { type: "scenario", id: "restart" },
          to: { type: "prr", id: "recovery" },
          direction: "both",
        }),
        expect.objectContaining({
          field: "commitment.requirements",
          from: { type: "feature", id: "foreign" },
          to: { type: "prr", id: "recovery" },
          direction: "incoming",
          resolution: "outside-scope",
        }),
      ]),
    );
  });
});

test("strict source comparison separates unlinked and uncertain candidates without touching cache or writes", async () => {
  await withObjectFieldsClient(
    async ({ framework, client, directory }) => {
      await create(framework, "project", "delivery", {
        relations: { partOf: "missing-parent" },
        viewLinks: [{ id: "view", modelId: "routing", viewId: "overview" }],
      });
      await create(framework, "adr", "orphan", {});
      await create(framework, "adr", "broken", {
        relations: { ...hierarchy, commitment: { scenarios: ["missing-scenario"] } },
      });
      const operations = [
        spyOn(framework, "search"),
        spyOn(framework, "resync"),
        spyOn(framework, "mutate"),
        spyOn(framework, "create"),
      ];
      try {
        const result = await client.callTool({ name: "context_bundle", arguments: query });
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toHaveProperty("coverage.intent.complete", false);
        expect(result.structuredContent).toHaveProperty(
          "diagnostics",
          expect.arrayContaining([
            expect.objectContaining({ code: "INTENT_ANCESTOR_UNRESOLVED", id: "missing-parent" }),
          ]),
        );
        expect(sections(result, "view-reference")).toContainEqual(
          expect.objectContaining({
            resolution: { state: "unavailable", reason: expect.any(String) },
          }),
        );
        expect(sections(result, "intent-record")).toHaveLength(0);
        expect(sections(result, "intent-unlinked")).toContainEqual(
          expect.objectContaining({ source: expect.objectContaining({ id: "orphan" }) }),
        );
        expect(sections(result, "intent-uncertain")).toContainEqual(
          expect.objectContaining({ source: expect.objectContaining({ id: "broken" }) }),
        );
        for (const operation of operations) expect(operation).not.toHaveBeenCalled();
        expect(JSON.stringify(result)).not.toContain(directory);
      } finally {
        for (const operation of operations) operation.mockRestore();
      }
    },
    structreeDefinitions,
    undefined,
    { strictReadOnly: true },
  );
});
