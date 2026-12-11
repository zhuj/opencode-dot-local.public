import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import type { AgentSessionDeletion } from "../agent/contracts.js";
import {
  AgentDeletionReviewError,
  agentDeletionNeedsReview,
  deleteAgentSessionHistory,
  prepareAgentSessionDeletion,
  readAgentSessionDeletion,
} from "./agent-history-deletion.js";
import { mergeAgentHistory } from "./agent-history-ui.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

describe("agent history paging", () => {
  it("keeps newer streamed records when an older page overlaps", () => {
    const merged = mergeAgentHistory(
      [{ id: "message", updatedAt: "2026-12-02T12:02Z", text: "Complete answer" }],
      [{ id: "message", updatedAt: "2026-12-02T12:01Z", text: "Partial" }],
    );
    assert.equal(merged[0]?.text, "Complete answer");
  });
  it("prepends older records in chronological order and deduplicates IDs", () => {
    const merged = mergeAgentHistory(
      [{ id: "new", createdAt: "2026-12-02", version: 2 }],
      [
        { id: "old", createdAt: "2026-12-01", version: 1 },
        { id: "new", createdAt: "2026-12-02", version: 1 },
      ],
    );
    assert.deepEqual(
      merged.map((value) => [value.id, value.version]),
      [
        ["old", 1],
        ["new", 2],
      ],
    );
  });
  it("updates run state without replacing full prompt and selection with global previews", () => {
    const merged = mergeAgentHistory(
      [
        {
          id: "run",
          version: 1,
          state: "running",
          context: { nodeIds: ["selected"] },
          prompt: "Complete prompt",
          summary: false,
        },
      ],
      [
        {
          id: "run",
          version: 2,
          state: "completed",
          context: {},
          prompt: "Preview",
          summary: true,
        },
      ],
    );
    assert.equal(merged[0]?.state, "completed");
    assert.deepEqual(merged[0]?.context, { nodeIds: ["selected"] });
    assert.equal(merged[0]?.prompt, "Complete prompt");
    assert.equal(merged[0]?.summary, false);
  });
});

