import "reflect-metadata";
import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DomainError,
  type ModelSnapshot,
  type PreparedChange,
  type PreparedChangeReceipt,
  type PreparedChangeResult,
} from "../contracts.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { preparedRequestHash } from "../prepared-changes.js";
import { ModelService } from "../service.js";
import { type AgentContext, AgentError, type AgentProposal } from "./contracts.js";
import {
  AgentProposalCoordinator,
  type AgentProposalObservation,
  type AgentProposalSource,
} from "./proposals.js";
import { AgentService } from "./service.js";

const hash = (value: string) => value.repeat(64);
function context(): AgentContext {
  return {
    modelId: "origin-model",
    viewId: "origin-view",
    viewName: "Origin view",
    revision: 1,
    checksum: hash("f"),
    freshness: "exact",
    capturedAt: new Date().toISOString(),
    nodeIds: ["selected-origin-node"],
  };
}
function agentService(journalPath = ":memory:"): AgentService {
  return new AgentService({
    workspaceId: "proposal-test",
    journalPath,
    profiles: [],
    createRuntime: async () => {
      throw new Error("No runtime is involved in explicit proposal review.");
    },
  });
}
function observation(
  prepared: PreparedChange,
  overrides: Partial<AgentProposalObservation> = {},
): AgentProposalObservation {
  return {
    input: {
      serverId: "dot-local",
      toolName: "diagram_preview_changes",
      arguments: { modelId: prepared.modelId, prepare: true },
    },
    result: { structuredContent: { preview: { valid: true, changeSet: prepared } } },
    sessionId: "session-a",
    runId: "run-a",
    context: context(),
    ...overrides,
  };
}
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fakeSource() {
  const createdAt = new Date().toISOString();
  const prepared: PreparedChange = {
    id: randomUUID(),
    workspaceId: hash("a"),
    modelId: "target-model",
    expectedRevision: 3,
    expectedChecksum: hash("b"),
    proposedRevision: 4,
    proposedChecksum: hash("c"),
    operationsDigest: hash("d"),
    validationDigest: hash("e"),
    createdAt,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    summary: {
      operationCount: 1,
      operationKinds: [{ kind: "createView", count: 1 }],
      totalChanges: 1,
      changes: [{ kind: "view", action: "create", id: "reviewed-view", label: "Reviewed view" }],
      omittedChanges: 0,
    },
  };
  const receipts = new Map<string, PreparedChangeReceipt>();
  let revision = prepared.expectedRevision;
  let checksum = prepared.expectedChecksum;
  const calls = { prepared: 0, apply: 0, receipt: 0, model: 0 };
  const commit = (
    requestId: string,
    projection: PreparedChangeResult["projection"] = { status: "pending", code: "INDEX_PENDING" },
  ): PreparedChangeResult => {
    const receipt: PreparedChangeReceipt = {
      requestId,
      payloadHash: preparedRequestHash(prepared.workspaceId, prepared.modelId, prepared.id),
      changeSetId: prepared.id,
      workspaceId: prepared.workspaceId,
      modelId: prepared.modelId,
      operationsDigest: prepared.operationsDigest,
      validationDigest: prepared.validationDigest,
      baseRevision: prepared.expectedRevision,
      baseChecksum: prepared.expectedChecksum,
      revision: prepared.proposedRevision,
      checksum: prepared.proposedChecksum,
      source: "committed",
      recordedAt: new Date().toISOString(),
      viewIds: ["reviewed-view"],
      omittedViewIds: 0,
    };
    receipts.set(requestId, receipt);
    revision = receipt.revision;
    checksum = receipt.checksum;
    return { receipt, replayed: false, projection };
  };
  const source: AgentProposalSource = {
    async getPreparedChange(_modelId, _id, options) {
      calls.prepared++;
      return {
        changeSet: structuredClone(prepared),
        ...(options?.includeOperations
          ? {
              operations: [{ kind: "createView", viewId: "reviewed-view", name: "Reviewed view" }],
              page: { offset: 0, total: 1, nextOffset: null },
            }
          : {}),
      };
    },
    async applyPreparedChanges(_id, input) {
      calls.apply++;
      return commit(input.requestId);
    },
    async getChangeReceipt(_id, requestId) {
      calls.receipt++;
      return structuredClone(receipts.get(requestId) ?? null);
    },
    async getModel() {
      calls.model++;
      return { document: { revision }, checksum } as ModelSnapshot;
    },
  };
  return { prepared, source, calls, receipts, commit };
}

