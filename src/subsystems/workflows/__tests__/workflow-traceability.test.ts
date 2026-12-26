import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { isolatedHomeTest } from "../../../../test/helpers/isolated-home.ts";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import { planProgress } from "../../progress/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { type WorkIntentReference, WorkIntentReferencesSchema } from "../contracts.ts";
import {
  guardIntentReferences,
  inspectWorkTraceability,
  reverseIntentReferences,
  withIntentRefs,
} from "../traceability.ts";
import { registerTraceabilityTools } from "../traceability-mcp.ts";

function criterionObject(id = "criterion-1") {
  return fieldsObject("scenario_acceptance_criteria", {
    id,
    name: id,
    title: "Preserve interrupted answers",
    description: "Prior answers survive a resumed interview",
    relations: { scenario: "interview", dependsOn: [] },
  });
}

const reference = (target = "criterion-1"): WorkIntentReference => ({
  id: "implements-resume",
  role: "implements",
  target: { type: "scenario_acceptance_criteria", id: target },
});

test("typed references round-trip, resolve real sources, and support reverse lookup without claiming proof", async () => {
  await withObjectFieldsClient(
    async ({ framework }) => {
      const target = await framework.create(
        "scenario_acceptance_criteria",
        criterionObject(),
        "Given an earlier answer, resume without asking it again.",
      );
      const planned = await planProgress(framework, {
        title: "Resume interviews",
        outcome: "Keep prior context",
        acceptance: ["Known answers survive"],
      });
      const stored = completeWorkItem(await framework.get("work_item", planned.id));
      expect(stored.object).not.toHaveProperty("intentRefs");
      const refs = [{ ...reference(), expectedChecksum: target.checksum }];
      await guardIntentReferences(framework, refs);
      await framework.update(
        "work_item",
        stored.object.id,
        withIntentRefs(stored.object, refs),
        stored.body,
        stored.checksum,
      );
      const inspected = await inspectWorkTraceability(framework, stored.object.id);
      expect(inspected.complete).toBe(true);
      expect(inspected.coverageEstablished).toBe(false);
      expect(inspected.references[0]).toMatchObject({
        state: "resolved",
        source: { id: "criterion-1", checksum: target.checksum },
      });
      const reverse = await reverseIntentReferences(framework, { target: reference().target });
      expect(reverse.complete).toBe(true);
      expect(reverse.items.map((item) => item.id)).toEqual([stored.object.id]);
      expect(reverse.items[0]?.references).toEqual(refs);
      expect(reverse.coverageEstablished).toBe(false);
      expect(
        (await reverseIntentReferences(framework, { target: reference().target, role: "verifies" }))
          .items,
      ).toEqual([]);
    },
    undefined,
    undefined,
    { checksumGuard: true },
  );
});

test("reference roles, duplicate identities and duplicate edges are rejected before source mutation", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const planned = await planProgress(framework, {
      title: "Validate links",
      outcome: "Keep reference identities unambiguous",
    });
    const stored = completeWorkItem(await framework.get("work_item", planned.id));
    const good = reference();
    expect(() =>
      withIntentRefs(stored.object, [good, { ...good, target: { ...good.target, id: "other" } }]),
    ).toThrow("Invalid work-to-intent");
    expect(() => withIntentRefs(stored.object, [good, { ...good, id: "second-id" }])).toThrow(
      "Invalid work-to-intent",
    );
    const wrong = { ...good, role: "implements", target: { type: "adr", id: "decision" } };
    expect(Schema.is(WorkIntentReferencesSchema)([wrong])).toBe(false);
    expect(
      Schema.is(WorkIntentReferencesSchema)([
        { ...good, target: { type: "memory", id: "memory" } },
      ]),
    ).toBe(false);
    const linked = withIntentRefs(stored.object, [good]);
    expect(() => withIntentRefs(linked, [{ ...good, role: "verifies" }])).toThrow(
      "Invalid work-to-intent",
    );
    expect((await framework.get("work_item", planned.id)).checksum).toBe(stored.checksum);
  });
});

