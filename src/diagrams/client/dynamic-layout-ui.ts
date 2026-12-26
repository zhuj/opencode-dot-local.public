import {
  ChangeBoundsOperation,
  CompoundOperation,
  type Operation as GlspOperation,
} from "@eclipse-glsp/protocol";
import {
  MAX_EDGE_DISTANCE,
  MAX_NODE_DISTANCE,
  MAX_NODE_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  MIN_NODE_DISTANCE,
  MIN_NODE_EDGE_DISTANCE,
  resolveConnectionPreferences,
} from "../connection-preferences.js";
import type {
  Bounds,
  LayoutDirection,
  ModelSnapshot,
  Profile,
  ViewProjection,
} from "../contracts.js";
import { edgeLabelBindings } from "../edge-label-geometry.js";
import { edgeLabelLayoutInput, edgeLabelLayoutOptions } from "../edge-label-layout.js";
import {
  type ForceLayoutGraph,
  type ForceLayoutOptions,
  type ForcePositionUpdate,
  forceLayoutOptions,
} from "../force-layout.js";
import type { LiveHierarchyRoutingQuality } from "../live-hierarchy-routing.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { effectiveSlotDisplay } from "../slot-presentation.js";
import type { HelpContent } from "../type-help.js";
import type { CanvasGestureState, DiagramCanvas } from "./canvas.js";
import {
  createForceLayoutRunner,
  type ForceLayoutFrame,
  type ForceLayoutRunner,
  type ForceLayoutRunState,
} from "./force-layout-runner.js";
import { disposeInformation, informationButton } from "./information-ui.js";
import { liveRoutingSignature } from "./live-routing-state.js";
import { getDisplayOptions } from "./presentation-state.js";
import { isDynamicView } from "./view-presentation.js";
import "./dynamic-layout-ui.css";

interface DynamicLayoutContext {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  viewId(): string;
  selection(): string[];
  canvas(): DiagramCanvas | undefined;
  visibleFilter?(): boolean;
  ready?(): boolean;
  /** Resolve only after the exact rounded positions are present in authoritative storage. */
  confirmLayout?(
    modelId: string,
    viewId: string,
    positions: readonly Placement[],
    signal: AbortSignal,
  ): Promise<boolean>;
  /** Route only after the exact live positions are confirmed; the host guards the model snapshot. */
  routeHierarchy?(
    modelId: string,
    viewId: string,
    options: ForceLayoutOptions,
    signal: AbortSignal,
  ): Promise<{ quality: LiveHierarchyRoutingQuality; signature: string } | undefined>;
  changed?(): void;
  report(error: unknown): void;
}

interface Placement {
  occurrenceId: string;
  x: number;
  y: number;
}
interface SaveBaseNode extends Bounds {
  entityId: string;
  type: string | undefined;
}
interface LiveRun {
  modelId: string;
  viewId: string;
  canvas: DiagramCanvas;
  snapshot: ModelSnapshot;
  profile: Profile;
  runner: ForceLayoutRunner;
  options: ForceLayoutOptions;
  panel: HTMLElement;
  status: HTMLElement;
  detail: HTMLElement;
  pause: HTMLButtonElement;
  close: HTMLButtonElement;
  stop: HTMLButtonElement;
  error: HTMLElement;
  mutatingControls: (HTMLButtonElement | HTMLInputElement | HTMLSelectElement)[];
  routeStatus?: HTMLElement;
  routeRetry?: HTMLButtonElement;
  routing?: Promise<void>;
  routingAbort?: AbortController;
  routedGeneration?: number;
  routeQuality?: LiveHierarchyRoutingQuality;
  routeInput?: string;
  routeIssue?: string;
  pins: HTMLElement;
  pinButton: HTMLButtonElement;
  unpinButton: HTMLButtonElement;
  positions: Map<string, Bounds>;
  identities: Map<string, string>;
  pinned: Set<string>;
  sizeOverrides: Map<string, { width: number; height: number }>;
  signature: string;
  manualPaused: boolean;
  gesture: boolean;
  disposed: boolean;
  stopPhase?: "capturing" | "sealed";
  saveError?: string;
  saveBase?: Map<string, SaveBaseNode>;
  discard: AbortController;
  generation: number;
  bufferedGeneration: number;
  pendingPaint?: Placement[];
  painting?: Promise<void>;
  paintTimer?: number;
  nextPaintAt: number;
  paintCost: number;
  saving?: Promise<void>;
  draining?: Promise<boolean>;
  beforeUnload?: (event: BeforeUnloadEvent) => void;
  visibility?: () => void;
  timer: number;
  resumeTimer?: number;
  state: ForceLayoutRunState;
  frame?: ForceLayoutFrame;
  lastStatus: number;
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] => {
  const item = document.createElement(tag);
  item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
};
const button = (text: string, className = "button secondary compact") => {
  const item = el("button", className, text);
  item.type = "button";
  return item;
};
const option = (label: string, value: string) => {
  const item = el("option", "", label);
  item.value = value;
  return item;
};
const selectedOccurrences = (selection: readonly string[]) => [
  ...new Set(selection.filter((id) => id.startsWith("node:")).map((id) => id.slice(5))),
];
const protectedOccurrences = (
  view: ViewProjection,
  options: Pick<ForceLayoutOptions, "respectPins" | "preserveManualRoutes">,
): Set<string> => {
  const fixed = new Set(
    options.respectPins ? Object.keys(view.nodes).filter((id) => view.nodeHints?.[id]?.pinned) : [],
  );
  if (options.preserveManualRoutes)
    for (const edge of Object.values(view.edges)) {
      if (
        edge.routeMode === "manual" ||
        (edge.routeMode === undefined && edge.routingPoints?.length)
      ) {
        fixed.add(edge.sourceOccurrenceId);
        fixed.add(edge.targetOccurrenceId);
      }
    }
  return fixed;
};
const stopped = Symbol("live-layout-stopped");
const help = (title: string, summary: string, details: string[]): HelpContent => ({
  title,
  summary,
  details,
  links: [
    { label: "Obsidian · Graph forces", url: "https://obsidian.md/help/plugins/graph" },
    { label: "D3 · Force simulation concepts", url: "https://d3js.org/d3-force/simulation" },
  ],
});

/** Live force layout changes the current canvas; its controls and pin state are session-only. */
export class DynamicLayoutUI {
  private run?: LiveRun;
  private stopping?: Promise<void>;

  constructor(private readonly ctx: DynamicLayoutContext) {}

  active(): boolean {
    return !!this.run && !this.run.disposed;
  }

  presentationChanged(): void {
    if (this.run) this.observe(this.run.snapshot);
  }

