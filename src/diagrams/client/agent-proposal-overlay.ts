import type {
  AgentOverlayChange,
  AgentOverlayEdge,
  AgentOverlayNode,
  AgentOverlayScene,
  AgentProposalOverlay,
} from "../agent/proposal-overlay-contracts.js";
import type { Bounds, Point } from "../contracts.js";

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
};
const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
};
const colors = { base: "#718096", added: "#087443", changed: "#805200", removed: "#a32938" };

export function proposalOverlaySourceStatus(value: AgentProposalOverlay): string {
  const capture = value.capture,
    current = value.currentSource;
  const observation = !current
    ? "Current source is unavailable."
    : current.checksum === capture.baseChecksum && current.revision === capture.baseRevision
      ? `The last source observation matches the captured base revision ${capture.baseRevision}.`
      : current.checksum === capture.proposedChecksum &&
          current.revision === capture.proposedRevision
        ? `The last source observation matches proposed revision ${capture.proposedRevision}.`
        : `Current source was observed at revision ${current.revision} and differs from this capture.`;
  const outcome = value.receipt
    ? `Source receipt ${value.receipt.requestId} confirms revision ${value.receipt.revision}; projection ${value.projection?.status ?? "unknown"}.`
    : value.state === "outcome_unknown" || value.state === "applying"
      ? "The source outcome is not confirmed. These ghosts are a proposal, not proof of committed changes."
      : "No source commit is confirmed by this preview.";
  return `${observation} ${outcome}`;
}

/** Include both positions so a removed or moved occurrence cannot be clipped away. */
export function proposalOverlayBounds(scene: AgentOverlayScene): Bounds {
  const points: Point[] = [];
  const addNode = (value: AgentOverlayNode) =>
    points.push(
      { x: value.x, y: value.y - 18 },
      { x: value.x + value.width, y: value.y + value.height + 20 },
    );
  for (const value of scene.nodes) addNode(value);
  for (const value of scene.edges) points.push(...value.points);
  for (const change of scene.changes) {
    if (change.kind === "node") {
      if (change.before) addNode(change.before);
      if (change.after) addNode(change.after);
    } else {
      points.push(...(change.before?.points ?? []), ...(change.after?.points ?? []));
    }
  }
  if (!points.length) return { x: 0, y: 0, width: 640, height: 360 };
  const minX = Math.min(...points.map((point) => point.x)),
    minY = Math.min(...points.map((point) => point.y));
  return {
    x: minX - 32,
    y: minY - 32,
    width: Math.max(160, Math.max(...points.map((point) => point.x)) - minX + 64),
    height: Math.max(120, Math.max(...points.map((point) => point.y)) - minY + 64),
  };
}

function drawNode(
  parent: SVGElement,
  value: AgentOverlayNode,
  status: keyof typeof colors,
  label?: string,
  previous = false,
) {
  const group = svg("g", { "data-occurrence-id": value.id, "data-action": status });
  const rect = svg("rect", {
    x: String(value.x),
    y: String(value.y),
    width: String(value.width),
    height: String(value.height),
    rx: "4",
    fill: status === "base" ? "#f1f4f9" : previous ? "none" : "#ffffff",
    stroke: colors[status],
    "stroke-width": status === "base" ? "1" : "3",
    "stroke-dasharray": previous ? "7 5" : "none",
    "vector-effect": "non-scaling-stroke",
  });
  const title = svg("title");
  title.textContent = `${label ?? "Captured base"}: ${value.label} (${value.id}; source ${value.sourceId})`;
  const caption = svg("text", {
    x: String(value.x + 8),
    y: String(value.y + Math.min(value.height - 6, 22)),
    fill: colors[status],
    "font-size": "13",
    "font-family": "sans-serif",
  });
  caption.textContent = value.label.slice(0, 56);
  group.append(title, rect, caption);
  if (label) {
    const marker = svg("text", {
      x: String(value.x),
      y: String(value.y - 5),
      fill: colors[status],
      "font-size": "12",
      "font-family": "sans-serif",
      "font-weight": "bold",
    });
    marker.textContent = label;
    group.append(marker);
  }
  parent.append(group);
}
function drawEdge(
  parent: SVGElement,
  value: AgentOverlayEdge,
  status: keyof typeof colors,
  label?: string,
  previous = false,
) {
  const group = svg("g", { "data-occurrence-id": value.id, "data-action": status });
  const line = svg("polyline", {
    points: value.points.map((point) => `${point.x},${point.y}`).join(" "),
    fill: "none",
    stroke: colors[status],
    "stroke-width": status === "base" ? "1.5" : "3",
    "stroke-dasharray": previous ? "7 5" : "none",
    "vector-effect": "non-scaling-stroke",
  });
  const title = svg("title");
  title.textContent = `${label ?? "Captured base"}: ${value.label} (${value.id}; source ${value.sourceId})`;
  group.append(title, line);
  if (label && value.points.length) {
    const first = value.points[0]!,
      last = value.points.at(-1)!;
    const caption = svg("text", {
      x: String((first.x + last.x) / 2),
      y: String((first.y + last.y) / 2 - (previous ? 12 : -14)),
      fill: colors[status],
      "font-size": "12",
      "font-family": "sans-serif",
    });
    caption.textContent = `${label}: ${value.label.slice(0, 36)}`;
    group.append(caption);
  }
  parent.append(group);
}
function drawChange(parent: SVGElement, change: AgentOverlayChange) {
  const symbol =
    change.action === "added"
      ? "+ Added"
      : change.action === "removed"
        ? "− Removed"
        : "Δ Proposed";
  if (change.kind === "node") {
    if (change.before)
      drawNode(
        parent,
        change.before,
        change.action,
        change.action === "removed" ? symbol : "Before",
        true,
      );
    if (change.after) drawNode(parent, change.after, change.action, symbol);
  } else {
    if (change.before)
      drawEdge(
        parent,
        change.before,
        change.action,
        change.action === "removed" ? symbol : "Before",
        true,
      );
    if (change.after) drawEdge(parent, change.after, change.action, symbol);
  }
}