test("missing, invalid and ambiguous intent sources remain explicit uncertainty", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const planned = await planProgress(framework, {
      title: "Inspect target health",
      outcome: "Never invent coverage",
    });
    const stored = completeWorkItem(await framework.get("work_item", planned.id));
    await framework.update(
      "work_item",
      stored.object.id,
      withIntentRefs(stored.object, [reference()]),
      stored.body,
      stored.checksum,
    );
    expect((await inspectWorkTraceability(framework, stored.object.id)).references[0]?.state).toBe(
      "missing",
    );
    await expect(guardIntentReferences(framework, [reference()])).rejects.toMatchObject({
      code: "INTENT_REFERENCE_CONFLICT",
    });
    const target = await framework.create(
      "scenario_acceptance_criteria",
      criterionObject(),
      "The accepted condition.",
    );
    const filename = path.join(directory, "objects", target.path);
    const original = await readFile(filename, "utf8");
    await writeFile(filename, "---\nid: criterion-1\n---\nMissing required schema fields.\n");
    expect((await inspectWorkTraceability(framework, stored.object.id)).references[0]?.state).toBe(
      "partial",
    );
    await writeFile(filename, original);
    await writeFile(path.join(path.dirname(filename), "duplicate.md"), original);
    const ambiguous = await inspectWorkTraceability(framework, stored.object.id);
    expect(ambiguous.complete).toBe(false);
    expect(ambiguous.findings.some((finding) => finding.code === "AMBIGUOUS_TARGET")).toBe(true);
    expect(ambiguous.coverageEstablished).toBe(false);
  });
});

isolatedHomeTest(
  import.meta.path,
  "unreadable targets and changed target revisions never masquerade as resolved links",
  async () => {
    const external = await mkdtemp(path.join(tmpdir(), "dot-local-traceability-outside-"));
    try {
      await withObjectFieldsClient(async ({ framework, directory }) => {
        const target = await framework.create(
          "scenario_acceptance_criteria",
          criterionObject(),
          "Original contract",
        );
        const planned = await planProgress(framework, {
          title: "Trace changes",
          outcome: "Surface current source limitations",
        });
        const work = completeWorkItem(await framework.get("work_item", planned.id));
        const refs = [{ ...reference(), expectedChecksum: target.checksum }];
        await framework.update(
          "work_item",
          work.object.id,
          withIntentRefs(work.object, refs),
          work.body,
          work.checksum,
        );
        await framework.update(
          target.type,
          target.object.id,
          target.object,
          "Changed contract",
          target.checksum,
        );
        expect(
          (await inspectWorkTraceability(framework, work.object.id)).references[0]?.state,
        ).toBe("changed");
        const filename = path.join(directory, "objects", target.path);
        const outside = path.join(external, "outside.md");
        await writeFile(outside, await readFile(filename));
        await unlink(filename);
        await symlink(outside, filename);
        const unreadable = await inspectWorkTraceability(framework, work.object.id);
        expect(unreadable.references[0]?.state).toBe("unavailable");
        expect(unreadable.complete).toBe(false);
      });
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  },
);

test("reverse queries expose source pagination instead of claiming exhaustive matching items", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    await framework.create(
      "scenario_acceptance_criteria",
      criterionObject(),
      "Canonical condition",
    );
    for (const name of ["a", "b"]) {
      const planned = await planProgress(framework, {
        name,
        title: name,
        outcome: "Implement the same criterion",
      });
      const stored = completeWorkItem(await framework.get("work_item", planned.id));
      await framework.update(
        "work_item",
        stored.object.id,
        withIntentRefs(stored.object, [reference()]),
        stored.body,
        stored.checksum,
      );
    }
    const first = await reverseIntentReferences(framework, {
      target: reference().target,
      limit: 1,
    });
    expect(first.complete).toBe(false);
    expect(first.source).toMatchObject({ total: 2, observedCount: 1, continuation: { offset: 1 } });
    const second = await reverseIntentReferences(framework, {
      target: reference().target,
      limit: 1,
      offset: 1,
    });
    expect(second.items).toHaveLength(1);
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    expect(second.source.continuation).toBeNull();
    expect(second.complete).toBe(false);
    expect(second.coverageEstablished).toBe(false);
  });
});