  async start(options: Partial<ForceLayoutOptions> = {}): Promise<void> {
    await this.stop(true);
    const snapshot = this.ctx.snapshot(),
      profile = this.ctx.profile(),
      canvas = this.ctx.canvas(),
      viewId = this.ctx.viewId();
    if (!snapshot || !profile || !canvas || this.ctx.ready?.() === false) return;
    const view = projectView(snapshot.document, profile, viewId);
    const nodes = Object.values(view.nodes);
    if (nodes.length < 2) {
      this.ctx.report(new Error("Add at least two visible nodes before starting live layout."));
      return;
    }
    const mean = nodes.reduce(
      (point, node) => ({
        x: point.x + node.x + node.width / 2,
        y: point.y + node.y + node.height / 2,
      }),
      { x: 0, y: 0 },
    );
    const preferences = resolveConnectionPreferences(view.layout);
    const configuration = forceLayoutOptions({
      minimumNodeDistance: preferences.minimumNodeDistance,
      minimumNodeEdgeDistance: preferences.minimumNodeEdgeDistance,
      minimumEdgeDistance: preferences.minimumEdgeDistance,
      ...options,
      direction: options.direction ?? view.layout?.direction ?? "right",
      relationDirection: options.relationDirection ?? preferences.relationDirection,
      centerX: options.centerX ?? mean.x / nodes.length,
      centerY: options.centerY ?? mean.y / nodes.length,
    });
    const panel = el("section", "dynamic-layout-panel");
    panel.id = "dynamic-layout-panel";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Live layout");
    const heading = el("header", "dynamic-layout-heading");
    const title = el("h2", "", "Live layout");
    const collapse = button("−", "icon-button dynamic-layout-collapse");
    collapse.setAttribute("aria-controls", "dynamic-layout-controls");
    const close = button("×", "icon-button");
    close.setAttribute("aria-label", "Close live layout and keep positions");
    close.title = "Stop and keep layout";
    heading.append(
      title,
      informationButton(
        help(
          "Live layout",
          "The current diagram moves as forces balance or settles into directed layers.",
          [
            "Positions are kept in memory while the simulation runs. The newest positions are saved periodically and when you stop or leave the view.",
            "Drag a node to hold it in place. The simulation pauses while you drag. Use Unpin selected to release it.",
            "Hierarchical mode follows the selected relationship direction, target-to-source by default. It reduces crossings between layers while keeping each connection’s shape choice.",
            "Node bodies and named-port tabs participate in collision avoidance. Respect pinned nodes and Preserve manual routes are off by default. Enable them to protect existing placement or bends; session pins and dragged nodes stay fixed until you release them.",
            "Node to edge and edge to edge distances apply to automatic perpendicular connections after movement settles. Semantic relationships and individual shape choices stay unchanged.",
          ],
        ),
        { container: panel, label: "About live layout" },
      ),
      collapse,
      close,
    );
    const description = el(
      "p",
      "dynamic-layout-description",
      "Adjust the graph while you work. Positions save automatically.",
    );
    const settings = el("div", "dynamic-layout-settings");
    const mutatingControls: LiveRun["mutatingControls"] = [];
    const modeField = el("div", "dynamic-layout-field"),
      modeLabel = el("label", "", "Layout mode"),
      mode = el("select");
    mode.id = "force-mode";
    modeLabel.htmlFor = mode.id;
    mode.append(option("Free", "free"), option("Hierarchical", "hierarchical"));
    mode.value = configuration.mode;
    modeField.append(modeLabel, mode);
    const directionField = el("div", "dynamic-layout-field"),
      directionLabel = el("label", "", "Direction"),
      direction = el("select");
    direction.id = "force-direction";
    directionLabel.htmlFor = direction.id;
    for (const [value, label] of [
      ["right", "Left → right"],
      ["left", "Right → left"],
      ["down", "Top → bottom"],
      ["up", "Bottom → top"],
    ])
      direction.append(option(label, value));
    direction.value = configuration.direction;
    directionField.append(directionLabel, direction);
    const relationField = el("div", "dynamic-layout-field"),
      relationLabel = el("label", "", "Relationship direction"),
      relationDirection = el("select");
    relationDirection.id = "force-relation-direction";
    relationLabel.htmlFor = relationDirection.id;
    relationDirection.append(
      option("Target → source", "reverse"),
      option("Source → target", "forward"),
    );
    relationDirection.value = configuration.relationDirection;
    relationField.append(relationLabel, relationDirection);
    const hierarchyNote = el("p", "dynamic-layout-hierarchy-note");
    const updateModeControls = () => {
      const hierarchical = mode.value === "hierarchical";
      directionField.hidden = hierarchyNote.hidden = !hierarchical;
      direction.disabled = !hierarchical;
      relationField.hidden = !hierarchical;
      relationDirection.disabled = !hierarchical;
      hierarchyNote.textContent = `Follow ${relationDirection.value === "reverse" ? "target → source" : "source → target"} in layers. Moving nodes keeps connection shapes; existing perpendicular paths can adjust after settling.`;
      panel.dataset.mode = mode.value;
      panel.dataset.direction = direction.value;
    };
    updateModeControls();
    settings.append(modeField, directionField, relationField, hierarchyNote);
    mutatingControls.push(mode, direction, relationDirection);
    const configure = (patch: Partial<ForceLayoutOptions>) => {
      const run = this.run;
      if (!run || run.panel !== panel || !this.interactive(run)) return;
      this.cancelRouting(run);
      run.options = forceLayoutOptions(patch, run.options);
      if (patch.respectPins !== undefined || patch.preserveManualRoutes !== undefined) {
        run.pendingPaint = undefined;
        run.runner.start(this.graph(run, run.snapshot, run.profile), run.options);
        if (run.manualPaused || run.gesture) run.runner.pause();
      } else run.runner.configure(patch);
      this.status(run, true);
    };
    mode.addEventListener("change", () => {
      updateModeControls();
      configure({ mode: mode.value as ForceLayoutOptions["mode"] });
    });
    direction.addEventListener("change", () => {
      updateModeControls();
      configure({ direction: direction.value as LayoutDirection });
    });
    relationDirection.addEventListener("change", () => {
      updateModeControls();
      configure({
        relationDirection: relationDirection.value as ForceLayoutOptions["relationDirection"],
      });
    });
    const distances = el("details", "dynamic-layout-tuning"),
      distanceBody = el("div", "dynamic-layout-settings");
    distances.append(el("summary", "", "Spacing and protection"), distanceBody);
    for (const control of [
      {
        key: "minimumNodeDistance",
        label: "Node to node distance",
        min: MIN_NODE_DISTANCE,
        max: MAX_NODE_DISTANCE,
      },
      {
        key: "minimumNodeEdgeDistance",
        label: "Node to edge distance",
        min: MIN_NODE_EDGE_DISTANCE,
        max: MAX_NODE_EDGE_DISTANCE,
      },
      {
        key: "minimumEdgeDistance",
        label: "Edge to edge distance",
        min: MIN_EDGE_DISTANCE,
        max: MAX_EDGE_DISTANCE,
      },
    ] as const) {
      const row = el("div", "dynamic-layout-field"),
        label = el("label", "", control.label),
        input = el("input");
      input.id = `force-${control.key}`;
      label.htmlFor = input.id;
      input.type = "number";
      input.required = true;
      input.min = String(control.min);
      input.max = String(control.max);
      input.step = "any";
      input.inputMode = "decimal";
      input.value = String(configuration[control.key]);
      mutatingControls.push(input);
      row.append(label, input);
      distanceBody.append(row);
      input.addEventListener("change", () => {
        if (input.reportValidity()) configure({ [control.key]: input.valueAsNumber });
      });
    }
    for (const control of [
      { key: "respectPins", label: "Respect pinned nodes" },
      { key: "preserveManualRoutes", label: "Preserve manual routes" },
    ] as const) {
      const label = el("label", "dynamic-layout-settling"),
        input = el("input");
      input.type = "checkbox";
      input.id = `force-${control.key}`;
      input.checked = configuration[control.key];
      mutatingControls.push(input);
      label.append(input, el("span", "", control.label));
      distanceBody.append(label);
      input.addEventListener("change", () => configure({ [control.key]: input.checked }));
    }
    distanceBody.append(
      el(
        "p",
        "dynamic-layout-hierarchy-note",
        "Changes apply to this live-layout session. Set saved defaults in View. Protected routes and saved pins can limit spacing; dragged or explicitly pinned nodes stay fixed.",
      ),
    );
    settings.append(distances);
    const tuning = el("details", "dynamic-layout-tuning"),
      tuningBody = el("div", "dynamic-layout-settings");
    tuning.append(el("summary", "", "Force tuning"), tuningBody);
    const controls: {
      key: "centerForce" | "repelForce" | "linkForce" | "linkDistance";
      label: string;
      min: number;
      max: number;
      step: number;
      summary: string;
    }[] = [
      {
        key: "centerForce",
        label: "Center force",
        min: 0,
        max: 0.02,
        step: 0.0002,
        summary:
          "Pull nodes toward the center of this view. Increase this to keep disconnected components closer together.",
      },
      {
        key: "repelForce",
        label: "Repel force",
        min: 0,
        max: 6000,
        step: 50,
        summary: "Push nodes away from one another. Increase this to spread the graph apart.",
      },
      {
        key: "linkForce",
        label: "Link force",
        min: 0,
        max: 0.5,
        step: 0.01,
        summary:
          "Draw connected nodes toward their preferred spacing. Increase this to hold connected groups more tightly.",
      },
      {
        key: "linkDistance",
        label: "Link distance",
        min: 40,
        max: 800,
        step: 10,
        summary:
          "Set the preferred spacing between connected node centers. Large bodies and port tabs still keep enough room to avoid overlap.",
      },
    ];
    for (const control of controls) {
      const row = el("div", "dynamic-layout-field"),
        caption = el("div", "dynamic-layout-caption");
      const label = el("label", "", control.label);
      label.htmlFor = `force-${control.key}`;
      const output = el("output", "dynamic-layout-value", String(configuration[control.key]));
      const input = el("input");
      input.id = label.htmlFor;
      input.type = "range";
      input.min = String(control.min);
      input.max = String(control.max);
      input.step = String(control.step);
      input.value = String(configuration[control.key]);
      mutatingControls.push(input);
      caption.append(
        label,
        informationButton(
          help(control.label, control.summary, [
            "Changes take effect immediately and reheat the simulation.",
          ]),
          { container: panel, label: `About ${control.label.toLowerCase()}` },
        ),
        output,
      );
      row.append(caption, input);
      if (control.key === "linkDistance") settings.append(row);
      else tuningBody.append(row);
      input.addEventListener("input", () => {
        const run = this.run;
        if (!run || run.panel !== panel || !this.interactive(run)) return;
        configure({ [control.key]: input.valueAsNumber });
        output.value = String(run.options[control.key]);
      });
    }
    settings.append(tuning);
    const settling = el("label", "dynamic-layout-settling");
    const keepSettling = el("input");
    keepSettling.type = "checkbox";
    keepSettling.checked = configuration.keepSettling;
    keepSettling.setAttribute("aria-label", "Keep settling");
    keepSettling.dataset.option = "keep-settling";
    settling.append(
      keepSettling,
      el("span", "", "Keep settling"),
      informationButton(
        help(
          "Keep settling",
          "Continue gentle automatic reheating while the layout is still making meaningful progress.",
          [
            "When movement becomes stable, the simulation rests without using background simulation ticks. Changing a force or choosing Reheat once starts it again.",
            "Uncheck this option to let the current simulation cool. Pause layout temporarily stops movement without changing this option.",
            "This choice lasts for this live-layout session only.",
          ],
        ),
        { container: panel, label: "About keeping the layout settling" },
      ),
    );
    mutatingControls.push(keepSettling);
    keepSettling.addEventListener("change", () => {
      const run = this.run;
      if (!run || run.panel !== panel || !this.interactive(run)) return;
      if (keepSettling.checked) this.cancelRouting(run);
      run.options = forceLayoutOptions({ keepSettling: keepSettling.checked }, run.options);
      run.runner.configure({ keepSettling: run.options.keepSettling });
      this.status(run, true);
    });
    const actions = el("div", "dynamic-layout-actions");
    const pause = button("Pause layout"),
      reheat = button("Reheat once"),
      fit = button("Fit diagram");
    actions.append(pause, reheat, fit);
    const pins = el("div", "dynamic-layout-pins");
    const pinButton = button("Pin selected"),
      unpinButton = button("Unpin selected");
    const stop = button("Stop and keep layout", "button primary compact dynamic-layout-stop");
    mutatingControls.push(close, stop, pause, reheat, pinButton, unpinButton);
    const pinCount = el(
      "span",
      "dynamic-layout-pin-count",
      isDynamicView(snapshot.document, viewId) || this.ctx.visibleFilter?.()
        ? "No pinned nodes"
        : "0 pinned",
    );
    pins.append(pinButton, unpinButton, pinCount);
    const status = el("p", "dynamic-layout-status", "Starting…");
    status.setAttribute("role", "status");
    const detail = el(
      "p",
      "dynamic-layout-detail",
      "Drag nodes to pin them. Stop or change view to save the latest positions.",
    );
    const routeStatus = el("p", "dynamic-layout-route-status");
    routeStatus.hidden = configuration.mode !== "hierarchical";
    routeStatus.setAttribute("role", "status");
    const routeRetry = button("Retry routing");
    routeRetry.hidden = true;
    mutatingControls.push(routeRetry);
    const error = el("p", "dynamic-layout-error");
    error.hidden = true;
    error.setAttribute("role", "alert");
    const controlsBody = el("div", "dynamic-layout-controls");
    controlsBody.id = "dynamic-layout-controls";
    controlsBody.append(description, settings, settling, pins, detail);
    const setCollapsed = (collapsed: boolean) => {
      controlsBody.hidden = collapsed;
      panel.dataset.collapsed = String(collapsed);
      collapse.textContent = collapsed ? "+" : "−";
      collapse.setAttribute("aria-expanded", String(!collapsed));
      collapse.setAttribute(
        "aria-label",
        collapsed ? "Expand live layout controls" : "Collapse live layout controls",
      );
      collapse.title = collapsed ? "Expand live layout controls" : "Collapse live layout controls";
    };
    setCollapsed(window.innerWidth <= 700);
    collapse.addEventListener("click", () => setCollapsed(!controlsBody.hidden));
    panel.append(heading, controlsBody, actions, status, routeStatus, routeRetry, error, stop);
    let run!: LiveRun;
    const runner = createForceLayoutRunner({
      onFrame: (frame) => this.frame(run, frame),
      onState: (state) => {
        if (!run || run.disposed) return;
        run.state = state;
        this.status(run, true);
        if (state === "settled" && !run.manualPaused && !run.gesture)
          void (
            run.options.mode === "hierarchical"
              ? this.finishHierarchy(run)
              : this.save(run, "forced")
          ).catch(this.ctx.report);
      },
      onError: (error) => {
        this.ctx.report(error);
        void this.stop(true).catch(this.ctx.report);
      },
    });
    run = {
      modelId: snapshot.document.id,
      viewId,
      canvas,
      snapshot,
      profile,
      runner,
      options: configuration,
      panel,
      status,
      detail,
      pause,
      close,
      stop,
      error,
      mutatingControls,
      routeStatus,
      routeRetry,
      pins: pinCount,
      pinButton,
      unpinButton,
      positions: new Map(nodes.map((node) => [node.id, { ...node }])),
      identities: new Map(),
      pinned: new Set(),
      sizeOverrides: new Map(),
      signature: "",
      manualPaused: false,
      gesture: false,
      disposed: false,
      discard: new AbortController(),
      generation: 0,
      bufferedGeneration: 0,
      timer: 0,
      state: "running",
      lastStatus: 0,
      nextPaintAt: 0,
      paintCost: 0,
    };
    this.run = run;
    this.ctx.changed?.();
    run.beforeUnload = (event) => {
      if (run.disposed || run.generation === run.bufferedGeneration) return;
      event.preventDefault();
      event.returnValue = "";
      if (this.interactive(run)) void this.pauseAndFlush().catch(this.ctx.report);
    };
    run.visibility = () => {
      if (!document.hidden || !this.interactive(run)) return;
      run.runner.flush();
      void this.save(run, "forced")
        .then(() =>
          this.interactive(run) && this.canSave(run) ? run.canvas.flushGeometry() : false,
        )
        .catch(this.ctx.report);
    };
    window.addEventListener("beforeunload", run.beforeUnload);
    document.addEventListener("visibilitychange", run.visibility);
    const stopAndKeep = () => {
      if (this.run === run && !run.disposed && !run.stopPhase)
        void this.stop(true).catch(this.ctx.report);
    };
    close.addEventListener("click", stopAndKeep);
    stop.addEventListener("click", stopAndKeep);
    pause.addEventListener("click", () => {
      if (!this.interactive(run)) return;
      if (run.manualPaused) {
        this.cancelRouting(run);
        run.manualPaused = false;
        run.runner.resume();
        this.status(run, true);
      } else void this.pauseAndFlush().catch(this.ctx.report);
    });
    reheat.addEventListener("click", () => {
      if (this.interactive(run)) {
        this.cancelRouting(run);
        run.runner.reheat(1);
        this.status(run, true);
      }
    });
    routeRetry.addEventListener("click", () => {
      if (this.interactive(run))
        void this.pauseAndFlush()
          .then((saved) => (saved ? this.finishHierarchy(run) : undefined))
          .catch(this.ctx.report);
    });
    fit.addEventListener("click", () => run.canvas.fit());
    pinButton.addEventListener("click", () => this.pinSelection(run, true));
    unpinButton.addEventListener("click", () => this.pinSelection(run, false));
    (document.getElementById("canvas-wrap") ?? document.body).append(panel);
    const graph = this.graph(run, snapshot, profile);
    run.runner.start(graph, run.options);
    run.timer = window.setInterval(() => {
      this.status(run);
      if (!run.manualPaused && !run.gesture) void this.save(run, "periodic").catch(this.ctx.report);
    }, 1000);
    this.status(run, true);
  }