async function withFake(
  run: (
    fixture: ReturnType<typeof fakeSource> & {
      coordinator: AgentProposalCoordinator;
      service: AgentService;
    },
  ) => Promise<void>,
) {
  const fake = fakeSource();
  const service = agentService();
  const coordinator = new AgentProposalCoordinator({
    source: fake.source,
    store: service.proposalStore(),
  });
  try {
    await run({ ...fake, coordinator, service });
  } finally {
    await coordinator.close();
    await service.close();
  }
}

test("only host-origin authoritative structured references are registered and the source defines the exact target", async () => {
  await withFake(async ({ prepared, source, coordinator, calls }) => {
    const ref = observation(prepared);
    expect(
      await coordinator.observeTool({ ...ref, input: { ...ref.input, serverId: "external" } }),
    ).toEqual([]);
    expect(
      await coordinator.observeTool({
        ...ref,
        result: { content: [{ type: "text", text: JSON.stringify(ref.result) }] },
      }),
    ).toEqual([]);
    expect(
      await coordinator.observeTool({ ...ref, sessionId: undefined, runId: undefined }),
    ).toEqual([]);
    expect(calls.prepared).toBe(0);
    const forgedMetadata = {
      ...prepared,
      operationsDigest: hash("0"),
      summary: { ...prepared.summary, changes: [] },
    };
    const [proposal] = await coordinator.observeTool({
      ...ref,
      result: { structuredContent: { preview: { valid: true, changeSet: forgedMetadata } } },
    });
    expect(proposal!.prepared.operationsDigest).toBe(prepared.operationsDigest);
    expect(proposal!.prepared.summary.changes).toHaveLength(1);
    expect(proposal!.context!.modelId).toBe("origin-model");
    expect(proposal!.modelId).toBe("target-model");
    expect((await coordinator.observeTool(ref))[0]!.id).toBe(proposal!.id);
    expect(coordinator.list()).toHaveLength(1);
    const original = source.getPreparedChange;
    source.getPreparedChange = async () => {
      throw new DomainError("PREPARED_CHANGE_NOT_FOUND", "Not retained.", [], 404);
    };
    await expect(
      coordinator.observeTool(observation({ ...prepared, id: randomUUID() }, { runId: "run-b" })),
    ).rejects.toMatchObject({ code: "PREPARED_CHANGE_NOT_FOUND" });
    expect(coordinator.list()).toHaveLength(1);
    source.getPreparedChange = original;
  });
});

test("concurrent review submissions dispatch once, reject stale versions, and retain independent source/projection outcomes", async () => {
  await withFake(async ({ prepared, source, calls, commit, coordinator }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    const [other] = await coordinator.observeTool(
      observation(prepared, { sessionId: "session-b", runId: "run-b" }),
    );
    const entered = deferred();
    const finish = deferred();
    source.applyPreparedChanges = async (_modelId, input) => {
      calls.apply++;
      entered.resolve();
      await finish.promise;
      return commit(input.requestId);
    };
    const input = {
      requestId: "review-submit",
      expectedVersion: proposal!.version,
      reviewDigest: proposal!.reviewDigest,
    };
    const first = coordinator.apply(proposal!.id, input);
    await entered.promise;
    expect((await coordinator.apply(proposal!.id, input)).state).toBe("applying");
    await expect(
      coordinator.apply(proposal!.id, { ...input, requestId: "different-submit" }),
    ).rejects.toMatchObject({ code: "PROPOSAL_CHANGED" });
    expect(() =>
      coordinator.reject(proposal!.id, {
        requestId: "reject-applying",
        expectedVersion: proposal!.version,
      }),
    ).toThrow();
    finish.resolve();
    const result = await first;
    expect(result).toMatchObject({
      state: "applied",
      receipt: { source: "committed" },
      projection: { status: "pending", code: "INDEX_PENDING" },
    });
    expect((await coordinator.apply(proposal!.id, input)).receipt).toEqual(result.receipt);
    expect(coordinator.list().find((item) => item.id === other!.id)!.receipt).toEqual(
      result.receipt,
    );
    expect(calls.apply).toBe(1);
    await expect(
      coordinator.apply(proposal!.id, { ...input, reviewDigest: hash("0") }),
    ).rejects.toMatchObject({ code: "ADMISSION_CONFLICT" });
  });
});