describe("confirmed session deletion", () => {
  const session = { id: "session/one", title: "Architecture review", version: 4, archived: false };
  const receipt = (requestId: string, version = 6): AgentSessionDeletion => ({
    id: session.id,
    sessionId: session.id,
    requestId,
    deletedAt: "2026-12-04T12:00:00.000Z",
    version,
    removed: { runs: 2, messages: 4, attention: 0 },
    retained: { admissions: 3, toolReceipts: 1, proposals: 1 },
  });

  it("archives the confirmed current version, persists the next phase, then deletes with the bound session ID", async () => {
    const pending = prepareAgentSessionDeletion(session),
      steps: Array<{ method: string | undefined; path: string; body: unknown }> = [];
    let savedPhase = "";
    const result = await deleteAgentSessionHistory(
      pending,
      async <T>(path: string, body?: unknown, method?: string) => {
        steps.push({ path, body, method });
        if (method === "PATCH") return { ...session, archived: true, version: 5 } as T;
        assert.equal(savedPhase, "delete", "recovery is durable before sending DELETE");
        return receipt(pending.deleteRequestId) as T;
      },
      (value) => {
        savedPhase = value.phase;
      },
    );
    assert.equal(result.sessionId, session.id);
    assert.deepEqual(steps, [
      {
        path: "/sessions/session%2Fone",
        method: "PATCH",
        body: { requestId: pending.archiveRequestId, expectedVersion: 4, archived: true },
      },
      {
        path: "/sessions/session%2Fone",
        method: "DELETE",
        body: { requestId: pending.deleteRequestId, expectedVersion: 5, confirmation: session.id },
      },
    ]);
  });

  it("deletes an already archived session without changing its reviewed version", async () => {
    const pending = prepareAgentSessionDeletion({ ...session, archived: true });
    await deleteAgentSessionHistory(
      pending,
      async <T>(_path: string, body?: unknown, method?: string) => {
        assert.equal(method, "DELETE");
        assert.deepEqual(body, {
          requestId: pending.deleteRequestId,
          expectedVersion: 4,
          confirmation: session.id,
        });
        return receipt(pending.deleteRequestId, 5) as T;
      },
      () => {
        assert.fail("no intermediate archive phase");
      },
    );
  });

  it("reuses the archive request after a lost response and never adopts a later restored or edited session", async () => {
    for (const response of [
      { ...session, archived: false, version: 6 },
      { ...session, archived: true, version: 7 },
      { ...session, id: "different", archived: true, version: 5 },
    ]) {
      const pending = prepareAgentSessionDeletion(session),
        calls: unknown[] = [];
      await assert.rejects(
        deleteAgentSessionHistory(
          pending,
          async <_T>(_path: string, body?: unknown) => {
            calls.push(body);
            throw new Error("lost archive acknowledgement");
          },
          () => {},
        ),
        /lost archive acknowledgement/,
      );
      const restored = readAgentSessionDeletion(JSON.stringify(pending))!;
      await assert.rejects(
        deleteAgentSessionHistory(
          restored,
          async <T>(_path: string, body?: unknown, method?: string) => {
            calls.push(body);
            assert.equal(method, "PATCH", "never reach DELETE after a changed archive replay");
            return response as T;
          },
          () => {},
        ),
        AgentDeletionReviewError,
      );
      assert.deepEqual(calls[0], calls[1]);
      assert.equal(restored.phase, "archive");
    }
  });

  it("replays the exact DELETE after a lost acknowledgement and reload without another archive", async () => {
    const pending = prepareAgentSessionDeletion(session),
      calls: unknown[] = [];
    let saved = JSON.stringify(pending);
    await assert.rejects(
      deleteAgentSessionHistory(
        pending,
        async <T>(_path: string, body?: unknown, method?: string) => {
          if (method === "PATCH") return { ...session, archived: true, version: 5 } as T;
          calls.push(body);
          throw new Error("lost deletion acknowledgement");
        },
        (value) => {
          saved = JSON.stringify(value);
        },
      ),
      /lost deletion acknowledgement/,
    );
    const restored = readAgentSessionDeletion(saved)!;
    const result = await deleteAgentSessionHistory(
      restored,
      async <T>(_path: string, body?: unknown, method?: string) => {
        assert.equal(method, "DELETE");
        calls.push(body);
        return receipt(restored.deleteRequestId) as T;
      },
      () => {
        assert.fail("archive must not replay after its confirmed phase was saved");
      },
    );
    assert.deepEqual(calls[0], calls[1]);
    assert.equal(result.requestId, pending.deleteRequestId);
  });

  it("keeps same-tab retries in the archive phase until recovery state can be saved", async () => {
    const pending = prepareAgentSessionDeletion(session),
      archiveBodies: unknown[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(
        deleteAgentSessionHistory(
          pending,
          async <T>(_path: string, body?: unknown, method?: string) => {
            assert.equal(method, "PATCH");
            archiveBodies.push(body);
            return { ...session, archived: true, version: 5 } as T;
          },
          () => {
            throw new Error("storage full");
          },
        ),
        /storage full/,
      );
      assert.equal(
        pending.phase,
        "archive",
        "the in-memory phase must not advance past unsaved recovery state",
      );
    }
    assert.deepEqual(archiveBodies[0], archiveBodies[1]);
    let saved = false;
    await deleteAgentSessionHistory(
      pending,
      async <T>(_path: string, body?: unknown, method?: string) => {
        if (method === "PATCH") {
          assert.deepEqual(body, archiveBodies[0]);
          return { ...session, archived: true, version: 5 } as T;
        }
        assert.equal(saved, true);
        return receipt(pending.deleteRequestId) as T;
      },
      (value) => {
        assert.equal(value.phase, "delete");
        assert.equal(pending.phase, "archive");
        saved = true;
      },
    );
    assert.equal(pending.phase, "delete");
  });

  it("does not clear an uncertain request for an unrelated deletion receipt", async () => {
    const pending = prepareAgentSessionDeletion({ ...session, archived: true });
    await assert.rejects(
      deleteAgentSessionHistory(
        pending,
        async <T>() => receipt("other-request") as T,
        () => {},
      ),
      /unrecognized deletion result/,
    );
  });

  it("rejects malformed persisted operations instead of inventing a new deletion target or phase", () => {
    const pending = prepareAgentSessionDeletion(session);
    assert.deepEqual(readAgentSessionDeletion(JSON.stringify(pending)), pending);
    for (const value of [
      { ...pending, sessionId: "" },
      { ...pending, sessionVersion: 0 },
      { ...pending, sessionVersion: 1.2 },
      { ...pending, archived: true, phase: "archive" },
      { ...pending, deleteRequestId: null },
      { ...pending, phase: "unknown" },
    ])
      assert.equal(readAgentSessionDeletion(JSON.stringify(value)), undefined);
    assert.equal(readAgentSessionDeletion("{broken"), undefined);
  });

  it("retains uncertain request identity through authentication, reconnect and transient HTTP errors", () => {
    for (const status of [401, 403, 408, 429, 500, 502])
      assert.equal(agentDeletionNeedsReview(new AgentHttpError("Retry later", status)), false);
    assert.equal(agentDeletionNeedsReview(new Error("connection lost")), false);
    assert.equal(
      agentDeletionNeedsReview(new AgentHttpError("Changed", 409, "SESSION_CHANGED")),
      true,
    );
    assert.equal(
      agentDeletionNeedsReview(new AgentHttpError("Work remains", 409, "SESSION_ACTIVE")),
      true,
    );
    assert.equal(agentDeletionNeedsReview(new AgentDeletionReviewError()), true);
  });
});
