import "./estimation.css";
import type {
  EstimationCalculation,
  EstimationTree,
  EstimationTreeNode,
} from "../../subsystems/estimation/contracts.ts";
import { serializeEstimationExport } from "../../subsystems/estimation/export.ts";
import { buildEstimationExport, buildEstimationTree } from "../../subsystems/estimation/model.ts";
import {
  type EstimationNodeKind,
  estimationKind,
  estimationRelationshipKind,
} from "../../subsystems/estimation/vocabulary.ts";
import type {
  Entity,
  ModelSnapshot,
  Operation,
  Point,
  Profile,
  Properties,
  Relationship,
  ViewProjection,
} from "../contracts.js";
import {
  type EstimationLayout,
  type EstimationPlacement,
  layoutEstimationTree,
} from "../estimation-layout.js";
import {
  estimationAddNodeOperations,
  estimationLinkOperations,
  estimationReorderOperations,
  estimationReparentOperations,
  estimationUpdateNodeOperations,
} from "../estimation-operations.js";
import { type EstimationBranchSide, estimationViewBranchSides } from "../estimation-view.js";
import { projectView, relationshipCaption } from "../projections.js";
import { isOlderSnapshot, snapshotVersion } from "../snapshot-order.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
import {
  type CreationPreviewHandle,
  type CreationState,
  creationCounts,
  creationFailure,
  creationMessage,
  previewEstimationTree,
} from "./creation-preview.js";
import { createDeletionOverlay } from "./deletion-overlay.js";
import {
  createEstimationPresentationCache,
  estimationGeometryKey,
} from "./estimation-presentation.js";
import { createUuid } from "./id.js";
import type { IdleWorkScope } from "./idle-work.js";
import { applySyncMark, type PendingCanvasEdits, syncMessage } from "./special-canvas-sync.js";
import { isDynamicView } from "./view-presentation.js";
import { viewRemovalMessage } from "./view-removal-message.js";
import { withExportSync } from "./working-export.js";

interface EstimationCanvasContext {
  snapshot: ModelSnapshot;
  /** Resolves when the edit is accepted locally; synchronization continues in the shared queue. */
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  openGraph(entityId?: string): void;
  report(error: unknown): void;
  idle: IdleWorkScope;
  refresh(): Promise<ModelSnapshot | undefined>;
}
export interface EstimationCanvas extends DiagramCanvas {
  readonly estimation: true;
  update(snapshot: ModelSnapshot, profile: Profile): void;
  createNode(typeId?: string): void;
  createRelationship(typeId: string): void;
  editSelected(): void;
  /** Navigation may finish a draft; persistence itself must not call this recursively. */
  finishEditing(): Promise<boolean>;
}
export function isEstimationCanvas(canvas: DiagramCanvas | undefined): canvas is EstimationCanvas {
  return !!canvas && "estimation" in canvas && canvas.estimation === true;
}

const nodeLabels: Record<EstimationNodeKind, string> = {
  root: "Root",
  section: "Section",
  task: "Estimation item",
  category: "Category",
  role: "Type / role",
  estimate: "Estimate",
  note: "Note / assumption",
};
const estimatePointKeys = ["optimistic", "mostLikely", "pessimistic"] as const;
interface QuickAddition {
  kind: EstimationNodeKind;
  parentId?: string;
  nearId?: string;
  before?: boolean;
  anchorId?: string;
}
interface InlineEdit {
  id: string;
  kind: EstimationNodeKind;
  base: ModelSnapshot;
  element: HTMLFormElement;
  name: HTMLInputElement;
  points: HTMLInputElement[];
  explanation: HTMLElement;
  status: HTMLElement;
  save: HTMLButtonElement;
  cancel: HTMLButtonElement;
  reload: HTMLButtonElement;
  anchorId: string;
  creating: boolean;
  draft: boolean;
  createFailed: boolean;
  createUncertain: boolean;
  saving: boolean;
  created: boolean;
  addition?: QuickAddition;
  draftKey?: symbol;
  relationshipId?: string;
  creation?: Promise<boolean>;
  finishing?: Promise<boolean>;
}
const canParent = (kind: EstimationNodeKind) => kind !== "note";
const pointFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const scientificFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
  notation: "scientific",
});
const format = (value: number) =>
  (Math.abs(value) >= 1e7 || (value !== 0 && Math.abs(value) < 0.01)
    ? scientificFormatter
    : pointFormatter
  ).format(value);
const sameSet = (left: ReadonlySet<string> | undefined, right: ReadonlySet<string> | undefined) =>
  left === right ||
  (!!left && !!right && left.size === right.size && [...left].every((value) => right.has(value)));
const attr = (item: Element, name: string, value: string) => {
  if (item.getAttribute(name) !== value) item.setAttribute(name, value);
};
const content = (item: Node, value: string) => {
  if (item.textContent !== value) item.textContent = value;
};
const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
};
const button = (text: string, run: () => void, title?: string, className = "button secondary") => {
  const node = element("button", className, text);
  node.type = "button";
  node.title = title ?? text;
  node.addEventListener("click", run);
  return node;
};
const field = <T extends HTMLElement>(label: string, input: T) => {
  const wrapper = element("label", "estimation-field");
  wrapper.append(element("span", "", label), input);
  return wrapper;
};
function readEstimateFields(
  inputs: HTMLInputElement[],
  explanation: HTMLElement,
): { properties: Properties; clear: string[] } | undefined {
  inputs.forEach((input) => input.setCustomValidity(""));
  const strings = inputs.map((input) => input.value.trim());
  if (strings.every((value) => value === "")) {
    content(
      explanation,
      "Unknown: leave all three blank. An unknown estimate is never treated as zero.",
    );
    return { properties: {}, clear: [...estimatePointKeys] };
  }
  const values = strings.map(Number);
  if (
    strings.some((value) => value === "") ||
    values.some((value) => !Number.isFinite(value) || value < 0) ||
    values[0] > values[1] ||
    values[1] > values[2]
  ) {
    const error = "Enter all three nonnegative values with optimistic ≤ most likely ≤ pessimistic.";
    content(explanation, error);
    inputs[0].setCustomValidity(error);
    return;
  }
  const weighted = values[0] / 6 + values[1] * (4 / 6) + values[2] / 6;
  if (!Number.isFinite(weighted)) {
    inputs[0].setCustomValidity("The values are too large.");
    return;
  }
  content(explanation, `Weighted estimate: ${format(weighted)} SP.`);
  return {
    properties: Object.fromEntries(estimatePointKeys.map((key, index) => [key, values[index]])),
    clear: [],
  };
}

