import { claimInert, releaseInert } from "./overlay-inert.js";
import { flushWorkspaceLayout } from "./workspace-layout.js";
import {
  AGENT_PANEL_LIMITS,
  CANVAS_MIN_WIDTH,
  rightDockOverflows,
  SPLITTER_WIDTH,
} from "./workspace-layout-state.js";

export type AgentDockPlacement = "right" | "bottom";
export interface AgentDockState {
  placement: AgentDockPlacement;
  width: number;
  height: number;
  expanded: boolean;
  minimized: boolean;
  open: boolean;
}

const defaults = (): AgentDockState => ({
  placement: "right",
  width: AGENT_PANEL_LIMITS.initial,
  height: 420,
  expanded: false,
  minimized: false,
  open: false,
});
const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(max, value)));

export function readAgentDockState(raw: string | null): AgentDockState {
  const state = defaults();
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1)
      return state;
    const record = value as Record<string, unknown>;
    if (record.placement === "right" || record.placement === "bottom")
      state.placement = record.placement;
    if (typeof record.width === "number" && Number.isFinite(record.width))
      state.width = clamp(record.width, AGENT_PANEL_LIMITS.min, AGENT_PANEL_LIMITS.max);
    if (typeof record.height === "number" && Number.isFinite(record.height))
      state.height = clamp(record.height, 220, 800);
    // Opening and full-workspace focus are explicit actions on each page load.
  } catch {
    /* Invalid local preferences must not prevent editing. */
  }
  return state;
}