  private graph(run: LiveRun, snapshot: ModelSnapshot, profile: Profile): ForceLayoutGraph {
    const view = projectView(snapshot.document, profile, run.viewId);
    const protectedNodes = protectedOccurrences(view, run.options);
    const anchored = edgeLabelLayoutInput(snapshot.document, profile, run.viewId);
    const movable =
      anchored &&
      edgeLabelLayoutOptions(anchored, {
        nodeIds: undefined as string[] | undefined,
        preserveManualRoutes: run.options.preserveManualRoutes,
      }).nodeIds;
    if (movable) {
      const ids = new Set(movable);
      for (const id of Object.keys(view.nodes)) if (!ids.has(id)) protectedNodes.add(id);
    }
    const displayedPorts = portsForView(
      snapshot.document,
      profile,
      view,
      getDisplayOptions(snapshot.document.id),
    );
    const nodes = Object.values(view.nodes)
      .filter((node) => !anchored?.bindings.has(node.id))
      .sort((a, b) => a.id.localeCompare(b.id));
    document
      .getElementById("canvas-wrap")
      ?.setAttribute("data-live-layout-large", String(nodes.length >= 250));
    const present = new Set(nodes.map((node) => node.id));
    for (const id of run.positions.keys())
      if (!present.has(id)) {
        run.positions.delete(id);
        run.pinned.delete(id);
        run.identities.delete(id);
        run.sizeOverrides.delete(id);
      }
    const graph: ForceLayoutGraph = {
      nodes: nodes.map((node) => {
        const entity = snapshot.document.entities[node.entityId];
        const identity = `${node.entityId}\0${entity?.type}`;
        const previous =
          run.identities.get(node.id) === identity || !run.identities.has(node.id)
            ? run.positions.get(node.id)
            : undefined;
        run.identities.set(node.id, identity);
        const override = run.sizeOverrides.get(node.id);
        if (override?.width === node.width && override.height === node.height)
          run.sizeOverrides.delete(node.id);
        const bounds = {
          ...node,
          ...(previous ? { x: previous.x, y: previous.y } : {}),
          ...(run.sizeOverrides.get(node.id) ?? {}),
        };
        run.positions.set(node.id, bounds);
        const footprint = nodePortLayoutBounds(bounds, displayedPorts.get(node.id));
        return {
          id: node.id,
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          pinned: run.pinned.has(node.id) || protectedNodes.has(node.id),
          padding: {
            left: bounds.x - footprint.x,
            top: bounds.y - footprint.y,
            right: footprint.x + footprint.width - bounds.x - bounds.width,
            bottom: footprint.y + footprint.height - bounds.y - bounds.height,
          },
        };
      }),
      edges: Object.values(view.edges)
        .filter(
          (edge) => present.has(edge.sourceOccurrenceId) && present.has(edge.targetOccurrenceId),
        )
        .map((edge) => ({ sourceId: edge.sourceOccurrenceId, targetId: edge.targetOccurrenceId })),
    };
    run.signature = this.signature(snapshot, profile, run.viewId, run.options);
    return graph;
  }

