import { expect, spyOn, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { withObjectFieldsClient } from "../../../../test/helpers/object-fields-fixture.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { rememberMemory } from "../../memory/workflows-write.ts";
import { createPlanningNode, planProgress } from "../../progress/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { boundedSessionContext, contextResultBytes } from "../context.ts";

const observedAt = "2026-11-06T15:00:00.000Z";

interface BundleView {
  readonly budget: { readonly maxBytes: number; readonly usedBytes: number };
  readonly diagnostics: readonly Record<string, unknown>[];
  readonly sections: readonly { readonly kind: string; readonly [key: string]: unknown }[];
  readonly omissions: Readonly<Record<string, number>>;
  readonly work: { readonly id: string; readonly nextAction?: string; readonly checksum: string };
}

function bundle(result: CallToolResult): BundleView {
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toHaveProperty("version", 1);
  return result.structuredContent as unknown as BundleView;
}

test("bounded context measures the complete serialized UTF-8 tool result, including escaped and multibyte text", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const planned = await planProgress(framework, {
      name: "bounded-context",
      title: "Inspect résumé and 日本語 context",
      outcome: "Preserve whole conditions and explicit omissions.",
      acceptance: Array.from(
        { length: 12 },
        (_, index) => `Condition ${index}: ${'"é界" '.repeat(100)}`,
      ),
      nextAction: "Inspect the relevant criterion before editing.",
    });
    const stored = completeWorkItem(await framework.get("work_item", planned.id));
    const body = Array.from(
      { length: 8 },
      (_, index) =>
        `## Section ${index}\n${"Do not treat a hypothesis as accepted. 日本語 🧪\n".repeat(100)}`,
    ).join("\n");
    await framework.update("work_item", planned.id, stored.object, body, stored.checksum);
    for (const maxBytes of [1024, 1536, 4096, 16384]) {
      const result = await boundedSessionContext(
        framework,
        { id: planned.id, maxBytes, observedAt },
        { projectRoot: directory },
      );
      const value = bundle(result);
      expect(result.content).toEqual([]);
      expect(contextResultBytes(result)).toBeLessThanOrEqual(maxBytes);
      expect(value.budget.usedBytes).toBe(contextResultBytes(result));
      expect(value.work.nextAction).toBe("Inspect the relevant criterion before editing.");
      expect(value.omissions.body).toBeGreaterThan(0);
      for (const section of value.sections.filter((section) => section.kind === "acceptance")) {
        if (typeof section.text !== "string")
          throw new Error("Expected a complete acceptance string.");
        expect(planned.acceptance).toContain(section.text);
      }
    }
  });
});

test("omitting the knowledge query performs no memory scan and never claims memory absence", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const planned = await planProgress(framework, {
      name: "targeted-context",
      title: "Task",
      outcome: "Known work",
    });
    const list = spyOn(framework, "list");
    const search = spyOn(framework, "search");
    const update = spyOn(framework, "update");
    try {
      const result = await boundedSessionContext(framework, {
        id: planned.id,
        maxBytes: 4096,
        observedAt,
      });
      bundle(result);
      expect(result.structuredContent).toHaveProperty("knowledgeStatus", "not-requested");
      expect(list).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    } finally {
      list.mockRestore();
      search.mockRestore();
      update.mockRestore();
    }
  });
});

test("a narrow memory query returns authored source revisions and provenance without model calls", async () => {
  await withObjectFieldsClient(async ({ framework, directory }) => {
    const planned = await planProgress(framework, {
      name: "recall-context",
      title: "Task",
      outcome: "Recall exact guidance",
    });
    const memory = await rememberMemory(framework, {
      name: "capture-lesson",
      title: "Capture lesson",
      body: "Capture exact source provenance.",
      status: "active",
    });
    await rememberMemory(framework, {
      name: "capture-hypothesis",
      title: "Capture hypothesis",
      body: "Capture speculation is not settled truth.",
    });
    const search = spyOn(framework, "search");
    try {
      const result = await boundedSessionContext(
        framework,
        { id: planned.id, query: "capture", maxBytes: 16384, observedAt },
        { projectRoot: directory },
      );
      const value = bundle(result);
      expect(result.structuredContent).toHaveProperty("knowledgeStatus", "recalled");
      expect(value.sections.filter((section) => section.kind === "memory")).toEqual([
        expect.objectContaining({
          id: memory.stored.object.id,
          checksum: memory.stored.checksum,
          path: memory.stored.path,
          status: "active",
          confidence: "low",
        }),
      ]);
      expect(search).not.toHaveBeenCalled();
    } finally {
      search.mockRestore();
    }
  });
});

test("source changes during assembly are disclosed even when the last reread matches the later revision", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const planned = await planProgress(framework, {
      name: "changing-context",
      title: "Task",
      outcome: "Observe races",
    });
    let reads = 0;
    const racing: ObjectFacade = new Proxy(framework, {
      get(target, key) {
        if (key === "get")
          return async (...args: Parameters<ObjectFacade["get"]>) => {
            const stored = await target.get(...args);
            if (args[0] === "work_item" && args[1] === planned.id && ++reads > 1)
              return { ...stored, checksum: "f".repeat(64) };
            return stored;
          };
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const result = await boundedSessionContext(racing, {
      id: planned.id,
      maxBytes: 4096,
      observedAt,
    });
    bundle(result);
    expect(result.structuredContent).toMatchObject({
      consistency: { state: "changed", changed: 1, snapshot: false },
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: "SOURCE_CHANGED_DURING_CONTEXT" }),
      ]),
    });
  });
});

