import type { AgentActivity, AgentContext, AgentSession } from "../agent/contracts.js";
import { sameAgentOrigin } from "./agent-workspace-state.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

export type AgentChildRequest = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
export const childSessionPath = (id: string) => `/sessions/${encodeURIComponent(id)}`;
export const validChildId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 512;

export async function readAgentLinkedDetail(
  request: AgentChildRequest,
  workspaceId: string,
  id: string,
) {
  const detail = await request<AgentActivity>(childSessionPath(id));
  if (
    detail?.workspaceId !== workspaceId ||
    !Number.isSafeInteger(detail.sequence) ||
    detail.sequence < 0 ||
    detail.sessions?.length !== 1 ||
    detail.sessions[0]?.id !== id ||
    detail.sessions[0].summary
  )
    throw new Error("Could not verify this conversation in the current workspace.");
  return detail;
}

export function agentParentUnavailable(error: unknown) {
  return (
    error instanceof AgentHttpError &&
    ((error.status === 410 && error.code === "SESSION_REMOVED") ||
      (error.status === 404 && error.code === "SESSION_NOT_FOUND"))
  );
}

export function childStartBlock(
  session: AgentSession,
  eligible: boolean | undefined,
  context?: AgentContext,
  modelLocked = false,
) {
  if (session.parentSessionId) return "Subagents can’t start another subagent.";
  if (session.archived) return "Restore this session to start a subagent.";
  if (modelLocked) return "Check model setup before starting a subagent.";
  if (eligible === undefined) return "Subagent support is not confirmed for this session.";
  if (!eligible) return "Subagents are not available for this runtime or model setup.";
  if (!context || !sameAgentOrigin(session.context, context))
    return "Open the parent’s saved model and view to start a subagent.";
}

export function sameChildScope(a?: AgentContext, b?: AgentContext) {
  const ids = (value?: string[]) => [...new Set(value)].sort().join("\0");
  return (
    !!a &&
    !!b &&
    sameAgentOrigin(a, b) &&
    a.revision === b.revision &&
    a.checksum === b.checksum &&
    ids(a.nodeIds) === ids(b.nodeIds) &&
    ids(a.edgeIds) === ids(b.edgeIds)
  );
}

export function sameChildRuntime(a: AgentSession, b: AgentSession) {
  return (
    a.id === b.id &&
    a.profileId === b.profileId &&
    a.profileFingerprint === b.profileFingerprint &&
    a.modelSelection?.modelId === b.modelSelection?.modelId &&
    a.modelSelection?.variantId === b.modelSelection?.variantId
  );
}

export function saveAgentPromptSelection(
  prompt: Pick<
    HTMLTextAreaElement,
    "value" | "selectionStart" | "selectionEnd" | "selectionDirection" | "setSelectionRange"
  >,
) {
  const { value, selectionStart, selectionEnd, selectionDirection } = prompt;
  return () => {
    if (prompt.value === value)
      prompt.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
  };
}

export function createAgentLinkedNavigation(read: (id: string) => Promise<AgentActivity>) {
  let generation = 0;
  let pending = false;
  return {
    get generation() {
      return generation;
    },
    get pending() {
      return pending;
    },
    invalidate() {
      generation++;
      pending = false;
    },
    async open(
      id: string,
      options: {
        current(): boolean;
        accept(detail: AgentActivity): void;
        reject(error: unknown, current: () => boolean): void | Promise<void>;
      },
    ) {
      const own = ++generation;
      const current = () => own === generation && options.current();
      pending = true;
      try {
        const snapshot = await read(id);
        if (current()) options.accept(snapshot);
      } catch (error) {
        if (current()) await options.reject(error, current);
      } finally {
        if (own === generation) pending = false;
      }
    },
  };
}

export type AgentOpenLink = {
  parentId?: string;
  back?: boolean;
  trigger: HTMLElement;
  unavailable?(): void;
  retired?(current: () => boolean): Promise<boolean>;
  confirmed?(session: AgentSession): void;
};

export function agentLinkedOpenFailure(
  error: unknown,
  link: Pick<AgentOpenLink, "retired" | "unavailable">,
) {
  if (
    link.retired &&
    error instanceof AgentHttpError &&
    error.status === 410 &&
    error.code === "SESSION_REMOVED"
  )
    return "retired";
  if (link.unavailable && agentParentUnavailable(error)) return "parent-unavailable";
  return "retry";
}
