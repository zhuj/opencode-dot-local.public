import type { AgentChildSessionInput } from "../agent/contracts.js";
import { validChildId } from "./agent-workspace-children.js";
import { AGENT_DRAFT_LIMIT, validAgentContext } from "./agent-workspace-state.js";

export type ChildStartLock = <T>(key: string, run: () => T) => Promise<T>;
export type PendingChildStart = {
  kind: "pending";
  parentId: string;
  // Legacy entries lack the model assertion. The stored copy is never replayed.
  input: Omit<AgentChildSessionInput, "expectedModelSelection">;
};
export type AcceptedChildStart = {
  kind: "accepted";
  parentId: string;
  childId: string;
  runId: string;
};
export type RetiredChildStart = {
  kind: "retired";
  parentId: string;
  runId?: string;
  childId?: string;
};
export type ChildStart = PendingChildStart | AcceptedChildStart | RetiredChildStart;
export type FinishedChildStart = AcceptedChildStart | RetiredChildStart;

type StoreOptions = {
  key(): string;
  storage(): Pick<Storage, "getItem" | "setItem">;
  lock?: ChildStartLock;
  changed(): void;
};
const capacity = 8;
const maxSize = 1_000_000;
const storageProblem =
  "Subagent start history could not be verified in browser storage. New starts are disabled.";
const lockProblem =
  "This browser cannot safely coordinate subagent starts between tabs. No request was sent.";
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function isRecord(entry: unknown): entry is ChildStart {
  if (!object(entry) || !validChildId(entry.parentId)) return false;
  if (entry.kind === "accepted") return validChildId(entry.childId) && validChildId(entry.runId);
  if (entry.kind === "retired")
    return (
      (entry.runId === undefined || validChildId(entry.runId)) &&
      (entry.childId === undefined || (validChildId(entry.childId) && validChildId(entry.runId)))
    );
  const input = entry.input;
  return (
    entry.kind === "pending" &&
    object(input) &&
    validChildId(input.requestId) &&
    typeof input.prompt === "string" &&
    input.prompt.length <= AGENT_DRAFT_LIMIT &&
    validAgentContext(input.context)
  );
}
function parse(raw: string | null): ChildStart[] {
  if (raw === null) return [];
  if (raw.length > maxSize) throw new Error(storageProblem);
  const value: unknown = JSON.parse(raw);
  if (
    !object(value) ||
    value.version !== 1 ||
    !Array.isArray(value.starts) ||
    value.starts.length > capacity ||
    !value.starts.every(isRecord) ||
    new Set(value.starts.map((entry) => entry.parentId)).size !== value.starts.length
  )
    throw new Error(storageProblem);
  return value.starts;
}

const browserLock: ChildStartLock = async (key, run) => {
  let locks: LockManager | undefined;
  try {
    locks = globalThis.navigator?.locks;
  } catch {
    throw new Error(lockProblem);
  }
  if (!locks?.request) throw new Error(lockProblem);
  let entered = false;
  try {
    return await locks.request(`subagent-starts:${key}`, { mode: "exclusive" }, (lock) => {
      if (!lock) throw new Error(lockProblem);
      entered = true;
      return run();
    });
  } catch (error) {
    if (entered) throw error;
    throw new Error(lockProblem, { cause: error });
  }
};

export function createAgentChildStartStore(options: StoreOptions) {
  let records: ChildStart[] = [],
    shownKey = "",
    problem: string | undefined;
  function read(key: string) {
    try {
      return parse(options.storage().getItem(key));
    } catch (error) {
      throw new Error(storageProblem, { cause: error });
    }
  }
  function refresh() {
    const key = options.key();
    if (key !== shownKey) records = [];
    shownKey = key;
    if (!key) {
      problem = undefined;
      return;
    }
    try {
      records = read(key);
      problem = undefined;
    } catch {
      problem = storageProblem;
    }
    options.changed();
  }
  // Some tabs open before another tab writes. Always merge the authoritative record under the lock.
  async function transact<T>(
    key: string,
    update: (current: ChildStart[]) => { result: T; next?: ChildStart[] },
  ) {
    if (!key) throw new Error("The agent workspace is not ready.");
    try {
      return await (options.lock ?? browserLock)(key, () => {
        if (key !== options.key())
          throw new Error(
            "The agent workspace changed. Open the current conversation and try again.",
          );
        const { result, next } = update(read(key));
        if (next) {
          const raw = JSON.stringify({ version: 1, starts: next });
          if (next.length > capacity || raw.length > maxSize)
            throw new Error("Clear a finished subagent start before starting more work.");
          try {
            options.storage().setItem(key, raw);
          } catch (error) {
            throw new Error("The start could not be saved for recovery. Check browser storage.", {
              cause: error,
            });
          }
        }
        return result;
      });
    } finally {
      // Reread only for presentation, never to authorize or emulate a write.
      if (key === options.key()) refresh();
    }
  }
  function replace(key: string, expected: ChildStart, next?: ChildStart, current = () => true) {
    return transact(key, (records) => {
      if (!current()) return { result: false };
      const record = records.find((entry) => entry.parentId === expected.parentId);
      if (!record || JSON.stringify(record) !== JSON.stringify(expected)) return { result: false };
      return {
        result: true,
        next: records.flatMap((entry) => (entry !== record ? [entry] : next ? [next] : [])),
      };
    });
  }
  return {
    refresh,
    transact,
    replace,
    get records(): readonly ChildStart[] {
      return records;
    },
    get problem() {
      return problem;
    },
  };
}
