import { expect, spyOn, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import {
  fieldsObject,
  timestamp,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { structreeDefinitions } from "../../structree/registry.ts";
import { contextResultBytes } from "../context.ts";
import { boundedContextBundle } from "../context-bundle.ts";

const query = { projectId: "delivery", includeIntent: true, observedAt: timestamp };
const hierarchy = { partOf: null, dependsOn: [] };
async function project(facade: ObjectFacade) {
  await facade.create("project", fieldsObject("project", { id: "delivery" }));
}
function sections(result: CallToolResult, kind: string) {
  expect(result.isError).not.toBe(true);
  const payload = result.structuredContent;
  const value =
    typeof payload === "object" && payload !== null && "sections" in payload
      ? payload.sections
      : undefined;
  expect(Array.isArray(value)).toBe(true);
  return Array.isArray(value)
    ? value.filter(
        (entry: unknown) =>
          entry !== null && typeof entry === "object" && "kind" in entry && entry.kind === kind,
      )
    : [];
}

test("source errors and paging are reported independently of a UTF-8 response budget", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    await project(framework);
    const prr = await framework.create(
      "prr",
      fieldsObject("prr", {
        id: "record",
        requirements: { scope: "保留範囲".repeat(300), status: "proposed" },
        relations: { ...hierarchy, project: "delivery" },
      }),
    );
    const unavailableIndex = spyOn(framework, "status").mockImplementation(() => {
      throw new Error("Derived index unavailable");
    });
    const original = framework.list.bind(framework);
    const list = spyOn(framework, "list").mockImplementation(async (type, options, signal) => {
      if (type === "feature")
        return {
          objects: [],
          complete: false,
          total: null,
          observedCount: 0,
          continuation: null,
          issues: [{ code: "UNREADABLE", path: "features/hidden.md", message: "Unreadable" }],
        };
      if (type === "prr")
        return {
          objects: Array.from({ length: 200 }, (_, index) => ({
            ...prr,
            object: { ...prr.object, id: `record-${index}` },
          })),
          complete: true,
          total: 250,
          continuation: null,
        };
      return original(type, options, signal);
    });
    try {
      const result = await boundedContextBundle(framework, { ...query, maxBytes: 8192 });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toHaveProperty("coverage.intent.complete", false);
      expect(result.structuredContent).toHaveProperty(
        "omissions.intentRecords",
        200 - sections(result, "intent-record").length,
      );
      expect(sections(result, "intent-record").length).toBeLessThan(80);
      expect(contextResultBytes(result)).toBeLessThanOrEqual(8192);
      expect(result.structuredContent).toHaveProperty(
        "budget.usedBytes",
        contextResultBytes(result),
      );
      expect(sections(result, "intent-source-coverage")).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: "prr", complete: false, scanned: 200, total: 250 }),
          expect.objectContaining({ type: "feature", complete: false, scanned: 0, total: null }),
        ]),
      );
      const generous = await boundedContextBundle(framework, { ...query, maxBytes: 1048576 });
      expect(sections(generous, "intent-record")).toHaveLength(80);
      expect(generous.structuredContent).toHaveProperty("omissions.intentRecords", 120);
    } finally {
      list.mockRestore();
      unavailableIndex.mockRestore();
    }
  }, structreeDefinitions);
});

test("relation limits retain verified PRR ownership on a Structree-only host", async () => {
  await withObjectFieldsClient(async ({ framework, client }) => {
    await project(framework);
    await framework.create(
      "prr",
      fieldsObject("prr", {
        id: "bounded",
        requirements: { scope: "Do not infer missing dependency revisions", status: "proposed" },
        relations: {
          ...hierarchy,
          project: "delivery",
          dependsOn: Array.from({ length: 260 }, (_, index) => `missing-${index}`),
        },
      }),
    );
    const result = await client.callTool({
      name: "context_bundle",
      arguments: { ...query, maxBytes: 1048576 },
    });
    expect(sections(result, "intent-record")).toContainEqual(
      expect.objectContaining({
        source: expect.objectContaining({ type: "prr", id: "bounded" }),
        projectIds: ["delivery"],
      }),
    );
    expect(sections(result, "intent-relation")).toContainEqual(
      expect.objectContaining({
        from: { type: "prr", id: "bounded" },
        to: { type: "prr", id: "missing-0" },
        direction: "outgoing",
        resolution: "unobserved",
      }),
    );
    expect(result.structuredContent).toHaveProperty("coverage.intent.sourceComplete", true);
    expect(result.structuredContent).toHaveProperty("coverage.intent.complete", false);
    expect(result.structuredContent).toHaveProperty("omissions.intentRelationScan", 5);
    expect(result.structuredContent).toHaveProperty("omissions.intentRelations", 96);
    expect(sections(result, "source-coverage")).toContainEqual(
      expect.objectContaining({
        type: "work_item",
        scanned: 0,
        total: null,
        complete: false,
      }),
    );
  }, structreeDefinitions);
});