  private signature(
    snapshot: ModelSnapshot,
    profile: Profile,
    viewId: string,
    options: ForceLayoutOptions,
  ): string {
    const view = projectView(snapshot.document, profile, viewId);
    const display = getDisplayOptions(snapshot.document.id);
    const anchors = edgeLabelBindings(snapshot.document, view);
    return JSON.stringify([
      Object.values(view.nodes)
        .map((node) => [
          node.id,
          node.entityId,
          node.width,
          node.height,
          snapshot.document.entities[node.entityId]?.type,
          snapshot.document.entities[node.entityId]?.ports,
          view.nodeHints?.[node.id]?.ports,
          effectiveSlotDisplay(display, node.entityId),
          options.respectPins && view.nodeHints?.[node.id]?.pinned,
          anchors.get(node.id),
        ])
        .sort(),
      Object.values(view.edges)
        .map((edge) => [
          edge.id,
          edge.sourceOccurrenceId,
          edge.targetOccurrenceId,
          edge.relationshipId,
          options.preserveManualRoutes &&
            (edge.routeMode === "manual" ||
              (edge.routeMode === undefined && !!edge.routingPoints?.length)),
        ])
        .sort(),
    ]);
  }

  observe(snapshot: ModelSnapshot): void {
    const run = this.run;
    if (!run || run.disposed) return;
    if (
      snapshot.document.id !== run.modelId ||
      this.ctx.viewId() !== run.viewId ||
      this.ctx.canvas() !== run.canvas
    ) {
      void this.stop(true).catch(this.ctx.report);
      return;
    }
    if (run.stopPhase) {
      if (!this.currentView(run)) void this.stop(false).catch(this.ctx.report);
      return;
    }
    const profile = this.ctx.profile();
    if (!profile) return;
    try {
      const signature = this.signature(snapshot, profile, run.viewId, run.options);
      run.snapshot = snapshot;
      run.profile = profile;
      if (
        run.routeInput &&
        !run.routing &&
        run.routeInput !==
          liveRoutingSignature(
            snapshot.document,
            profile,
            run.viewId,
            getDisplayOptions(run.modelId),
          )
      ) {
        this.cancelRouting(run);
        if (
          signature === run.signature &&
          run.options.mode === "hierarchical" &&
          run.state === "settled" &&
          !run.manualPaused &&
          !run.gesture
        )
          void this.finishHierarchy(run).catch(this.ctx.report);
      }
      if (signature === run.signature) {
        this.status(run, true);
        return;
      }
      this.cancelRouting(run);
      run.pendingPaint = undefined;
      const graph = this.graph(run, snapshot, profile);
      run.runner.start(graph, run.options);
      if (run.manualPaused || run.gesture) run.runner.pause();
      this.status(run, true);
    } catch (error) {
      this.ctx.report(error);
      void this.stop(false);
    }
  }