/** Presentation of the existing model, using the same guarded changes and undo history as the graph. */
export function createEstimationCanvas(
  baseDiv: string,
  modelId: string,
  viewId: string,
  initialProfile: Profile,
  callbacks: CanvasCallbacks,
  context: EstimationCanvasContext,
): EstimationCanvas {
  const host = document.getElementById(baseDiv)!;
  host.classList.add("estimation-editor");
  let snapshot = context.snapshot,
    profile = initialProfile;
  let tree: EstimationTree, calculation: EstimationCalculation, projection: ViewProjection;
  let layout: EstimationLayout = {
    nodes: [],
    roots: [],
    order: [],
    bounds: { x: 0, y: 0, width: 0, height: 0 },
  };
  let byId = new Map<string, EstimationTreeNode>(),
    placements = new Map<string, EstimationPlacement>();
  let entityOccurrences = new Map<string, string>(),
    relationshipOccurrences = new Map<string, string>();
  const nodeElements = new Map<string, HTMLElement>(),
    nodeContent = new Map<string, string>();
  const crossLinkPaths = new Map<string, SVGPathElement>(),
    branchPaths = new Map<string, SVGPathElement>();
  let fullTree: EstimationTree | undefined,
    fullTreeVersion = "",
    projectionVersion = "",
    layoutVersion = "";
  const presentationCache = createEstimationPresentationCache();
  let projectionProfile: Profile | undefined,
    projectionDocument: ModelSnapshot["document"] | undefined,
    membershipVersion = "",
    geometryKey = "";
  let visibleIds = new Set<string>(),
    visibleRelationshipIds = new Set<string>(),
    visibleChildren = new Map<string, string[]>();
  let visibilityGeneration = 0,
    collapseGeneration = 0,
    layoutGeneration = 0;
  let visibleVersion = "",
    scopeOptionsVersion = "",
    edgeLayout: EstimationLayout | undefined,
    edgeCreationGeneration = -1;
  let panelVersion = "",
    crossMapVersion = "",
    notifiedSelection = "";
  let displayedCrossSelection: string | undefined;
  let pendingEdits: PendingCanvasEdits | undefined,
    edgeSyncGeneration = -1;
  let selectedId: string | undefined,
    selectedEdgeId: string | undefined,
    selectionGeneration = 0;
  let selectionExplicitlyCleared = false;
  let disposed = false,
    loaded = false,
    outline = window.matchMedia("(max-width: 550px)").matches,
    showLinks = false;
  let scopeId: string | undefined, visibility: ReadonlySet<string> | undefined;
  const hideCounts = () => isDynamicView(snapshot.document, viewId) || visibility !== undefined;
  let highlighted = new Set<string>(),
    collapsed = new Set<string>();
  let scale = 1,
    pan = { x: 0, y: 0 };
  let renderedVersion = "";
  let typeAhead = "",
    typeAheadAt = 0;
  let dragOriginId: string | undefined;
  let inline: InlineEdit | undefined, inlineFrame: number | undefined;
  let dialog: HTMLDialogElement | undefined, dialogBase: string | undefined;
  const countedDialogLabels = new Map<HTMLElement, { counted: string; uncounted: string }>();
  type PendingCreation = {
    operations: readonly Operation[];
    ids: Set<string>;
    state: CreationState;
    draft?: boolean;
  };
  const pendingCreations = new Map<symbol, PendingCreation>(),
    pendingById = new Map<string, PendingCreation>();
  const pendingDialogs = new Map<string, () => void>();
  let creationGeneration = 0,
    occurrenceVersion = "";
  let previewTreeVersion = "",
    previewTree: EstimationTree | undefined,
    previewById = new Map<string, EstimationTreeNode>();
  const pendingCreation = (id: string) => pendingById.get(id);
  const currentVersion = () =>
    JSON.stringify([
      snapshot.checksum,
      snapshot.projectionGeneration,
      snapshot.projectionEpoch,
      pendingEdits?.generation,
    ]);
  const entityMark = (id: string) =>
    pendingEdits?.marks.entities.get(id) ??
    pendingEdits?.marks.occurrences.get(viewId)?.get(entityOccurrences.get(id)?.slice(5) ?? "");
  const relationshipMark = (id: string) =>
    pendingEdits?.marks.relationships.get(id) ??
    pendingEdits?.marks.occurrences
      .get(viewId)
      ?.get(relationshipOccurrences.get(id)?.slice(5) ?? "");
  const storageKey = `estimation-collapse:${modelId}:${viewId}`;
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(saved))
      collapsed = new Set(
        saved.filter((id): id is string => typeof id === "string").slice(0, 20000),
      );
  } catch {
    /* View preferences never block opening the model. */
  }

  const top = element("div", "estimation-top");
  const heading = element("div", "estimation-heading");
  const title = element("strong", "", "Estimation");
  const scopeSelect = element("select");
  scopeSelect.setAttribute("aria-label", "Estimation scope");
  scopeSelect.addEventListener("change", () => {
    scopeId = scopeSelect.value || undefined;
    selectedId = undefined;
    selectionExplicitlyCleared = false;
    render();
    fit();
  });
  heading.append(title, scopeSelect);
  const tabs = element("div", "estimation-modes");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Estimation presentation");
  const diagramButton = button("Diagram", () => setMode(false));
  const outlineButton = button("Outline", () => setMode(true));
  tabs.append(diagramButton, outlineButton);
  const graphButton = button(
    "All model ↗",
    () => void openGraph(),
    "Open these same nodes and relationships in the regular graph",
  );
  const focusButton = button(
    "Focus selection",
    () => focusReadable(),
    "Read the selected node at 100% (Space)",
  );
  const overviewButton = button(
    "Fit overview",
    () => fit(),
    "Fit the complete visible tree in the canvas",
  );
  const helpButton = button("?", showHelp, "Estimation mouse and keyboard help", "icon-button");
  top.append(heading, tabs, focusButton, overviewButton, graphButton, helpButton);
  const summary = element("div", "estimation-summary");
  summary.setAttribute("aria-live", "polite");
  summary.setAttribute("aria-atomic", "true");
  const tools = element("div", "estimation-tools");
  tools.setAttribute("role", "toolbar");
  tools.setAttribute("aria-label", "Estimation editing");
  const addRoot = button(
    "+ Root",
    () => openNodeForm({ kind: "root" }),
    "Create a new estimation root",
  );
  const addChild = button("+ Child", () => add("child"), "Add a child (Insert)");
  const addSibling = button(
    "+ Sibling",
    () => add("sibling"),
    "Add a sibling after the selection (Enter)",
  );
  const edit = button(
    "Edit",
    () => editSelected(),
    "Edit in place (F2 or double-click). Shift+click a node for full details.",
  );
  const move = button(
    "Move…",
    () => selectedId && openMove(selectedId),
    "Move to a different parent without dragging",
  );
  const link = button("Link…", () => openLink(), "Create depends-on, requires, or relates");
  const up = button("↑", () => reorder(-1), "Move before previous sibling (Alt+↑)");
  up.setAttribute("aria-label", "Move sibling up");
  const down = button("↓", () => reorder(1), "Move after next sibling (Alt+↓)");
  down.setAttribute("aria-label", "Move sibling down");
  const collapse = button(
    "Collapse",
    () => selectedId && toggle(selectedId),
    "Fold or unfold this branch (Ctrl+/)",
  );
  const remove = button(
    "Remove from view",
    () => void removeSelectionFromView(),
    "Remove the selected branch or cross-link from this view only (Delete)",
  );
  const deleteEverywhere = button(
    "Delete everywhere…",
    () => deleteSelectionEverywhere(),
    "Delete the selected branch or cross-link from the model and every view, with confirmation (Shift+Delete)",
  );
  const includeSubtree = button(
    "Include subtree",
    () => void includeDescendants(),
    "Add every canonical descendant of the selection to this saved view",
  );
  const exportJson = button(
    "JSON ↓",
    () => void download("json"),
    "Export this estimation scope as JSON",
  );
  const exportYaml = button(
    "YAML ↓",
    () => void download("yaml"),
    "Export this estimation scope as YAML",
  );
  tools.append(
    addRoot,
    addChild,
    addSibling,
    edit,
    move,
    link,
    up,
    down,
    collapse,
    remove,
    deleteEverywhere,
    includeSubtree,
    exportJson,
    exportYaml,
  );
  const area = element("div", "estimation-area");
  const viewport = element("div", "estimation-viewport");
  const world = element("div", "estimation-world");
  const connectors = svg("svg", {
    role: "group",
    "aria-label": "Estimation relationships",
    class: "estimation-connectors",
  });
  const branchLayer = svg("g", { class: "estimation-branches" }),
    crossLinkLayer = svg("g", { class: "estimation-cross-links" });
  const defs = svg("defs", {}),
    arrow = svg("marker", {
      id: `${baseDiv}-cross-arrow`,
      viewBox: "0 0 10 10",
      refX: 9,
      refY: 5,
      markerWidth: 7,
      markerHeight: 7,
      orient: "auto",
    });
  arrow.append(
    svg("path", { d: "M1,1 L9,5 L1,9", fill: "none", stroke: "#9562aa", "stroke-width": 1.5 }),
  );
  defs.append(arrow);
  connectors.append(defs, branchLayer, crossLinkLayer);
  const nodes = element("div", "estimation-tree");
  nodes.setAttribute("role", "tree");
  nodes.setAttribute("aria-label", "Estimation hierarchy");
  nodes.setAttribute("aria-describedby", `${baseDiv}-keys`);
  world.append(connectors, nodes);
  viewport.append(world);
  const empty = element("div", "estimation-empty");
  empty.append(
    element("h2", "", "Start an estimation tree"),
    element(
      "p",
      "",
      "Create a root, break down the scope, then add three-point estimates in story points.",
    ),
    button("Create root", () => openNodeForm({ kind: "root" }), undefined, "button primary"),
  );
  viewport.append(empty);
  const links = element("aside", "estimation-links");
  links.setAttribute("aria-label", "Selected node cross-links");
  area.append(viewport, links);
  const footer = element("div", "estimation-footer");
  const keys = element(
    "span",
    "",
    "Arrows navigate · Insert child · Enter sibling · F2 edit · Delete from view · Shift+Delete everywhere",
  );
  keys.id = `${baseDiv}-keys`;
  const status = element("span", "estimation-status");
  status.setAttribute("role", "status");
  const membership = element("span", "estimation-membership");
  footer.append(keys, membership, status);
  const creationNotice = element("div", "estimation-creation-notice");
  creationNotice.hidden = true;
  const creationNoticeText = element("span");
  creationNoticeText.setAttribute("role", "status");
  const checkCreations = button("Check status", () => {
    checkCreations.disabled = true;
    void context
      .refresh()
      .catch(context.report)
      .finally(() => {
        checkCreations.disabled = false;
      });
  });
  const reviewCreation = button("Review draft", () => {
    const open =
      (selectedId && pendingDialogs.get(selectedId)) || pendingDialogs.values().next().value;
    open?.();
  });
  const dismissCreations = button(
    "Dismiss preview",
    () => {
      for (const [key, batch] of pendingCreations)
        if (batch.state === "failed" || batch.state === "uncertain") {
          if (inline && batch.ids.has(inline.id)) closeInline(false);
          for (const id of batch.ids) pendingDialogs.delete(id);
          pendingCreations.delete(key);
        }
      creationChanged();
    },
    "Hide failed or unconfirmed previews. This does not delete a saved node or cancel a request.",
  );
  creationNotice.append(creationNoticeText, checkCreations, reviewCreation, dismissCreations);
  host.append(top, summary, tools, area, creationNotice, footer);
  const deletions = createDeletionOverlay(host, viewId, {
    changed: (counts) => callbacks.deletionChanged?.(counts),
    check: async () => {
      await context.refresh();
    },
  });

  const announce = (message: string) => {
    status.textContent = message;
  };
  function rememberCollapse() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify([...collapsed]));
    } catch {
      /* Optional preference. */
    }
  }
  function currentNode() {
    return selectedId ? byId.get(selectedId) : undefined;
  }
  function occurrenceKey(id: string) {
    return entityOccurrences.get(id);
  }
  function relationshipKey(id: string) {
    return relationshipOccurrences.get(id);
  }
  function notifySelection(force = false) {
    const key = selectedEdgeId
      ? relationshipKey(selectedEdgeId)
      : selectedId
        ? occurrenceKey(selectedId)
        : undefined;
    const version = JSON.stringify([key, currentVersion()]);
    if (!force && version === notifiedSelection) return;
    notifiedSelection = version;
    callbacks.selection(key ? [key] : []);
  }
  function transform() {
    if (outline) {
      world.style.transform = "";
      queueInlinePosition();
      return;
    }
    world.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${scale})`;
    queueInlinePosition();
  }
  function fit() {
    if (outline) {
      nodes
        .querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    const rect = viewport.getBoundingClientRect(),
      bounds = layout.bounds;
    if (!bounds.width || !bounds.height || !rect.width || !rect.height) return;
    scale = Math.max(
      0.015,
      Math.min(1.15, (rect.width - 100) / bounds.width, (rect.height - 100) / bounds.height),
    );
    pan = {
      x: rect.width / 2 - (bounds.x + bounds.width / 2) * scale,
      y: rect.height / 2 - (bounds.y + bounds.height / 2) * scale,
    };
    transform();
    callbacks.zoom(scale);
  }
  function zoom(multiplier: number, anchor?: Point) {
    if (outline) return;
    const rect = viewport.getBoundingClientRect(),
      point = anchor ?? { x: rect.width / 2, y: rect.height / 2 };
    const next = Math.max(0.015, Math.min(2.5, scale * multiplier));
    pan = {
      x: point.x - ((point.x - pan.x) * next) / scale,
      y: point.y - ((point.y - pan.y) * next) / scale,
    };
    scale = next;
    transform();
    callbacks.zoom(scale);
  }
  function setMode(value: boolean) {
    outline = value;
    render();
    if (!outline) focusReadable();
    else focusSelected();
    announce(
      outline
        ? "Outline: Right expands, Left collapses, Up and Down navigate."
        : "Diagram: Left and Right follow the branch direction.",
    );
  }
  function focusReadable() {
    if (!selectedId) return;
    if (outline) {
      focusSelected();
      return;
    }
    scale = 1;
    centerOn(selectedId);
    callbacks.zoom(scale);
    focusSelected();
    announce("100% · drag blank space to pan, or choose Fit overview to see the whole tree.");
  }
  function centerOn(id: string) {
    const item = placements.get(id);
    if (!item || outline) return;
    const rect = viewport.getBoundingClientRect();
    pan = {
      x: rect.width / 2 - (item.x + item.width / 2) * scale,
      y: rect.height / 2 - (item.y + item.height / 2) * scale,
    };
    transform();
  }
  function focusSelected(center = false, reveal = true) {
    const item = selectedId ? nodeElements.get(selectedId) : undefined;
    item?.focus({ preventScroll: true });
    if (outline && reveal) item?.scrollIntoView({ block: "nearest" });
    else if (center && selectedId) centerOn(selectedId);
  }
  function selectNode(id: string, focus = true, center = false) {
    if (!byId.has(id)) return;
    if (inline && inline.id !== id) {
      void finishInline(false).then((saved) => {
        if (saved && !disposed) selectNode(id, focus, center);
      });
      return;
    }
    const previous = selectedId;
    selectedId = id;
    selectedEdgeId = undefined;
    selectionExplicitlyCleared = false;
    selectionGeneration++;
    if (previous && previous !== id) {
      const node = nodeElements.get(previous);
      if (node) {
        attr(node, "aria-selected", "false");
        node.tabIndex = -1;
      }
    }
    const node = nodeElements.get(id);
    if (node) {
      attr(node, "aria-selected", "true");
      if (node.tabIndex !== 0) node.tabIndex = 0;
    }
    renderControls();
    scheduleDecorations();
    updateCrossSelection();
    notifySelection();
    if (focus) focusSelected(center);
  }
  function toggle(id: string) {
    if (!byId.get(id)?.childIds.length) return;
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    collapseGeneration++;
    rememberCollapse();
    render();
    focusSelected();
    announce(
      collapsed.has(id) ? "Branch collapsed. Estimate totals are unchanged." : "Branch expanded.",
    );
  }

  function renderSummary() {
    const rollup = calculation.summary,
      totals = rollup.total ?? rollup.knownSubtotal;
    summary.replaceChildren();
    const count = element(
      "span",
      "estimation-scope-note",
      scopeId ? (byId.get(scopeId)?.label ?? "Selected scope") : "All estimation roots",
    );
    const quality =
      !calculation.valid || rollup.status === "invalid"
        ? "Invalid estimate values"
        : rollup.status === "complete"
          ? "Total"
          : rollup.status === "empty"
            ? "No estimates yet"
            : "Known subtotal";
    const total = element(
      "strong",
      "estimation-total",
      totals && rollup.status !== "empty" ? `${quality} ${format(totals.weighted)} SP` : quality,
    );
    const triple = element(
      "span",
      "estimation-triplet-summary",
      totals && rollup.status !== "empty"
        ? `O ${format(totals.optimistic)}  /  M ${format(totals.mostLikely)}  /  P ${format(totals.pessimistic)}`
        : "Optimistic / most likely / pessimistic",
    );
    const missing =
      rollup.unestimatedCount + rollup.unallocatedTaskCount + (rollup.unallocatedRoleCount ?? 0);
    const coverage = element(
      "span",
      `estimation-coverage ${missing ? "is-partial" : ""}`,
      hideCounts()
        ? missing
          ? "Unknown or uncovered work"
          : "Weighted (O + 4M + P) / 6"
        : `${rollup.estimatedCount}/${rollup.estimateCount} estimates${missing ? ` · ${missing} unknown or uncovered` : " · weighted (O + 4M + P) / 6"}`,
    );
    summary.append(count, total, triple, coverage);
    if (pendingEdits?.marks.entities.size)
      summary.append(
        element(
          "span",
          "estimation-pending-summary",
          "Totals include queued changes · dashed items await sync",
        ),
      );
    else if (pendingCreations.size)
      summary.append(
        element(
          "span",
          "estimation-pending-summary",
          "Unsaved placeholders are excluded from totals",
        ),
      );
    summary.classList.toggle("is-invalid", !calculation.valid || rollup.status === "invalid");
    summary.title = !calculation.valid
      ? calculation.diagnostics
          .filter((item) => item.severity === "error")
          .map((item) => item.message)
          .join("\n")
      : "Totals include every descendant estimate in the selected scope, including collapsed or filtered nodes. Cross-links do not contribute. SP are relative story points, not hours.";
  }
  function renderControls() {
    const selected = currentNode(),
      hasParent = !!selected?.parentId;
    const previewOnly =
      !!selected && !!pendingCreation(selected.id) && !snapshot.document.entities[selected.id];
    addRoot.disabled = false;
    addChild.disabled = !selected || !canParent(selected.kind);
    addSibling.disabled = !selected;
    edit.disabled = !selected;
    move.disabled = previewOnly || !selected || selected.kind === "root";
    link.disabled = previewOnly || !selected;
    up.disabled = previewOnly || !hasParent;
    down.disabled = previewOnly || !hasParent;
    collapse.disabled = !selected?.childIds.length;
    collapse.textContent = selectedId && collapsed.has(selectedId) ? "Expand" : "Collapse";
    remove.disabled = previewOnly || !selected;
    deleteEverywhere.disabled = remove.disabled;
    includeSubtree.disabled = previewOnly || !selected;
    exportJson.disabled = !tree.nodes.length;
    exportYaml.disabled = exportJson.disabled;
    focusButton.disabled = !selected;
    overviewButton.disabled = !tree.nodes.length;
    overviewButton.hidden = outline;
    diagramButton.setAttribute("aria-pressed", String(!outline));
    outlineButton.setAttribute("aria-pressed", String(outline));
  }
  function updateCrossSelection() {
    if (displayedCrossSelection === selectedEdgeId) return;
    if (displayedCrossSelection)
      crossLinkPaths.get(displayedCrossSelection)?.classList.remove("is-selected");
    if (selectedEdgeId) crossLinkPaths.get(selectedEdgeId)?.classList.add("is-selected");
    displayedCrossSelection = selectedEdgeId;
  }
  function drawEdges() {
    connectors.style.display = outline ? "none" : "";
    if (
      outline ||
      (edgeLayout === layout &&
        edgeCreationGeneration === creationGeneration &&
        edgeSyncGeneration === (pendingEdits?.generation ?? -1))
    )
      return;
    const geometryChanged = edgeLayout !== layout;
    edgeLayout = layout;
    edgeCreationGeneration = creationGeneration;
    edgeSyncGeneration = pendingEdits?.generation ?? -1;
    const bounds = layout.bounds;
    connectors.setAttribute(
      "viewBox",
      `${bounds.x - 80} ${bounds.y - 80} ${bounds.width + 160} ${bounds.height + 160}`,
    );
    connectors.setAttribute("width", String(bounds.width + 160));
    connectors.setAttribute("height", String(bounds.height + 160));
    connectors.style.left = `${bounds.x - 80}px`;
    connectors.style.top = `${bounds.y - 80}px`;
    const retained = new Set<string>();
    for (const node of layout.nodes) {
      if (!node.parentId) continue;
      const parent = placements.get(node.parentId);
      if (!parent) continue;
      const left = node.side === "left";
      const x1 =
        parent.parentId === null
          ? parent.x + parent.width / 2
          : left
            ? parent.x
            : parent.x + parent.width;
      const y1 = parent.y + parent.height / 2;
      const x2 = left ? node.x + node.width : node.x,
        y2 = node.y + node.height / 2;
      const middle = (x1 + x2) / 2;
      const path =
        parent.parentId === null
          ? `M${x1},${y1} C${x1 + (x2 - x1) * 0.55},${y1 + (y2 - y1) * 0.65} ${x1 + (x2 - x1) * 0.75},${y2} ${x2},${y2}`
          : `M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2}`;
      let branch = branchPaths.get(node.id);
      if (!branch) {
        branch = svg("path", { "aria-hidden": "true" });
        branchPaths.set(node.id, branch);
        branchLayer.append(branch);
      }
      retained.add(node.id);
      attr(branch, "d", path);
      attr(
        branch,
        "class",
        `estimation-branch${pendingCreation(node.id) ? " is-creation-preview" : ""}`,
      );
      attr(branch, "data-source-id", parent.id);
      attr(branch, "data-target-id", node.id);
      const relationshipId = byId.get(node.id)?.parentRelationshipId;
      if (relationshipId) attr(branch, "data-relationship-id", relationshipId);
      applySyncMark(branch, relationshipId ? relationshipMark(relationshipId) : undefined);
    }
    for (const [id, branch] of branchPaths)
      if (!retained.has(id)) {
        branch.remove();
        branchPaths.delete(id);
      }
    if (geometryChanged) {
      crossLinkLayer.replaceChildren();
      crossLinkPaths.clear();
      crossMapVersion = "";
      displayedCrossSelection = undefined;
    }
  }
  function crossLinkPath(
    edge: Relationship,
    positions: Map<string, EstimationPlacement>,
    document: ModelSnapshot["document"],
    currentProfile: Profile,
  ) {
    const source = positions.get(edge.sourceId),
      target = positions.get(edge.targetId);
    if (!source || !target) return;
    const x1 = source.x + source.width / 2,
      y1 = source.y + source.height;
    const x2 = target.x + target.width / 2,
      y2 = target.y + target.height;
    const bend = Math.max(y1, y2) + 26 + Math.min(90, Math.abs(x2 - x1) / 8);
    const path = svg("path", {
      d: `M${x1},${y1} C${x1},${bend} ${x2},${bend} ${x2},${y2}`,
      class: "estimation-cross-link",
      "data-relationship-id": edge.id,
      tabindex: 0,
      role: "button",
    });
    const type = currentProfile.edgeTypes.find((type) => type.id === edge.type);
    if (
      type?.universalKind !== "relates" &&
      type?.universalKind !== "is-the-same" &&
      estimationRelationshipKind(type, currentProfile.id) !== "relates"
    )
      path.setAttribute("marker-end", `url(#${baseDiv}-cross-arrow)`);
    const caption = svg("title", {});
    caption.textContent = `${document.entities[edge.sourceId]?.label} → ${document.entities[edge.targetId]?.label}: ${relationshipCaption(edge, type, currentProfile.id)}`;
    path.append(caption);
    path.setAttribute(
      "aria-label",
      `${caption.textContent}. Delete removes from this view; Shift+Delete deletes everywhere.`,
    );
    path.addEventListener("click", (event) => {
      event.stopPropagation();
      selectedEdgeId = edge.id;
      path.focus();
      notifySelection();
      updateCrossSelection();
    });
    path.addEventListener("keydown", (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      selectedEdgeId = edge.id;
      if (event.shiftKey) deleteLinkEverywhere(edge.id);
      else void removeLink(edge.id);
    });
    applySyncMark(path, relationshipMark(edge.id));
    return path;
  }
  function drawPendingCrossLinks() {
    // Only edited relationships take the immediate path. Full routing remains cancellable idle work.
    for (const id of pendingEdits?.marks.relationships.keys() ?? []) {
      const edge = snapshot.document.relationships[id];
      if (!edge || !visibleRelationshipIds.has(id)) continue;
      const kind = estimationRelationshipKind(
        profile.edgeTypes.find((type) => type.id === edge.type),
        profile.id,
      );
      if (kind === "parent-of") continue;
      const path = crossLinkPath(edge, placements, snapshot.document, profile);
      if (!path) continue;
      crossLinkPaths.get(id)?.remove();
      crossLinkPaths.set(id, path);
      crossLinkLayer.append(path);
      if (id === selectedEdgeId) path.classList.add("is-selected");
    }
  }
  function scheduleDecorations() {
    if (disposed) return;
    // Mark changes are cheap and immediate; routing and long cross-link panels stay idle work.
    for (const [id, path] of crossLinkPaths) applySyncMark(path, relationshipMark(id));
    for (const row of links.querySelectorAll<HTMLElement>("[data-relationship-id]")) {
      if (!visibleRelationshipIds.has(row.dataset.relationshipId!)) row.remove();
      else applySyncMark(row, relationshipMark(row.dataset.relationshipId!));
    }
    const panelKey = JSON.stringify([
      fullTreeVersion,
      scopeId,
      selectedId,
      membershipVersion,
      outline,
    ]);
    if (panelKey !== panelVersion) {
      panelVersion = panelKey;
      links.inert = true;
      links.setAttribute("aria-busy", "true");
      links.classList.add("is-pending");
      const selected = selectedId,
        currentDocument = snapshot.document,
        currentProfile = profile,
        currentLinks = tree.crossLinks,
        currentRelationships = visibleRelationshipIds;
      context.idle.schedule("cross-links-panel", async (task) => {
        const edges: EstimationTree["crossLinks"] = [];
        for (let i = 0; i < currentLinks.length; i++) {
          if (i && i % 256 === 0) await task.checkpoint();
          const edge = currentLinks[i];
          if (
            currentRelationships.has(edge.id) &&
            (edge.sourceId === selected || edge.targetId === selected)
          )
            edges.push(edge);
        }
        const fragment = document.createDocumentFragment();
        const header = element("div", "estimation-links-heading");
        header.append(element("strong", "", "Cross-links"));
        const checkbox = element("input");
        checkbox.type = "checkbox";
        checkbox.checked = showLinks;
        checkbox.addEventListener("change", () => {
          showLinks = checkbox.checked;
          scheduleDecorations();
        });
        const toggleLabel = element("label");
        toggleLabel.append(checkbox, document.createTextNode("Show on map"));
        toggleLabel.hidden = outline;
        header.append(toggleLabel);
        fragment.append(header);
        if (!edges.length)
          fragment.append(
            element(
              "p",
              "",
              selected
                ? "No cross-links for this node in this view. Use Link to add one or Include subtree to restore existing placements."
                : "Select a node to inspect its cross-links.",
            ),
          );
        for (let i = 0; i < edges.length; i++) {
          if (i && i % 32 === 0) await task.checkpoint();
          const edge = edges[i],
            targetId = edge.sourceId === selected ? edge.targetId : edge.sourceId;
          const target = currentDocument.entities[targetId],
            type = currentProfile.edgeTypes.find((type) => type.id === edge.type);
          const row = element("div", "estimation-link-row");
          row.dataset.relationshipId = edge.id;
          applySyncMark(row, relationshipMark(edge.id));
          row.append(
            element(
              "span",
              "estimation-link-type",
              `${edge.sourceId === selected ? "→" : "←"} ${relationshipCaption(edge, type, currentProfile.id)}`,
            ),
          );
          row.append(
            button(
              target?.label ?? targetId,
              () => {
                if (placements.has(targetId)) selectNode(targetId, true, true);
                else void openGraph(targetId);
              },
              "Navigate to linked node",
              "estimation-link-target",
            ),
          );
          const removeLinkButton = button(
            "×",
            () => void removeLink(edge.id),
            "Remove cross-link from this view (Delete)",
            "icon-button",
          );
          removeLinkButton.setAttribute("aria-label", "Remove cross-link from this view");
          const deleteLinkButton = button(
            "Delete everywhere…",
            () => deleteLinkEverywhere(edge.id),
            "Delete this cross-link from every view, with confirmation (Shift+Delete)",
          );
          row.append(removeLinkButton, deleteLinkButton);
          fragment.append(row);
        }
        fragment.append(
          element("p", "estimation-link-note", "Cross-links never add story points."),
        );
        if (!task.isCurrent() || disposed || panelVersion !== panelKey) return;
        links.replaceChildren(fragment);
        links.inert = false;
        links.removeAttribute("aria-busy");
        links.classList.remove("is-pending");
      });
    }
    if (outline || !showLinks) {
      context.idle.cancel("cross-links-map");
      crossMapVersion = "";
      if (crossLinkPaths.size) {
        crossLinkLayer.replaceChildren();
        crossLinkPaths.clear();
        displayedCrossSelection = undefined;
      }
      return;
    }
    const mapKey = JSON.stringify([fullTreeVersion, scopeId, layoutGeneration, membershipVersion]);
    if (mapKey === crossMapVersion) {
      drawPendingCrossLinks();
      return;
    }
    crossMapVersion = mapKey;
    crossLinkLayer.replaceChildren();
    crossLinkPaths.clear();
    displayedCrossSelection = undefined;
    drawPendingCrossLinks();
    const currentTree = tree,
      currentPlacements = placements,
      currentDocument = snapshot.document,
      currentProfile = profile,
      currentRelationships = visibleRelationshipIds;
    context.idle.schedule("cross-links-map", async (task) => {
      const fragment = document.createDocumentFragment(),
        paths = new Map<string, SVGPathElement>();
      for (let i = 0; i < currentTree.crossLinks.length; i++) {
        if (i && i % 64 === 0) await task.checkpoint();
        const edge = currentTree.crossLinks[i];
        if (!currentRelationships.has(edge.id)) continue;
        const path = crossLinkPath(edge, currentPlacements, currentDocument, currentProfile);
        if (!path) continue;
        fragment.append(path);
        paths.set(edge.id, path);
      }
      if (!task.isCurrent() || disposed || outline || !showLinks || crossMapVersion !== mapKey)
        return;
      crossLinkLayer.replaceChildren(fragment);
      for (const [id, path] of paths) {
        applySyncMark(path, relationshipMark(id));
        crossLinkPaths.set(id, path);
      }
      updateCrossSelection();
    });
  }
  function preparePresentation() {
    const version = currentVersion();
    if (projectionDocument !== snapshot.document || projectionProfile !== profile) {
      projection = projectView(snapshot.document, profile, viewId);
      projectionVersion = version;
      projectionDocument = snapshot.document;
      projectionProfile = profile;
      membershipVersion = JSON.stringify([
        Object.values(projection.nodes).map((node) => [node.id, node.entityId]),
        Object.values(projection.edges).map((edge) => [edge.id, edge.relationshipId]),
      ]);
      relationshipOccurrences = new Map(
        Object.values(projection.edges).map((edge) => [edge.relationshipId, `edge:${edge.id}`]),
      );
    }
    const branchSides = estimationViewBranchSides(projection);
    let cached = presentationCache.read(snapshot.document, profile, scopeId, branchSides);
    fullTree = cached.fullTree;
    fullTreeVersion = String(cached.generation);
    if (scopeId && !fullTree.nodes.some((node) => node.id === scopeId)) scopeId = undefined;
    const scopeKey = scopeId ?? "";
    if (!scopeId && cached.presentation.tree !== fullTree)
      cached = presentationCache.read(snapshot.document, profile, undefined, branchSides);
    const scoped = cached.presentation;
    const nextPreviewTree = JSON.stringify([fullTreeVersion, scopeId, creationGeneration]);
    if (!previewTree || previewTreeVersion !== nextPreviewTree) {
      previewTree = previewEstimationTree(
        scoped.tree,
        [...pendingCreations.values()].flatMap((batch) => [...batch.operations]),
        profile,
        !!scopeId,
      );
      previewById =
        previewTree === scoped.tree
          ? scoped.byId
          : new Map(previewTree.nodes.map((node) => [node.id, node]));
      geometryKey =
        previewTree === scoped.tree ? scoped.geometryKey : estimationGeometryKey(previewTree);
      previewTreeVersion = nextPreviewTree;
    }
    tree = previewTree;
    calculation = scoped.calculation;
    byId = previewById;
    const nextOccurrences = `${projectionVersion}:${creationGeneration}`;
    if (occurrenceVersion !== nextOccurrences) {
      occurrenceVersion = nextOccurrences;
      entityOccurrences = new Map(
        Object.values(projection.nodes).map((node) => [node.entityId, `node:${node.id}`]),
      );
      visibleRelationshipIds = new Set(
        Object.values(projection.edges).map((edge) => edge.relationshipId),
      );
      for (const batch of pendingCreations.values())
        for (const id of batch.ids)
          if (!entityOccurrences.has(id)) entityOccurrences.set(id, `node:${id}`);
      for (const batch of pendingCreations.values())
        for (const operation of batch.operations)
          if (operation.kind === "createRelationship")
            visibleRelationshipIds.add(operation.relationship.id);
    }
    if (scopeOptionsVersion !== fullTreeVersion) {
      const roots = new Set(fullTree.roots);
      const options = fullTree.nodes.filter((node) => node.kind === "root" || roots.has(node.id));
      const values = [
        new Option("All estimation roots", ""),
        ...options.map((node) => new Option(node.label, node.id)),
      ];
      scopeSelect.replaceChildren(...values);
      scopeOptionsVersion = fullTreeVersion;
    }
    if (scopeSelect.value !== scopeKey) scopeSelect.value = scopeKey;
    const nextVisible = JSON.stringify([
      membershipVersion,
      scopeId,
      visibilityGeneration,
      creationGeneration,
      geometryKey,
      hideCounts(),
    ]);
    if (visibleVersion !== nextVisible) {
      visibleVersion = nextVisible;
      visibleIds = new Set(
        Object.values(projection.nodes)
          .filter(
            (node) => byId.has(node.entityId) && (!visibility || visibility.has(`node:${node.id}`)),
          )
          .map((node) => node.entityId),
      );
      for (const batch of pendingCreations.values()) for (const id of batch.ids) visibleIds.add(id);
      visibleChildren = new Map(
        tree.nodes.map((node) => [
          node.id,
          node.childIds.filter(
            (id) =>
              visibleIds.has(id) &&
              visibleRelationshipIds.has(byId.get(id)?.parentRelationshipId ?? ""),
          ),
        ]),
      );
      const outsideView = tree.nodes.filter((node) => !entityOccurrences.has(node.id)).length;
      content(
        membership,
        outsideView
          ? `${hideCounts() ? "Scoped nodes" : `${outsideView} scoped nodes`} are outside this view · select a parent and Include subtree`
          : "",
      );
    }
    const nextLayout = JSON.stringify([
      geometryKey,
      scopeId,
      [...visibleIds],
      membershipVersion,
      collapseGeneration,
    ]);
    if (layoutVersion !== nextLayout) {
      layoutVersion = nextLayout;
      layoutGeneration++;
      // Canonical hierarchy still owns calculation and branch edits. Presentation alone
      // respects saved edge membership, so a removed parent-of occurrence stays absent.
      const viewTree = {
        ...tree,
        nodes: tree.nodes.map((node) => ({
          ...node,
          parentId:
            node.parentRelationshipId && !visibleRelationshipIds.has(node.parentRelationshipId)
              ? null
              : node.parentId,
          childIds: visibleChildren.get(node.id) ?? [],
        })),
      };
      layout = layoutEstimationTree(viewTree, { visibleIds, collapsed });
      placements = new Map(layout.nodes.map((node) => [node.id, node]));
    }
  }
  function createNodeElement(id: string) {
    const item = element("div", "estimation-node");
    item.dataset.estimationId = id;
    item.tabIndex = -1;
    item.setAttribute("role", "treeitem");
    item.setAttribute("aria-labelledby", `${baseDiv}-${id}-label`);
    item.addEventListener("click", (event) => {
      if (event.shiftKey) void openDetails(id);
      else selectNode(id);
    });
    item.addEventListener("focus", () => {
      if (selectedId !== id) selectNode(id, false);
    });
    item.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) void openDetails(id);
      else void openInline(id);
    });
    item.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      void finishInline(false).then((saved) => {
        if (saved) {
          selectNode(id);
          openNodeActions();
        }
      });
    });
    item.addEventListener("pointerdown", (event) => {
      dragOriginId = event.button === 0 ? id : undefined;
    });
    item.addEventListener("dragstart", (event) => {
      // Scrolling before native dragstart must not change which branch was pressed.
      const sourceId = dragOriginId ?? id,
        source = byId.get(sourceId);
      if (!source || source.kind === "root") {
        event.preventDefault();
        return;
      }
      selectNode(sourceId, false);
      event.dataTransfer?.setData(
        "application/x-estimation-node",
        JSON.stringify({ modelId, id: sourceId }),
      );
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      const origin = nodeElements.get(sourceId);
      origin?.classList.add("is-dragging");
      if (origin && origin !== item) event.dataTransfer?.setDragImage(origin, 16, 16);
    });
    item.addEventListener("dragend", () => {
      dragOriginId = undefined;
      host
        .querySelectorAll(".is-drop-target, .is-dragging")
        .forEach((node) => node.classList.remove("is-drop-target", "is-dragging"));
    });
    item.addEventListener("dragover", (event) => {
      const node = byId.get(id);
      if (
        node &&
        canParent(node.kind) &&
        event.dataTransfer?.types.includes("application/x-estimation-node")
      ) {
        event.preventDefault();
        item.classList.add("is-drop-target");
        event.dataTransfer.dropEffect = "move";
      }
    });
    item.addEventListener("dragleave", () => item.classList.remove("is-drop-target"));
    item.addEventListener("drop", (event) => {
      const value = event.dataTransfer?.getData("application/x-estimation-node");
      if (!value) return;
      event.preventDefault();
      event.stopPropagation();
      item.classList.remove("is-drop-target");
      try {
        const request = JSON.parse(value) as { modelId?: string; id?: string };
        if (request.modelId === modelId && request.id)
          void moveNode(request.id, id).catch(context.report);
      } catch (error) {
        context.report(error);
      }
    });
    return item;
  }
  function updateNodeContent(item: HTMLElement, node: EstimationTreeNode) {
    const creation = pendingCreation(node.id);
    const mark = entityMark(node.id);
    const total =
      node.kind === "root" || node.kind === "section" ? calculation.rollups[node.id] : undefined;
    const token = JSON.stringify([
      node.kind,
      node.label,
      node.properties.description,
      node.properties.kind,
      node.properties.optimistic,
      node.properties.mostLikely,
      node.properties.pessimistic,
      total?.knownSubtotal?.weighted,
      total?.estimateCount,
      total?.complete,
      node.childIds.length,
      collapsed.has(node.id),
      hideCounts(),
      creation?.state,
      creation?.draft,
      mark?.status,
      mark?.message,
    ]);
    if (nodeContent.get(node.id) === token) return;
    nodeContent.set(node.id, token);
    if (item.dataset.estimationKind !== node.kind) {
      if (item.dataset.estimationKind)
        item.classList.remove(`estimation-${item.dataset.estimationKind}`);
      item.classList.add(`estimation-${node.kind}`);
      item.dataset.estimationKind = node.kind;
    }
    item.draggable = node.kind !== "root" && (!creation || !!snapshot.document.entities[node.id]);
    item.classList.toggle("is-creation-preview", !!creation);
    applySyncMark(item, mark);
    if (creation) {
      item.dataset.creationState = creation.draft ? "draft" : creation.state;
      item.setAttribute("aria-busy", String(!creation.draft && creation.state === "saving"));
    } else {
      delete item.dataset.creationState;
      if (mark)
        item.setAttribute(
          "aria-busy",
          String(mark.status === "queued" || mark.status === "sending"),
        );
      else item.removeAttribute("aria-busy");
    }
    item.title = `${nodeLabels[node.kind]}: ${node.label}${node.properties.description ? `\n${node.properties.description}` : ""}`;
    if (mark) item.title += `\n${syncMessage(mark)}${mark.message ? `: ${mark.message}` : ""}`;
    const eyebrow = element(
      "span",
      "estimation-kind",
      node.kind === "note" ? String(node.properties.kind ?? "comment") : nodeLabels[node.kind],
    );
    const label = element("span", "estimation-node-label", node.label);
    label.id = `${baseDiv}-${node.id}-label`;
    const fragment = document.createDocumentFragment();
    fragment.append(eyebrow, label);
    if (creation)
      fragment.append(
        element(
          "span",
          "estimation-creation-status",
          creation.draft ? "Unsaved draft · Enter to create" : creationMessage(creation.state),
        ),
      );
    else if (mark) fragment.append(element("span", "estimation-sync-status", syncMessage(mark)));
    item.removeAttribute("aria-describedby");
    if (node.kind === "estimate") {
      const { optimistic: o, mostLikely: m, pessimistic: p } = node.properties;
      const points = element(
        "span",
        "estimation-node-points",
        typeof o === "number" && typeof m === "number" && typeof p === "number"
          ? `${format(o)} / ${format(m)} / ${format(p)} SP`
          : "? / ? / ? SP",
      );
      points.id = `${baseDiv}-${node.id}-points`;
      item.setAttribute("aria-describedby", points.id);
      fragment.append(points);
      item.classList.toggle("is-unknown", typeof m !== "number");
    } else {
      item.classList.remove("is-unknown");
      if (total?.knownSubtotal && total.estimateCount)
        fragment.append(
          element(
            "span",
            "estimation-node-rollup",
            `${format(total.knownSubtotal.weighted)} SP${total.complete ? "" : " known"}`,
          ),
        );
    }
    if (node.childIds.length) {
      const folding = button(
        collapsed.has(node.id) ? (hideCounts() ? "+" : `+${node.childIds.length}`) : "−",
        () => toggle(node.id),
        collapsed.has(node.id) ? `Expand ${node.label}` : `Collapse ${node.label}`,
        "estimation-fold",
      );
      folding.tabIndex = -1;
      folding.addEventListener("click", (event) => event.stopPropagation());
      fragment.append(folding);
      attr(item, "aria-expanded", String(!collapsed.has(node.id)));
    } else item.removeAttribute("aria-expanded");
    item.replaceChildren(fragment);
  }
  function render() {
    if (disposed) return;
    const hadFocus = nodes.contains(document.activeElement);
    preparePresentation();
    for (const [item, labels] of countedDialogLabels) {
      if (item.isConnected) content(item, hideCounts() ? labels.uncounted : labels.counted);
      else countedDialogLabels.delete(item);
    }
    if ((!selectedId && !selectionExplicitlyCleared) || (selectedId && !placements.has(selectedId)))
      selectedId = layout.order[0];
    if (selectedEdgeId && !visibleRelationshipIds.has(selectedEdgeId)) selectedEdgeId = undefined;
    host.classList.toggle("is-outline", outline);
    const style = (item: HTMLElement, name: string, value: string) => {
      if (item.style.getPropertyValue(name) !== value) item.style.setProperty(name, value);
    };
    if (outline) {
      if (nodes.getAttribute("style")) nodes.removeAttribute("style");
    } else {
      style(nodes, "left", `${layout.bounds.x}px`);
      style(nodes, "top", `${layout.bounds.y}px`);
      style(nodes, "width", `${Math.max(1, layout.bounds.width)}px`);
      style(nodes, "height", `${Math.max(1, layout.bounds.height)}px`);
    }
    empty.hidden = layout.nodes.length > 0;
    if (!empty.hidden) {
      content(
        empty.querySelector("h2")!,
        tree.nodes.length ? "No estimation nodes in this view" : "Start an estimation tree",
      );
      content(
        empty.querySelector("p")!,
        tree.nodes.length
          ? "Add existing estimation nodes using Model objects, clear a filter, or create a root here."
          : "Create a root, break down the scope, then add three-point estimates in story points.",
      );
    }
    const visible = new Set(layout.order),
      siblingIndex = new Map<string, number>();
    for (const ids of visibleChildren.values()) ids.forEach((id, i) => siblingIndex.set(id, i));
    layout.roots.forEach((id, i) => siblingIndex.set(id, i));
    for (const [id, item] of nodeElements) {
      if (!visible.has(id)) item.remove();
      if (!byId.has(id)) {
        nodeElements.delete(id);
        nodeContent.delete(id);
      }
    }
    let cursor = nodes.firstElementChild;
    for (const position of layout.nodes) {
      const node = byId.get(position.id)!;
      let item = nodeElements.get(node.id);
      if (!item) {
        item = createNodeElement(node.id);
        nodeElements.set(node.id, item);
      }
      updateNodeContent(item, node);
      attr(item, "aria-level", String(position.depth + 1));
      const siblings = position.parentId
        ? (visibleChildren.get(position.parentId) ?? [])
        : layout.roots;
      attr(item, "aria-posinset", String((siblingIndex.get(node.id) ?? 0) + 1));
      attr(item, "aria-setsize", hideCounts() ? "-1" : String(siblings.length));
      attr(item, "aria-selected", String(node.id === selectedId));
      const tabIndex = node.id === selectedId ? 0 : -1;
      if (item.tabIndex !== tabIndex) item.tabIndex = tabIndex;
      style(item, "--estimation-depth", String(position.depth));
      if (outline) {
        for (const property of ["left", "top", "width", "height"])
          if (item.style.getPropertyValue(property)) item.style.removeProperty(property);
      } else {
        style(item, "left", `${position.x - layout.bounds.x}px`);
        style(item, "top", `${position.y - layout.bounds.y}px`);
        style(item, "width", `${position.width}px`);
        style(item, "height", `${position.height}px`);
      }
      const highlight = highlighted.has(occurrenceKey(node.id) ?? "");
      if (item.classList.contains("is-highlighted") !== highlight)
        item.classList.toggle("is-highlighted", highlight);
      if (item === cursor) cursor = cursor.nextElementSibling;
      else nodes.insertBefore(item, cursor);
    }
    renderSummary();
    renderControls();
    drawEdges();
    transform();
    scheduleDecorations();
    if (
      inline &&
      !inline.draft &&
      !inline.creating &&
      !inline.createFailed &&
      !snapshot.document.entities[inline.id]
    ) {
      content(
        inline.status,
        "This node is no longer in the model. Your open draft is retained for review or copying.",
      );
    } else if (
      inline &&
      !inline.draft &&
      !inline.creating &&
      !inline.saving &&
      inline.base.checksum !== snapshot.checksum &&
      JSON.stringify(inline.base.document.entities[inline.id]) !==
        JSON.stringify(snapshot.document.entities[inline.id])
    ) {
      content(
        inline.status,
        "This node changed. Your open draft is retained; reload to use the latest values.",
      );
      inline.reload.hidden = false;
    }
    // Keep existing rows and focused elements in place during model synchronization.
    if (hadFocus && !nodes.contains(document.activeElement)) focusSelected(false, false);
    const version = currentVersion();
    if (version !== renderedVersion) {
      renderedVersion = version;
      callbacks.rendered(
        snapshot.document.revision,
        snapshot.checksum,
        snapshot.projectionGeneration,
        snapshot.projectionEpoch,
      );
    }
    notifySelection();
    deletions.refresh();
    if (dialog && dialogBase !== snapshot.checksum) {
      const warning = dialog.querySelector<HTMLElement>("[data-estimation-form-status]");
      if (warning)
        content(
          warning,
          "The model changed while this dialog was open. Your draft is retained; save may require reopening with the latest values.",
        );
    }
  }

  function creationChanged(redraw = true) {
    creationGeneration++;
    pendingById.clear();
    for (const batch of pendingCreations.values())
      for (const id of batch.ids) pendingById.set(id, batch);
    const counts = creationCounts(
      [...pendingCreations.values()].filter((batch) => !batch.draft).map((batch) => batch.state),
    );
    callbacks.creationChanged?.(counts);
    creationNotice.hidden = !counts.failed && !counts.uncertain;
    content(
      creationNoticeText,
      counts.uncertain
        ? "Creation was not confirmed. Check the saved model before creating it again."
        : "Creation was rejected. The dashed node is an unsaved preview.",
    );
    reviewCreation.hidden = !pendingDialogs.size;
    if (redraw && !disposed) {
      render();
      queueInlinePosition();
    }
  }
  function observeCreations(next: ModelSnapshot, redraw = true) {
    if (next.document.id !== modelId) return;
    let changed = false;
    for (const [key, batch] of pendingCreations)
      if (
        batch.operations.every(
          (operation) =>
            operation.kind !== "createEntity" ||
            next.document.entities[operation.entity.id]?.type === operation.entity.type,
        )
      ) {
        if (inline && batch.ids.has(inline.id) && !inline.creating) {
          inline.base = next;
          inline.createFailed = false;
          inline.createUncertain = false;
          inline.save.textContent = "Save";
          content(
            inline.status,
            "Node found in the saved model. Your draft is retained; Enter saves your edits.",
          );
        }
        for (const id of batch.ids) pendingDialogs.delete(id);
        pendingCreations.delete(key);
        changed = true;
      }
    if (changed) creationChanged(redraw);
  }
  function beginCreation(
    operations: readonly Operation[],
    base: ModelSnapshot,
  ): CreationPreviewHandle | undefined {
    if (disposed || base.document.id !== modelId) return;
    const ids = new Set(
      operations.flatMap((operation) =>
        operation.kind === "createEntity" &&
        estimationKind(
          profile.nodeTypes.find((type) => type.id === operation.entity.type),
          profile.id,
        )
          ? [operation.entity.id]
          : [],
      ),
    );
    if (!ids.size) return;
    // Retrying a definitely rejected request replaces its local preview only.
    for (const [key, batch] of pendingCreations)
      if ([...batch.ids].some((id) => ids.has(id))) pendingCreations.delete(key);
    const key = Symbol("creation"),
      batch = { operations, ids, state: "saving" as CreationState };
    pendingCreations.set(key, batch);
    if (ids.size === 1) selectedId = ids.values().next().value;
    if (inline && ids.has(inline.id)) {
      selectedId = inline.id;
      inline.anchorId = inline.id;
    }
    creationChanged();
    if (inline && ids.has(inline.id)) {
      revealNode(inline.id);
      positionInline(inline);
    }
    return {
      confirm(next) {
        observeCreations(next);
      },
      fail(error, sent) {
        if (pendingCreations.get(key) === batch) {
          batch.state = creationFailure(error, sent);
          creationChanged();
        }
      },
      cancel() {
        if (pendingCreations.delete(key)) creationChanged();
      },
    };
  }

  function createDialog(title: string) {
    if (dialog) dialog.close();
    const modal = element("dialog", "estimation-dialog");
    modal.setAttribute("aria-label", title);
    dialog = modal;
    dialogBase = snapshot.checksum;
    const form = element("form");
    const header = element("div", "estimation-dialog-heading");
    header.append(
      element("h2", "", title),
      button("×", () => modal.close(), "Close dialog", "icon-button"),
    );
    const body = element("div", "estimation-dialog-body");
    const message = element("p", "estimation-form-status");
    message.setAttribute("role", "alert");
    message.dataset.estimationFormStatus = "";
    const actions = element("div", "estimation-dialog-actions");
    const cancel = button("Cancel", () => modal.close());
    const submit = element("button", "button primary", "Save");
    submit.type = "submit";
    actions.append(cancel, submit);
    form.append(header, body, message, actions);
    modal.append(form);
    document.body.append(modal);
    form.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.repeat || event.isComposing)) event.preventDefault();
    });
    modal.addEventListener("close", () => {
      modal.remove();
      if (dialog === modal) {
        dialog = undefined;
        dialogBase = undefined;
        focusSelected();
      }
    });
    modal.showModal();
    return { modal, form, body, message, actions, submit, cancel };
  }
  function formError(ui: ReturnType<typeof createDialog>, error: unknown) {
    ui.message.textContent = error instanceof Error ? error.message : String(error);
    ui.submit.disabled = false;
    ui.cancel.disabled = false;
  }
  async function commit(
    operations: Operation[],
    base: ModelSnapshot,
    selected?: string | (() => string | undefined),
    committed?: (result: ModelSnapshot) => void,
  ): Promise<boolean> {
    if (disposed) return false;
    const selection = selectionGeneration;
    const result = await context.submit(operations, base);
    if (!result) return false;
    // The queue publishes the latest working snapshot, including every later local edit.
    // Its acceptance receipt may already be older than that publication; never install it.
    if (!pendingEdits && !isOlderSnapshot(result, snapshot)) snapshot = result;
    committed?.(pendingEdits ? snapshot : result);
    if (disposed) return true;
    const desired =
      selection === selectionGeneration
        ? typeof selected === "function"
          ? selected()
          : selected
        : undefined;
    if (currentVersion() !== renderedVersion) {
      if (desired) selectedId = desired;
      render();
    } else if (desired && placements.has(desired)) selectNode(desired, false);
    announce("Queued for sync. You can continue editing.");
    return true;
  }
  function include(entities: string[], relationships: string[] = []): Operation {
    return {
      kind: "includeObjects",
      viewId,
      entityIds: entities,
      ...(relationships.length ? { relationshipIds: relationships } : {}),
      includeRelations: true,
    };
  }
  function addition(where: "child" | "sibling" | "before"): QuickAddition | undefined {
    const selected = currentNode();
    if (!selected || (where === "child" && !canParent(selected.kind))) return;
    if (!snapshot.document.entities[selected.id]) {
      announce("This node is a preview. Wait for confirmation before adding children or siblings.");
      return;
    }
    const parentId = where === "child" ? selected.id : (selected.parentId ?? undefined);
    const kind: EstimationNodeKind =
      where === "child"
        ? selected.kind === "root"
          ? "section"
          : selected.kind === "estimate"
            ? "note"
            : selected.kind === "role"
              ? "estimate"
              : selected.kind === "task"
                ? "role"
                : "task"
        : parentId
          ? selected.kind
          : "root";
    return {
      kind,
      parentId,
      anchorId: selected.id,
      ...(where !== "child" && parentId ? { nearId: selected.id, before: where === "before" } : {}),
    };
  }
  function add(where: "child" | "sibling" | "before") {
    if (inline) {
      void finishInline(false).then((saved) => {
        if (saved) add(where);
      });
      return;
    }
    const options = addition(where);
    if (options) openNodeForm(options);
  }
  function defaultLabel(kind: EstimationNodeKind) {
    return kind === "root" ? "New estimation" : kind === "estimate" ? "Estimate" : `New ${kind}`;
  }
  function queueInlinePosition() {
    if (!inline || inlineFrame !== undefined || disposed) return;
    inlineFrame = requestAnimationFrame(() => {
      inlineFrame = undefined;
      if (inline && !disposed) positionInline(inline);
    });
  }
  function positionInline(state: InlineEdit) {
    const rect = viewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const anchor = nodeElements.get(state.anchorId)?.getBoundingClientRect();
    const width = Math.min(Math.max(160, rect.width - 16), state.kind === "estimate" ? 390 : 310);
    state.element.style.width = `${width}px`;
    state.element.style.maxHeight = `${Math.max(120, rect.height - 16)}px`;
    const height = state.element.offsetHeight;
    const desiredX = anchor
      ? anchor.x - rect.x + (anchor.width - width) / 2
      : (rect.width - width) / 2;
    const desiredY = anchor
      ? state.creating
        ? anchor.bottom - rect.y + 5
        : anchor.y - rect.y + (anchor.height - height) / 2
      : 12;
    const x = Math.max(8, Math.min(rect.width - width - 8, desiredX));
    const y = Math.max(8, Math.min(rect.height - height - 8, desiredY));
    state.element.style.left = `${x + viewport.scrollLeft}px`;
    state.element.style.top = `${y + viewport.scrollTop}px`;
  }
  function revealNode(id: string) {
    if (outline) nodeElements.get(id)?.scrollIntoView({ block: "nearest" });
    else {
      scale = 1;
      centerOn(id);
      callbacks.zoom(scale);
    }
    queueInlinePosition();
  }
  function closeInline(restoreFocus = true) {
    const state = inline;
    if (!state) return;
    inline = undefined;
    if (inlineFrame !== undefined) cancelAnimationFrame(inlineFrame);
    inlineFrame = undefined;
    state.element.remove();
    if (restoreFocus && !disposed) focusSelected();
  }
  function cancelInline() {
    if (!inline || inline.saving) return;
    if (inline.draft) {
      const state = inline;
      if (state.draftKey) pendingCreations.delete(state.draftKey);
      selectedId = state.addition?.anchorId;
      selectionGeneration++;
      closeInline(false);
      creationChanged();
      focusSelected();
      announce("Draft cancelled. No node was saved.");
      return;
    }
    const created = inline.created,
      creating = inline.creating;
    const failed = inline.createFailed,
      uncertain = inline.createUncertain;
    closeInline();
    announce(
      uncertain
        ? "Draft closed. Creation is still unconfirmed; check status on the diagram."
        : failed
          ? "Draft closed. The dashed node remains an unsaved preview."
          : created
            ? creating
              ? "Draft cancelled. Creation is still being saved; Undo can remove the new node afterward."
              : "Draft cancelled. The new node remains in the model; Undo removes its creation."
            : "Edit cancelled.",
    );
  }
  function inlineBusy(state: InlineEdit, busy: boolean) {
    state.saving = busy;
    // A network wait must not consume keystrokes or freeze the caret. Only the
    // submitted values are committed; later input remains a distinct draft.
    state.name.readOnly = false;
    state.points.forEach((input) => {
      input.readOnly = false;
    });
    state.element.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
      button.disabled = busy;
    });
    state.element.setAttribute("aria-busy", String(busy || state.creating));
  }
  function makeInline(id: string, kind: EstimationNodeKind, quick?: QuickAddition): InlineEdit {
    closeInline(false);
    const source = snapshot.document.entities[id];
    const form = element("form", `estimation-inline${quick ? " is-draft" : ""}`);
    form.setAttribute("role", "group");
    form.setAttribute("aria-label", `Edit ${nodeLabels[kind].toLowerCase()} in place`);
    const heading = element("div", "estimation-inline-heading");
    heading.append(
      element("strong", "", quick ? `New ${nodeLabels[kind].toLowerCase()}` : nodeLabels[kind]),
      element("span", "", "Enter saves · Esc cancels"),
    );
    const name = element("input");
    name.type = "text";
    name.required = true;
    name.maxLength = 256;
    name.autocomplete = "off";
    name.setAttribute("aria-label", "Node title");
    name.value = source?.label ?? defaultLabel(kind);
    name.placeholder = `Name this ${kind}`;
    const explanation = element("p", "estimation-form-explanation");
    const points: HTMLInputElement[] = [];
    const estimates = element("fieldset", "estimation-triple-fields");
    estimates.append(element("legend", "", "Three-point estimate · SP"));
    if (kind === "estimate") {
      const labels = ["Optimistic (SP)", "Most likely (SP)", "Pessimistic (SP)"];
      estimatePointKeys.forEach((key, i) => {
        const input = element("input");
        input.type = "number";
        input.min = "0";
        input.step = "any";
        input.inputMode = "decimal";
        input.placeholder = "Unknown";
        input.setAttribute("aria-label", labels[i]);
        const value = source?.properties[key];
        if (typeof value === "number") input.value = String(value);
        points.push(input);
        estimates.append(field(labels[i], input));
      });
      estimates.append(explanation);
    }
    const message = element("p", "estimation-inline-status");
    message.setAttribute("role", "status");
    const actions = element("div", "estimation-inline-actions");
    const save = element("button", "button primary", "Save");
    save.type = "submit";
    const details = button(
      "Details…",
      () => void openDetails(id),
      "Open the full dialog (Shift+F2 or Shift+click the node)",
    );
    const cancel = button("Cancel", cancelInline);
    const reload = button("Reload latest", () => {
      closeInline(false);
      void openInline(id);
    });
    reload.hidden = true;
    actions.append(save, details, cancel, reload);
    form.append(heading, field("Title", name));
    if (kind === "estimate") form.append(estimates);
    form.append(message, actions);
    viewport.append(form);
    const state: InlineEdit = {
      id,
      kind,
      base: snapshot,
      element: form,
      name,
      points,
      explanation,
      status: message,
      save,
      cancel,
      reload,
      anchorId: quick?.anchorId ?? id,
      creating: false,
      draft: !!quick,
      createFailed: false,
      createUncertain: false,
      saving: false,
      created: false,
      addition: quick,
      ...(quick?.parentId ? { relationshipId: `est-link-${createUuid()}` } : {}),
    };
    inline = state;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void finishInline(true, true);
    });
    form.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelInline();
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void finishInline(true, true);
      }
    });
    name.addEventListener("input", () => name.setCustomValidity(""));
    points.forEach((input) =>
      input.addEventListener("input", () => {
        readEstimateFields(points, explanation);
        queueInlinePosition();
      }),
    );
    if (kind === "estimate") readEstimateFields(points, explanation);
    if (quick)
      content(message, "Unsaved draft. Enter creates the node with these values; Escape cancels.");
    positionInline(state);
    name.focus({ preventScroll: true });
    name.select();
    return state;
  }
  async function openInline(id: string) {
    if (disposed) return;
    if (inline?.id === id) {
      inline.name.focus();
      return;
    }
    if (pendingCreation(id) && !snapshot.document.entities[id]) {
      const review = pendingDialogs.get(id);
      if (review) review();
      else announce("This node is an unsaved preview. Check status before editing it.");
      return;
    }
    if (inline && !(await finishInline(false))) return;
    const node = byId.get(id);
    if (!node) return;
    selectNode(id, false);
    revealNode(id);
    makeInline(id, node.kind);
  }
  async function openDetails(id = selectedId) {
    if (!id || disposed) return;
    if (inline && !(await finishInline(false))) return;
    if (pendingCreation(id) && !snapshot.document.entities[id]) {
      pendingDialogs.get(id)?.();
      return;
    }
    const node = byId.get(id);
    if (!node) return;
    selectNode(id, false);
    openNodeForm({ kind: node.kind, entity: snapshot.document.entities[id] });
  }
  async function openGraph(id?: string) {
    if (inline && !(await finishInline(false))) return;
    context.openGraph(id ?? selectedId);
  }
  async function persistInline(state: InlineEdit, restoreFocus: boolean): Promise<boolean> {
    if (inline !== state || disposed) return false;
    const points =
      state.kind === "estimate"
        ? readEstimateFields(state.points, state.explanation)
        : { properties: {}, clear: [] };
    const label = state.name.value.trim();
    if (!label) state.name.setCustomValidity("Enter a title.");
    if (!points || !state.element.reportValidity()) {
      positionInline(state);
      return false;
    }
    const entity = state.base.document.entities[state.id];
    if (!entity) {
      content(state.status, "The node has not been created. Retry or cancel this draft.");
      return false;
    }
    const changedProperties = Object.fromEntries(
      Object.entries(points.properties).filter(([key, value]) => value !== entity.properties[key]),
    );
    const unsetProperties = points.clear.filter((key) => Object.hasOwn(entity.properties, key));
    if (
      label === entity.label &&
      !Object.keys(changedProperties).length &&
      !unsetProperties.length
    ) {
      closeInline(restoreFocus);
      return true;
    }
    let operations: Operation[];
    try {
      operations = estimationUpdateNodeOperations(state.base.document, profile, {
        nodeId: state.id,
        ...(label !== entity.label ? { label } : {}),
        ...(Object.keys(changedProperties).length ? { properties: changedProperties } : {}),
        ...(unsetProperties.length ? { unsetProperties } : {}),
      });
    } catch (error) {
      content(state.status, error instanceof Error ? error.message : String(error));
      return false;
    }
    inlineBusy(state, true);
    content(state.status, "Applying edit…");
    const submittedDraft = JSON.stringify([
      state.name.value,
      ...state.points.map((input) => input.value),
    ]);
    try {
      const saved = await commit(operations, state.base, undefined, (receipt) => {
        state.base = receipt;
      });
      if (inline !== state || disposed) return saved;
      if (saved) {
        if (
          submittedDraft ===
          JSON.stringify([state.name.value, ...state.points.map((input) => input.value)])
        ) {
          closeInline(restoreFocus);
          return true;
        }
        content(
          state.status,
          "Submitted values queued. Your newer edits are retained; Enter applies them.",
        );
        return false;
      }
      content(
        state.status,
        "Not saved. Your draft is retained. Reload the latest values before retrying if the model changed.",
      );
      state.reload.hidden = false;
      return false;
    } catch (error) {
      if (inline === state)
        content(state.status, error instanceof Error ? error.message : String(error));
      context.report(error);
      return false;
    } finally {
      if (inline === state) {
        inlineBusy(state, false);
        positionInline(state);
      }
    }
  }
  function finishInline(restoreFocus = true, explicitSave = false): Promise<boolean> {
    const state = inline;
    if (!state) return Promise.resolve(true);
    if (state.finishing) return state.finishing;
    state.finishing = (async () => {
      if (state.draft) return startQuickCreation(state, restoreFocus);
      if (state.creating) {
        return state.creation ?? false;
      } else if (state.createFailed) {
        // Navigation must never retry a write whose outcome is unknown.
        if (!explicitSave) return false;
        if (state.createUncertain) {
          content(state.status, "Checking whether the node was saved…");
          try {
            const latest = await context.refresh();
            if (inline !== state || disposed) return false;
            if (!latest?.document.entities[state.id]) {
              content(
                state.status,
                "Creation is still unconfirmed. Your draft is retained; check again before creating another node.",
              );
              return false;
            }
            state.base = latest;
            state.createFailed = false;
            state.createUncertain = false;
            state.save.textContent = "Save";
          } catch (error) {
            context.report(error);
            content(state.status, "Status could not be checked. Your draft is retained.");
            return false;
          }
        } else return startQuickCreation(state, restoreFocus);
      }
      return persistInline(state, restoreFocus);
    })().finally(() => {
      state.finishing = undefined;
    });
    return state.finishing;
  }
  function quickCreationOperations(
    state: InlineEdit,
    base: ModelSnapshot,
    label: string,
    properties: Properties = {},
  ) {
    const options = state.addition!;
    return estimationAddNodeOperations(base.document, profile, {
      id: state.id,
      kind: state.kind,
      label,
      properties,
      viewId,
      ...(options.parentId
        ? { parentId: options.parentId, relationshipId: state.relationshipId }
        : {}),
      ...(options.nearId
        ? options.before
          ? { beforeId: options.nearId }
          : { afterId: options.nearId }
        : {}),
    });
  }
  function startQuickCreation(state: InlineEdit, restoreFocus = true): Promise<boolean> {
    if (!state.addition) return Promise.resolve(false);
    const points =
      state.kind === "estimate"
        ? readEstimateFields(state.points, state.explanation)
        : { properties: {}, clear: [] };
    const label = state.name.value.trim();
    if (!label) state.name.setCustomValidity("Enter a title.");
    if (!points || !state.element.reportValidity()) {
      positionInline(state);
      return Promise.resolve(false);
    }
    const base = snapshot;
    if (base.document.entities[state.id]) {
      state.base = base;
      state.draft = false;
      return persistInline(state, restoreFocus);
    }
    let operations: Operation[];
    try {
      operations = quickCreationOperations(state, base, label, points.properties);
    } catch (error) {
      content(state.status, error instanceof Error ? error.message : String(error));
      return Promise.resolve(false);
    }
    const submittedDraft = JSON.stringify([
      state.name.value,
      ...state.points.map((input) => input.value),
    ]);
    state.draft = false;
    state.creating = true;
    state.createFailed = false;
    state.createUncertain = false;
    state.save.textContent = "Save";
    state.element.classList.remove("is-draft");
    state.element.classList.add("is-creating");
    inlineBusy(state, true);
    content(
      state.status,
      "Applying node… You can keep typing; newer edits remain a separate draft.",
    );
    // Keep the immediate preview even when submission is waiting behind another mutation.
    const local = state.draftKey && pendingCreations.get(state.draftKey);
    if (local) {
      local.draft = false;
      local.state = "saving";
      local.operations = operations;
      creationChanged();
    }
    state.creation = (async () => {
      let saved = false;
      try {
        saved = await commit(
          operations,
          base,
          () => (inline === state && selectedId === state.id ? state.id : undefined),
          (receipt) => {
            state.base = receipt;
          },
        );
      } catch (error) {
        context.report(error);
      }
      if (inline !== state || disposed) return saved;
      state.creating = false;
      state.createFailed = !saved;
      state.element.classList.remove("is-creating");
      inlineBusy(state, false);
      if (saved) {
        state.created = true;
        state.anchorId = state.id;
        // Accepted nodes now belong to the shared queue. A new draft can use them immediately.
        if (state.draftKey && pendingCreations.delete(state.draftKey)) creationChanged();
        if (
          submittedDraft ===
          JSON.stringify([state.name.value, ...state.points.map((input) => input.value)])
        ) {
          closeInline(restoreFocus);
          return true;
        }
        content(
          state.status,
          "Submitted values queued. Your newer edits are retained; Enter applies them.",
        );
        positionInline(state);
        return false;
      } else {
        const pending = pendingCreation(state.id);
        if (pending?.state === "saving") {
          pending.state = "failed";
          creationChanged();
        }
        state.createUncertain = pendingCreation(state.id)?.state === "uncertain";
        state.save.textContent = state.createUncertain ? "Check status" : "Retry create";
        content(
          state.status,
          state.createUncertain
            ? "Creation was not confirmed. Your draft is retained. Check status before trying to create it again."
            : "Node was not created. Your draft is retained. Retry uses the current model revision.",
        );
        positionInline(state);
      }
      return saved;
    })();
    return state.creation;
  }
  async function quickAdd(where: "child" | "sibling" | "before") {
    if (disposed) return;
    if (inline && !(await finishInline(false))) return;
    const options = addition(where);
    if (!options) return;
    if (options.kind === "root") scopeId = undefined;
    const state = makeInline(`est-${createUuid()}`, options.kind, options);
    try {
      const operations = quickCreationOperations(state, snapshot, defaultLabel(state.kind));
      state.draftKey = Symbol("inline-draft");
      pendingCreations.set(state.draftKey, {
        operations,
        ids: new Set([state.id]),
        state: "saving",
        draft: true,
      });
      if (options.parentId && collapsed.delete(options.parentId)) collapseGeneration++;
      selectedId = state.id;
      selectedEdgeId = undefined;
      selectionGeneration++;
      state.anchorId = state.id;
      creationChanged();
      revealNode(state.id);
      positionInline(state);
      state.name.focus({ preventScroll: true });
    } catch (error) {
      closeInline(false);
      context.report(error);
    }
  }
  function editSelected() {
    const node = currentNode();
    if (node) void openInline(node.id);
  }
  function openNodeForm(options: {
    kind: EstimationNodeKind;
    entity?: Entity;
    parentId?: string;
    nearId?: string;
    before?: boolean;
  }) {
    if (inline) {
      void finishInline(false).then((saved) => {
        if (saved && (!options.entity || snapshot.document.entities[options.entity.id]))
          openNodeForm({
            ...options,
            ...(options.entity ? { entity: snapshot.document.entities[options.entity.id] } : {}),
          });
      });
      return;
    }
    const base = snapshot;
    const creationId = options.entity?.id ?? `est-${createUuid()}`;
    const ui = createDialog(
      options.entity
        ? `Edit ${nodeLabels[options.kind].toLowerCase()}`
        : `Add ${options.parentId ? "node" : "root"}`,
    );
    const type = element("select");
    type.setAttribute("aria-label", "Node type");
    const kinds: EstimationNodeKind[] = options.entity
      ? [options.kind]
      : options.parentId
        ? byId.get(options.parentId)?.kind === "estimate"
          ? ["note"]
          : ["section", "task", "category", "role", "estimate", "note"]
        : ["root"];
    type.append(...kinds.map((kind) => new Option(nodeLabels[kind], kind)));
    type.value = options.kind;
    type.disabled = !!options.entity;
    const name = element("input");
    name.type = "text";
    name.maxLength = 256;
    name.required = true;
    name.autocomplete = "off";
    name.setAttribute("aria-label", "Node title");
    name.value = options.entity?.label ?? (options.kind === "estimate" ? "Estimate" : "");
    name.placeholder =
      options.kind === "role" ? "Analysis, coding, testing…" : "Give this node a clear title";
    const description = element("textarea");
    description.rows = 3;
    description.maxLength = 4096;
    description.value = String(options.entity?.properties.description ?? "");
    description.setAttribute("aria-label", "Scope and notes");
    const side = element("select");
    side.setAttribute("aria-label", "Branch side");
    side.append(
      new Option("Automatic", "auto"),
      new Option("Left", "left"),
      new Option("Right", "right"),
    );
    side.value = String(
      options.entity
        ? (estimationViewBranchSides(projectView(base.document, profile, viewId))[
            options.entity.id
          ] ??
            options.entity.properties.side ??
            "auto")
        : "auto",
    );
    const initialSide = side.value;
    const noteKind = element("select");
    noteKind.setAttribute("aria-label", "Note kind");
    noteKind.append(
      ...["comment", "idea", "todo", "warning", "assumption"].map((kind) => new Option(kind, kind)),
    );
    noteKind.value = String(options.entity?.properties.kind ?? "comment");
    const estimates = element("fieldset", "estimation-triple-fields");
    estimates.append(element("legend", "", "Three-point estimate · story points"));
    const pointKeys = ["optimistic", "mostLikely", "pessimistic"] as const;
    const pointLabels = ["Optimistic (SP)", "Most likely (SP)", "Pessimistic (SP)"];
    const inputs = pointKeys.map((key, index) => {
      const input = element("input");
      input.type = "number";
      input.min = "0";
      input.step = "any";
      input.inputMode = "decimal";
      input.placeholder = "Unknown";
      input.setAttribute("aria-label", pointLabels[index]);
      const value = options.entity?.properties[key];
      if (typeof value === "number") input.value = String(value);
      estimates.append(field(pointLabels[index], input));
      return input;
    });
    // Compare with the values actually shown when the dialog opened. Missing
    // optional properties must stay missing when their displayed default is
    // untouched; otherwise an unchanged Save creates a needless durable edit.
    const initialLabel = name.value.trim();
    const initialProperties: Properties = {
      description: description.value,
      ...(options.kind === "note" ? { kind: noteKind.value } : {}),
      ...Object.fromEntries(
        pointKeys.flatMap((key, index) =>
          inputs[index].value === "" ? [] : [[key, Number(inputs[index].value)]],
        ),
      ),
    };
    const liveTotal = element("p", "estimation-form-explanation");
    estimates.append(liveTotal);
    const readPoints = () => readEstimateFields(inputs, liveTotal);
    inputs.forEach((input) =>
      input.addEventListener("input", () => {
        readPoints();
      }),
    );
    const noteField = field("Note kind", noteKind);
    ui.body.append(
      field("Node type", type),
      field("Title", name),
      estimates,
      noteField,
      field("Scope and notes", description),
      field("Main branch side in this view", side),
    );
    if (options.parentId)
      ui.body.prepend(
        element(
          "p",
          "estimation-form-explanation",
          `Under: ${byId.get(options.parentId)?.label ?? options.parentId}`,
        ),
      );
    const refreshKind = () => {
      estimates.hidden = type.value !== "estimate";
      noteField.hidden = type.value !== "note";
      if (type.value !== "estimate") inputs.forEach((input) => input.setCustomValidity(""));
      else readPoints();
    };
    type.addEventListener("change", refreshKind);
    refreshKind();
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      const kind = type.value as EstimationNodeKind;
      const points = kind === "estimate" ? readPoints() : { properties: {}, clear: [] };
      if (!points || !ui.form.reportValidity()) return;
      const label = name.value.trim();
      if (!label) {
        name.setCustomValidity("Enter a title.");
        name.reportValidity();
        return;
      }
      name.setCustomValidity("");
      const properties: Properties = {
        description: description.value,
        ...points.properties,
        ...(kind === "note" ? { kind: noteKind.value } : {}),
      };
      const id = creationId;
      const writeBase = options.entity ? base : snapshot;
      let operations: Operation[];
      try {
        if (options.entity) {
          const changedProperties = Object.fromEntries(
            Object.entries(properties).filter(([key, value]) => value !== initialProperties[key]),
          );
          const unsetProperties = points.clear.filter((key) =>
            Object.hasOwn(initialProperties, key),
          );
          const sideChanged = side.value !== initialSide;
          if (
            label === initialLabel &&
            !Object.keys(changedProperties).length &&
            !unsetProperties.length &&
            !sideChanged
          ) {
            // No user edit: closing also preserves a newer external model.
            ui.modal.close();
            return;
          }
          operations = estimationUpdateNodeOperations(base.document, profile, {
            nodeId: id,
            ...(sideChanged || options.entity.properties.side !== undefined
              ? { viewId, branchSide: side.value as EstimationBranchSide }
              : {}),
            ...(label !== initialLabel ? { label } : {}),
            ...(Object.keys(changedProperties).length ? { properties: changedProperties } : {}),
            ...(unsetProperties.length ? { unsetProperties } : {}),
          });
        } else
          operations = estimationAddNodeOperations(writeBase.document, profile, {
            id,
            kind,
            label,
            properties,
            viewId,
            ...(side.value !== "auto" ? { branchSide: side.value as EstimationBranchSide } : {}),
            ...(options.parentId
              ? { parentId: options.parentId, relationshipId: `est-link-${createUuid()}` }
              : {}),
            ...(options.nearId
              ? options.before
                ? { beforeId: options.nearId }
                : { afterId: options.nearId }
              : {}),
          });
      } catch (error) {
        ui.message.textContent = error instanceof Error ? error.message : String(error);
        return;
      }
      if (!options.entity && kind === "root") scopeId = undefined;
      if (options.parentId && collapsed.delete(options.parentId)) collapseGeneration++;
      ui.submit.disabled = true;
      ui.message.textContent = "Applying edit…";
      if (!options.entity)
        pendingDialogs.set(id, () => {
          if (disposed) return;
          if (dialog && dialog !== ui.modal) dialog.close();
          dialog = ui.modal;
          dialogBase = snapshot.checksum;
          document.body.append(ui.modal);
          ui.modal.showModal();
          name.focus();
        });
      const savingResult = commit(operations, writeBase, () =>
        selectedId === id ? id : undefined,
      );
      if (!options.entity && pendingCreation(id)) {
        selectedId = id;
        ui.modal.close();
        revealNode(id);
      }
      void savingResult
        .then((saved) => {
          if (saved) {
            pendingDialogs.delete(id);
            ui.modal.close();
            if (options.entity) revealNode(id);
          } else {
            const uncertain = pendingCreation(id)?.state === "uncertain";
            if (!pendingCreation(id)) pendingDialogs.delete(id);
            ui.message.textContent = uncertain
              ? "Creation was not confirmed. Check status on the diagram before submitting again; your full draft is retained."
              : "Not saved. Your draft is retained. Review the error before saving again.";
            ui.submit.disabled = uncertain;
            ui.cancel.disabled = false;
            reviewCreation.hidden = !pendingDialogs.size;
          }
        })
        .catch((error) => {
          context.report(error);
          formError(ui, error);
        });
    });
    name.addEventListener("input", () => name.setCustomValidity(""));
    queueMicrotask(() => {
      name.focus();
      name.select();
    });
  }

  async function reorder(delta: -1 | 1) {
    const node = currentNode();
    if (!node?.parentId) return;
    const siblings = tree.nodes.filter((item) => item.parentId === node.parentId);
    const index = siblings.findIndex((item) => item.id === node.id),
      target = index + delta;
    if (target < 0 || target >= siblings.length) return;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    const operations = estimationReorderOperations(snapshot.document, profile, {
      parentId: node.parentId,
      childIds: siblings.map((item) => item.id),
    });
    await commit(operations, snapshot, node.id);
    focusSelected();
  }
  function validMove(id: string, parentId: string): boolean {
    const node = byId.get(id),
      parent = byId.get(parentId);
    return (
      !!node &&
      node.kind !== "root" &&
      !!parent &&
      canParent(parent.kind) &&
      (parent.kind !== "estimate" || node.kind === "note") &&
      id !== parentId &&
      !parent.pathIds.includes(id)
    );
  }
  async function moveNode(id: string, parentId: string, base = snapshot) {
    if (!validMove(id, parentId)) {
      announce(
        "Choose a parent outside this branch. Estimates may contain notes only; notes cannot contain children.",
      );
      return false;
    }
    const node = byId.get(id)!;
    if (node.parentId === parentId) return true;
    const operations = estimationReparentOperations(base.document, profile, {
      nodeId: id,
      parentId,
      relationshipId: node.parentRelationshipId ?? `est-link-${createUuid()}`,
      viewId,
    });
    if (collapsed.delete(parentId)) collapseGeneration++;
    rememberCollapse();
    const saved = await commit(operations, base, id);
    if (saved) focusSelected(true);
    return saved;
  }
  function openMove(id: string) {
    if (inline) {
      void finishInline(false).then((saved) => {
        if (saved) openMove(id);
      });
      return;
    }
    const node = byId.get(id);
    if (!node || node.kind === "root") return;
    const base = snapshot,
      ui = createDialog(`Move “${node.label}”`);
    const search = element("input");
    search.type = "search";
    search.placeholder = "Find parent…";
    search.setAttribute("aria-label", "Find a new parent");
    const select = element("select");
    select.size = 8;
    select.required = true;
    select.setAttribute("aria-label", "New parent");
    const populate = () => {
      const query = search.value.toLocaleLowerCase();
      select.replaceChildren(
        ...tree.nodes
          .filter(
            (candidate) =>
              validMove(id, candidate.id) &&
              `${candidate.label} ${candidate.id}`.toLocaleLowerCase().includes(query),
          )
          .map(
            (candidate) =>
              new Option(
                `${"  ".repeat(Math.min(candidate.depth, 8))}${candidate.label} · ${nodeLabels[candidate.kind]}`,
                candidate.id,
              ),
          ),
      );
      select.value = node.parentId ?? "";
    };
    search.addEventListener("input", populate);
    populate();
    ui.body.append(
      element(
        "p",
        "estimation-form-explanation",
        "Move this node and its descendants under the selected parent. Existing estimates and cross-links stay attached.",
      ),
      field("Search", search),
      field("New parent", select),
    );
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!select.value) return;
      ui.submit.disabled = true;
      ui.cancel.disabled = true;
      ui.message.textContent = "Moving…";
      void moveNode(id, select.value, base)
        .then((saved) => {
          if (saved) ui.modal.close();
          else formError(ui, "Move was not saved. Reopen using the latest model.");
        })
        .catch((error) => {
          context.report(error);
          formError(ui, error);
        });
    });
    search.focus();
  }
  function openLink(initialKind = "depends-on") {
    if (inline) {
      void finishInline(false).then((saved) => {
        if (saved) openLink(initialKind);
      });
      return;
    }
    const node = currentNode();
    if (!node) return;
    const base = snapshot,
      ui = createDialog(`Link from “${node.label}”`);
    const relation = element("select");
    relation.setAttribute("aria-label", "Relationship type");
    relation.append(...["depends-on", "requires", "relates"].map((kind) => new Option(kind, kind)));
    relation.value = initialKind;
    const search = element("input");
    search.type = "search";
    search.setAttribute("aria-label", "Find link target");
    search.placeholder = "Find a node…";
    const target = element("select");
    target.size = 7;
    target.required = true;
    target.setAttribute("aria-label", "Link target");
    const all = buildEstimationTree(base.document, profile);
    const populate = () => {
      const query = search.value.toLocaleLowerCase();
      target.replaceChildren(
        ...all.nodes
          .filter(
            (item) =>
              item.id !== node.id && `${item.label} ${item.id}`.toLocaleLowerCase().includes(query),
          )
          .map((item) => new Option(`${item.label} · ${nodeLabels[item.kind]}`, item.id)),
      );
    };
    search.addEventListener("input", populate);
    populate();
    ui.body.append(
      field("Relationship", relation),
      field("Search", search),
      field("Target", target),
      element(
        "p",
        "estimation-form-explanation",
        "Direction: selected node → target. Cross-links never add points or change the parent-of tree.",
      ),
    );
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!target.value) return;
      const id = `est-link-${createUuid()}`;
      let operations: Operation[];
      try {
        operations = estimationLinkOperations(base.document, profile, {
          id,
          kind: relation.value as "depends-on" | "requires" | "relates",
          sourceId: node.id,
          targetId: target.value,
          viewId,
        });
      } catch (error) {
        formError(ui, error);
        return;
      }
      ui.submit.disabled = true;
      ui.message.textContent = "Applying link…";
      showLinks = true;
      void commit(operations, base, node.id)
        .then((saved) => {
          if (saved) ui.modal.close();
          else formError(ui, "Not saved. Check for an existing link or changed model.");
        })
        .catch((error) => {
          context.report(error);
          formError(ui, error);
        });
    });
    relation.focus();
  }
  async function removeSelectionFromView() {
    if (selectedEdgeId) await removeFromView([], [selectedEdgeId]);
    else if (selectedId) await removeFromView([selectedId]);
  }
  function deleteSelectionEverywhere() {
    if (selectedEdgeId) deleteLinkEverywhere(selectedEdgeId);
    else if (selectedId) deleteBranch(selectedId);
  }
  async function removeLink(id: string) {
    await removeFromView([], [id]);
  }
  async function removeFromView(entityIds: string[], relationshipIds: string[] = []) {
    if (!(await finishInline(false)) || disposed) return;
    if (projection.all) {
      announce(
        "All model contains every model object. Open a saved view to remove placements; Shift+Delete deletes everywhere with confirmation.",
      );
      return;
    }
    const base = snapshot,
      view = base.document.views[viewId];
    if (!view) return;
    const roots = new Set(entityIds),
      removed = new Set(entityIds),
      relationships = new Set(relationshipIds);
    for (const node of tree.nodes)
      if (node.pathIds.some((id) => roots.has(id))) removed.add(node.id);
    const nodeIds = new Set(
      Object.values(view.nodes)
        .filter((node) => removed.has(node.entityId))
        .map((node) => node.id),
    );
    // Removing node occurrences already removes their incident edge occurrences. Do not
    // submit those a second time, and never change canonical parent-of relationships.
    const edgeIds = Object.values(view.edges)
      .filter(
        (edge) =>
          relationships.has(edge.relationshipId) &&
          !nodeIds.has(edge.sourceOccurrenceId) &&
          !nodeIds.has(edge.targetOccurrenceId),
      )
      .map((edge) => edge.id);
    const operations: Operation[] = [...nodeIds, ...edgeIds].map((occurrenceId) => ({
      kind: "removeOccurrence",
      viewId,
      occurrenceId,
    }));
    if (!operations.length) {
      announce("The selection has no placements in this view.");
      return;
    }
    const message = entityIds.length
      ? "Branch removed from this view. Its nodes and relationships remain in All model and other views."
      : "Cross-link removed from this view. The relationship remains in All model and other views.";
    await commitRemoval(operations, base, removed, viewRemovalMessage(message, view));
  }
  async function commitRemoval(
    operations: Operation[],
    base: ModelSnapshot,
    removed: ReadonlySet<string>,
    message: string,
  ) {
    const priorSelection = selectedId;
    let nextSelection = priorSelection;
    while (nextSelection && (removed.has(nextSelection) || !placements.has(nextSelection)))
      nextSelection = byId.get(nextSelection)?.parentId ?? undefined;
    nextSelection ??= layout.order.find((candidate) => !removed.has(candidate));
    if (nextSelection) selectNode(nextSelection, false);
    else {
      selectedId = undefined;
      selectedEdgeId = undefined;
      selectionGeneration++;
    }
    selectedEdgeId = undefined;
    const focusedGeneration = selectionGeneration;
    focusSelected();
    try {
      const saved = await commit(operations, base, () =>
        selectionGeneration === focusedGeneration ? nextSelection : undefined,
      );
      if (saved) {
        announce(message);
        return;
      }
    } catch (error) {
      context.report(error);
    }
    if (disposed) return;
    if (
      selectionGeneration === focusedGeneration &&
      selectedId === nextSelection &&
      priorSelection &&
      placements.has(priorSelection)
    )
      selectNode(priorSelection);
    announce("The removal was not accepted. The current working diagram is retained.");
  }
  function deleteLinkEverywhere(id: string) {
    if (inline) {
      void finishInline(false).then((saved) => {
        if (saved) deleteLinkEverywhere(id);
      });
      return;
    }
    const base = snapshot,
      edge = base.document.relationships[id];
    if (!edge) return;
    const ui = createDialog("Delete cross-link everywhere?");
    ui.submit.textContent = "Delete everywhere";
    ui.submit.className = "button estimation-danger";
    ui.body.append(
      element(
        "p",
        "",
        `Delete the relationship from “${base.document.entities[edge.sourceId]?.label ?? edge.sourceId}” to “${base.document.entities[edge.targetId]?.label ?? edge.targetId}” from the model and every view?`,
      ),
      element(
        "p",
        "estimation-form-explanation",
        "The connected nodes remain. Delete without Shift removes only the cross-link placement in this view.",
      ),
    );
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      ui.modal.close();
      void commitRemoval(
        [{ kind: "deleteRelationship", relationshipId: id }],
        base,
        new Set(),
        "Cross-link deleted from the model and every view.",
      );
    });
    ui.cancel.focus();
  }
  async function includeDescendants() {
    if (!selectedId) return;
    const branch = buildEstimationTree(snapshot.document, profile, { rootId: selectedId });
    const ids = new Set(branch.nodes.map((node) => node.id));
    const edges = [...branch.hierarchy, ...branch.crossLinks]
      .filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId))
      .map((edge) => edge.id);
    const saved = await commit([include([...ids], edges)], snapshot, selectedId);
    if (saved) {
      announce("Every descendant is now included in this view. Collapsed branches remain folded.");
      fit();
    }
  }
  function deleteBranch(id: string) {
    if (inline) {
      void finishInline(false).then((saved) => {
        if (saved) deleteBranch(id);
      });
      return;
    }
    const node = byId.get(id);
    if (!node) return;
    const base = snapshot;
    const ids = tree.nodes.filter((item) => item.pathIds.includes(id)).map((item) => item.id);
    const ui = createDialog(`Delete “${node.label}” everywhere?`);
    ui.submit.textContent = "Delete everywhere";
    ui.submit.className = "button estimation-danger";
    const labels = {
      counted: `Delete ${ids.length} node${ids.length === 1 ? "" : "s"} in this branch and their connected relationships from the model and every view?`,
      uncounted:
        "Delete the nodes in this branch and their connected relationships from the model and every view?",
    };
    const prompt = element("p", "", hideCounts() ? labels.uncounted : labels.counted);
    countedDialogLabels.set(prompt, labels);
    ui.modal.addEventListener("close", () => countedDialogLabels.delete(prompt), { once: true });
    ui.body.append(
      prompt,
      element(
        "p",
        "estimation-form-explanation",
        "This changes the shared model. You can undo the deletion in this editor. Delete without Shift removes the branch from this view only.",
      ),
    );
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      const removed = new Set(ids);
      // close() restores the dialog's previous focus synchronously. Move to the survivor
      // afterward so the deleted branch's focus listener cannot restore its selection.
      ui.modal.close();
      void commitRemoval(
        [...ids]
          .reverse()
          .map((entityId) => ({ kind: "deleteEntity" as const, entityId, cascade: true })),
        base,
        removed,
        "Branch deleted from the model and every view.",
      );
    });
    ui.cancel.focus();
  }
  function openNodeActions() {
    const node = currentNode();
    if (!node) return;
    const ui = createDialog(node.label);
    ui.submit.hidden = true;
    ui.cancel.textContent = "Close";
    const action = (label: string, run: () => void) =>
      button(label, () => {
        ui.modal.close();
        run();
      });
    ui.body.classList.add("estimation-action-list");
    ui.body.append(
      action("Edit in place · F2", editSelected),
      action("Full details… · Shift+F2", () => void openDetails(node.id)),
      action("Add sibling…", () => add("sibling")),
    );
    if (canParent(node.kind)) ui.body.append(action("Add child…", () => add("child")));
    if (node.kind !== "root") ui.body.append(action("Move to parent…", () => openMove(node.id)));
    ui.body.append(
      action("Link to another node…", openLink),
      action("Open in All model", () => void openGraph(node.id)),
      action("Remove branch from this view · Delete", () => void removeFromView([node.id])),
      action("Delete branch everywhere… · Shift+Delete", () => deleteBranch(node.id)),
    );
    ui.body.querySelector<HTMLButtonElement>("button")?.focus();
  }
  async function download(format: "json" | "yaml") {
    try {
      if (!(await finishInline(false)) || disposed) return;
      const exported = withExportSync(
        buildEstimationExport(snapshot, profile, scopeId ? { rootId: scopeId } : {}),
        pendingEdits,
      );
      const blob = new Blob([serializeEstimationExport(exported, format)], {
        type: format === "json" ? "application/json" : "application/yaml",
      });
      const url = URL.createObjectURL(blob);
      const anchor = element("a");
      anchor.href = url;
      anchor.download = `${modelId}-${scopeId ?? "estimations"}.${format}`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      announce(
        `${format.toUpperCase()} exported from the current diagram.${exported.sync ? " Pending sync metadata is included." : ""} Includes nodes, relationships, and spreadsheet rows.`,
      );
    } catch (error) {
      context.report(error);
      announce("Export failed. See the error message.");
    }
  }
  function showHelp() {
    const ui = createDialog("Estimation editor shortcuts");
    ui.submit.hidden = true;
    ui.cancel.textContent = "Close";
    const table = element("table", "estimation-help-table");
    for (const [key, action] of [
      ["Click / double-click", "Select / edit title and story points in place"],
      ["Shift+click / Shift+F2", "Open the full dialog for type, notes, and branch preferences"],
      [
        "Insert",
        "Show a child draft immediately; Enter creates it with the final title and points",
      ],
      [
        "Enter / Shift+Enter",
        "Show a next / previous sibling draft; Escape discards an unsent draft",
      ],
      ["F2", "Edit selected node in place; Enter saves and Escape cancels the draft"],
      ["Up / Down", "Previous / next visible node"],
      [
        "Left / Right",
        "Diagram: inward/outward along its branch. Outline: collapse/parent and expand/child.",
      ],
      ["Home / End", "First / last visible node"],
      ["Type a title prefix", "Find the next matching visible node"],
      [
        "Space / Focus selection",
        "Center the selected node at a readable 100%; Fit overview shows the whole tree",
      ],
      ["Alt+Up / Alt+Down", "Reorder siblings"],
      ["Ctrl or ⌘ + /", "Collapse / expand selected branch"],
      ["Ctrl or ⌘ + Z / Shift+Z", "Undo / redo through the shared editor history"],
      ["Delete / Backspace", "Remove the selected branch or cross-link from this saved view only"],
      [
        "Shift+Delete / Shift+Backspace",
        "Review and confirm deletion from the model and every view",
      ],
      ["Tab / Shift+Tab", "Leave the tree; move among controls normally"],
      ["Escape", "Cancel a dialog or move focus out of the tree"],
      [
        "Drag node onto node",
        "Move the branch under a new parent; Move… provides a click and keyboard alternative",
      ],
      ["Drag blank space / middle mouse", "Pan the map"],
      ["Ctrl or ⌘ + mouse wheel", "Zoom around the pointer"],
    ]) {
      const row = element("tr");
      row.append(element("th", "", key), element("td", "", action));
      table.append(row);
    }
    ui.body.append(
      element(
        "p",
        "",
        "Content edits update the same ordinary model entities and relationships seen in All model. Delete removes only this view’s placements; Shift+Delete deletes shared objects after confirmation. Collapsing, scope selection, and filters change presentation only. Estimates use story points; unknown values never become zero.",
      ),
      table,
    );
    ui.cancel.focus();
  }

  nodes.addEventListener("keydown", (event) => {
    if (
      event.isComposing ||
      event.defaultPrevented ||
      (event.target instanceof Element &&
        event.target.closest('input, select, textarea, [contenteditable="true"]'))
    )
      return;
    if (event.repeat && ["Enter", "Insert", "F2", "Delete", "Backspace"].includes(event.key)) {
      event.preventDefault();
      return;
    }
    const node = currentNode();
    if (!node) return;
    const mod = event.ctrlKey || event.metaKey;
    const index = layout.order.indexOf(node.id);
    let target: string | undefined, run: (() => void) | undefined;
    if (mod && event.key === "/") run = () => toggle(node.id);
    else if (event.altKey && event.key === "ArrowUp")
      run = () => {
        void reorder(-1);
      };
    else if (event.altKey && event.key === "ArrowDown")
      run = () => {
        void reorder(1);
      };
    else if (mod || event.altKey) return;
    else if (event.key === "Insert")
      run = () => {
        void quickAdd("child");
      };
    else if (event.key === "Enter")
      run = () => {
        void quickAdd(event.shiftKey ? "before" : "sibling");
      };
    else if (event.key === "F2")
      run = event.shiftKey
        ? () => {
            void openDetails(node.id);
          }
        : editSelected;
    else if (event.key === " ") run = focusReadable;
    else if (event.key === "Delete" || event.key === "Backspace")
      run = event.shiftKey
        ? deleteSelectionEverywhere
        : () => {
            void removeSelectionFromView();
          };
    else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
      run = openNodeActions;
    else if (event.key === "Escape")
      run = () => {
        focusButton.focus();
        announce("Tree focus released. Tab moves to the next control.");
      };
    else if (event.key === "ArrowDown")
      target = layout.order[Math.min(layout.order.length - 1, index + 1)];
    else if (event.key === "ArrowUp") target = layout.order[Math.max(0, index - 1)];
    else if (event.key === "Home") target = layout.order[0];
    else if (event.key === "End") target = layout.order.at(-1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const position = placements.get(node.id)!;
      const outward = outline
        ? event.key === "ArrowRight"
        : position.side === "left"
          ? event.key === "ArrowLeft"
          : event.key === "ArrowRight";
      if (!outline && position.side === "center") {
        const desired = event.key === "ArrowLeft" ? "left" : "right";
        target = visibleChildren.get(node.id)?.find((id) => placements.get(id)?.side === desired);
        if (!target && collapsed.has(node.id)) run = () => toggle(node.id);
      } else if (outward) {
        if (collapsed.has(node.id)) run = () => toggle(node.id);
        else target = visibleChildren.get(node.id)?.find((id) => placements.has(id));
      } else if (
        !collapsed.has(node.id) &&
        visibleChildren.get(node.id)?.some((id) => placements.has(id))
      )
        run = () => toggle(node.id);
      else target = position.parentId ?? undefined;
    } else if (event.key.length === 1 && event.key !== " ") {
      const now = performance.now();
      typeAhead = now - typeAheadAt < 700 ? typeAhead + event.key : event.key;
      typeAheadAt = now;
      const sequence = [...layout.order.slice(index + 1), ...layout.order.slice(0, index + 1)];
      target = sequence.find((id) =>
        byId.get(id)!.label.toLocaleLowerCase().startsWith(typeAhead.toLocaleLowerCase()),
      );
    }
    if (target || run) {
      event.preventDefault();
      event.stopPropagation();
      if (target) selectNode(target, true, true);
      else run?.();
    }
  });
  let panning: { pointerId: number; x: number; y: number; pan: Point } | undefined;
  viewport.addEventListener("pointerdown", (event) => {
    if (
      outline ||
      (event.button !== 0 && event.button !== 1) ||
      (event.target instanceof Element &&
        event.target.closest(".estimation-node, .estimation-inline, button, input"))
    )
      return;
    event.preventDefault();
    panning = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, pan: { ...pan } };
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("is-panning");
  });
  viewport.addEventListener("pointermove", (event) => {
    if (panning?.pointerId === event.pointerId) {
      pan = {
        x: panning.pan.x + event.clientX - panning.x,
        y: panning.pan.y + event.clientY - panning.y,
      };
      transform();
    }
  });
  const endPan = () => {
    panning = undefined;
    viewport.classList.remove("is-panning");
  };
  const clearDragOrigin = () => {
    dragOriginId = undefined;
  };
  window.addEventListener("pointerup", clearDragOrigin);
  viewport.addEventListener("pointerup", endPan);
  viewport.addEventListener("pointercancel", endPan);
  viewport.addEventListener(
    "wheel",
    (event) => {
      if (event.target instanceof Element && event.target.closest(".estimation-inline")) return;
      if (outline) return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = viewport.getBoundingClientRect();
        zoom(Math.exp(-event.deltaY * 0.002), {
          x: event.clientX - rect.x,
          y: event.clientY - rect.y,
        });
      } else {
        pan.x -= event.deltaX;
        pan.y -= event.deltaY;
        transform();
      }
    },
    { passive: false },
  );
  const resize = new ResizeObserver(() => {
    if (loaded && !disposed && !layout.nodes.length) fit();
    queueInlinePosition();
  });
  resize.observe(viewport);

  return {
    estimation: true,
    beginCreation,
    observeCreations,
    beginDeletion: deletions.begin,
    observeDeletions: deletions.observe,
    setPendingEdits(state) {
      pendingEdits = state;
    },
    async load() {
      if (disposed) return;
      loaded = true;
      render();
      if (outline) fit();
      else focusReadable();
    },
    update(next, nextProfile) {
      if (disposed || next.document.id !== modelId || isOlderSnapshot(next, snapshot)) return;
      if (
        next.document === snapshot.document &&
        currentVersion() === renderedVersion &&
        next.checksum === snapshot.checksum &&
        next.projectionGeneration === snapshot.projectionGeneration &&
        next.projectionEpoch === snapshot.projectionEpoch &&
        nextProfile === profile
      ) {
        if (!pendingEdits) {
          observeCreations(next);
          deletions.observe(next);
        }
        return;
      }
      snapshot = next;
      profile = nextProfile;
      // Optimistic existence is local acceptance, not confirmation from storage.
      if (!pendingEdits) {
        observeCreations(next, false);
        deletions.observe(next);
      }
      render();
    },
    createNode(requestedType) {
      const kind = estimationKind(
        profile.nodeTypes.find((type) => type.id === requestedType),
        profile.id,
      );
      if (!kind) {
        announce("Use an estimation node type in this view. Open All model for other notations.");
        return;
      }
      let candidate = currentNode();
      while (
        candidate &&
        (!canParent(candidate.kind) || (candidate.kind === "estimate" && kind !== "note"))
      )
        candidate = candidate.parentId ? byId.get(candidate.parentId) : undefined;
      const parentId = kind === "root" ? undefined : candidate?.id;
      if (kind !== "root" && !parentId) {
        announce("Select a parent node before adding this type, or create a root first.");
        return;
      }
      openNodeForm({ kind, parentId });
    },
    createRelationship(typeId) {
      const kind = estimationRelationshipKind(
        profile.edgeTypes.find((type) => type.id === typeId),
        profile.id,
      );
      const selected = currentNode();
      if (!selected) {
        announce("Select an estimation node before adding a relationship.");
        return;
      }
      if (kind === "parent-of") {
        if (selected.kind === "root") add("child");
        else openMove(selected.id);
      } else if (kind) openLink(kind);
      else
        announce(
          "Use an estimation relationship in this view. Open All model for other notations.",
        );
    },
    editSelected,
    finishEditing: () => finishInline(false),
    async dispatch(action) {
      const raw = action as unknown as { kind: string; elementIds?: string[] };
      if (raw.kind === "enableDefaultTools") {
        callbacks.toolReset();
        return;
      }
      if (raw.kind === "deleteElement" && raw.elementIds) {
        const entities = raw.elementIds.flatMap((key) =>
          key.startsWith("node:") && projection.nodes[key.slice(5)]
            ? [projection.nodes[key.slice(5)].entityId]
            : [],
        );
        const relationships = raw.elementIds.flatMap((key) =>
          key.startsWith("edge:") && projection.edges[key.slice(5)]
            ? [projection.edges[key.slice(5)].relationshipId]
            : [],
        );
        await removeFromView(entities, relationships);
        return;
      }
      announce("Use the estimation toolbar for tree edits. All model provides free graph editing.");
      callbacks.toolReset();
    },
    async select(ids, options) {
      // Navigation awaits select(). Settle the draft here instead of letting
      // selectNode defer its callback until after history replay has finished.
      if (inline && !(await finishInline(false))) {
        if (!disposed) notifySelection(true);
        return;
      }
      if (disposed) return;
      const nodeKey = ids.find((id) => id.startsWith("node:"));
      const id = nodeKey && projection.nodes[nodeKey.slice(5)]?.entityId;
      if (id && byId.has(id)) {
        let expanded = false;
        for (const ancestor of byId.get(id)!.pathIds)
          if (collapsed.delete(ancestor)) expanded = true;
        if (expanded) collapseGeneration++;
        if (expanded || !placements.has(id)) render();
        selectNode(id, true, options?.center ?? false);
      } else {
        const previous = selectedId && nodeElements.get(selectedId);
        if (previous) {
          attr(previous, "aria-selected", "false");
          previous.tabIndex = -1;
        }
        selectedId = undefined;
        selectionExplicitlyCleared = true;
        selectionGeneration++;
        selectedEdgeId = ids.find((id) => id.startsWith("edge:"));
        selectedEdgeId = selectedEdgeId
          ? projection.edges[selectedEdgeId.slice(5)]?.relationshipId
          : undefined;
        renderControls();
        scheduleDecorations();
        notifySelection();
        updateCrossSelection();
      }
    },
    setHighlights(ids) {
      const next = new Set(ids);
      if (sameSet(highlighted, next)) return;
      const changed = new Set([...highlighted, ...next]);
      highlighted = next;
      for (const key of changed) {
        const entityId = key.startsWith("node:")
          ? projection.nodes[key.slice(5)]?.entityId
          : undefined;
        if (entityId)
          nodeElements.get(entityId)?.classList.toggle("is-highlighted", highlighted.has(key));
      }
    },
    async setVisibility(ids) {
      const next = ids ? new Set(ids) : undefined;
      if (sameSet(visibility, next)) return;
      visibility = next;
      visibilityGeneration++;
      render();
    },
    zoom,
    fit,
    center() {
      const rect = viewport.getBoundingClientRect();
      return { x: (rect.width / 2 - pan.x) / scale, y: (rect.height / 2 - pan.y) / scale };
    },
    position(event) {
      const rect = viewport.getBoundingClientRect();
      return {
        x: (event.clientX - rect.x - pan.x) / scale,
        y: (event.clientY - rect.y - pan.y) / scale,
      };
    },
    previewLink() {
      return [];
    },
    gestureState() {
      return panning ? "pan" : "idle";
    },
    cancelGesture() {
      if (panning) {
        endPan();
        return true;
      }
      return false;
    },
    startAutoConnect() {
      openLink();
      return false;
    },
    refreshGrid() {},
    async refreshDetails() {
      render();
    },
    deleteSelectedBend() {
      return false;
    },
    async previewLayout() {},
    async bufferLayout() {},
    async clearLayoutPreview() {},
    async flushGeometry() {
      return true;
    },
    geometryVersion(version) {
      return version.checksum === snapshot.checksum ? snapshotVersion(snapshot) : version;
    },
    async dispose() {
      disposed = true;
      context.idle.dispose();
      resize.disconnect();
      window.removeEventListener("pointerup", clearDragOrigin);
      closeInline(false);
      dialog?.close();
      deletions.dispose();
      host.replaceChildren();
      nodeElements.clear();
      nodeContent.clear();
      presentationCache.clear();
      crossLinkPaths.clear();
      branchPaths.clear();
      pendingCreations.clear();
      pendingById.clear();
      pendingDialogs.clear();
      countedDialogLabels.clear();
    },
  };
}