isolatedHomeTest(
  import.meta.path,
  "reverse inventory stays incomplete when an unreadable work source may hide references",
  async () => {
    const external = await mkdtemp(path.join(tmpdir(), "dot-local-traceability-outside-"));
    try {
      await withObjectFieldsClient(async ({ framework, directory }) => {
        await framework.create(
          "scenario_acceptance_criteria",
          criterionObject(),
          "Canonical condition",
        );
        const paths: string[] = [];
        for (const name of ["readable-owner", "hidden-owner"]) {
          const planned = await planProgress(framework, {
            name,
            title: name,
            outcome: "Implement the criterion",
          });
          const stored = completeWorkItem(await framework.get("work_item", planned.id));
          const linked = await framework.update(
            "work_item",
            planned.id,
            withIntentRefs(stored.object, [reference()]),
            stored.body,
            stored.checksum,
          );
          paths.push(path.join(directory, "objects", linked.path));
        }
        const hiddenPath = paths[1]!;
        const bytes = await readFile(hiddenPath);
        const outside = path.join(external, "unreadable-work.md");
        await writeFile(outside, bytes);
        await unlink(hiddenPath);
        await symlink(outside, hiddenPath);

        const partial = await reverseIntentReferences(framework, { target: reference().target });
        expect(partial.items.map((item) => item.id)).toEqual(["readable-owner"]);
        expect(partial.source.offset).toBe(0);
        expect(partial.source.continuation).toBeNull();
        expect(partial.source.issues.length).toBeGreaterThan(0);
        expect(partial.complete).toBe(false);
        expect(partial.coverageEstablished).toBe(false);

        await unlink(hiddenPath);
        await writeFile(hiddenPath, bytes);
        const recovered = await reverseIntentReferences(framework, { target: reference().target });
        expect(recovered.complete).toBe(true);
        expect(recovered.items.map((item) => item.id).sort()).toEqual([
          "hidden-owner",
          "readable-owner",
        ]);
      });
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  },
);

test("MCP exposes source-backed traceability with strict typed input", async () => {
  await withObjectFieldsClient(
    async ({ framework, client }) => {
      await framework.create(
        "scenario_acceptance_criteria",
        criterionObject(),
        "Canonical condition",
      );
      const planned = await planProgress(framework, {
        title: "MCP traceability",
        outcome: "Readable typed contracts",
      });
      const stored = completeWorkItem(await framework.get("work_item", planned.id));
      await framework.update(
        "work_item",
        stored.object.id,
        withIntentRefs(stored.object, [reference()]),
        stored.body,
        stored.checksum,
      );
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toEqual(
        expect.arrayContaining([
          "progress_traceability",
          "intent_work_items",
          "progress_verification",
        ]),
      );
      const result = await client.callTool({
        name: "progress_traceability",
        arguments: { id: planned.id },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        complete: true,
        coverageEstablished: false,
      });
      const reverse = await client.callTool({
        name: "intent_work_items",
        arguments: { target: { type: "scenario_acceptance_criteria", id: "criterion-1" } },
      });
      expect(reverse.structuredContent).toHaveProperty("items.0.id", planned.id);
    },
    undefined,
    (facade) => {
      const server = new McpServer({ name: "traceability-test", version: "1" });
      registerTraceabilityTools(server, facade, { projectRoot: path.dirname(facade.config.root) });
      return server;
    },
  );
});
