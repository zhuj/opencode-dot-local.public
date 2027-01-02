import type {
  AgentActivity,
  AgentAdmissionStatus,
  AgentChildSessionInput,
  AgentChildSessionReceipt,
  AgentRun,
} from "../agent/contracts.js";
import {
  type AcceptedChildStart,
  type ChildStartLock,
  createAgentChildStartStore,
  type FinishedChildStart,
  type PendingChildStart,
  type RetiredChildStart,
} from "./agent-child-start-store.js";
import {
  type AgentChildRequest,
  childSessionPath,
  validChildId,
} from "./agent-workspace-children.js";
import { isAgentAdmissionRejection } from "./agent-workspace-state.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

export class ChildStartUnconfirmed extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : "Start not confirmed.", { cause });
  }
}

export function createAgentChildStarts(options: {
  request: AgentChildRequest;
  readDetail(id: string): Promise<AgentActivity>;
  key(): string;
  storage(): Pick<Storage, "getItem" | "setItem">;
  lock?: ChildStartLock;
  changed(): void;
}) {
  const store = createAgentChildStartStore(options);
  const busy = new Set<string>();
  const operation = (key: string, parentId: string) => JSON.stringify([key, parentId]);
  function settle(key: string, expected: PendingChildStart, next?: FinishedChildStart) {
    return store.replace(key, expected, next);
  }
  async function settlePosted(key: string, expected: PendingChildStart, next?: FinishedChildStart) {
    try {
      return await settle(key, expected, next);
    } catch (error) {
      throw new ChildStartUnconfirmed(error);
    }
  }
  return {
    restore: store.refresh,
    get records() {
      return store.records;
    },
    get problem() {
      return store.problem;
    },
    busy: (parentId: string) => busy.has(operation(options.key(), parentId)),
    dismiss(expected: FinishedChildStart) {
      return store.replace(options.key(), expected);
    },
    retire(expected: AcceptedChildStart, current?: () => boolean) {
      return store.replace(options.key(), expected, { ...expected, kind: "retired" }, current);
    },
    async start(parentId: string, prepare: () => AgentChildSessionInput) {
      const key = options.key(),
        slot = operation(key, parentId);
      const blocked = "Check the previous start before starting another subagent here.";
      if (busy.has(slot)) throw new Error(blocked);
      busy.add(slot);
      try {
        const { pending, input } = await store.transact(key, (records) => {
          if (records.some((entry) => entry.parentId === parentId && entry.kind === "pending"))
            throw new Error(blocked);
          const input = structuredClone(prepare());
          const pending: PendingChildStart = { kind: "pending", parentId, input };
          return {
            result: { pending, input },
            next: [pending, ...records.filter((entry) => entry.parentId !== parentId)],
          };
        });
        if (key !== options.key()) return undefined;
        let receipt: AgentChildSessionReceipt;
        try {
          receipt = await options.request<AgentChildSessionReceipt>(
            `${childSessionPath(parentId)}/children`,
            input,
            "POST",
          );
        } catch (error) {
          if (
            error instanceof AgentHttpError &&
            error.status === 410 &&
            error.code === "ADMISSION_RETIRED"
          ) {
            const retired: RetiredChildStart = { kind: "retired", parentId };
            return (await settlePosted(key, pending, retired)) ? retired : undefined;
          }
          if (
            error instanceof AgentHttpError &&
            error.code &&
            error.code !== "ADMISSION_CONFLICT" &&
            isAgentAdmissionRejection(error.status, error.code)
          ) {
            if (!(await settlePosted(key, pending))) return undefined;
            throw error;
          }
          throw new ChildStartUnconfirmed(error);
        }
        if (
          receipt?.parentSessionId !== parentId ||
          !validChildId(receipt.childSessionId) ||
          receipt.childSessionId === parentId ||
          !validChildId(receipt.runId)
        )
          throw new ChildStartUnconfirmed(
            new Error("Could not verify the subagent start receipt."),
          );
        const accepted: AcceptedChildStart = {
          kind: "accepted",
          parentId,
          childId: receipt.childSessionId,
          runId: receipt.runId,
        };
        return (await settlePosted(key, pending, accepted)) ? accepted : undefined;
      } finally {
        busy.delete(slot);
        if (key === options.key()) options.changed();
      }
    },
    async check(parentId: string) {
      const key = options.key(),
        slot = operation(key, parentId);
      if (busy.has(slot)) return undefined;
      busy.add(slot);
      try {
        const entry = await store.transact(key, (records) => ({
          result: records.find((item) => item.parentId === parentId),
        }));
        if (entry?.kind !== "pending" || key !== options.key()) return undefined;
        const requestId = entry.input.requestId;
        const admission = await options.request<AgentAdmissionStatus>(
          `/admissions/${encodeURIComponent(requestId)}?operation=child_session`,
        );
        if (
          admission.operation !== "child_session" ||
          admission.admitted !== true ||
          !validChildId(admission.recordId)
        )
          return undefined;
        let result: FinishedChildStart;
        if (admission.retired === true)
          result = { kind: "retired", parentId, runId: admission.recordId };
        else {
          const run = await options.request<AgentRun>(
            `/runs/${encodeURIComponent(admission.recordId)}`,
          );
          if (
            run?.id !== admission.recordId ||
            run.requestId !== requestId ||
            run.turn !== 1 ||
            !validChildId(run.sessionId) ||
            run.sessionId === parentId
          )
            return undefined;
          const detail = await options.readDetail(run.sessionId);
          const child = detail.sessions[0];
          if (child?.parentSessionId !== parentId || child.initialRunId !== run.id)
            return undefined;
          result = { kind: "accepted", parentId, childId: run.sessionId, runId: run.id };
        }
        return (await settle(key, entry, result)) ? result : undefined;
      } finally {
        busy.delete(slot);
        if (key === options.key()) options.changed();
      }
    },
  };
}
