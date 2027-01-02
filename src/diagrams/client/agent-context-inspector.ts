import type { AgentContext, AgentContextPreview, AgentSnapshotBudget } from "../agent/contracts.js";
import { agentSourceLink } from "./agent-source-link.js";
import { formatDialogDate } from "./dialog-date.js";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
};
const bytes = (value: number) => `${(value / 1024).toFixed(1)} KiB`;
const data = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

function snapshotSection(
  label: string,
  context: AgentContext,
  snapshot: Record<string, unknown>,
  budget: AgentSnapshotBudget,
  navigate: (context: AgentContext) => void | Promise<void>,
  report: (error: unknown) => void,
) {
  const section = element("section", "", "agent-context-inspector-section");
  section.append(
    element("h4", label),
    element(
      "p",
      `${context.viewName ?? context.viewId} · revision ${context.revision} · ${formatDialogDate(context.capturedAt)}`,
      "agent-help",
    ),
    agentSourceLink("Open source view", context, navigate, report),
  );
  const table = element("table"),
    head = element("thead"),
    titles = element("tr");
  for (const title of ["Content", "Included", "Available", "Limit"])
    titles.append(element("th", title));
  head.append(titles);
  table.append(head);
  const body = element("tbody");
  table.append(body);
  for (const [name, counts] of [
    ["Nodes", budget.nodes],
    ["Edges", budget.edges],
    ["Boundary connections", budget.boundary],
  ] as const) {
    const row = element("tr");
    row.append(
      element("th", name),
      element("td", String(counts.included)),
      element("td", String(counts.total)),
      element("td", String(counts.limit)),
    );
    body.append(row);
  }
  for (const [name, value, limit] of [
    ["Snapshot", budget.bytes, budget.maxBytes],
    ["SVG preview", budget.previewBytes, budget.maxPreviewBytes],
  ] as const) {
    const row = element("tr");
    row.append(
      element("th", name),
      element("td", bytes(value)),
      element("td", "—"),
      element("td", bytes(limit)),
    );
    body.append(row);
  }
  section.append(table);
  const omissions: string[] = [];
  for (const [name, counts] of [
    ["nodes", budget.nodes],
    ["edges", budget.edges],
    ["boundary connections", budget.boundary],
  ] as const)
    if (counts.total > counts.included)
      omissions.push(`${counts.total - counts.included} ${name} omitted`);
  if (budget.truncatedProperties)
    omissions.push(`${budget.truncatedProperties} property blocks shortened`);
  if (budget.shortenedLabels) omissions.push(`${budget.shortenedLabels} labels shortened`);
  if (budget.omittedSelectedNodes || budget.omittedSelectedEdges)
    omissions.push(
      `${budget.omittedSelectedNodes} selected nodes and ${budget.omittedSelectedEdges} selected edges outside the captured slice`,
    );
  section.append(
    element(
      "p",
      omissions.length
        ? omissions.join(" · ")
        : budget.truncated
          ? "This snapshot has disclosed omissions."
          : "All graph records in this scope fit the snapshot budget.",
      omissions.length ? "agent-context-warning" : "agent-help",
    ),
  );
  if (budget.propertyByteLimit !== undefined)
    section.append(
      element(
        "p",
        `Each property block has a ${budget.propertyByteLimit}-byte budget. Expand the graph records below to see the exact values and truncation markers.`,
        "agent-help",
      ),
    );
  if (context.scope) {
    const provenance = element("details");
    provenance.append(
      element("summary", "Captured camera and filter"),
      element("pre", JSON.stringify(context.scope, null, 2)),
    );
    section.append(provenance);
  }
  const graph = data(snapshot.graph);
  for (const [key, label] of [
    ["nodes", "Node records"],
    ["edges", "Edge records"],
    ["boundary", "Boundary records"],
  ] as const) {
    const records = graph?.[key];
    const details = element("details");
    details.append(
      element("summary", `${label} · ${Array.isArray(records) ? records.length : 0}`),
      element("pre", JSON.stringify(records ?? [], null, 2)),
    );
    section.append(details);
  }
  const remaining = Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => key !== "preview" && key !== "graph"),
  );
  const metadata = element("details");
  metadata.append(
    element("summary", "Source identity and instructions"),
    element("pre", JSON.stringify(remaining, null, 2)),
  );
  section.append(metadata);
  const preview = data(snapshot.preview);
  if (typeof preview?.svg === "string" && preview.svg.length <= 2_000_000) {
    const details = element("details"),
      image = element("img");
    image.alt = `Captured ${label}`;
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview.svg)}`;
    details.append(element("summary", "Rendered preview"), image);
    section.append(details);
  }
  return section;
}

/** Preview is an observation, never a pending admission or replacement for Send's own capture. */
export function createAgentContextInspector(options: {
  preview(): Promise<AgentContextPreview>;
  navigate(context: AgentContext): void | Promise<void>;
  report(error: unknown): void;
}) {
  let dialog: HTMLDialogElement | undefined,
    generation = 0,
    disposed = false;
  function open() {
    if (disposed) return;
    dialog?.close();
    const previous = document.activeElement,
      current = element("dialog", "", "agent-context-inspector");
    dialog = current;
    current.setAttribute("aria-label", "Next prompt context inspector");
    const heading = element("h3", "Inspect next prompt context");
    const note = element(
      "p",
      "This reads the saved diagram now. Send captures again when you submit. Inspecting creates no conversation or retained excerpt.",
      "agent-help",
    );
    const status = element("p", "", "agent-help");
    status.setAttribute("role", "status");
    const content = element("div");
    const refresh = element("button", "Refresh inspection", "button secondary compact");
    refresh.type = "button";
    const close = element("button", "Close inspector", "button secondary compact");
    close.type = "button";
    close.addEventListener("click", () => current.close());
    refresh.addEventListener("click", () => {
      void load();
    });
    current.append(heading, note, status, content, refresh, close);
    current.addEventListener(
      "close",
      () => {
        current.remove();
        if (dialog === current) {
          dialog = undefined;
          generation++;
        }
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      },
      { once: true },
    );
    document.body.append(current);
    current.showModal();
    async function load() {
      const epoch = ++generation;
      refresh.disabled = true;
      status.textContent = "Saving relevant edits and reading the context budget…";
      try {
        const value = await options.preview();
        if (disposed || dialog !== current || epoch !== generation) return;
        content.replaceChildren();
        const attachments = value.budget.attachments;
        status.textContent = `${bytes(value.budget.totalSnapshotBytes)} total diagram content · ${attachments.count}/${attachments.maxCount} excerpts · ${bytes(attachments.bytes)}/${bytes(attachments.maxBytes)} excerpt budget`;
        if (value.warnings.length) {
          const list = element("ul", "", "agent-context-warning");
          for (const warning of value.warnings) list.append(element("li", warning));
          content.append(list);
        }
        content.append(
          snapshotSection(
            "Current prompt context",
            value.context,
            value.snapshot,
            value.budget.context,
            options.navigate,
            options.report,
          ),
        );
        for (const attachment of value.attachments) {
          const item = attachments.items.find((item) => item.id === attachment.id);
          if (!item) continue;
          content.append(
            snapshotSection(
              `${attachment.label} · ${item.policy === "historical" ? "Historical baseline" : "Requires current source"}`,
              attachment.context,
              attachment.snapshot,
              item.budget,
              options.navigate,
              options.report,
            ),
          );
        }
        content.append(
          element(
            "p",
            "To reduce a slice, zoom in and use Visible region, or attach a smaller selection. Boundary records identify connections beyond a selected excerpt; they do not expand the excerpt recursively.",
            "agent-help",
          ),
        );
      } catch (error) {
        if (dialog === current && epoch === generation)
          status.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        if (dialog === current && epoch === generation) refresh.disabled = false;
      }
    }
    void load();
  }
  return {
    open,
    dispose() {
      disposed = true;
      generation++;
      dialog?.close();
    },
  };
}