  private frame(run: LiveRun, frame: ForceLayoutFrame): void {
    if (
      this.run !== run ||
      run.disposed ||
      run.discard.signal.aborted ||
      run.gesture ||
      run.stopPhase === "sealed"
    )
      return;
    const placements: Placement[] = [];
    let changed = false;
    for (let index = 0; index < frame.ids.length; index++) {
      const id = frame.ids[index],
        previous = run.positions.get(id);
      if (!previous) continue;
      const x = Math.max(-1_000_000, Math.min(1_000_000, frame.positions[index * 2]));
      const y = Math.max(-1_000_000, Math.min(1_000_000, frame.positions[index * 2 + 1]));
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      // Persisted geometry has hundredth-unit precision. Small successive
      // frames can cross that boundary even when no single step exceeds .01.
      changed ||=
        Math.round(previous.x * 100) !== Math.round(x * 100) ||
        Math.round(previous.y * 100) !== Math.round(y * 100);
      run.positions.set(id, { ...previous, x, y });
      placements.push({ occurrenceId: id, x, y });
    }
    run.frame = frame;
    if (changed) {
      run.generation++;
      run.pendingPaint = placements;
      this.schedulePaint(run);
    }
    this.status(run);
  }

  private paint(run: LiveRun): Promise<void> {
    if (run.painting) return run.painting;
    if (run.disposed || run.discard.signal.aborted || !run.pendingPaint || run.gesture)
      return Promise.resolve();
    const placements = run.pendingPaint;
    run.pendingPaint = undefined;
    const started = performance.now();
    run.painting = (async () => {
      await run.canvas.previewLayout(placements);
      const duration = performance.now() - started;
      run.paintCost = run.paintCost ? run.paintCost * 0.65 + duration * 0.35 : duration;
      // Expensive SVG updates get explicit idle time for input. The worker keeps
      // calculating and replaces pendingPaint with its newest frame meanwhile.
      const inputBudget =
        run.paintCost > 12 ? Math.min(250, Math.max(16, run.paintCost * 0.65)) : 0;
      run.nextPaintAt = performance.now() + inputBudget;
    })().finally(() => {
      run.painting = undefined;
      this.schedulePaint(run);
    });
    return run.painting;
  }

  private schedulePaint(run: LiveRun): void {
    if (
      run.stopPhase ||
      run.disposed ||
      run.discard.signal.aborted ||
      run.gesture ||
      !run.pendingPaint ||
      run.painting ||
      run.paintTimer !== undefined
    )
      return;
    const delay = Math.max(0, run.nextPaintAt - performance.now());
    // Use a task boundary even when a slow render completes with another frame
    // waiting, instead of draining a continuously replenished microtask loop.
    if (delay > 0)
      run.paintTimer = window.setTimeout(() => {
        run.paintTimer = undefined;
        void this.paint(run).catch((error) => {
          if (this.canSave(run)) this.ctx.report(error);
        });
      }, delay);
    else
      void this.paint(run).catch((error) => {
        if (this.canSave(run)) this.ctx.report(error);
      });
  }

  private async drainPaint(run: LiveRun): Promise<void> {
    if (run.paintTimer !== undefined) {
      window.clearTimeout(run.paintTimer);
      run.paintTimer = undefined;
    }
    if (run.painting) await run.painting;
    if (run.paintTimer !== undefined) {
      window.clearTimeout(run.paintTimer);
      run.paintTimer = undefined;
    }
    if (run.pendingPaint && !run.gesture && !run.discard.signal.aborted) await this.paint(run);
  }

  private placements(run: LiveRun): Placement[] {
    return [...run.positions].map(([occurrenceId, bounds]) => ({
      occurrenceId,
      x: bounds.x,
      y: bounds.y,
    }));
  }

  private cancelRouting(run: LiveRun): void {
    run.routingAbort?.abort();
    run.routedGeneration = undefined;
    run.routeQuality = undefined;
    run.routeIssue = undefined;
    run.routeInput = undefined;
  }

