import { expect, spyOn, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import { withPublicationFixture } from "../../../../test/helpers/workflow-publication-fixture.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { planProgress } from "../../progress/mutations.ts";
import { createTask, createTaskQueue } from "../../progress/queue/mutations.ts";
import { fsWorkItemDependency } from "../../progress/schemas.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { ProjectViewLinksSchema } from "../../structree/schemas/project.ts";
import { contextResultBytes } from "../context.ts";
import { boundedContextBundle, ContextBundleRequestSchema } from "../context-bundle.ts";
import { captureDiscovery } from "../discovery.ts";
import { boundedProjectContext } from "../project-context.ts";
import { registerWorkflowHostContext } from "../workflow-profiles.ts";
import type { DiscoveryEntryInput } from "../workflow-record-schemas.ts";
import { workflowWorkspaceId } from "../workspace-identity.ts";

const observedAt = "2026-11-27T12:00:00.000Z";
interface ProjectBundle {
  readonly project: { readonly id: string; readonly checksum: string };
  readonly observation: { readonly id: string | null; readonly complete: boolean };
  readonly sections: readonly Record<string, unknown>[];
  readonly budget: { readonly usedBytes: number };
  readonly omissions: Readonly<Record<string, number>>;
}
function bundle(result: CallToolResult): ProjectBundle {
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toHaveProperty("kind", "project");
  return result.structuredContent as unknown as ProjectBundle;
}
const question = (id: string): DiscoveryEntryInput => ({
  id,
  revisionId: `${id}-1`,
  kind: "question",
  epistemic: "agent-proposal",
  text: `Resolve ${id}?`,
  sources: [{ kind: "agent", reference: "Scoped interview" }],
  contradicts: [],
  resolution: "unresolved",
});
async function project(facade: ObjectFacade, id: string, parent: string | null = null) {
  return facade.create(
    "project",
    fieldsObject("project", { id, name: id, title: id, relations: { partOf: parent } }),
  );
}
async function relatedWork(facade: ObjectFacade, projectId: string, name: string) {
  const planned = await planProgress(facade, {
    name,
    title: name,
    outcome: "Resolve recorded architecture questions",
  });
  const stored = completeWorkItem(await facade.get("work_item", planned.id));
  await facade.update(
    "work_item",
    planned.id,
    {
      ...stored.object,
      intentRefs: [
        { id: "project-intent", role: "investigates", target: { type: "project", id: projectId } },
      ],
    },
    stored.body,
    stored.checksum,
  );
  return planned.id;
}

test("project ID resumes descendants, explicit work relationships, current discovery and typed views through MCP", async () => {
  await withObjectFieldsClient(async ({ framework, client }) => {
    await project(framework, "route-speaker");
    await project(framework, "placement", "route-speaker");
    const failover = await project(framework, "failover", "route-speaker");
    await project(framework, "unrelated");
    await framework.update(
      "project",
      "failover",
      {
        ...failover.object,
        viewLinks: [
          { id: "architecture", modelId: "routing", viewId: "overview", label: "Architecture" },
          { id: "failover", modelId: "routing", viewId: "failover", label: "Failover" },
        ],
      },
      failover.body,
      failover.checksum,
    );
    const ownerId = await relatedWork(framework, "placement", "placement-discovery");
    const unrelated = await planProgress(framework, {
      name: "unrelated-owner",
      title: "Unrelated",
      outcome: "Other scope",
      dependencies: [fsWorkItemDependency(ownerId)],
    });
    const queue = await createTaskQueue(framework, {
      requestId: "queue",
      projectId: "failover",
      name: "failover-queue",
      title: "Failover",
    });
    const task = await createTask(framework, {
      requestId: "task",
      queueId: queue.receipt.id,
      name: "failover-task",
      title: "Failover ownership",
      description: "Decide failover",
    });
    const captured = await client.callTool({
      name: "discovery_capture",
      arguments: {
        ownerId,
        requestId: "interview",
        entries: [
          question("placement"),
          question("answered"),
          {
            ...question("answer"),
            kind: "answer",
            questionId: "answered",
            resolution: "answered",
            epistemic: "user-requirement",
            text: "Keep source storage local.",
            sources: [{ kind: "user", reference: "Interview message 4" }],
          },
          {
            ...question("accepted"),
            kind: "conclusion",
            epistemic: "accepted-decision",
            resolution: "resolved",
            text: "Retain source authority.",
            sources: [{ kind: "document", reference: "Decision note" }],
          },
        ],
      },
    });
    expect(captured.isError).not.toBe(true);
    expect(captured.structuredContent).toHaveProperty("count", 4);
    const read = await client.callTool({
      name: "context_bundle",
      arguments: { projectId: "route-speaker", observedAt, maxBytes: 16384 },
    });
    const value = bundle(read);
    expect(
      value.sections
        .filter((section) => section.kind === "project")
        .map((section) => section.id)
        .sort(),
    ).toEqual(["failover", "placement", "route-speaker"]);
    expect(value.sections.filter((section) => section.kind === "work-owner")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: ownerId,
          membership: [
            expect.objectContaining({ relationship: "related", projectId: "placement" }),
          ],
        }),
        expect.objectContaining({
          id: task.receipt.id,
          membership: [
            expect.objectContaining({
              relationship: "owned",
              projectId: "failover",
              queueId: queue.receipt.id,
            }),
          ],
        }),
      ]),
    );
    expect(value.sections.some((section) => section.id === unrelated.id)).toBe(false);
    expect(value.sections.filter((section) => section.kind === "open-question")).toHaveLength(1);
    expect(value.sections.find((section) => section.kind === "open-question")).toHaveProperty(
      "question.id",
      "placement",
    );
    expect(value.sections.find((section) => section.kind === "accepted-decision")).toMatchObject({
      approvalVerified: false,
      entry: { sources: [{ kind: "document", reference: "Decision note" }] },
    });
    expect(
      value.sections
        .filter((section) => section.kind === "view-reference")
        .map((section) => section.viewId),
    ).toEqual(["overview", "failover"]);
    expect(value.sections.find((section) => section.kind === "view-reference")).toHaveProperty(
      "resolution.state",
      "unavailable",
    );
    expect(read.structuredContent).toHaveProperty("consistency.snapshot", false);
    expect(read.structuredContent).toHaveProperty("observation.authority", "lookup-only");
    expect(value.budget.usedBytes).toBe(contextResultBytes(read));
    expect(contextResultBytes(read)).toBeLessThanOrEqual(16384);
    const narrow = bundle(
      await boundedProjectContext(framework, {
        projectId: "route-speaker",
        includeDescendants: false,
      }),
    );
    expect(narrow.sections.filter((section) => section.kind === "project")).toHaveLength(1);
    expect(narrow.sections.some((section) => section.kind === "work-owner")).toBe(false);
  });
});

