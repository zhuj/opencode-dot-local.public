import type { AgentActivity, AgentContext, AgentSession } from "../agent/contracts.js";
import { ChildStartUnconfirmed, type createAgentChildStarts } from "./agent-child-starts.js";
import { button, element } from "./agent-child-ui-elements.js";
import { sameChildRuntime, sameChildScope } from "./agent-workspace-children.js";
import type { AgentChildrenUIOptions } from "./agent-workspace-children-ui.js";
import { AGENT_DRAFT_LIMIT, agentOriginLabel } from "./agent-workspace-state.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

export function createAgentChildStartDialog(
  options: Pick<
    AgentChildrenUIOptions,
    "state" | "generation" | "getContext" | "readDetail" | "open" | "announce" | "runtimeLabel"
  > & {
    starts: ReturnType<typeof createAgentChildStarts>;
    start: HTMLButtonElement;
    block(
      session: AgentSession,
      detail?: AgentActivity,
      context?: AgentContext,
    ): string | undefined;
    showRecovery(): void;
  },
) {
  const { starts, start, block } = options;
  let dialog: HTMLDialogElement | undefined,
    disposed = false;
  function openDialog() {
    const state = options.state();
    if (
      !state.visible ||
      !state.session ||
      !state.context ||
      block(state.session, state.detail, state.context) ||
      dialog
    )
      return;
    let reviewed = state.session,
      scope = state.context;
    const parentId = reviewed.id,
      intent = options.generation();
    const modal = element("dialog", "", "agent-template-dialog agent-child-dialog");
    dialog = modal;
    const heading = element("h3", "Start subagent");
    heading.id = "agent-child-dialog-title";
    modal.setAttribute("aria-labelledby", heading.id);
    const scopeLine = element("p", "", "agent-help");
    const selection = element("details");
    const selectionSummary = element("summary", "Included selection");
    const selectedItems = element("p", "", "agent-help");
    selection.append(selectionSummary, selectedItems);
    const help = element(
      "p",
      "Starts a separate conversation. Parent messages, attachments, skills, and approvals aren’t copied.",
      "agent-help",
    );
    const form = element("form");
    const prompt = element("textarea");
    prompt.id = "agent-child-prompt";
    prompt.maxLength = AGENT_DRAFT_LIMIT;
    prompt.required = true;
    prompt.rows = 4;
    const label = element("label", "Prompt");
    label.htmlFor = prompt.id;
    const feedback = element("p", "", "agent-help");
    feedback.setAttribute("role", "status");
    const controls = element("div", "", "agent-child-line");
    const submit = element("button", "Start subagent", "button primary");
    submit.type = "submit";
    const close = button("Cancel", () => modal.close());
    controls.append(submit, close);
    form.append(label, prompt, feedback, controls);
    modal.append(heading, scopeLine, selection, help, form);
    let launching = false,
      sent = false,
      reviewRequired = false,
      moved = false;
    const owns = () =>
      !disposed &&
      modal.open &&
      options.generation() === intent &&
      options.state().visible &&
      options.state().session?.id === parentId;
    function showScope() {
      const saved = reviewed.modelSelection;
      const model =
        reviewed.modelOptions?.models.find((choice) => choice.id === saved?.modelId)?.name ??
        saved?.modelId;
      const variant =
        reviewed.modelOptions?.variant?.variants.find((choice) => choice.id === saved?.variantId)
          ?.name ?? saved?.variantId;
      scopeLine.textContent = [
        `Parent: ${reviewed.title}`,
        options.runtimeLabel(reviewed.profileId),
        `LLM: ${model ?? "Runtime default"}`,
        variant,
        `Editor model: ${scope.modelId}`,
        `View: ${agentOriginLabel(scope)} · Revision ${scope.revision}`,
        `${scope.nodeIds?.length ?? 0} nodes and ${scope.edgeIds?.length ?? 0} edges selected`,
      ]
        .filter(Boolean)
        .join(" · ");
      selectedItems.textContent =
        [
          ...(scope.nodeIds ?? []).map((id) => `Node: ${id}`),
          ...(scope.edgeIds ?? []).map((id) => `Edge: ${id}`),
        ].join(" · ") || "No objects selected.";
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (launching || sent || !owns()) return;
      const text = prompt.value.trim();
      if (!text) {
        feedback.textContent = "Enter a prompt.";
        prompt.focus();
        return;
      }
      void (async () => {
        launching = true;
        prompt.readOnly = true;
        submit.setAttribute("aria-disabled", "true");
        feedback.textContent = "Checking the saved view and model…";
        try {
          // Start freezes the live view and selection before saving; review alone only reads.
          const captured = await options.getContext(!reviewRequired);
          if (!owns()) return;
          const snapshot = await options.readDetail(parentId);
          if (!owns()) return;
          const current = await options.getContext(false);
          if (!owns()) return;
          const observed = options.state().detail;
          const verified = observed && observed.sequence > snapshot.sequence ? observed : snapshot;
          const parent = verified.sessions[0];
          if (parent?.id !== parentId) throw new Error("Could not verify the parent conversation.");
          const reason = block(parent, verified, current);
          if (reason) throw new Error(reason);
          if (
            reviewRequired ||
            !current ||
            !captured ||
            !sameChildScope(scope, captured) ||
            !sameChildScope(captured, current) ||
            !sameChildRuntime(reviewed, parent)
          ) {
            reviewed = parent;
            if (current) scope = current;
            showScope();
            feedback.textContent = reviewRequired
              ? "Review the current model and choose Start subagent to send."
              : "The model, view, or selection changed. Review the scope and choose Start subagent again.";
            reviewRequired = false;
            submit.textContent = "Start subagent";
            return;
          }
          const context = { ...captured, freshness: "exact" as const };
          if (context.scope) delete context.scope;
          sent = true;
          close.textContent = "Close";
          feedback.textContent = "Saving subagent request…";
          const saved = reviewed.modelSelection;
          const result = await starts.start(parentId, () => {
            if (!owns()) throw new Error("Start was closed before sending.");
            return {
              requestId: crypto.randomUUID(),
              prompt: text,
              context,
              expectedModelSelection: saved
                ? {
                    modelId: saved.modelId,
                    ...(saved.variantId === undefined ? {} : { variantId: saved.variantId }),
                  }
                : null,
            };
          });
          if (!result) {
            if (owns())
              feedback.textContent = "This start is no longer current. Check Subagent starts.";
          } else if (result.kind === "accepted") {
            if (!disposed) options.announce("Subagent request accepted.");
            if (owns()) {
              moved = true;
              modal.close();
              start.focus({ preventScroll: true });
              await options.open(result.childId, { parentId, trigger: start });
            }
          } else if (owns())
            feedback.textContent = "This subagent’s history was removed. It won’t run again.";
        } catch (error) {
          if (!owns()) return;
          if (error instanceof ChildStartUnconfirmed) {
            feedback.textContent =
              "Start not confirmed. Close this dialog and check Subagent starts before starting another.";
            options.showRecovery();
          } else {
            const modelChanged =
              sent &&
              error instanceof AgentHttpError &&
              error.status === 409 &&
              error.code === "SESSION_CHANGED";
            if (modelChanged) {
              reviewRequired = true;
              submit.textContent = "Review current model";
            }
            sent = false;
            close.textContent = "Cancel";
            feedback.textContent = modelChanged
              ? "Subagent wasn’t started. The parent’s saved model changed. Review the current model before starting again."
              : `Subagent wasn’t started. ${error instanceof Error ? error.message : "Check the agent connection and try again."}`;
          }
        } finally {
          launching = false;
          if (owns()) {
            prompt.readOnly = sent;
            submit.setAttribute("aria-disabled", String(sent));
          }
        }
      })();
    });
    modal.addEventListener(
      "close",
      () => {
        modal.remove();
        if (dialog === modal) dialog = undefined;
        if (
          !moved &&
          !disposed &&
          options.generation() === intent &&
          options.state().visible &&
          options.state().session?.id === parentId
        )
          start.focus({ preventScroll: true });
      },
      { once: true },
    );
    showScope();
    document.body.append(modal);
    modal.showModal();
    prompt.focus();
  }
  return {
    open: openDialog,
    close: () => dialog?.close(),
    get busy() {
      return !!dialog?.open;
    },
    dispose() {
      disposed = true;
      dialog?.close();
    },
  };
}