test("an immutable reference change is rejected before source dispatch", async () => {
  await withFake(async ({ prepared, calls, coordinator }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    prepared.operationsDigest = hash("0");
    const result = await coordinator.apply(proposal!.id, {
      requestId: "changed-reference",
      expectedVersion: proposal!.version,
      reviewDigest: proposal!.reviewDigest,
    });
    expect(result).toMatchObject({
      state: "unavailable",
      error: { code: "PROPOSAL_REFERENCE_CHANGED" },
    });
    expect(calls.apply).toBe(0);
  });
});

test("lost source acknowledgement is resolved by the durable receipt without another apply or a fresh projection claim", async () => {
  await withFake(async ({ prepared, source, calls, commit, coordinator }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    source.applyPreparedChanges = async (_id, input) => {
      calls.apply++;
      commit(input.requestId);
      throw new Error("Response was lost after durable commit.");
    };
    const result = await coordinator.apply(proposal!.id, {
      requestId: "lost-ack",
      expectedVersion: proposal!.version,
      reviewDigest: proposal!.reviewDigest,
    });
    expect(result).toMatchObject({
      state: "applied",
      receipt: { source: "committed" },
      projection: { status: "unknown" },
    });
    source.getPreparedChange = async () => {
      throw new DomainError("PREPARED_CHANGE_NOT_FOUND", "Preview retention expired.", [], 404);
    };
    const details = await coordinator.detail(proposal!.id);
    expect(details.proposal.receipt).toEqual(result.receipt);
    expect(details.details).toBeUndefined();
    expect((await coordinator.reconcile(proposal!.id)).state).toBe("applied");
    expect(calls.apply).toBe(1);
  });
});