test("project byte bounds include metadata and preserve whole sourced assertions", async () => {
  await withPublicationFixture(async ({ framework }) => {
    await project(framework, "budget");
    const ownerId = await relatedWork(framework, "budget", "budget-owner");
    const entries = Array.from({ length: 12 }, (_, index) => ({
      ...question(`question-${index}`),
      text: `Do not assume acceptance. ${'"日本語 🧪" '.repeat(100)}`,
    }));
    await captureDiscovery(framework, { ownerId, requestId: "budget-capture", entries });
    for (const maxBytes of [1024, 2048, 4096, 16384]) {
      const result = await boundedProjectContext(
        framework,
        { projectId: "budget", maxBytes, observedAt },
        { meta: { host: "bounded-test" } },
      );
      expect(contextResultBytes(result)).toBeLessThanOrEqual(maxBytes);
      if (result.isError) {
        expect(result.structuredContent).toHaveProperty(
          "error.code",
          "CONTEXT_IDENTITY_EXCEEDS_BUDGET",
        );
        continue;
      }
      const value = bundle(result);
      expect(value.budget.usedBytes).toBe(contextResultBytes(result));
      expect(value.omissions.questions).toBeGreaterThan(0);
      for (const section of value.sections.filter((section) => section.kind === "open-question")) {
        const current = section.question as DiscoveryEntryInput;
        expect(entries.find((entry) => entry.id === current.id)?.text).toBe(current.text);
      }
    }
    const oversized = await boundedProjectContext(
      framework,
      { projectId: "budget", maxBytes: 1024 },
      { meta: { oversized: "x".repeat(2000) } },
    );
    expect(oversized.isError).toBe(true);
    expect(contextResultBytes(oversized)).toBeLessThanOrEqual(1024);
  });
});

test("project observation detects a newly created child although the project checksum is unchanged", async () => {
  await withPublicationFixture(async ({ framework }) => {
    await project(framework, "parent");
    const before = bundle(await boundedProjectContext(framework, { projectId: "parent" }));
    const original = framework.list.bind(framework);
    let projectReads = 0;
    const list = spyOn(framework, "list").mockImplementation(async (type, options, signal) => {
      if (type === "project" && ++projectReads === 2)
        await project(framework, "new-child", "parent");
      return original(type, options, signal);
    });
    try {
      const during = await boundedProjectContext(framework, { projectId: "parent" });
      expect(during.structuredContent).toHaveProperty("consistency.state", "changed");
      expect(during.structuredContent).toHaveProperty("coverage.complete", false);
    } finally {
      list.mockRestore();
    }
    const after = bundle(await boundedProjectContext(framework, { projectId: "parent" }));
    expect(after.project.checksum).toBe(before.project.checksum);
    expect(after.observation.id).not.toBe(before.observation.id);
    expect(after.sections).toContainEqual(
      expect.objectContaining({ kind: "project", id: "new-child" }),
    );
  });
});

