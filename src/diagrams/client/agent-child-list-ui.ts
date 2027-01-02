import { childDisplayLimit, createAgentChildList } from "./agent-child-list.js";
import { button, element } from "./agent-child-ui-elements.js";
import type { AgentChildrenUIOptions } from "./agent-workspace-children-ui.js";

export function createAgentChildListUI(
  options: Pick<AgentChildrenUIOptions, "request" | "state" | "open" | "labels">,
) {
  const related = element("details", "", "agent-support-section agent-child-list");
  const summary = element("summary", "Subagents · First turn");
  const list = element("ul");
  const note = element("p", "", "agent-help");
  const more = button("Load more subagents", () => children.load(true, sequence));
  const retry = button("Retry subagents", () => refresh(true));
  related.append(summary, list, note, retry, more);
  related.id = "agent-child-list";
  const jump = button("Subagents", () => {
    related.open = true;
    summary.focus();
    refresh(true);
  });
  jump.setAttribute("aria-controls", related.id);
  related.addEventListener("toggle", () => {
    jump.setAttribute("aria-expanded", String(related.open));
    if (related.open) refresh();
  });
  const children = createAgentChildList(options.request, renderRows);
  const rows = new Map<
    string,
    { row: HTMLLIElement; open: HTMLButtonElement; status: HTMLElement }
  >();
  let owner: string | undefined,
    requestedSequence = -2,
    disposed = false;
  function sequence() {
    const { activitySequence, detail } = options.state();
    return Math.max(activitySequence, detail?.sequence ?? -1);
  }
  function refresh(force = false) {
    if (disposed || related.hidden || !options.state().visible || children.busy) return;
    const at = sequence();
    if (force || (requestedSequence < at && children.sequence < at)) {
      requestedSequence = at;
      void children.load(false, sequence);
    }
  }
  function renderRows() {
    if (disposed) return;
    const retained = new Set(children.rows.map((entry) => entry.childSessionId));
    for (const [id, view] of rows)
      if (!retained.has(id)) {
        if (!related.hidden && view.open === document.activeElement) {
          // Refreshing the loaded window must not eject the focused row as new children arrive.
          view.status.textContent = "Status unavailable";
          continue;
        }
        view.row.remove();
        rows.delete(id);
      }
    for (const [index, entry] of children.rows.entries()) {
      let view = rows.get(entry.childSessionId);
      if (!view) {
        const row = element("li", "", "agent-child-row");
        const open = button("", async () => {
          const parentId = options.state().session?.id;
          if (parentId) await options.open(entry.childSessionId, { parentId, trigger: open });
        });
        open.addEventListener("blur", () => queueMicrotask(renderRows));
        const status = element("span");
        row.append(open, status);
        view = { row, open, status };
        rows.set(entry.childSessionId, view);
      }
      view.open.textContent = entry.title;
      view.open.setAttribute("aria-label", `Open subagent: ${entry.title}`);
      const status = options.labels[entry.state] ?? "Status unavailable";
      view.status.textContent = `${children.failed ? "Last known: " : ""}${status}${entry.archived ? " · Archived" : ""}`;
      const position = list.children.item(index);
      if (position !== view.row && view.open !== document.activeElement)
        list.insertBefore(view.row, position);
    }
    related.setAttribute("aria-busy", String(children.busy));
    const hideMore = !children.cursor || children.rows.length >= childDisplayLimit;
    const hideRetry = !children.failed;
    // Hiding the active control can blur it. Sample focus on this render, not when the request starts.
    const active = document.activeElement;
    const { session, visible } = options.state();
    const handoff =
      !children.busy &&
      visible &&
      related.open &&
      !related.hidden &&
      session?.id === owner &&
      ((active === more && !more.hidden && hideMore) ||
        (active === retry && !retry.hidden && hideRetry));
    more.hidden = hideMore;
    more.setAttribute("aria-disabled", String(children.busy));
    retry.hidden = hideRetry;
    note.textContent = children.failed
      ? "Subagent status is unavailable."
      : children.busy
        ? "Checking subagents…"
        : children.sequence < 0
          ? ""
          : !children.rows.length
            ? "No subagents yet."
            : children.rows.length >= childDisplayLimit && children.cursor
              ? "More subagents are available in Sessions."
              : "";
    if (handoff) summary.focus();
  }
  return {
    element: related,
    jump,
    render() {
      const { session, detail } = options.state();
      related.hidden = jump.hidden =
        !session || !!session.parentSessionId || detail?.childStartEligible === undefined;
      if (owner !== session?.id) {
        owner = session?.id;
        children.pause();
        children.select(session?.parentSessionId ?? owner);
        related.open = false;
        requestedSequence = -2;
        renderRows();
      }
      if (related.open) refresh();
    },
    dispose() {
      disposed = true;
      children.select(undefined);
    },
  };
}