test("small and unsupported budgets return small explicit errors before reading sources", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const get = spyOn(framework, "get");
    try {
      for (const maxBytes of [0, 1, 1023]) {
        const result = await boundedSessionContext(framework, { id: "not-read", maxBytes });
        expect(result).toMatchObject({
          isError: true,
          structuredContent: { error: { code: "CONTEXT_BUDGET_TOO_SMALL" } },
        });
        expect(contextResultBytes(result)).toBeLessThan(256);
      }
      expect(
        (await boundedSessionContext(framework, { id: "not-read", maxBytes: 1048577 })).isError,
      ).toBe(true);
      expect(get).not.toHaveBeenCalled();
    } finally {
      get.mockRestore();
    }
  });
});

test("input repair metadata is budgeted and oversized metadata produces an explicit bounded error", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const planned = await planProgress(framework, {
      name: "metadata-context",
      title: "Task",
      outcome: "Measure all metadata",
    });
    const meta = {
      "object-mcp/input-repair": {
        repairs: [{ kind: "coercion", path: "maxBytes", before: "4096", after: 4096 }],
      },
    };
    const result = await boundedSessionContext(
      framework,
      { id: planned.id, maxBytes: 4096, observedAt },
      { meta },
    );
    expect(bundle(result).budget.usedBytes).toBe(contextResultBytes(result));
    expect(result._meta).toEqual(meta);
    expect(contextResultBytes(result)).toBeLessThanOrEqual(4096);
    const tooLarge = await boundedSessionContext(
      framework,
      { id: planned.id, maxBytes: 1024, observedAt },
      { meta: { repair: "x".repeat(5000) } },
    );
    expect(tooLarge).toHaveProperty("isError", true);
    expect(tooLarge.structuredContent).toHaveProperty(
      "error.code",
      "CONTEXT_IDENTITY_EXCEEDS_BUDGET",
    );
    expect(JSON.stringify(tooLarge)).toContain("repair details are omitted");
    expect(contextResultBytes(tooLarge)).toBeLessThanOrEqual(1024);
  });
});

test("both context_bundle and session_context maxBytes preserve the complete MCP result budget", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    const planned = await planProgress(framework, {
      name: "mcp-context",
      title: "Task",
      outcome: "Bound the MCP boundary",
    });
    for (const name of ["context_bundle", "session_context"]) {
      const result = await client.callTool({
        name,
        arguments: { id: planned.id, maxBytes: 4096, observedAt },
      });
      expect(result.isError).not.toBe(true);
      expect(result.content).toEqual([]);
      expect(result.structuredContent).toHaveProperty(
        "budget.usedBytes",
        contextResultBytes(result),
      );
      expect(contextResultBytes(result)).toBeLessThanOrEqual(4096);
    }
    const repaired = await client.callTool({
      name: "session_context",
      arguments: { id: planned.id, maxBytes: "4096", observedAt },
    });
    expect(repaired.isError).not.toBe(true);
    expect(repaired._meta).toHaveProperty("object-mcp/input-repair");
    expect(repaired.structuredContent).toHaveProperty(
      "budget.usedBytes",
      contextResultBytes(repaired),
    );
    expect(contextResultBytes(repaired)).toBeLessThanOrEqual(4096);
  });
});

test("a typed milestone dependency renders as the milestone when a work_item shares its id", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    await createPlanningNode(framework, {
      requestId: "shared-gate-mile",
      type: "planning_milestone",
      name: "shared-gate",
      title: "Milestone gate",
    });
    await planProgress(framework, {
      name: "shared-gate",
      title: "Work gate",
      outcome: "Same id, different type",
    });
    const dependent = await planProgress(framework, {
      name: "dependent-context",
      title: "Dependent",
      outcome: "Wait for the milestone",
      dependencies: [
        { targetType: "planning_milestone", targetId: "shared-gate", type: "FS", lagDays: 0 },
      ],
    });
    const value = bundle(
      await boundedSessionContext(framework, {
        id: dependent.id,
        maxBytes: 16384,
        observedAt,
      }),
    );
    const dependencies = value.sections.filter((section) => section.kind === "dependency");
    expect(dependencies).toEqual([
      expect.objectContaining({
        targetType: "planning_milestone",
        title: "Milestone gate",
        source: expect.objectContaining({ type: "planning_milestone", id: "shared-gate" }),
      }),
    ]);
  });
});

test("a missing typed milestone dependency is a diagnostic, never the same-id work_item", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    await planProgress(framework, {
      name: "absent-mile",
      title: "Work with the milestone id",
      outcome: "Must not be substituted",
    });
    const dependent = await planProgress(framework, {
      name: "dependent-missing",
      title: "Dependent",
      outcome: "Wait for a milestone that does not exist",
      dependencies: [
        { targetType: "planning_milestone", targetId: "absent-mile", type: "FS", lagDays: 0 },
      ],
    });
    const value = bundle(
      await boundedSessionContext(framework, {
        id: dependent.id,
        maxBytes: 16384,
        observedAt,
      }),
    );
    expect(value.sections.filter((section) => section.kind === "dependency")).toEqual([]);
    expect(value.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "DEPENDENCY_UNAVAILABLE",
        id: "absent-mile",
        targetType: "planning_milestone",
      }),
    );
  });
});