  /** Movement and route refinement share a save boundary, never one planner per animation frame. */
  private async finishHierarchy(run: LiveRun, final = false): Promise<void> {
    if (
      run.options.mode !== "hierarchical" ||
      !this.ctx.routeHierarchy ||
      !this.canSave(run) ||
      (run.stopPhase && !final)
    )
      return;
    if (run.routing) {
      if ((await this.untilDiscarded(run, run.routing)) !== stopped)
        return this.finishHierarchy(run, final);
      return;
    }
    if (run.routedGeneration === run.generation) return;
    const controller = new AbortController(),
      generation = run.generation;
    const options = run.options;
    const current = () =>
      !controller.signal.aborted &&
      this.canSave(run) &&
      run.generation === generation &&
      run.options === options &&
      run.options.mode === "hierarchical";
    const discard = () => controller.abort();
    run.discard.signal.addEventListener("abort", discard, { once: true });
    run.routingAbort = controller;
    run.routeIssue = undefined;
    run.routing = (async () => {
      if (!final) {
        await this.drainPaint(run);
        if (!current()) return;
        await this.save(run, "forced");
        if (!current() || run.stopPhase) return;
        if (!(await run.canvas.flushGeometry()))
          throw new Error("The latest layout could not be saved before routing connections.");
        if (!current()) return;
        if (
          this.ctx.confirmLayout &&
          !(await this.ctx.confirmLayout(
            run.modelId,
            run.viewId,
            this.placements(run),
            controller.signal,
          ))
        ) {
          if (current())
            throw new Error(
              "The latest positions have not been confirmed in storage. Retry routing after the pending edit finishes.",
            );
          return;
        }
      }
      if (!current() || (run.stopPhase && !final)) return;
      if (final) run.status.textContent = "Routing connections…";
      const result = await this.ctx.routeHierarchy!(
        run.modelId,
        run.viewId,
        options,
        controller.signal,
      );
      if (!current()) return;
      const snapshot = this.ctx.snapshot(),
        profile = this.ctx.profile();
      if (
        !result ||
        !snapshot ||
        !profile ||
        result.signature !==
          liveRoutingSignature(
            snapshot.document,
            profile,
            run.viewId,
            getDisplayOptions(run.modelId),
          )
      )
        throw new Error(
          "The diagram changed before connections could be checked. Retry routing to use the current view.",
        );
      run.routeQuality = result.quality;
      run.routeInput = result.signature;
      run.routedGeneration = generation;
    })()
      .catch((error) => {
        if (controller.signal.aborted || !this.canSave(run)) return;
        run.routeIssue = error instanceof Error ? error.message : String(error);
        if (final) throw error;
      })
      .finally(() => {
        run.discard.signal.removeEventListener("abort", discard);
        if (run.routingAbort === controller) {
          run.routingAbort = undefined;
          run.routing = undefined;
        }
        this.status(run, true);
      });
    this.status(run, true);
    await this.untilDiscarded(run, run.routing);
  }

  private currentView(run: LiveRun): boolean {
    const snapshot = this.ctx.snapshot();
    return (
      this.run === run &&
      this.ctx.canvas() === run.canvas &&
      this.ctx.viewId() === run.viewId &&
      snapshot?.document.id === run.modelId &&
      (run.viewId === ALL_VIEW_ID || Object.hasOwn(snapshot.document.views, run.viewId))
    );
  }

  private canSave(run: LiveRun): boolean {
    return !run.disposed && !run.discard.signal.aborted && this.currentView(run);
  }

  private interactive(run: LiveRun): boolean {
    return this.run === run && !run.disposed && !run.stopPhase && !run.saveError;
  }

  /** Retiring a deleted view must not wait for a render/save that its old canvas can no longer finish. */
  private async untilDiscarded<T>(run: LiveRun, pending: Promise<T>): Promise<T | typeof stopped> {
    let cancel!: () => void;
    const cancelled = new Promise<typeof stopped>((resolve) => {
      cancel = () => resolve(stopped);
      if (run.discard.signal.aborted) cancel();
      else run.discard.signal.addEventListener("abort", cancel, { once: true });
    });
    try {
      return await Promise.race([pending, cancelled]);
    } finally {
      run.discard.signal.removeEventListener("abort", cancel);
    }
  }

  private async save(run: LiveRun, mode: "periodic" | "forced" | "final"): Promise<void> {
    if (!this.canSave(run) || (run.stopPhase && mode !== "final")) return;
    if (run.saving) {
      if ((await this.untilDiscarded(run, run.saving)) !== stopped) return this.save(run, mode);
      return;
    }
    if (
      run.gesture ||
      (mode === "periodic" && run.manualPaused) ||
      (mode !== "final" && run.generation === run.bufferedGeneration)
    )
      return;
    const generation = run.generation,
      placements = this.placements(run);
    const snapshot = this.ctx.snapshot();
    if (snapshot) {
      const view = projectView(snapshot.document, run.profile, run.viewId);
      run.saveBase = new Map(
        [...run.positions.keys()].flatMap((id) => {
          const node = view.nodes[id];
          return node
            ? [[id, { ...node, type: snapshot.document.entities[node.entityId]?.type }]]
            : [];
        }),
      );
    }
    run.saving = run.canvas
      .bufferLayout(placements)
      .then(() => {
        run.bufferedGeneration = generation;
      })
      .finally(() => {
        run.saving = undefined;
      });
    await this.untilDiscarded(run, run.saving);
  }

  /** Halt a rejected live writer while the canvas waits for its authoritative replacement. */
  pause(): void {
    const run = this.run;
    if (!run || !this.interactive(run)) return;
    this.cancelRouting(run);
    run.manualPaused = true;
    if (run.resumeTimer !== undefined) window.clearTimeout(run.resumeTimer);
    run.runner.pause();
    this.status(run, true);
  }

  /** Used before property dialogs/structural edits: keep controls open but drain the current geometry. */
  async pauseAndFlush(): Promise<boolean> {
    const run = this.run;
    if (!run) return true;
    if (run.stopPhase || run.saveError) return false;
    if (run.draining) return run.draining;
    this.cancelRouting(run);
    run.panel.dataset.flushing = "true";
    run.pause.disabled = true;
    run.draining = (async () => {
      run.manualPaused = true;
      if (run.resumeTimer !== undefined) window.clearTimeout(run.resumeTimer);
      run.runner.pause();
      if (
        (await this.untilDiscarded(run, this.drainPaint(run))) === stopped ||
        !this.interactive(run) ||
        !this.canSave(run)
      )
        return false;
      await this.save(run, "forced");
      if (!this.interactive(run) || !this.canSave(run)) return false;
      const saved = await this.untilDiscarded(run, run.canvas.flushGeometry());
      if (saved === stopped || !this.interactive(run) || !this.canSave(run)) return false;
      this.status(run, true);
      return saved;
    })()
      .catch((error) => {
        if (!this.interactive(run) || !this.canSave(run)) return false;
        throw error;
      })
      .finally(() => {
        run.draining = undefined;
        if (this.interactive(run)) {
          run.panel.dataset.flushing = "false";
          run.pause.disabled = false;
        }
      });
    return run.draining;
  }

