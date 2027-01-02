import {
  AGENT_ACTIVE_STATES,
  type AgentActivity,
  type AgentContext,
  type AgentRunState,
  type AgentSession,
} from "../agent/contracts.js";
import { createAgentChildListUI } from "./agent-child-list-ui.js";
import { createAgentChildRecoveryUI } from "./agent-child-recovery-ui.js";
import { createAgentChildStartDialog } from "./agent-child-start-dialog.js";
import type { ChildStartLock } from "./agent-child-start-store.js";
import { createAgentChildStarts } from "./agent-child-starts.js";
import { button, element } from "./agent-child-ui-elements.js";
import {
  type AgentChildRequest,
  type AgentOpenLink,
  agentParentUnavailable,
  childStartBlock,
} from "./agent-workspace-children.js";

export type AgentChildrenUIOptions = {
  request: AgentChildRequest;
  readDetail(id: string): Promise<AgentActivity>;
  getContext(flush: boolean): Promise<AgentContext | undefined>;
  state(): {
    session?: AgentSession;
    detail?: AgentActivity;
    context?: AgentContext;
    activitySequence: number;
    modelLocked: boolean;
    visible: boolean;
  };
  runtimeLabel(id: string): string;
  storageKey(): string;
  lock?: ChildStartLock;
  generation(): number;
  open(id: string, link: AgentOpenLink): Promise<void>;
  sessions(): void;
  focusRecoveryFallback?(): void;
  announce(message: string): void;
  labels: Record<AgentRunState, string>;
};

export function createAgentChildrenUI(options: AgentChildrenUIOptions) {
  const line = element("div", "", "agent-child-line");
  const note = element("span", "", "agent-help");
  note.id = "agent-child-launch-help";
  const start = button("Start subagent…", () => dialog.open());
  start.setAttribute("aria-haspopup", "dialog");
  start.setAttribute("aria-describedby", note.id);
  const back = button("Back to parent", async () => {
    const { session, detail } = options.state();
    const id = session?.parentSessionId;
    if (!id) return;
    if (detail?.parentAvailable === false || parentMissing) {
      options.sessions();
      return;
    }
    await options.open(id, {
      back: true,
      trigger: back,
      unavailable() {
        parentMissing = true;
        render();
      },
    });
  });
  back.setAttribute("aria-describedby", note.id);
  const list = createAgentChildListUI(options);
  line.append(start, list.jump, back, note);
  const starts = createAgentChildStarts({
    request: options.request,
    readDetail: options.readDetail,
    key: options.storageKey,
    storage: () => localStorage,
    lock: options.lock,
    changed() {
      recovery.render();
      renderLine();
    },
  });
  const recovery = createAgentChildRecoveryUI({ ...options, starts });
  const dialog = createAgentChildStartDialog({
    ...options,
    starts,
    start,
    block,
    showRecovery() {
      recovery.element.open = true;
    },
  });
  let disposed = false,
    owner: string | undefined;
  let parentEpoch = 0,
    parentReadSequence = -2,
    parentBusy = false,
    parentMissing = false;
  let parentDetail: AgentActivity | undefined;
  function sequence() {
    const state = options.state();
    return Math.max(state.activitySequence, state.detail?.sequence ?? -1);
  }
  function refreshParent(id: string) {
    const at = sequence();
    if (parentBusy || parentReadSequence >= at) return;
    const epoch = parentEpoch;
    parentBusy = true;
    parentReadSequence = at;
    void options
      .readDetail(id)
      .then(
        (value) => {
          if (
            epoch !== parentEpoch ||
            disposed ||
            (parentDetail && value.sequence < parentDetail.sequence)
          )
            return;
          parentDetail = value;
          parentMissing = false;
        },
        (error: unknown) => {
          if (epoch !== parentEpoch || disposed) return;
          parentDetail = undefined;
          parentMissing = agentParentUnavailable(error);
        },
      )
      .finally(() => {
        if (epoch !== parentEpoch || disposed) return;
        parentBusy = false;
        renderLine();
        if (options.state().visible && sequence() > at) refreshParent(id);
      });
  }
  function block(session: AgentSession, detail?: AgentActivity, scope?: AgentContext) {
    if (starts.records.some((entry) => entry.parentId === session.id && entry.kind === "pending"))
      return "Check the previous start before starting another subagent here.";
    return (
      starts.problem ??
      childStartBlock(session, detail?.childStartEligible, scope, options.state().modelLocked)
    );
  }
  function renderLine() {
    if (disposed) return;
    const { session, detail, context } = options.state();
    line.hidden = !session;
    if (!session) return;
    const linked = !!session.parentSessionId;
    start.hidden = linked;
    back.hidden = !linked;
    if (linked) {
      const parent = parentDetail?.sessions[0];
      const runs = parentDetail?.runs ?? [];
      const active =
        runs.find((run) => AGENT_ACTIVE_STATES.has(run.state)) ??
        runs.find((run) => run.state === "queued") ??
        runs.reduce<(typeof runs)[number] | undefined>(
          (latest, run) => (!latest || run.turn > latest.turn ? run : latest),
          undefined,
        );
      const unavailable = detail?.parentAvailable === false || parentMissing;
      back.textContent = unavailable ? "Back to sessions" : "Back to parent";
      note.textContent = unavailable
        ? "Parent conversation is unavailable."
        : parent
          ? `Parent: ${parent.title} · ${active ? (options.labels[active.state] ?? "Status unavailable") : "No recent turn"}`
          : parentBusy || parentReadSequence === -2
            ? "Checking parent status…"
            : "Parent status unavailable.";
    } else {
      const reason = block(session, detail, context);
      start.setAttribute("aria-disabled", String(!!reason));
      note.textContent = reason ?? "";
    }
  }
  function render() {
    if (disposed) return;
    const { session, detail, visible } = options.state();
    if (owner !== session?.id) {
      owner = session?.id;
      parentEpoch++;
      parentReadSequence = -2;
      parentBusy = parentMissing = false;
      parentDetail = undefined;
    }
    if (visible && session?.parentSessionId && detail?.parentAvailable !== false)
      refreshParent(session.parentSessionId);
    list.render();
    renderLine();
    recovery.render();
  }
  return {
    line,
    related: list.element,
    recovery: recovery.element,
    render,
    restore: starts.restore,
    get backgroundBlocked() {
      return dialog.busy || starts.records.some((entry) => starts.busy(entry.parentId));
    },
    focusReturn() {
      (list.jump.hidden ? start : list.jump).focus();
    },
    closeDialog: dialog.close,
    dispose() {
      disposed = true;
      parentEpoch++;
      list.dispose();
      dialog.dispose();
      recovery.dispose();
    },
  };
}
