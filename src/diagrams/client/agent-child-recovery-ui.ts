import type { FinishedChildStart } from "./agent-child-start-store.js";
import type { createAgentChildStarts } from "./agent-child-starts.js";
import { button, element } from "./agent-child-ui-elements.js";
import type { AgentChildrenUIOptions } from "./agent-workspace-children-ui.js";

export function createAgentChildRecoveryUI(
  options: Pick<AgentChildrenUIOptions, "open" | "announce" | "focusRecoveryFallback"> & {
    starts: ReturnType<typeof createAgentChildStarts>;
  },
) {
  const { starts } = options;
  const recovery = element("details", "", "agent-support-section agent-child-recovery");
  const summary = element("summary", "Subagent starts");
  const list = element("ul");
  recovery.append(summary, list);
  const rows = new Map<
    string,
    {
      row: HTMLLIElement;
      message: HTMLSpanElement;
      action: HTMLButtonElement;
      dismiss: HTMLButtonElement;
    }
  >();
  let disposed = false;

  async function dismiss(expected: FinishedChildStart, trigger: HTMLElement) {
    const hadFocus = document.activeElement === trigger;
    try {
      if (
        (await starts.dismiss(expected)) &&
        hadFocus &&
        !disposed &&
        (document.activeElement === trigger || document.activeElement === document.body)
      ) {
        if (starts.records.length) summary.focus();
        else options.focusRecoveryFallback?.();
      }
    } catch {
      if (!disposed) options.announce("Could not clear this start from browser storage.");
    }
  }
  function createRow(id: string) {
    const row = element("li", "", "agent-child-row");
    row.dataset.parentId = id;
    const message = element("span");
    const current = () => starts.records.find((entry) => entry.parentId === id);
    const action = button("", async () => {
      const entry = current();
      if (disposed || !entry || starts.busy(id)) return;
      if (entry.kind === "retired") await dismiss(entry, action);
      else if (entry.kind === "accepted")
        await options.open(entry.childId, {
          parentId: id,
          trigger: action,
          retired: (stillCurrent) => starts.retire(entry, stillCurrent),
        });
      else {
        try {
          const checked = await starts.check(id);
          if (!disposed)
            options.announce(
              checked?.kind === "accepted"
                ? "Subagent request accepted. Use Open subagent to view it."
                : checked?.kind === "retired"
                  ? "This subagent’s history was removed."
                  : "Start still not confirmed. No new request was sent.",
            );
        } catch {
          if (!disposed)
            options.announce(
              "Could not check the start. Reconnect and check again. No new request was sent.",
            );
        }
      }
    });
    const clear = button("Dismiss", async () => {
      const entry = current();
      if (entry?.kind === "accepted" && !disposed) await dismiss(entry, clear);
    });
    row.append(message, action, clear);
    return { row, message, action, dismiss: clear };
  }
  return {
    element: recovery,
    dispose() {
      disposed = true;
    },
    render() {
      if (disposed) return;
      const records = starts.records;
      recovery.hidden = !records.length;
      if (!records.length) recovery.open = false;
      const pending = records.filter((entry) => entry.kind === "pending").length;
      summary.textContent = pending ? `Subagent starts · ${pending} to check` : "Subagent starts";
      const present = new Set(records.map(({ parentId }) => parentId));
      for (const [id, view] of rows)
        if (!present.has(id)) {
          view.row.remove();
          rows.delete(id);
        }
      records.forEach((entry, index) => {
        const view = rows.get(entry.parentId) ?? createRow(entry.parentId);
        rows.set(entry.parentId, view);
        const busy = starts.busy(entry.parentId);
        view.message.textContent =
          entry.kind === "pending"
            ? "Start not confirmed. Check this request before starting another."
            : entry.kind === "retired"
              ? "This subagent was accepted and its history was removed. It won’t run again."
              : "Subagent request accepted.";
        // The focused action remains the same element when Open becomes Dismiss.
        view.action.textContent =
          entry.kind === "pending"
            ? busy
              ? "Checking start…"
              : "Check start"
            : entry.kind === "retired"
              ? "Dismiss"
              : "Open subagent";
        view.action.setAttribute("aria-disabled", String(busy));
        view.dismiss.hidden = entry.kind !== "accepted";
        const pos = list.children.item(index);
        if (
          pos !== view.row &&
          (!document.activeElement || !view.row.contains(document.activeElement))
        )
          list.insertBefore(view.row, pos);
      });
    },
  };
}