  async stop(flush = true): Promise<void> {
    const run = this.run;
    // A no-save stop takes precedence over a stop already draining work. Its
    // signal releases those waits; it cannot retract writes already submitted.
    if (run && (!flush || !this.currentView(run))) run.discard.abort();
    if (this.stopping) return this.stopping;
    if (!run) return;
    this.stopping = (async () => {
      const retrying = !!run.saveError;
      let retire = false;
      let pendingFailure: unknown;
      run.stopPhase = "capturing";
      for (const control of run.mutatingControls) control.disabled = true;
      run.error.hidden = true;
      run.status.textContent = flush ? "Saving final layout…" : "Stopping layout…";
      run.panel.dataset.saveState = flush ? "saving" : "discarding";
      window.clearInterval(run.timer);
      if (run.resumeTimer !== undefined) window.clearTimeout(run.resumeTimer);
      run.manualPaused = true;
      try {
        // Pausing delivers the runner's last queued frame synchronously. Seal
        // immediately afterwards so the asynchronous drain sees fixed geometry.
        run.runner.pause();
        run.stopPhase = "sealed";
        if (flush && this.canSave(run)) {
          if (
            (await this.untilDiscarded(run, this.drainPaint(run))) === stopped ||
            !this.canSave(run)
          )
            return;
          if (retrying && !this.retryMatches(run))
            throw new Error(
              "The view changed since this save was attempted. Your arrangement is still visible. Resolve the changed or conflicting objects before retrying.",
            );
          await this.save(run, "final");
          if (!this.canSave(run)) return;
          const saved = await this.untilDiscarded(run, run.canvas.flushGeometry());
          if (saved === stopped || !this.canSave(run)) return;
          if (!saved)
            throw new Error(
              "The latest layout could not be saved. Your arrangement is still visible. Resolve any pending edit errors, then retry saving.",
            );
          if (this.ctx.confirmLayout) {
            const confirmed = await this.untilDiscarded(
              run,
              this.ctx.confirmLayout(
                run.modelId,
                run.viewId,
                this.placements(run),
                run.discard.signal,
              ),
            );
            if (confirmed === stopped || !this.canSave(run)) return;
            if (!confirmed)
              throw new Error(
                "The latest layout has not been confirmed in storage. Your arrangement is still visible. Resolve any pending edit errors, then retry saving.",
              );
          }
          await this.finishHierarchy(run, true);
          if (!this.canSave(run)) return;
        }
        retire = true;
      } catch (error) {
        if (!run.discard.signal.aborted && this.currentView(run)) {
          await this.retainForRetry(run, error);
          if (!run.discard.signal.aborted && this.currentView(run)) throw error;
        }
      } finally {
        if (retire || run.discard.signal.aborted || !this.currentView(run)) {
          run.disposed = true;
          run.routingAbort?.abort();
          if (run.paintTimer !== undefined) window.clearTimeout(run.paintTimer);
          if (run.beforeUnload) window.removeEventListener("beforeunload", run.beforeUnload);
          if (run.visibility) document.removeEventListener("visibilitychange", run.visibility);
          run.runner.dispose();
          run.pendingPaint = undefined;
          try {
            await this.untilDiscarded(run, run.canvas.clearLayoutPreview());
          } catch (error) {
            if (!run.discard.signal.aborted && this.currentView(run)) pendingFailure = error;
          } finally {
            disposeInformation(run.panel);
            run.panel.remove();
            if (this.run === run) {
              this.run = undefined;
              document.getElementById("canvas-wrap")?.removeAttribute("data-live-layout-large");
            }
            this.ctx.changed?.();
          }
        }
      }
      if (pendingFailure) throw pendingFailure;
    })().finally(() => {
      this.stopping = undefined;
    });
    return this.stopping;
  }