/** A frozen read-only layer above the canvas. It never changes selection, source, or navigation. */
export function createAgentProposalOverlay(options: {
  host: HTMLElement;
  report(error: unknown): void;
}) {
  let layer: HTMLElement | undefined,
    previousFocus: Element | null = null;
  let generation = 0;
  const hiddenChildren = new Map<HTMLElement, boolean>();
  let observer: MutationObserver | undefined;
  let keyboard: AbortController | undefined;
  const clear = () => {
    // An empty clear still invalidates a preview request started before navigation.
    generation++;
    observer?.disconnect();
    observer = undefined;
    keyboard?.abort();
    keyboard = undefined;
    for (const [child, inert] of hiddenChildren) child.inert = inert;
    hiddenChildren.clear();
    layer?.remove();
    layer = undefined;
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    previousFocus = null;
  };
  function show(value: AgentProposalOverlay) {
    clear();
    previousFocus = document.activeElement;
    try {
      const section = node("section");
      layer = section;
      section.className = "agent-canvas-proposal-overlay";
      section.setAttribute("aria-label", "Captured proposal preview");
      section.tabIndex = -1;
      Object.assign(section.style, {
        position: "absolute",
        inset: "0",
        zIndex: "40",
        background: "#ffffff",
        color: "#172033",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "12px",
        overflow: "auto",
        boxSizing: "border-box",
      });
      const header = node("div");
      Object.assign(header.style, {
        display: "flex",
        gap: "12px",
        justifyContent: "space-between",
        alignItems: "center",
      });
      const heading = node("h3", "Captured proposal preview");
      heading.style.margin = "0";
      const close = node("button", "Close preview");
      close.type = "button";
      close.className = "button secondary compact";
      close.addEventListener("click", clear);
      header.append(heading, close);
      section.append(header);
      keyboard = new AbortController();
      window.addEventListener(
        "keydown",
        (event) => {
          if (
            event.key !== "Escape" ||
            event.isComposing ||
            event.defaultPrevented ||
            document.querySelector("dialog[open]")
          )
            return;
          event.preventDefault();
          event.stopImmediatePropagation();
          clear();
        },
        { capture: true, signal: keyboard.signal },
      );
      const capture = value.capture;
      const identity = node(
        "p",
        `Model ${value.modelId} · base ${capture.baseRevision} → proposed ${capture.proposedRevision} · ${value.state}. Captured ${capture.capturedAt}.`,
      );
      identity.style.margin = "0";
      section.append(identity);
      const status = node("p", proposalOverlaySourceStatus(value));
      status.setAttribute("role", "status");
      status.style.margin = "0";
      section.append(status);
      const legend = node(
        "p",
        "Read-only captured base · dashed Before / − Removed · solid + Added / Δ Proposed. Close this preview to resume editing.",
      );
      legend.style.margin = "0";
      section.append(legend);
      const controls = node(
        "label",
        `Affected views: ${capture.totalAffectedViews}${capture.omittedViews ? ` (${capture.omittedViews} omitted)` : ""} `,
      );
      const select = node("select");
      select.setAttribute("aria-label", "Affected view in captured proposal");
      for (const view of capture.views) {
        const option = node(
          "option",
          `${view.name} · ${view.action} · ${view.changedNodes} nodes / ${view.changedEdges} edges${view.scene ? "" : " · geometry omitted"}`,
        );
        option.value = view.id;
        select.append(option);
      }
      controls.append(select);
      section.append(controls);
      const content = node("div");
      Object.assign(content.style, {
        flex: "1",
        minHeight: "160px",
        display: "flex",
        flexDirection: "column",
      });
      section.append(content);
      const notes = node("details");
      notes.append(node("summary", "Capture scope and omissions"));
      for (const notice of capture.notices) notes.append(node("p", notice));
      if (capture.error) notes.append(node("p", `${capture.error.code}: ${capture.error.message}`));
      const provenance = node(
        "pre",
        JSON.stringify(
          {
            changeSetId: value.changeSetId,
            reviewDigest: value.reviewDigest,
            baseChecksum: capture.baseChecksum,
            proposedChecksum: capture.proposedChecksum,
            operationsDigest: capture.operationsDigest,
            ...(value.receipt ? { receipt: value.receipt } : {}),
          },
          null,
          2,
        ),
      );
      provenance.style.whiteSpace = "pre-wrap";
      provenance.style.overflowWrap = "anywhere";
      notes.append(provenance);
      section.append(notes);
      const render = () => {
        content.replaceChildren();
        const view = capture.views.find((item) => item.id === select.value);
        if (!view?.scene) {
          content.append(
            node(
              "p",
              capture.error?.message ??
                "Geometry for this affected view exceeds the retained capture budget. Inspect its exact operations in the prepared review.",
            ),
          );
          return;
        }
        const scene = view.scene,
          bounds = proposalOverlayBounds(scene);
        const image = svg("svg", {
          viewBox: `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`,
          role: "img",
          "aria-label": `${view.name}: captured base and proposed changes`,
          preserveAspectRatio: "xMidYMid meet",
        });
        Object.assign(image.style, {
          width: "100%",
          flex: "1",
          minHeight: "180px",
          maxHeight: "65vh",
          background: "#fbfcfe",
        });
        const baseline = svg("g", { "data-layer": "captured-base", opacity: ".65" });
        for (const edge of scene.edges) drawEdge(baseline, edge, "base");
        for (const node of scene.nodes) drawNode(baseline, node, "base");
        const changes = svg("g", { "data-layer": "proposed-changes" });
        for (const change of scene.changes) drawChange(changes, change);
        image.append(baseline, changes);
        content.append(image);
        if (scene.omittedNodes || scene.omittedEdges || scene.omittedChanges || view.hiddenChanges)
          content.append(
            node(
              "p",
              `Omitted from drawing: ${scene.omittedNodes} base nodes, ${scene.omittedEdges} base edges, ${scene.omittedChanges} changes; ${view.hiddenChanges} changed hidden occurrences.`,
            ),
          );
        const list = node("details");
        list.append(node("summary", `Changes in this capture (${scene.changes.length} drawn)`));
        for (const change of scene.changes)
          list.append(
            node(
              "p",
              `${change.action} ${change.kind} ${change.id} · ${change.before?.label ?? "absent"} → ${change.after?.label ?? "absent"}${change.fields.length ? ` · ${change.fields.join(", ")}` : ""}`,
            ),
          );
        if (view.settingsChanged)
          list.append(
            node(
              "p",
              "View settings also changed; exact settings remain in the prepared operations.",
            ),
          );
        content.append(list);
      };
      const protectCanvas = () => {
        // The editing toolbar sits outside the canvas host in the application shell.
        for (const child of [...options.host.children, document.getElementById("editing-toolbar")])
          if (child instanceof HTMLElement && child !== section && !hiddenChildren.has(child)) {
            hiddenChildren.set(child, child.inert);
            child.inert = true;
          }
      };
      select.addEventListener("change", render);
      options.host.append(section);
      protectCanvas();
      observer = new MutationObserver(protectCanvas);
      observer.observe(options.host, { childList: true });
      render();
      close.focus();
    } catch (error) {
      clear();
      options.report(error);
    }
  }
  return {
    show,
    clear,
    dispose: clear,
    get generation() {
      return generation;
    },
  };
}