export function createAgentDock(options: {
  workspace: HTMLElement;
  pane: HTMLElement;
  storageKey: string;
  onChange(state: Readonly<AgentDockState>, compact: boolean): void;
}) {
  const { workspace, pane } = options;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(options.storageKey);
  } catch {
    /* Private-mode storage can be unavailable. */
  }
  let state = readAgentDockState(saved),
    disposed = false,
    frame = 0;
  const events = new AbortController();
  const divider = document.createElement("div");
  divider.className = "agent-workspace-divider";
  divider.tabIndex = 0;
  divider.setAttribute("role", "separator");
  divider.setAttribute("aria-label", "Resize agent workspace");
  divider.setAttribute("aria-controls", pane.id);
  divider.title =
    "Drag to resize. Arrow keys: 10 pixels; Shift: 40. Home/End min/max. Enter collapses. Double-click resets to 420px.";
  workspace.append(divider, pane);
  const claimedSiblings = new Set<HTMLElement>();
  let drag: { pointer: number; start: number; preferred: number; vertical: boolean } | undefined;
  let bounds = "";

  /**
   * DOM-as-API read contract (see workspace-layout.ts sizes()): this module
   * reads `workspace[data-sidebar-collapsed|inspector-collapsed]` and the
   * `data-right-rail` tokens ("inspector" / "agent") published by the
   * workspace layout, and publishes the `data-agent-*` datasets plus
   * `pane[data-preferred-width]` in render() below.
   */
  function dimensions() {
    const width = workspace.clientWidth,
      height = workspace.clientHeight;
    const sidebar = workspace.querySelector<HTMLElement>(":scope > .sidebar");
    const left = sidebar?.getBoundingClientRect().width ?? 0;
    const inspector = workspace.querySelector<HTMLElement>(":scope > #inspector");
    const inspectorWidth = inspector?.getBoundingClientRect().width ?? 0;
    const compact = width <= 760;
    const sidebarCollapsed = workspace.dataset.sidebarCollapsed === "true";
    const inspectorCollapsed = workspace.dataset.inspectorCollapsed === "true";
    const placement =
      state.placement === "right" &&
      rightDockOverflows({
        availableWidth: width,
        sidebarWidth: left,
        sidebarCollapsed,
        inspectorCollapsed,
        agentMinimized: state.minimized,
      })
        ? "bottom"
        : state.placement;
    const splitters =
      (sidebarCollapsed ? 0 : SPLITTER_WIDTH) +
      (inspectorCollapsed ? 0 : SPLITTER_WIDTH) +
      (state.minimized ? 0 : SPLITTER_WIDTH);
    // The common right rail (published by the workspace layout) replaces the
    // collapsed inspector/agent tracks; subtract its rendered width once.
    const railTokens = (workspace.dataset.rightRail ?? "").split(/\s+/).filter(Boolean);
    const railWidth =
      placement === "right" && !compact && railTokens.length > 0
        ? (workspace.querySelector<HTMLElement>("#right-panel-rail")?.getBoundingClientRect()
            .width ?? 0)
        : 0;
    // A narrow bottom pane stacks its composer below the conversation. Reserve
    // enough height for both before allowing the splitter to shrink the pane.
    const paneWidth = width - left - 6;
    const minimum = paneWidth < 720 ? 380 : paneWidth < 880 ? 280 : 220;
    const minHeight = Math.min(minimum, Math.max(160, height - 160));
    const maxWidth = Math.max(
      AGENT_PANEL_LIMITS.min,
      Math.min(
        AGENT_PANEL_LIMITS.max,
        width - left - inspectorWidth - railWidth - splitters - CANVAS_MIN_WIDTH,
      ),
    );
    return {
      compact,
      placement,
      width: clamp(state.width, AGENT_PANEL_LIMITS.min, maxWidth),
      height: clamp(state.height, minHeight, Math.max(minHeight, Math.floor(height * 0.55))),
      minHeight,
      maxWidth,
      maxHeight: Math.max(minHeight, Math.floor(height * 0.55)),
    };
  }

  function save() {
    try {
      localStorage.setItem(
        options.storageKey,
        JSON.stringify({
          version: 1,
          placement: state.placement,
          width: state.width,
          height: state.height,
        }),
      );
    } catch {
      /* Keep the current session's preference. */
    }
  }

  function inertSiblings(full: boolean) {
    for (const sibling of [...workspace.children]) {
      if (!(sibling instanceof HTMLElement) || sibling === pane || sibling === divider) continue;
      const hide = full;
      if (hide && !claimedSiblings.has(sibling)) {
        claimedSiblings.add(sibling);
        claimInert(sibling);
      } else if (!hide && claimedSiblings.has(sibling)) {
        claimedSiblings.delete(sibling);
        releaseInert(sibling);
      }
    }
  }

  function render() {
    if (disposed) return;
    const measured = dimensions();
    const full = state.open && !state.minimized && (state.expanded || measured.compact);
    // Publish side of the dataset contract documented on dimensions().
    workspace.dataset.agentOpen = String(state.open);
    workspace.dataset.agentDock = measured.placement;
    workspace.dataset.agentFull = String(full);
    workspace.dataset.agentMinimized = String(state.minimized);
    pane.dataset.minimized = String(state.minimized);
    pane.dataset.dock = measured.placement;
    pane.dataset.full = String(full);
    pane.hidden = !state.open;
    divider.hidden = !state.open || state.minimized || full;
    // In right-open rail mode the agent track is 0 and the common rail carries
    // its restore control; --agent-width stays 36 only for bottom/full strips.
    const inRightRail =
      state.minimized && measured.placement === "right" && !full && !measured.compact;
    workspace.style.setProperty(
      "--agent-width",
      `${state.minimized ? (inRightRail ? 0 : 36) : measured.width}px`,
    );
    workspace.style.setProperty("--agent-height", `${state.minimized ? 36 : measured.height}px`);
    workspace.style.setProperty("--agent-splitter", `${state.minimized ? 0 : SPLITTER_WIDTH}px`);
    pane.dataset.preferredWidth = String(state.width);
    const vertical = measured.placement === "right";
    const current = vertical ? measured.width : measured.height;
    divider.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
    divider.setAttribute(
      "aria-valuemin",
      String(vertical ? AGENT_PANEL_LIMITS.min : measured.minHeight),
    );
    divider.setAttribute(
      "aria-valuemax",
      String(vertical ? measured.maxWidth : measured.maxHeight),
    );
    divider.setAttribute("aria-valuenow", String(current));
    divider.setAttribute("aria-valuetext", `${current} pixels`);
    inertSiblings(full);
    options.onChange({ ...state }, measured.compact);
    const canvas = workspace.querySelector<HTMLElement>("#canvas-host")?.getBoundingClientRect();
    const next = canvas ? `${canvas.x},${canvas.y},${canvas.width},${canvas.height},${full}` : "";
    if (next !== bounds) {
      bounds = next;
      window.dispatchEvent(new Event("workspace-layout-change"));
    }
  }

  function schedule() {
    if (!frame && !disposed)
      frame = requestAnimationFrame(() => {
        frame = 0;
        render();
      });
  }
  function size(next: number, vertical = dimensions().placement === "right") {
    const measured = dimensions();
    if (vertical) state.width = clamp(next, AGENT_PANEL_LIMITS.min, measured.maxWidth);
    else state.height = clamp(next, measured.minHeight, measured.maxHeight);
    render();
  }
  function endDrag(cancel = false) {
    if (!drag) return;
    const previous = drag;
    drag = undefined;
    if (divider.hasPointerCapture(previous.pointer))
      divider.releasePointerCapture(previous.pointer);
    workspace.classList.remove("agent-workspace-resizing");
    if (cancel) size(previous.preferred, previous.vertical);
    else save();
  }

  divider.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) return;
      const measured = dimensions(),
        vertical = measured.placement === "right";
      drag = {
        pointer: event.pointerId,
        start: vertical ? event.clientX : event.clientY,
        preferred: vertical ? state.width : state.height,
        vertical,
      };
      divider.setPointerCapture(event.pointerId);
      workspace.classList.add("agent-workspace-resizing");
      event.preventDefault();
    },
    { signal: events.signal },
  );
  divider.addEventListener(
    "pointermove",
    (event) => {
      if (!drag) return;
      size(
        drag.preferred + drag.start - (drag.vertical ? event.clientX : event.clientY),
        drag.vertical,
      );
    },
    { signal: events.signal },
  );
  divider.addEventListener("pointerup", () => endDrag(), { signal: events.signal });
  divider.addEventListener("pointercancel", () => endDrag(true), { signal: events.signal });
  divider.addEventListener(
    "lostpointercapture",
    () => {
      if (drag) endDrag(true);
    },
    { signal: events.signal },
  );
  divider.addEventListener(
    "dblclick",
    () => {
      size(AGENT_PANEL_LIMITS.initial);
      save();
    },
    { signal: events.signal },
  );
  divider.addEventListener(
    "keydown",
    (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        state.minimized = true;
        render();
        // The minimized agent's rail toggle may live in the common right
        // rail outside the pane; query the workspace, pane as fallback.
        // Flush the workspace layout synchronously so the common-rail slot
        // is visible in this same task, then focus the toggle directly.
        flushWorkspaceLayout();
        if (!disposed)
          (
            workspace.querySelector<HTMLButtonElement>('[data-right-rail-toggle="agent"]') ??
            pane.querySelector<HTMLButtonElement>(".panel-rail-toggle")
          )?.focus();
        return;
      }
      const measured = dimensions(),
        vertical = measured.placement === "right";
      const keys = vertical ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      if (![...keys, "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 40 : 10;
      size(
        event.key === "Home"
          ? vertical
            ? AGENT_PANEL_LIMITS.min
            : measured.minHeight
          : event.key === "End"
            ? vertical
              ? measured.maxWidth
              : measured.maxHeight
            : (vertical ? measured.width : measured.height) +
              (event.key === keys[0] ? step : -step),
        vertical,
      );
      save();
    },
    { signal: events.signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && drag) {
        event.preventDefault();
        event.stopPropagation();
        endDrag(true);
      }
    },
    { capture: true, signal: events.signal },
  );
  const observer = new ResizeObserver(schedule);
  observer.observe(workspace);
  const sidebar = workspace.querySelector<HTMLElement>(":scope > .sidebar");
  if (sidebar) observer.observe(sidebar);
  const inspector = workspace.querySelector<HTMLElement>(":scope > #inspector");
  if (inspector) observer.observe(inspector);
  render();

  return {
    open() {
      if (!saved) {
        state.placement =
          workspace.clientWidth - (sidebar?.offsetWidth ?? 240) - 426 >= 640 ? "right" : "bottom";
        saved = "chosen";
        save();
      }
      state.open = true;
      state.minimized = false;
      render();
    },
    close() {
      endDrag(true);
      state.open = false;
      state.expanded = false;
      state.minimized = false;
      render();
    },
    minimize() {
      endDrag(true);
      state.minimized = true;
      state.expanded = false;
      render();
    },
    restore() {
      state.open = true;
      state.minimized = false;
      render();
    },
    expand() {
      state.open = true;
      state.minimized = false;
      state.expanded = !state.expanded;
      render();
    },
    restoreDock() {
      state.expanded = false;
      if (dimensions().compact) state.open = false;
      render();
    },
    place(placement: AgentDockPlacement) {
      endDrag(true);
      state.placement = placement;
      state.expanded = false;
      state.open = true;
      state.minimized = false;
      save();
      render();
    },
    get state(): Readonly<AgentDockState> {
      return { ...state };
    },
    dispose() {
      endDrag(true);
      disposed = true;
      events.abort();
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      for (const sibling of claimedSiblings) releaseInert(sibling);
      claimedSiblings.clear();
      for (const key of ["agentOpen", "agentDock", "agentFull", "agentMinimized", "rightRail"])
        delete workspace.dataset[key];
      workspace.style.removeProperty("--agent-width");
      workspace.style.removeProperty("--agent-height");
      workspace.style.removeProperty("--agent-splitter");
      divider.remove();
      pane.remove();
      window.dispatchEvent(new Event("workspace-layout-change"));
    },
  };
}