  /** Explicit retry can reuse its base or already-applied positions, never overwrite a foreign move. */
  private retryMatches(run: LiveRun): boolean {
    const base = run.saveBase,
      current = this.ctx.snapshot();
    if (!base || !current || run.modelId !== current.document.id) return false;
    try {
      const after = projectView(current.document, run.profile, run.viewId);
      const rounded = (value: number) =>
        Math.round(Math.max(-1_000_000, Math.min(1_000_000, value)) * 100) / 100;
      for (const [id, position] of run.positions) {
        const old = base.get(id),
          next = after.nodes[id];
        if (!next) return false;
        const alreadyApplied = next.x === rounded(position.x) && next.y === rounded(position.y);
        if (!old) {
          if (!alreadyApplied) return false;
          continue;
        }
        if (
          old.entityId !== next.entityId ||
          old.width !== next.width ||
          old.height !== next.height ||
          old.type !== current.document.entities[next.entityId]?.type
        )
          return false;
        const unchanged = next.x === old.x && next.y === old.y;
        if (!unchanged && !alreadyApplied) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private async retainForRetry(run: LiveRun, error: unknown): Promise<void> {
    run.saveError = error instanceof Error ? error.message : String(error);
    run.manualPaused = true;
    run.bufferedGeneration = -1;
    run.pendingPaint = undefined;
    run.panel.dataset.saveState = "failed";
    run.error.textContent = run.saveError;
    run.error.hidden = false;
    run.detail.textContent =
      "Your latest arrangement is kept in this paused session. Resolve pending edit errors, then retry saving and stopping.";
    run.stop.textContent = "Retry save and stop";
    // A rejected write may have refreshed the canvas. Keep the user's exact
    // draft visible, but do not turn a failed/uncertain edit into an automatic retry.
    try {
      await this.untilDiscarded(run, run.canvas.previewLayout(this.placements(run)));
    } catch {
      /* The panel still owns the draft if rendering is temporarily unavailable. */
    }
    run.stopPhase = undefined;
    run.close.disabled = false;
    run.stop.disabled = false;
    this.status(run, true);
    this.ctx.changed?.();
  }

  gestureChanged(state: CanvasGestureState): void {
    const run = this.run;
    if (!run || !this.interactive(run)) return;
    if (state !== "idle") {
      this.cancelRouting(run);
      run.gesture = true;
      run.pendingPaint = undefined;
      run.runner.pause();
      if (run.paintTimer !== undefined) {
        window.clearTimeout(run.paintTimer);
        run.paintTimer = undefined;
      }
      if (run.resumeTimer !== undefined) window.clearTimeout(run.resumeTimer);
    } else if (run.gesture) {
      run.gesture = false;
      run.resumeTimer = window.setTimeout(() => {
        run.resumeTimer = undefined;
        if (this.interactive(run) && !run.manualPaused && !run.gesture) run.runner.resume();
      }, 50);
    }
    this.status(run, true);
  }

  /** Call for user geometry operations only; periodic bufferLayout writes must not call this hook. */
  geometryEdited(operation: GlspOperation): void {
    const run = this.run;
    if (!run || !this.interactive(run)) return;
    this.cancelRouting(run);
    const updates: ForcePositionUpdate[] = [];
    const view = projectView(run.snapshot.document, run.profile, run.viewId);
    const displayedPorts = portsForView(
      run.snapshot.document,
      run.profile,
      view,
      getDisplayOptions(run.snapshot.document.id),
    );
    const collect = (item: GlspOperation) => {
      if (CompoundOperation.is(item)) item.operationList.forEach(collect);
      else if (ChangeBoundsOperation.is(item))
        for (const change of item.newBounds) {
          if (!change.elementId.startsWith("node:")) continue;
          const id = change.elementId.slice(5),
            previous = run.positions.get(id);
          if (!previous) continue;
          const bounds = { ...previous, ...change.newPosition, ...change.newSize };
          run.positions.set(id, bounds);
          run.pinned.add(id);
          if (change.newSize) run.sizeOverrides.set(id, change.newSize);
          const footprint = nodePortLayoutBounds(bounds, displayedPorts.get(id));
          updates.push({
            id,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
            pinned: true,
            padding: {
              left: bounds.x - footprint.x,
              top: bounds.y - footprint.y,
              right: footprint.x + footprint.width - bounds.x - bounds.width,
              bottom: footprint.y + footprint.height - bounds.y - bounds.height,
            },
          });
        }
    };
    collect(operation);
    if (updates.length) {
      run.generation++;
      run.runner.updatePositions(updates);
    }
    this.status(run, true);
  }

  private pinSelection(run: LiveRun, pinned: boolean): void {
    if (!this.interactive(run)) return;
    const ids = selectedOccurrences(this.ctx.selection()).filter((id) => run.positions.has(id));
    if (!ids.length) {
      run.status.textContent = "Select one or more nodes in the canvas first.";
      return;
    }
    this.cancelRouting(run);
    const protectedNodes = protectedOccurrences(
      projectView(run.snapshot.document, run.profile, run.viewId),
      run.options,
    );
    run.runner.updatePositions(
      ids.map((id) => {
        if (pinned) run.pinned.add(id);
        else run.pinned.delete(id);
        const position = run.positions.get(id)!;
        return { id, x: position.x, y: position.y, pinned: pinned || protectedNodes.has(id) };
      }),
    );
    this.status(run, true);
  }

  private status(run: LiveRun, force = false): void {
    if (
      this.run !== run ||
      run.disposed ||
      run.stopPhase ||
      (!force && performance.now() - run.lastStatus < 250)
    )
      return;
    run.lastStatus = performance.now();
    const terminal = run.state === "settled";
    const stable = terminal && run.frame?.settleReason === "stable";
    const state = run.saveError
      ? "Paused · layout not saved"
      : run.gesture
        ? "Editing · simulation paused"
        : run.manualPaused || run.state === "paused"
          ? "Paused"
          : stable
            ? "Stable"
            : terminal && run.frame?.settleReason === "tick-limit"
              ? "Stopped at the simulation limit"
              : terminal && run.frame?.settleReason === "no-movable-nodes"
                ? "No movable nodes"
                : terminal && run.frame?.phase === "stalled"
                  ? "Stopped improving — reheat or adjust forces"
                  : terminal
                    ? "Cooled"
                    : run.options.keepSettling
                      ? "Settling"
                      : "Cooling";
    run.panel.dataset.state = run.gesture || run.manualPaused ? "paused" : run.state;
    run.panel.dataset.phase =
      run.frame?.phase ?? (run.options.keepSettling ? "settling" : "cooling");
    run.panel.dataset.reheatCount = String(run.frame?.reheatCount ?? 0);
    run.panel.dataset.keepSettling = String(run.options.keepSettling);
    run.panel.dataset.nodes = String(run.positions.size);
    run.panel.dataset.ticks = String(run.frame?.ticks ?? 0);
    const hideCounts =
      isDynamicView(run.snapshot.document, run.viewId) || this.ctx.visibleFilter?.() === true;
    const reheats = run.frame?.reheatCount ?? 0;
    run.status.textContent = `${state}${run.options.keepSettling && reheats ? ` · ${reheats} automatic reheat${reheats === 1 ? "" : "s"}` : ""}${hideCounts ? "" : ` · ${run.positions.size} nodes`}${run.frame ? ` · ${run.frame.tickMs.toFixed(1)} ms simulation tick` : ""}`;
    if (run.routeStatus) {
      const quality = run.routeQuality;
      run.routeStatus.hidden = run.options.mode !== "hierarchical";
      run.panel.dataset.routingState = run.routing
        ? "routing"
        : run.routeIssue
          ? "failed"
          : quality
            ? quality.complete
              ? "complete"
              : "partial"
            : "waiting";
      run.routeStatus.textContent = run.routing
        ? "Routing connections around nodes…"
        : (run.routeIssue ??
          (quality
            ? !quality.complete
              ? "Routing finished within its time budget. Some connections still need review."
              : quality.invalidRoutes
                ? "Some retained connections have invalid geometry. Review their endpoints and manual bends."
                : quality.obstacleViolations
                  ? "Some retained connections cross node boundaries. Review manual bends or pinned nodes."
                  : quality.selfIntersections
                    ? "Some retained connections cross themselves. Review their manual bends."
                    : quality.spacingViolations
                      ? "Some perpendicular tracks are closer than the requested minimum gap. Review fixed nodes and protected routes."
                      : quality.crossings || quality.overlaps
                        ? hideCounts
                          ? "Some connections still cross or have conflicting tracks."
                          : `${quality.crossings} crossing${quality.crossings === 1 ? "" : "s"} remain${quality.overlaps ? ` · ${quality.overlaps} conflicting track overlap${quality.overlaps === 1 ? "" : "s"}` : ""}.`
                        : "Connections checked: no crossings or conflicting tracks."
            : run.manualPaused
              ? "Connections will be routed when you resume and settle, or stop."
              : "Reducing crossings between layers. Connections route after movement finishes."));
    }
    if (run.routeRetry) {
      run.routeRetry.hidden = !run.routeIssue;
      run.routeRetry.disabled = !!run.routing || !!run.saveError;
    }
    run.pause.textContent = run.manualPaused ? "Resume layout" : "Pause layout";
    run.pins.textContent = hideCounts
      ? run.pinned.size
        ? "Pinned nodes"
        : "No pinned nodes"
      : `${run.pinned.size} pinned`;
    const protectedCount = protectedOccurrences(
      projectView(run.snapshot.document, run.profile, run.viewId),
      run.options,
    ).size;
    if (protectedCount)
      run.pins.textContent += hideCounts ? " · Protected nodes" : ` · ${protectedCount} protected`;
    const selection = selectedOccurrences(this.ctx.selection()).filter((id) =>
      run.positions.has(id),
    );
    run.pinButton.disabled =
      !!run.saveError || !selection.length || selection.every((id) => run.pinned.has(id));
    run.unpinButton.disabled = !!run.saveError || !selection.some((id) => run.pinned.has(id));
  }

  async dispose(): Promise<void> {
    await this.stop(true);
  }
}