test("an uncertain apply stays unresolved across a real journal restart and can only reconcile its original identity", async () => {
  const directory = await mkdtemp(join(tmpdir(), "agent-proposal-journal-"));
  const path = join(directory, "state.sqlite");
  let first: AgentService | undefined;
  let second: AgentService | undefined;
  let coordinator: AgentProposalCoordinator | undefined;
  let recovered: AgentProposalCoordinator | undefined;
  try {
    const fake = fakeSource();
    first = agentService(path);
    coordinator = new AgentProposalCoordinator({
      source: fake.source,
      store: first.proposalStore(),
    });
    const [proposal] = await coordinator.observeTool(observation(fake.prepared));
    fake.source.applyPreparedChanges = async () => {
      fake.calls.apply++;
      throw new Error("Connection closed during source work.");
    };
    const input = {
      requestId: "uncertain-apply",
      expectedVersion: proposal!.version,
      reviewDigest: proposal!.reviewDigest,
    };
    const unknown = await coordinator.apply(proposal!.id, input);
    expect(unknown.state).toBe("outcome_unknown");
    expect(unknown.applyRequestId).toBeTruthy();
    await coordinator.close();
    await first.close();
    second = agentService(path);
    recovered = new AgentProposalCoordinator({
      source: fake.source,
      store: second.proposalStore(),
    });
    expect((await recovered.apply(proposal!.id, input)).applyRequestId).toBe(
      unknown.applyRequestId,
    );
    const unresolved = await recovered.reconcile(proposal!.id);
    expect(unresolved.state).toBe("outcome_unknown");
    expect((await recovered.reconcile(proposal!.id)).version).toBe(unresolved.version);
    await expect(
      recovered.apply(proposal!.id, {
        ...input,
        requestId: "do-not-retry",
        expectedVersion: recovered.list()[0]!.version,
      }),
    ).rejects.toMatchObject({ code: "PROPOSAL_CHANGED" });
    expect(() =>
      recovered!.reject(proposal!.id, {
        requestId: "do-not-reject",
        expectedVersion: recovered!.list()[0]!.version,
      }),
    ).toThrow();
    expect(fake.calls.apply).toBe(1);
    const result = fake.commit(unknown.applyRequestId!);
    expect((await recovered.reconcile(proposal!.id)).receipt).toEqual(result.receipt);
    expect(fake.calls.apply).toBe(1);
  } finally {
    await coordinator?.close();
    await recovered?.close();
    await second?.close();
    await first?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("persisted applying is recovered as unknown and preview pagination preserves oversized-operation markers", async () => {
  await withFake(async ({ prepared, source, service, coordinator }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    const interrupted: AgentProposal = {
      ...proposal!,
      state: "applying",
      applyRequestId: "interrupted-source-identity",
      version: 2,
    };
    service.proposalStore().atomic(() => service.proposalStore().put(interrupted));
    await coordinator.close();
    const recovered = new AgentProposalCoordinator({ source, store: service.proposalStore() });
    try {
      expect(recovered.list()[0]).toMatchObject({
        state: "outcome_unknown",
        applyRequestId: "interrupted-source-identity",
      });
      let pageOptions: unknown;
      source.getPreparedChange = async (_model, _id, options) => {
        pageOptions = options;
        return {
          changeSet: prepared,
          operations: [],
          page: {
            offset: 0,
            total: 1,
            nextOffset: 1,
            oversizedOperation: { index: 0, bytes: 200_000 },
          },
        };
      };
      const result = await recovered.detail(proposal!.id, { offset: 0, limit: 1, maxBytes: 4096 });
      expect(pageOptions).toEqual({ offset: 0, limit: 1, maxBytes: 4096, includeOperations: true });
      expect(result.details!.page!.oversizedOperation).toEqual({ index: 0, bytes: 200_000 });
      expect(result.proposal.state).toBe("outcome_unknown");
      expect(result.details!.operations).toEqual([]);
    } finally {
      await recovered.close();
    }
  });
});

test("native commits are reread from source, update locally rejected cards, and preserve observed projection status", async () => {
  await withFake(async ({ prepared, source, coordinator, commit, calls }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    const rejected = coordinator.reject(proposal!.id, {
      requestId: "local-reject",
      expectedVersion: proposal!.version,
    });
    expect(rejected.state).toBe("rejected");
    const result = commit("native-agent-request");
    const changed = await coordinator.observeTool({
      sessionId: "session-a",
      runId: "run-a",
      input: {
        serverId: "dot-local",
        toolName: "diagram_apply_changes",
        arguments: {
          modelId: prepared.modelId,
          changeSetId: prepared.id,
          requestId: "native-agent-request",
        },
      },
      result: {
        structuredContent: { ...result, receipt: { ...result.receipt, checksum: hash("0") } },
      },
    });
    expect(changed[0]).toMatchObject({
      state: "applied",
      receipt: { checksum: prepared.proposedChecksum },
      projection: { status: "pending" },
    });
    expect(calls.apply).toBe(0);
    source.getPreparedChange = async () => {
      throw new DomainError("PREPARED_CHANGE_NOT_FOUND", "Preview expired.", [], 404);
    };
    const reread = await coordinator.observeTool({
      invocationId: "receipt-lookup",
      input: {
        serverId: "dot-local",
        toolName: "diagram_get_change_receipt",
        arguments: { modelId: prepared.modelId, requestId: "native-agent-request" },
      },
      result: { structuredContent: { receipt: result.receipt } },
    });
    expect(reread[0]!.receipt).toEqual(result.receipt);
  });
});

test("failed receipt recovery for a native attempt does not permit a different request to erase uncertainty", async () => {
  await withFake(async ({ prepared, source, coordinator }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    source.getChangeReceipt = async () => {
      throw new DomainError("SOURCE_RECOVERY_REQUIRED", "Recovery required.", [], 409);
    };
    const observeApply = (requestId: string, code: string) =>
      coordinator.observeTool({
        sessionId: "session-a",
        runId: "run-a",
        input: {
          serverId: "dot-local",
          toolName: "diagram_apply_changes",
          arguments: { modelId: prepared.modelId, changeSetId: prepared.id, requestId },
        },
        result: {
          isError: true,
          structuredContent: { error: { code, message: "Native source attempt failed." } },
        },
      });
    expect((await observeApply("native-uncertain", "COMMIT_OUTCOME_UNKNOWN"))[0]!.state).toBe(
      "outcome_unknown",
    );
    source.getChangeReceipt = async () => null;
    expect(await observeApply("another-native-attempt", "CONFLICT")).toEqual([]);
    expect(coordinator.list().find((item) => item.id === proposal!.id)).toMatchObject({
      state: "outcome_unknown",
      applyRequestId: "native-uncertain",
    });
  });
});

test("a concurrent uncertain native attempt remains unresolved when the editor attempt later receives a conflict", async () => {
  await withFake(async ({ prepared, source, coordinator }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    const entered = deferred();
    const finish = deferred();
    source.applyPreparedChanges = async () => {
      entered.resolve();
      await finish.promise;
      throw new DomainError("CONFLICT", "Another source write changed the base.", [], 409);
    };
    const applying = coordinator.apply(proposal!.id, {
      requestId: "editor-attempt",
      expectedVersion: proposal!.version,
      reviewDigest: proposal!.reviewDigest,
    });
    await entered.promise;
    const observed = await coordinator.observeTool({
      sessionId: "session-a",
      runId: "run-a",
      input: {
        serverId: "dot-local",
        toolName: "diagram_apply_changes",
        arguments: {
          modelId: prepared.modelId,
          changeSetId: prepared.id,
          requestId: "concurrent-native-attempt",
        },
      },
      result: {
        isError: true,
        structuredContent: {
          error: { code: "COMMIT_OUTCOME_UNKNOWN", message: "Native receipt requires recovery." },
        },
      },
    });
    expect(observed[0]!.state).toBe("outcome_unknown");
    finish.resolve();
    expect(await applying).toMatchObject({
      state: "outcome_unknown",
      applyRequestId: "concurrent-native-attempt",
    });
    expect(() =>
      coordinator.reject(proposal!.id, {
        requestId: "reject-unknown",
        expectedVersion: coordinator.list()[0]!.version,
      }),
    ).toThrow();
  });
});

test("native transport uncertainty reconciles the original request without fabricating a source result or redispatching", async () => {
  await withFake(async ({ prepared, coordinator, calls, commit }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    const failed = {
      sessionId: "session-a",
      runId: "run-a",
      context: context(),
      input: {
        serverId: "dot-local",
        toolName: "diagram_apply_changes",
        arguments: {
          modelId: prepared.modelId,
          changeSetId: prepared.id,
          requestId: "lost-native-request",
        },
      },
      error: new AgentError("MCP_OUTCOME_UNKNOWN", "Connection closed during tool execution.", 502),
    };
    expect(
      await coordinator.observeFailure({
        ...failed,
        input: { ...failed.input, serverId: "external" },
      }),
    ).toEqual([]);
    expect(
      await coordinator.observeFailure({
        ...failed,
        error: new AgentError("MCP_NOT_DISPATCHED", "Never invoked."),
      }),
    ).toEqual([]);
    expect(coordinator.list()[0]!.state).toBe("pending");
    const [unknown] = await coordinator.observeFailure(failed);
    expect(unknown).toMatchObject({
      id: proposal!.id,
      state: "outcome_unknown",
      applyRequestId: "lost-native-request",
    });
    expect(calls.apply).toBe(0);
    const committed = commit("lost-native-request");
    const [recovered] = await coordinator.observeFailure(failed);
    expect(recovered).toMatchObject({
      state: "applied",
      receipt: committed.receipt,
      projection: { status: "unknown" },
    });
    expect(calls.apply).toBe(0);
  });
});

test("a native transport failure preserves an unreadable source receipt as unknown", async () => {
  await withFake(async ({ prepared, coordinator, source, calls }) => {
    await coordinator.observeTool(observation(prepared));
    source.getChangeReceipt = async () => {
      throw new DomainError("SOURCE_RECOVERY_REQUIRED", "The source needs recovery.", [], 409);
    };
    const [unknown] = await coordinator.observeFailure({
      invocationId: "direct-apply",
      input: {
        serverId: "dot-local",
        toolName: "diagram_apply_changes",
        arguments: {
          modelId: prepared.modelId,
          changeSetId: prepared.id,
          requestId: "unreadable-source-receipt",
        },
      },
      error: new AgentError("MCP_OUTCOME_UNKNOWN", "Connection closed.", 502),
    });
    expect(unknown).toMatchObject({
      state: "outcome_unknown",
      applyRequestId: "unreadable-source-receipt",
      error: { code: "SOURCE_RECOVERY_REQUIRED" },
    });
    expect(calls.apply).toBe(0);
  });
});

test("close waits for owned source work and refuses new operations before the journal closes", async () => {
  await withFake(async ({ prepared, source, coordinator, commit }) => {
    const [proposal] = await coordinator.observeTool(observation(prepared));
    const entered = deferred();
    const finish = deferred();
    source.applyPreparedChanges = async (_modelId, input) => {
      entered.resolve();
      await finish.promise;
      return commit(input.requestId);
    };
    const applying = coordinator.apply(proposal!.id, {
      requestId: "close-race",
      expectedVersion: proposal!.version,
      reviewDigest: proposal!.reviewDigest,
    });
    await entered.promise;
    let closed = false;
    const closing = coordinator.close().then(() => {
      closed = true;
    });
    await expect(coordinator.reconcile(proposal!.id)).rejects.toMatchObject({
      code: "AGENT_CLOSING",
    });
    await expect(coordinator.observeTool(observation(prepared))).rejects.toMatchObject({
      code: "AGENT_CLOSING",
    });
    expect(closed).toBe(false);
    finish.resolve();
    expect((await applying).state).toBe("applied");
    await closing;
    expect(closed).toBe(true);
  });
});

test("real ModelService prepared reviews retain exact operations, native write guards, and receipts beyond preview retention", async () => {
  const directory = await mkdtemp(join(tmpdir(), "agent-proposal-native-"));
  const storage = join(directory, "storage");
  const repository = new DotLocalRepository([storage], undefined, { indexIdleMs: 60_000 });
  const source = new ModelService(repository, repository.registry);
  const agent = agentService();
  const coordinator = new AgentProposalCoordinator({ source, store: agent.proposalStore() });
  try {
    const [model] = await source.listModels();
    const base = await source.getModel(model!.id);
    const operations = [
      { kind: "createView" as const, viewId: "reviewed-view", name: "Exact reviewed view" },
    ];
    const native = await source.prepareChanges(model!.id, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
    const [proposal] = await coordinator.observeTool(observation(native.changeSet!));
    const review = await coordinator.detail(proposal!.id);
    expect(review.details!.operations).toEqual(operations);
    expect(review.proposal.state).toBe("pending");
    const overlay = await coordinator.overlay(proposal!.id);
    expect(overlay.capture.status).toBe("ready");
    expect(overlay.capture.views).toContainEqual(
      expect.objectContaining({ id: "reviewed-view", action: "added" }),
    );
    expect((await source.getModel(model!.id)).checksum).toBe(base.checksum);
    expect(review.proposal.overlay).toBeUndefined();
    expect(coordinator.list()[0]!.overlay).toBeUndefined();
    const applied = await coordinator.apply(proposal!.id, {
      requestId: "native-review",
      expectedVersion: review.proposal.version,
      reviewDigest: review.proposal.reviewDigest,
    });
    expect(applied.receipt!.source).toBe("committed");
    expect((await source.getModel(model!.id)).document.views["reviewed-view"]!.name).toBe(
      "Exact reviewed view",
    );
    await rm(join(storage, ".transactions", `preview-${native.changeSet!.id}.json`));
    expect((await coordinator.detail(proposal!.id)).proposal.receipt).toEqual(applied.receipt);
    expect(await source.getChangeReceipt(model!.id, applied.applyRequestId!)).toEqual(
      applied.receipt!,
    );
    const historical = await coordinator.overlay(proposal!.id);
    expect(historical.capture).toEqual(overlay.capture);
    expect(historical.receipt).toEqual(applied.receipt);
    expect(historical.currentSource!.revision).toBe(applied.receipt!.revision);

    const current = await source.getModel(model!.id);
    const staleNative = await source.prepareChanges(model!.id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [{ kind: "createView", viewId: "never-applied", name: "Stale proposal" }],
    });
    const [stale] = await coordinator.observeTool(
      observation(staleNative.changeSet!, { runId: "later-run" }),
    );
    const staleCapture = (await coordinator.overlay(stale!.id)).capture;
    await source.apply(model!.id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [{ kind: "createView", viewId: "intervening-view", name: "Intervening edit" }],
    });
    const refused = await coordinator.apply(stale!.id, {
      requestId: "stale-native-review",
      expectedVersion: stale!.version,
      reviewDigest: stale!.reviewDigest,
    });
    expect(refused).toMatchObject({ state: "outdated", error: { code: "CONFLICT" } });
    expect((await source.getModel(model!.id)).document.views).not.toHaveProperty("never-applied");
    const staleOverlay = await coordinator.overlay(stale!.id);
    expect(staleOverlay.state).toBe("outdated");
    expect(staleOverlay.capture).toEqual(staleCapture);
    expect(staleOverlay.currentSource!.checksum).not.toBe(staleCapture.baseChecksum);
  } finally {
    await coordinator.close();
    await agent.close();
    await source.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
