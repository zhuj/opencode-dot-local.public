import { expect, test } from "bun:test";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  evidence,
  fieldsObject,
  type ObjectFieldsFixture,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import { workflowWorkspaceId } from "../workspace-identity.ts";

const goal = (id: string, project = "primary") => ({
  requestId: `capture-${id}`,
  attribution: "Reviewer, design note 7",
  target: {
    type: "project_goal",
    id,
    mode: "create",
    object: fieldsObject("project_goal", { id, relations: { project, partOf: null } }),
    body: "Proposed outcome",
  },
});

async function setup({ framework, client }: ObjectFieldsFixture) {
  const project = await framework.create("project", fieldsObject("project", { id: "primary" }));
  const binding = {
    workspaceId: workflowWorkspaceId(framework),
    projectId: project.object.id,
    projectChecksum: project.checksum,
  };
  const call = async (name: string, items: unknown[], overrides = {}) => {
    const result = await client.callTool({ name, arguments: { ...binding, items, ...overrides } });
    return result.structuredContent;
  };
  return { call, project };
}

test("ownerless preview compares explicit source revisions and caller conflicts without writing", async () => {
  await withObjectFieldsClient(async (fixture) => {
    const { call } = await setup(fixture);
    const { framework, directory } = fixture;
    const first = goal("one");
    const saved = await framework.create(first.target.type, first.target.object, "Old");
    const updated = {
      ...first,
      target: {
        ...first.target,
        mode: "revise",
        expectedChecksum: saved.checksum,
        object: { ...first.target.object, description: "Changed" },
      },
    };
    const before = (await readdir(directory, { recursive: true })).sort();
    expect(
      await call("intent_preview", [updated, { ...goal("two"), conflicts: ["Check scope"] }]),
    ).toMatchObject({
      persisted: false,
      items: [
        {
          requestId: "capture-one",
          status: "ready",
          matched: { type: "project_goal", id: "one", checksum: saved.checksum },
          fields: ["description"],
          bodyChanged: true,
          relations: [],
        },
        { status: "blocked", conflicts: ["Check scope"] },
      ],
    });
    expect((await readdir(directory, { recursive: true })).sort()).toEqual(before);
    expect((await framework.get("project_goal", "one")).checksum).toBe(saved.checksum);
    expect((await framework.list("work_item")).total).toBe(0);
    expect(await call("intent_apply", [updated])).toMatchObject({ items: [{ status: "saved" }] });
    expect((await framework.get("project_goal", "one")).body).toContain("Proposed outcome");
  });
});

test("item receipts survive partial apply, replay, changed sources and request misuse", async () => {
  await withObjectFieldsClient(async (fixture) => {
    const { call } = await setup(fixture);
    const one = goal("one");
    const batch = [one, goal("two", "other")];
    const result = await call("intent_apply", batch);
    expect(result).toMatchObject({
      partial: true,
      items: [{ status: "saved" }, { status: "blocked", code: "PROJECT_MISMATCH" }],
    });
    expect(await call("intent_apply", batch)).toEqual(result);
    expect(await call("intent_apply", [{ ...one, attribution: "Someone else" }])).toMatchObject({
      items: [{ status: "blocked", code: "IDEMPOTENCY_CONFLICT" }],
    });
    const saved = await fixture.framework.get("project_goal", "one");
    await fixture.framework.update("project_goal", "one", saved.object, "Later", saved.checksum);
    expect(await call("intent_apply", [one])).toMatchObject({
      items: [{ status: "stale", state: "changed-after-publication" }],
    });
    expect((await fixture.framework.list("project_goal")).total).toBe(1);
    expect((await fixture.framework.get("project_goal", "one")).body).toContain("Later");
  });
});

test("publication rechecks pinned references, prevents history loss and rejects duplicate batches", async () => {
  await withObjectFieldsClient(async (fixture) => {
    const { call } = await setup(fixture);
    const parent = goal("parent");
    const child = goal("child");
    const saved = await fixture.framework.create(
      "project_goal",
      { ...parent.target.object, evidences: [evidence] },
      "Original",
    );
    const item = {
      ...child,
      dependencies: [{ type: "project_goal", id: "parent", checksum: saved.checksum }],
      target: {
        ...child.target,
        object: { ...child.target.object, relations: { project: "primary", partOf: "parent" } },
      },
    };
    expect(await call("intent_preview", [item])).toMatchObject({
      items: [{ status: "ready", relations: ["project", "partOf"], impact: item.dependencies }],
    });
    expect(await call("intent_apply", [item, item])).toMatchObject({
      error: { code: "INVALID_INPUT" },
    });
    const revise = {
      ...parent,
      target: { ...parent.target, mode: "revise", expectedChecksum: saved.checksum },
    };
    expect(await call("intent_apply", [revise])).toMatchObject({
      items: [{ status: "blocked", code: "HISTORY_CONFLICT" }],
    });
    await fixture.framework.update("project_goal", "parent", saved.object, "Later", saved.checksum);
    expect(await call("intent_apply", [item, revise])).toMatchObject({
      items: [{ status: "stale" }, { status: "stale" }],
    });
    expect((await fixture.framework.list("project_goal")).total).toBe(1);
  });
});