test("incomplete source discovery is unknown coverage and project cycles terminate explicitly", async () => {
  await withPublicationFixture(async ({ framework }) => {
    const first = await project(framework, "first");
    await project(framework, "second", "first");
    await framework.update(
      "project",
      "first",
      { ...first.object, relations: { partOf: "second" } },
      first.body,
      first.checksum,
    );
    const original = framework.list.bind(framework);
    const list = spyOn(framework, "list").mockImplementation(async (type, options, signal) => {
      const page = await original(type, options, signal);
      return type === "work_item"
        ? {
            ...page,
            complete: false as const,
            total: null,
            observedCount: page.objects.length,
            continuation: null,
            issues: [{ code: "UNREADABLE", path: "unknown.md", message: "Source unavailable" }],
          }
        : page;
    });
    try {
      const result = await boundedProjectContext(framework, { projectId: "first" });
      expect(result.structuredContent).toHaveProperty("coverage.complete", false);
      expect(result.structuredContent).toHaveProperty("consistency.snapshot", false);
      expect(result.structuredContent).toHaveProperty(
        "diagnostics",
        expect.arrayContaining([
          expect.objectContaining({ code: "PROJECT_HIERARCHY_CYCLE" }),
          expect.objectContaining({ code: "SOURCE_INVENTORY_INCOMPLETE", type: "work_item" }),
        ]),
      );
    } finally {
      list.mockRestore();
    }
  });
});

test("strict read-only project references need no diagram runtime and workspace pointers are host scoped", async () => {
  await withPublicationFixture(async ({ framework, directory }) => {
    const stored = await project(framework, "read-only");
    await framework.update(
      "project",
      "read-only",
      { ...stored.object, viewLinks: [{ id: "all", modelId: "architecture", viewId: "@all" }] },
      stored.body,
      stored.checksum,
    );
    const expectedWorkspace = workflowWorkspaceId(framework);
    registerWorkflowHostContext(framework, {
      config: framework.config,
      projectRoot: directory,
      profile: "strict-read-only",
      reconciliation: "none",
    });
    const mutate = spyOn(framework, "mutate");
    try {
      const result = await boundedProjectContext(framework, { projectId: "read-only" });
      expect(result.structuredContent).toHaveProperty("workspaceId", expectedWorkspace);
      expect(
        bundle(result).sections.find((section) => section.kind === "view-reference"),
      ).toMatchObject({
        modelId: "architecture",
        viewId: "@all",
        virtual: true,
        resolution: { state: "unavailable" },
      });
      expect(mutate).not.toHaveBeenCalled();
    } finally {
      mutate.mockRestore();
    }
    registerWorkflowHostContext(framework, {
      config: { ...framework.config, root: `${directory}/different-source` },
      projectRoot: directory,
      reconciliation: "none",
    });
    expect(workflowWorkspaceId(framework)).not.toBe(expectedWorkspace);
  });
});

test("selector and view-link schemas reject ambiguous identity while work context stays compatible", async () => {
  expect(() =>
    Schema.decodeUnknownSync(ContextBundleRequestSchema, { onExcessProperty: "error" })({
      id: "work",
      projectId: "project",
    }),
  ).toThrow();
  expect(() =>
    Schema.decodeUnknownSync(ProjectViewLinksSchema)([
      { id: "same", modelId: "model", viewId: "one" },
      { id: "same", modelId: "model", viewId: "two" },
    ]),
  ).toThrow();
  expect(() =>
    Schema.decodeUnknownSync(ProjectViewLinksSchema)([
      { id: "path", modelId: "../model.yaml", viewId: "one" },
    ]),
  ).toThrow();
  await withPublicationFixture(async ({ framework }) => {
    const work = await planProgress(framework, {
      name: "legacy",
      title: "Legacy",
      outcome: "Keep existing handoff",
    });
    const result = await boundedContextBundle(framework, { id: work.id, maxBytes: 4096 });
    expect(result.structuredContent).toHaveProperty("work.id", work.id);
    expect(result.structuredContent).not.toHaveProperty("kind");
  });
});