test("contradictory dependency pins cannot authorize a write", async () => {
  await withObjectFieldsClient(async (fixture) => {
    const { call } = await setup(fixture);
    const parent = goal("parent");
    const saved = await fixture.framework.create("project_goal", parent.target.object);
    const child = goal("child");
    const dependency = { type: saved.type, id: "parent", checksum: saved.checksum };
    const item = {
      ...child,
      dependencies: [dependency, { ...dependency, checksum: "0".repeat(64) }],
      target: {
        ...child.target,
        object: { ...child.target.object, relations: { project: "primary", partOf: "parent" } },
      },
    };
    expect(await call("intent_apply", [item])).toMatchObject({
      items: [{ status: "blocked", code: "DUPLICATE_DEPENDENCY" }],
    });
    expect((await fixture.framework.list("project_goal")).total).toBe(1);
  });
});

test("routine publication rejects unproven acceptance, stale project, missing dependency and false emptiness", async () => {
  await withObjectFieldsClient(async (fixture) => {
    const { call } = await setup(fixture);
    const item = goal("proposal");
    expect(await call("intent_preview", [item])).toMatchObject({
      budget: { complete: true, maxBytes: 262144 },
    });
    const prr = (proof: object) => ({
      ...item,
      target: {
        ...item.target,
        type: "prr",
        object: fieldsObject("prr", {
          id: "proposal",
          requirements: { scope: "Test", status: "accepted", ...proof },
          relations: { project: "primary", partOf: null, dependsOn: [] },
        }),
      },
    });
    const dependent = {
      ...item,
      target: {
        ...item.target,
        object: { ...item.target.object, relations: { project: "primary", partOf: "missing" } },
      },
    };
    expect(await call("intent_preview", [prr({})])).toMatchObject({
      items: [{ status: "blocked" }],
    });
    const proven = prr({ acceptedAt: evidence.recordedAt, source: evidence.source });
    expect(await call("intent_apply", [proven])).toMatchObject({
      items: [{ status: "blocked", code: "APPROVAL_REQUIRED" }],
    });
    expect(await call("intent_apply", [dependent])).toMatchObject({
      items: [{ status: "blocked" }],
    });
    expect(await call("intent_apply", [item], { projectChecksum: "0".repeat(64) })).toMatchObject({
      items: [{ status: "stale" }],
    });
    expect(
      await call("intent_apply", [item], { workspaceId: `sha256:${"0".repeat(64)}` }),
    ).toMatchObject({
      items: [{ status: "blocked", code: "WORKSPACE_MISMATCH" }],
    });
    const nested = path.join(fixture.directory, "objects/objects/projects");
    await mkdir(nested, { recursive: true });
    await writeFile(path.join(nested, "misplaced.md"), "foreign");
    expect(await call("intent_apply", [item])).toMatchObject({
      items: [{ status: "blocked", code: "INCOMPLETE_VISIBILITY" }],
    });
    expect((await fixture.framework.list("prr")).total).toBe(0);
    expect((await fixture.framework.list("project_goal")).total).toBe(0);
  });
});

test("a pinned revision cannot authorize publication under retired owners or dependencies", async () => {
  await withObjectFieldsClient(async (fixture) => {
    const { call, project } = await setup(fixture);
    const retiredAt = "2026-12-01T00:00:00.000Z";
    const parent = await fixture.framework.create("project_goal", {
      ...goal("parent").target.object,
      retiredAt,
    });
    const child = goal("child");
    const blocked = { items: [{ status: "blocked", code: "LIFECYCLE_CONFLICT" }] };
    const item = {
      ...child,
      dependencies: [{ type: parent.type, id: "parent", checksum: parent.checksum }],
      target: {
        ...child.target,
        object: { ...child.target.object, relations: { project: "primary", partOf: "parent" } },
      },
    };
    expect(await call("intent_preview", [item])).toMatchObject(blocked);
    expect(await call("intent_apply", [item])).toMatchObject(blocked);
    const retired = await fixture.framework.update(
      "project",
      "primary",
      { ...project.object, retiredAt: new Date(retiredAt) },
      project.body,
      project.checksum,
    );
    const scope = { projectChecksum: retired.checksum };
    expect(await call("intent_preview", [child], scope)).toMatchObject(blocked);
    expect(await call("intent_apply", [child], scope)).toMatchObject(blocked);
    expect((await fixture.framework.list("project_goal")).total).toBe(1);
  });
});
