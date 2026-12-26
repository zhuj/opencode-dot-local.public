import "./planning.css";
import type {
  DependencyType,
  GateDecision,
  GatePolicy,
  PlanningClause,
  PlanningModel,
  PlanningRow,
} from "../../subsystems/progress/planning/contracts.ts";
import { serializePlanningExport } from "../../subsystems/progress/planning/export.ts";
import {
  buildPlanningExport,
  buildPlanningModel,
  inclusiveDateDuration,
  isPlanningDate,
  planningDay,
  shiftPlanningDate,
} from "../../subsystems/progress/planning/model.ts";
import {
  type PlanningNodeKind,
  planningKind,
  planningNativeKindForSourceType,
  planningNodeKind,
  planningRelationshipKind,
} from "../../subsystems/progress/planning/vocabulary.ts";
import type {
  Entity,
  ModelSnapshot,
  Operation,
  Profile,
  Properties,
  ViewProjection,
} from "../contracts.js";
import {
  PLANNING_HEADER_HEIGHT,
  PLANNING_ROW_HEIGHT,
  type PlanningTimeline,
  planningBar,
  planningDateAt,
  planningRowWindow,
  planningTimeline,
} from "../planning-gantt-layout.js";
import {
  type PlanningRelationsWrite,
  planningAddNodeOperations,
  planningAttachTaskOperations,
  planningDependencyWrite,
  planningGateDecisionWrite,
  planningIncludeScopeOperations,
  planningLinkOperations,
  planningRemoveFromScopeOperations,
  planningReparentOperations,
  planningSetScheduleOperations,
  planningUpdateNodeOperations,
} from "../planning-operations.js";
import { projectView, relationshipCaption } from "../projections.js";
import { isOlderSnapshot, snapshotVersion } from "../snapshot-order.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
import { createDeletionOverlay } from "./deletion-overlay.js";
import {
  configureDialogDate,
  dialogDateError,
  dialogDateHint,
  parseDialogDate,
  withDialogDatePicker,
} from "./dialog-date.js";
import { createUuid } from "./id.js";
import type { IdleWorkScope } from "./idle-work.js";
import { isValidPlanningNodeSlug, planningNodeSlugFromTitle } from "./planning-node-preview.js";
import {
  type PlanningSortDirection,
  type PlanningSortMode,
  planningRemoveViewObjectsOperations,
  planningRowsInView,
  sortPlanningRows,
} from "./planning-view-operations.js";
import { applySyncMark, type PendingCanvasEdits, syncMessage } from "./special-canvas-sync.js";
import { isDynamicView } from "./view-presentation.js";
import { viewRemovalMessage } from "./view-removal-message.js";
import { withExportSync } from "./working-export.js";

export interface PlanningCanvasNodeCreateInput {
  kind: PlanningNodeKind;
  requestId: string;
  slug: string;
  title: string;
  owner?: string;
  description?: string;
  horizonStart?: string;
  horizonFinish?: string;
  statusDate?: string;
  date?: string;
  evidence?: string;
  policy?: GatePolicy;
  quorum?: number;
  parentId?: string;
}

export interface PlanningCanvasContext {
  snapshot: ModelSnapshot;
  /** Resolves after local acceptance; the shared queue owns backend synchronization. */
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  /** Native filesystem storages create planning records as progress sources. */
  nativePlanningCreation?: boolean;
  createPlanningNode?(input: PlanningCanvasNodeCreateInput): Promise<void>;
  /**
   * Native relations write (dependencies/readinessInputs) on a dot-local
   * source. Absent in source-free models, where precedes/requires editing is
   * unavailable rather than falling back to diagram edges.
   */
  updatePlanningRelations?(write: PlanningRelationsWrite): Promise<void>;
  editNative?(entityId: string): void;
  /** Called after explicit confirmation; source-owned tasks retain their source lifecycle guards. */
  deleteEverywhere?(
    entityIds: string[],
    relationshipIds: string[],
    base: ModelSnapshot,
  ): Promise<ModelSnapshot | undefined>;
  editTask(entityId: string): void;
  createTask(parentId?: string): void;
  openGraph(entityId?: string): void;
  report(error: unknown): void;
  idle: IdleWorkScope;
}
export interface PlanningCanvas extends DiagramCanvas {
  readonly planning: true;
  update(snapshot: ModelSnapshot, profile: Profile): void;
  createNode(typeId?: string): void;
  createRelationship(typeId: string): void;
  editSelected(): void;
  finishEditing(): Promise<boolean>;
}
export function isPlanningCanvas(canvas: DiagramCanvas | undefined): canvas is PlanningCanvas {
  return !!canvas && "planning" in canvas && canvas.planning === true;
}

const labels = {
  scope: "Scope",
  phase: "Phase",
  task: "Task",
  milestone: "Milestone",
  syncpoint: "Sync point",
};
const monthFormatter = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const tickFormatter = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const text = (node: Node, value: string) => {
  if (node.textContent !== value) node.textContent = value;
};
const attr = (node: Element, key: string, value: string) => {
  if (node.getAttribute(key) !== value) node.setAttribute(key, value);
};
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  label?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
};
const button = (label: string, run: () => void, title = label, className = "button secondary") => {
  const node = el("button", className, label);
  node.type = "button";
  node.title = title;
  node.addEventListener("click", run);
  return node;
};
const field = <T extends HTMLElement>(label: string, input: T) => {
  const node = el("label", "planning-field");
  node.append(el("span", "", label), input);
  return node;
};
const input = (label: string, type = "text", value = "") => {
  const node = el("input");
  node.type = type;
  node.setAttribute("aria-label", label);
  node.value = value;
  return node;
};
function planningDateInput(label: string, value: string): HTMLInputElement {
  const control = input(label);
  configureDialogDate(control, "date", value);
  control.addEventListener("input", () => {
    readPlanningDate(control);
  });
  return control;
}
function planningDateField(label: string, control: HTMLInputElement): HTMLElement {
  const wrapper = el("div", "planning-field");
  const caption = el("label", "", label);
  control.id = `planning-date-${createUuid()}`;
  caption.htmlFor = control.id;
  const hint = el("small", "", dialogDateHint("date"));
  hint.id = `${control.id}-hint`;
  control.setAttribute("aria-describedby", hint.id);
  wrapper.append(caption, withDialogDatePicker(control), hint);
  return wrapper;
}
function readPlanningDate(control: HTMLInputElement): string | null | undefined {
  const result = parseDialogDate(control.value, "date");
  if (result.kind === "blank") {
    control.setCustomValidity("");
    return null;
  }
  if (result.kind === "value" && isPlanningDate(result.value)) {
    control.setCustomValidity("");
    return result.value;
  }
  control.setCustomValidity(dialogDateError("date"));
}
function readPlanningDates(
  controls: ReadonlyMap<string, HTMLInputElement>,
): Record<string, string> | undefined {
  const values: Record<string, string> = {};
  for (const [key, control] of controls) {
    const date = readPlanningDate(control);
    if (date === undefined) return;
    values[key] = date ?? "";
  }
  return values;
}
const select = (label: string, choices: [string, string][], value?: string) => {
  const node = el("select");
  node.setAttribute("aria-label", label);
  node.append(...choices.map(([id, label]) => new Option(label, id)));
  if (value !== undefined) node.value = value;
  return node;
};
const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
};
const sameSet = (left: ReadonlySet<string> | undefined, right: ReadonlySet<string> | undefined) =>
  left === right ||
  (!!left && !!right && left.size === right.size && [...left].every((id) => right.has(id)));
const scheduleState = (scheduled: number, total: number) =>
  !total
    ? "No scheduled work"
    : !scheduled
      ? "Unscheduled"
      : scheduled < total
        ? "Partly scheduled"
        : "Scheduled";
const description = (row: PlanningRow, hideCounts = false) =>
  row.kind === "task"
    ? [row.task?.owner ?? "Unassigned", row.task?.status ?? "Status unavailable"].join(" · ")
    : row.gate
      ? `${hideCounts ? row.gate.state.replaceAll("-", " ") : `${row.gate.accepted}/${row.gate.required} accepted`} · ${row.gate.policy === "quorum" ? `at least ${row.gate.threshold}` : row.gate.policy}`
      : row.summary
        ? hideCounts
          ? `${scheduleState(row.coverage.scheduled, row.coverage.total)} · derived`
          : `${row.coverage.scheduled}/${row.coverage.total} scheduled · derived`
        : `${labels[row.kind]} · ${row.properties.state === "reached" ? "reached" : "pending"}`;

interface RowElement {
  element: HTMLElement;
  cells: HTMLElement[];
  title: HTMLElement;
  meta: HTMLElement;
  fold: HTMLButtonElement;
  bar: HTMLElement;
  deadline: HTMLElement;
  token: string;
}
interface InlineEdit {
  id: string;
  base: ModelSnapshot;
  row: PlanningRow;
  element: HTMLFormElement;
  message: HTMLElement;
  title?: HTMLInputElement;
  start?: HTMLInputElement;
  finish?: HTMLInputElement;
  date?: HTMLInputElement;
  submit: HTMLButtonElement;
  cancel: HTMLButtonElement;
  pending?: Promise<boolean>;
}

/** Calendar presentation over existing graph objects and native task sources. */
export function createPlanningCanvas(
  baseDiv: string,
  modelId: string,
  viewId: string,
  initialProfile: Profile,
  callbacks: CanvasCallbacks,
  context: PlanningCanvasContext,
): PlanningCanvas {
  const host = document.getElementById(baseDiv)!;
  host.classList.add("planning-editor");
  let snapshot = context.snapshot,
    profile = initialProfile;
  let model: PlanningModel, projection: ViewProjection;
  let modelLinksById = new Map<string, PlanningModel["links"][number]>();
  let rows: PlanningRow[] = [],
    byId = new Map<string, PlanningRow>(),
    rowIndex = new Map<string, number>();
  let entities: Entity[] = [],
    scopes: { id: string; label: string }[] = [];
  let occurrenceByEntity = new Map<string, string>(),
    occurrenceByRelationship = new Map<string, string>();
  let timeline: PlanningTimeline = planningTimeline([], new Date().toISOString().slice(0, 10), 28);
  let scopeId: string | undefined,
    selectedId: string | undefined,
    selectedColumn = 0,
    selectionGeneration = 0;
  let selectionExplicitlyCleared = false;
  let disposed = false,
    loaded = false,
    pendingEdits: PendingCanvasEdits | undefined;
  let preparedDocument: ModelSnapshot["document"] | undefined,
    preparedProfile: Profile | undefined,
    documentGeneration = 0;
  let version = "",
    modelVersion = "",
    renderedVersion = "",
    notifiedSelection = "";
  let visible: ReadonlySet<string> | undefined,
    highlighted = new Set<string>(),
    collapsed = new Set<string>();
  const hideCounts = () => isDynamicView(snapshot.document, viewId) || visible !== undefined;
  let visibilityVersion = 0,
    collapseVersion = 0,
    presentationVersion = "",
    decorationVersion = "";
  let listMode = window.matchMedia("(max-width: 650px)").matches,
    showDependencies = true;
  let sortMode: PlanningSortMode = "deadline",
    sortDirection: PlanningSortDirection = "asc";
  let requestedDayWidth = 28,
    fitMode = true,
    useHorizon = true,
    columnsWidth = 468,
    frame: number | undefined;
  let inline: InlineEdit | undefined, modal: HTMLDialogElement | undefined;
  let refreshReadonlyDialog: (() => void) | undefined;
  const countedDialogLabels = new Map<
    HTMLElement,
    { counted: string; uncounted: string; title: boolean }
  >();
  const setCountedDialogLabel = (
    item: HTMLElement,
    counted: string,
    uncounted: string,
    title = false,
  ) => {
    countedDialogLabels.set(item, { counted, uncounted, title });
    const value = hideCounts() ? uncounted : counted;
    text(item, value);
    if (title) item.title = value;
  };
  let modalBase: string | undefined,
    scrollWindow = "",
    axisWindow = "";
  const rowElements = new Map<string, RowElement>();
  const storageKey = `planning-collapse:${modelId}:${viewId}`;
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(value))
      collapsed = new Set(
        value.filter((id): id is string => typeof id === "string").slice(0, 20000),
      );
  } catch {
    /* Optional display preference. */
  }

  const header = el("div", "planning-top");
  const heading = el("div", "planning-heading");
  const scopeSelect = select("Planning scope", []);
  heading.append(el("strong", "", "Planning"), scopeSelect);
  scopeSelect.addEventListener(
    "change",
    () =>
      void finishEditing().then((done) => {
        if (!done) {
          scopeSelect.value = scopeId ?? "";
          return;
        }
        scopeId = scopeSelect.value || undefined;
        selectedId = undefined;
        selectionExplicitlyCleared = false;
        fitMode = true;
        useHorizon = true;
        render();
        viewport.scrollTop = 0;
      }),
  );
  const modes = el("div", "planning-modes");
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "Planning presentation");
  const ganttButton = button("Gantt", () => setMode(false)),
    listButton = button("List", () => setMode(true));
  modes.append(ganttButton, listButton);
  const sortSelect = select(
    "Sort",
    [
      ["manual", "Manual"],
      ["name", "Name"],
      ["date", "Start date"],
      ["deadline", "Deadline"],
      ["status", "Status"],
    ],
    "manual",
  );
  sortSelect.className = "button secondary";
  sortSelect.title = "Sort rows (view only). Within each phase; unscheduled rows stay last";
  sortSelect.addEventListener("change", () => {
    sortMode = sortSelect.value as PlanningSortMode;
    render();
  });
  const sortDirectionButton = button(
    "↑",
    () => {
      sortDirection = sortDirection === "asc" ? "desc" : "asc";
      render();
    },
    "Sort ascending",
  );
  sortDirectionButton.setAttribute("aria-label", "Sort ascending");
  sortDirectionButton.classList.add("planning-sort-direction");
  const dependencyToggle = input("Show dependency arrows", "checkbox");
  dependencyToggle.checked = true;
  dependencyToggle.addEventListener("change", () => {
    showDependencies = dependencyToggle.checked;
    decorationVersion = "";
    scheduleDecorations();
  });
  const dependencyLabel = el("label", "planning-dependency-toggle");
  dependencyLabel.append(dependencyToggle, document.createTextNode("Dependencies"));
  const fitButton = button("Fit schedule", fit, "Show the full scoped schedule");
  const daysButton = button("Days", () => setZoom(28)),
    weeksButton = button("Weeks", () => setZoom(9));
  const graphButton = button(
    "All model ↗",
    () =>
      void finishEditing().then((done) => {
        if (done) context.openGraph(selectedId);
      }),
  );
  header.append(
    heading,
    modes,
    dependencyLabel,
    el("span", "planning-sort-label", "Sort"),
    sortSelect,
    sortDirectionButton,
    fitButton,
    daysButton,
    weeksButton,
    graphButton,
    button("?", showHelp, "Planning keyboard and mouse help", "icon-button"),
  );
  const summary = el("div", "planning-summary");
  summary.setAttribute("aria-live", "polite");
  const tools = el("div", "planning-tools");
  tools.setAttribute("role", "toolbar");
  tools.setAttribute("aria-label", "Planning editing");
  const addScope = button("+ Scope", () => void openNodeForm("scope"));
  const addPhase = button("+ Phase", () => void openNodeForm("phase"));
  const addMilestone = button("+ Milestone", () => void openNodeForm("milestone"));
  const addSync = button("+ Sync point", () => void openNodeForm("syncpoint"));
  const addTask = button("Add existing task", () => void openTaskPicker());
  const edit = button(
    "Edit schedule",
    () => void editSelected(),
    "Edit the selected dates or title (F2 / Enter)",
  );
  const taskDetails = button(
    "Task details ↗",
    () => void openDetails(),
    "Edit this same canonical task in Sources",
  );
  const move = button("Move…", () => void openMove(), "Move a row to another phase in this scope");
  const link = button("Dependency…", () => void openLink("precedes"));
  const gates = button("Prerequisites…", () => void openGate());
  const removeView = button(
    "Remove from view",
    () => void removeFromView(),
    "Remove the selected row only from this view (Delete)",
  );
  const removeEverywhere = button(
    "Delete everywhere…",
    () => void deleteSelectedEverywhere(),
    "Delete the selected object from the model and all views (Shift+Delete)",
  );
  const remove = button(
    "Remove from scope",
    () => void removeFromScope(),
    "Remove the grouping relationship while retaining this object",
  );
  const include = button(
    "Include scope",
    () => void includeScope(),
    "Include scoped objects added outside this saved view",
  );
  const json = button("JSON ↓", () => void download("json")),
    yaml = button("YAML ↓", () => void download("yaml"));
  tools.append(
    addScope,
    addPhase,
    addMilestone,
    addSync,
    addTask,
    edit,
    taskDetails,
    move,
    link,
    gates,
    removeView,
    removeEverywhere,
    remove,
    include,
    json,
    yaml,
  );

  const workspace = el("div", "planning-workspace");
  const viewport = el("div", "planning-viewport");
  viewport.setAttribute("role", "treegrid");
  viewport.setAttribute("aria-label", "Planning schedule");
  viewport.setAttribute("aria-colcount", "4");
  viewport.setAttribute("aria-describedby", `${baseDiv}-keys`);
  const tableHeader = el("div", "planning-grid-header");
  tableHeader.setAttribute("role", "row");
  tableHeader.setAttribute("aria-rowindex", "1");
  const fixedHeader = el("div", "planning-fixed-header");
  for (const [index, label] of ["Work item · owner / status", "Start", "Finish"].entries()) {
    const cell = el("div", index === 0 ? "planning-name-column" : "planning-date-column", label);
    cell.setAttribute("role", "columnheader");
    cell.setAttribute("aria-colindex", String(index + 1));
    fixedHeader.append(cell);
  }
  const axis = el("div", "planning-axis");
  axis.setAttribute("role", "columnheader");
  axis.setAttribute("aria-colindex", "4");
  axis.setAttribute("aria-label", "Calendar-day timeline");
  tableHeader.append(fixedHeader, axis);
  const body = el("div", "planning-grid-body");
  body.setAttribute("role", "rowgroup");
  const gridBackground = el("div", "planning-grid-background");
  gridBackground.setAttribute("aria-hidden", "true");
  const dependencyLayer = svg("svg", { class: "planning-dependencies", "aria-hidden": "true" });
  const todayMarker = el("div", "planning-today");
  todayMarker.setAttribute("aria-hidden", "true");
  todayMarker.append(el("span", "", "Today"));
  const statusMarker = el("div", "planning-status-date");
  statusMarker.setAttribute("aria-hidden", "true");
  statusMarker.append(el("span", "", "Status date"));
  body.append(gridBackground, dependencyLayer, todayMarker, statusMarker);
  viewport.append(tableHeader, body);
  const empty = el("div", "planning-empty");
  const emptyTitle = el("h2"),
    emptyText = el("p");
  const emptyAction = button(
    "Create scope",
    () => (scopeId ? void includeScope() : void openNodeForm("scope")),
    undefined,
    "button primary",
  );
  empty.append(emptyTitle, emptyText, emptyAction);
  workspace.append(viewport, empty);
  const details = el("details", "planning-selection-details");
  const detailsHeading = el("summary", "", "Selected item");
  const detailsBody = el("div", "planning-selection-body");
  details.append(detailsHeading, detailsBody);
  details.addEventListener("toggle", () => {
    decorationVersion = "";
    scheduleDecorations();
  });
  const footer = el("div", "planning-footer");
  const keys = el(
    "span",
    "",
    "Arrows navigate · F2 / Enter edits · Delete removes from view · Shift+Delete deletes everywhere · Tab leaves grid",
  );
  keys.id = `${baseDiv}-keys`;
  const status = el("span", "planning-status");
  status.setAttribute("role", "status");
  const legend = el(
    "span",
    "planning-legend",
    "▰ Planned · ◆ Milestone · ○ Sync point · ⚑ Source deadline",
  );
  footer.append(keys, legend, status);
  host.append(header, summary, tools, workspace, details, footer);
  const deletions = createDeletionOverlay(host, viewId, {
    changed: (counts) => callbacks.deletionChanged?.(counts),
    check: async () => {
      await callbacks.refreshRequested?.();
    },
  });

  const announce = (message: string) => text(status, message);
  const current = () => (selectedId ? byId.get(selectedId) : undefined);
  function membershipIds(row: PlanningRow): string[] {
    const result: string[] = [],
      visited = new Set<string>();
    let current: PlanningRow | undefined = row;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      if (current.parentRelationshipId) result.push(current.parentRelationshipId);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return result;
  }
  const currentVersion = () =>
    JSON.stringify([
      snapshot.checksum,
      snapshot.projectionGeneration,
      snapshot.projectionEpoch,
      pendingEdits?.generation,
    ]);
  const entityMark = (id: string) =>
    pendingEdits?.marks.entities.get(id) ??
    pendingEdits?.marks.occurrences.get(viewId)?.get(occurrenceByEntity.get(id)?.slice(5) ?? "");
  const relationshipMark = (id: string) =>
    pendingEdits?.marks.relationships.get(id) ??
    pendingEdits?.marks.occurrences
      .get(viewId)
      ?.get(occurrenceByRelationship.get(id)?.slice(5) ?? "");
  const notifySelection = (force = false) => {
    const key = selectedId ? occurrenceByEntity.get(selectedId) : undefined;
    const token = JSON.stringify([key, currentVersion()]);
    if (!force && token === notifiedSelection) return;
    notifiedSelection = token;
    callbacks.selection(key ? [key] : []);
  };
  function parentForAdd() {
    let row = current();
    while (row && !row.summary) row = row.parentId ? byId.get(row.parentId) : undefined;
    return row?.id ?? scopeId;
  }
  function remember() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify([...collapsed]));
    } catch {
      /* Optional preference. */
    }
  }
  function prepare() {
    // Mark-only publications must not rebuild the complete planning model or reset scroll.
    if (preparedDocument !== snapshot.document || preparedProfile !== profile) {
      version = String(++documentGeneration);
      preparedDocument = snapshot.document;
      preparedProfile = profile;
      projection = projectView(snapshot.document, profile, viewId);
      occurrenceByEntity = new Map(
        Object.values(projection.nodes).map((node) => [node.entityId, `node:${node.id}`]),
      );
      occurrenceByRelationship = new Map(
        Object.values(projection.edges).map((edge) => [edge.relationshipId, `edge:${edge.id}`]),
      );
      entities = Object.values(snapshot.document.entities).filter((entity) =>
        planningKind(entity, profile),
      );
      scopes = entities
        .filter((entity) => planningKind(entity, profile) === "scope")
        .map((entity) => ({ id: entity.id, label: entity.label }));
      scopeSelect.replaceChildren(...scopes.map((scope) => new Option(scope.label, scope.id)));
    }
    if (!scopeId || !scopes.some((scope) => scope.id === scopeId))
      scopeId = scopes.find((scope) => occurrenceByEntity.has(scope.id))?.id ?? scopes[0]?.id;
    scopeSelect.value = scopeId ?? "";
    const nextModel = JSON.stringify([version, scopeId]);
    if (modelVersion !== nextModel) {
      modelVersion = nextModel;
      model = buildPlanningModel(snapshot.document, profile, scopeId ? { scopeId } : {});
      byId = new Map(model.rows.map((row) => [row.id, row]));
      modelLinksById = new Map(model.links.map((edge) => [edge.id, edge]));
    }
    const nextPresentation = JSON.stringify([
      modelVersion,
      visibilityVersion,
      collapseVersion,
      sortMode,
      sortDirection,
    ]);
    if (presentationVersion !== nextPresentation) {
      presentationVersion = nextPresentation;
      const included = new Set(
        [...occurrenceByEntity].filter(([, key]) => !visible || visible.has(key)).map(([id]) => id),
      );
      // A removed phase occurrence must not continue hiding its retained task
      // occurrences merely because that phase was collapsed before removal.
      // Sorting is view-only: it reorders this derived list, never authored order.
      rows = sortPlanningRows(
        planningRowsInView(model.rows, included, collapsed),
        sortMode,
        sortDirection,
      );
      rowIndex = new Map(rows.map((row, index) => [row.id, index]));
      if (
        (!selectedId && !selectionExplicitlyCleared) ||
        (selectedId && !rowIndex.has(selectedId))
      ) {
        selectedId = rows[0]?.id;
        selectedColumn = 0;
      }
      scrollWindow = "";
      decorationVersion = "";
    }
    columnsWidth = listMode ? Math.max(320, viewport.clientWidth) : 468;
    const old = timeline,
      oldDay = old.startDay + viewport.scrollLeft / old.pixelsPerDay;
    const scope = scopeId ? snapshot.document.entities[scopeId] : undefined;
    timeline = planningTimeline(
      model.rows,
      new Date().toISOString().slice(0, 10),
      requestedDayWidth,
      {
        ...(fitMode ? { fitWidth: Math.max(180, viewport.clientWidth - columnsWidth - 20) } : {}),
        ...(useHorizon &&
        typeof scope?.properties.horizonStart === "string" &&
        typeof scope.properties.horizonFinish === "string"
          ? {
              horizonStart: scope.properties.horizonStart,
              horizonFinish: scope.properties.horizonFinish,
            }
          : {}),
      },
    );
    const rangeChanged =
      old.startDay !== timeline.startDay ||
      old.pixelsPerDay !== timeline.pixelsPerDay ||
      old.width !== timeline.width;
    if (rangeChanged) {
      scrollWindow = "";
      axisWindow = "";
      decorationVersion = "";
    }
    host.style.setProperty("--planning-columns", `${columnsWidth}px`);
    host.style.setProperty("--planning-label-width", `${columnsWidth - 208}px`);
    host.style.setProperty("--planning-day-width", `${timeline.pixelsPerDay}px`);
    const width = Math.max(viewport.clientWidth, columnsWidth + (listMode ? 0 : timeline.width));
    tableHeader.style.width = `${width}px`;
    body.style.width = `${width}px`;
    body.style.height = `${rows.length * PLANNING_ROW_HEIGHT}px`;
    axis.style.width = `${timeline.width}px`;
    gridBackground.style.width = `${timeline.width}px`;
    if (rangeChanged && !fitMode)
      viewport.scrollLeft = Math.max(0, (oldDay - timeline.startDay) * timeline.pixelsPerDay);
    else if (fitMode) viewport.scrollLeft = 0;
    const today = planningDay(new Date().toISOString().slice(0, 10))!;
    todayMarker.style.left = `${columnsWidth + (today - timeline.startDay + 0.5) * timeline.pixelsPerDay}px`;
    todayMarker.hidden = listMode || today < timeline.startDay || today > timeline.finishDay;
    const statusDate = planningDay(scope?.properties.statusDate);
    statusMarker.hidden =
      listMode ||
      statusDate === null ||
      statusDate < timeline.startDay ||
      statusDate > timeline.finishDay;
    if (statusDate !== null)
      statusMarker.style.left = `${columnsWidth + (statusDate - timeline.startDay + 0.5) * timeline.pixelsPerDay}px`;
  }
  function renderControls() {
    const row = current();
    for (const control of [
      addScope,
      addPhase,
      addMilestone,
      addSync,
      addTask,
      edit,
      move,
      link,
      gates,
      removeView,
      removeEverywhere,
      remove,
      include,
      json,
      yaml,
    ])
      control.disabled = false;
    for (const control of [addPhase, addMilestone, addSync, addTask]) control.disabled ||= !scopeId;
    edit.disabled ||= !row;
    move.disabled ||= !row?.parentRelationshipId;
    link.disabled ||= !scopeId;
    gates.disabled ||= row?.kind !== "syncpoint";
    remove.disabled ||= !row?.parentRelationshipId;
    removeView.disabled = !row || !occurrenceByEntity.has(row.id);
    removeEverywhere.disabled = !row;
    // Keep the toolbar geometry stable while arrowing between tasks and groups.
    taskDetails.disabled = !row?.task;
    include.disabled ||= !scopeId;
    json.disabled ||= !scopeId;
    yaml.disabled = json.disabled;
    edit.textContent = row?.summary ? "Edit details" : "Edit schedule";
    const outside = model?.rows.filter((row) => !occurrenceByEntity.has(row.id)).length ?? 0;
    include.hidden = outside === 0;
    include.textContent = outside && !hideCounts() ? `Include scope (${outside})` : "Include scope";
    scopeSelect.disabled = !scopes.length;
    if (sortSelect.value !== sortMode) sortSelect.value = sortMode;
    text(sortDirectionButton, sortDirection === "asc" ? "↑" : "↓");
    sortDirectionButton.setAttribute(
      "aria-label",
      sortDirection === "asc" ? "Sort ascending" : "Sort descending",
    );
    sortDirectionButton.title = sortDirection === "asc" ? "Sort ascending" : "Sort descending";
    ganttButton.setAttribute("aria-pressed", String(!listMode));
    listButton.setAttribute("aria-pressed", String(listMode));
    daysButton.setAttribute("aria-pressed", String(!fitMode && requestedDayWidth === 28));
    weeksButton.setAttribute("aria-pressed", String(!fitMode && requestedDayWidth === 9));
    fitButton.hidden = listMode;
    daysButton.hidden = listMode;
    weeksButton.hidden = listMode;
    dependencyLabel.hidden = listMode;
    viewport.setAttribute("aria-colcount", listMode ? "3" : "4");
  }
  function renderSummary() {
    const value = model.summary;
    summary.replaceChildren(
      el(
        "strong",
        "",
        hideCounts()
          ? scheduleState(value.scheduled, value.scheduled + value.unscheduled)
          : `${value.scheduled} scheduled · ${value.unscheduled} unscheduled`,
      ),
      el(
        "span",
        "",
        hideCounts()
          ? "Tasks, milestones and sync points"
          : `${value.tasks} tasks · ${value.milestones} milestones · ${value.syncpoints} sync points`,
      ),
      el(
        "span",
        "planning-calendar-note",
        `Calendar days · start and finish included · ${hideCounts() ? "full scope schedule" : "full scope totals"}`,
      ),
    );
    const warnings = model.diagnostics.filter((item) => item.severity !== "info");
    if (warnings.length) {
      const warning = button(
        `${warnings.length} ${model.valid ? "schedule warnings" : "issues"}`,
        showDiagnostics,
        warnings.map((item) => item.message).join("\n"),
        "planning-warning",
      );
      summary.append(warning);
    }
    summary.classList.toggle("has-errors", !model.valid);
  }
  function makeRow(id: string): RowElement {
    const element = el("div", "planning-row");
    element.dataset.planningId = id;
    element.setAttribute("role", "row");
    const fixed = el("div", "planning-row-fixed");
    const cells = [
      el("div", "planning-name-cell"),
      el("div", "planning-date-cell"),
      el("div", "planning-date-cell"),
      el("div", "planning-chart-cell"),
    ];
    for (const [index, cell] of cells.entries()) {
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-colindex", String(index + 1));
      cell.dataset.column = String(index);
      cell.tabIndex = -1;
    }
    const fold = button("▾", () => toggle(id), "Collapse branch", "planning-fold");
    fold.tabIndex = -1;
    fold.addEventListener("click", (event) => event.stopPropagation());
    const copy = el("div", "planning-row-copy"),
      title = el("strong", "planning-row-label"),
      meta = el("span", "planning-row-meta");
    copy.append(title, meta);
    cells[0].append(fold, copy);
    const bar = el("div", "planning-bar"),
      deadline = el("span", "planning-deadline");
    deadline.textContent = "⚑";
    cells[3].append(bar, deadline);
    fixed.append(...cells.slice(0, 3));
    element.append(fixed, cells[3]);
    element.addEventListener("click", (event) => {
      const column = Number(
        (event.target as HTMLElement).closest<HTMLElement>("[data-column]")?.dataset.column ?? 0,
      );
      if (event.shiftKey) {
        selectRow(id, column, false);
        void openDetails();
      } else selectRow(id, column);
    });
    element.addEventListener("dblclick", (event) => {
      event.preventDefault();
      if (!event.shiftKey)
        void openInline(
          id,
          Number(
            (event.target as HTMLElement).closest<HTMLElement>("[data-column]")?.dataset.column ??
              0,
          ),
        );
    });
    element.addEventListener("focusin", (event) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-column]");
      if (cell && (selectedId !== id || selectedColumn !== Number(cell.dataset.column)))
        selectRow(id, Number(cell.dataset.column), false);
    });
    bar.addEventListener("pointerdown", (event) => beginBarMove(event, id));
    return { element, cells, title, meta, fold, bar, deadline, token: "" };
  }
  function updateRow(dom: RowElement, row: PlanningRow, index: number) {
    attr(dom.element, "data-planning-memberships", JSON.stringify(membershipIds(row)));
    const mark = entityMark(row.id);
    const token = JSON.stringify([
      row.label,
      row.kind,
      row.depth,
      row.startDate,
      row.finishDate,
      row.properties.state,
      description(row, hideCounts()),
      row.task?.deadline,
      row.childIds.length,
      collapsed.has(row.id),
      timeline.startDay,
      timeline.pixelsPerDay,
      timeline.width,
      listMode,
      mark?.status,
      mark?.message,
    ]);
    if (dom.token !== token) {
      dom.token = token;
      dom.element.className = `planning-row planning-${row.kind}${row.summary ? " is-summary" : ""}`;
      text(dom.title, row.label);
      text(dom.meta, `${description(row, hideCounts())}${mark ? ` · ${syncMessage(mark)}` : ""}`);
      dom.meta.title = mark?.message ?? "";
      dom.cells[0].style.setProperty("--planning-depth", String(Math.min(20, row.depth)));
      dom.fold.hidden = !row.childIds.length;
      dom.fold.textContent = collapsed.has(row.id) ? "▸" : "▾";
      dom.fold.title = `${collapsed.has(row.id) ? "Expand" : "Collapse"} ${row.label}`;
      if (row.childIds.length) attr(dom.element, "aria-expanded", String(!collapsed.has(row.id)));
      else dom.element.removeAttribute("aria-expanded");
      text(dom.cells[1], row.startDate ?? "Unscheduled");
      text(dom.cells[2], row.finishDate ?? "Unscheduled");
      for (const cell of dom.cells.slice(1, 3)) {
        cell.classList.toggle("is-derived", row.summary);
        cell.title = row.summary
          ? "Derived from all scoped descendants"
          : "Edit calendar dates (F2 or double-click)";
      }
      const geometry = planningBar(row, timeline);
      dom.bar.hidden = !geometry;
      if (geometry) {
        dom.bar.style.left = `${geometry.x}px`;
        dom.bar.style.width = `${geometry.event ? 14 : Math.max(2, geometry.width)}px`;
        dom.bar.className = `planning-bar${geometry.event ? " is-event" : ""}${row.summary ? " is-summary" : ""}${row.kind === "syncpoint" ? " is-gate" : ""}`;
        text(dom.bar, geometry.event || row.summary ? "" : row.label);
        dom.bar.title = `${row.label}: ${row.startDate}${row.finishDate !== row.startDate ? ` → ${row.finishDate}` : ""}${row.summary ? " · derived" : " · double-click to edit or drag to propose dates"}`;
        dom.cells[3].setAttribute(
          "aria-label",
          `${dom.bar.title}${row.task?.deadline ? `. Source deadline ${row.task.deadline}` : ""}`,
        );
      } else dom.cells[3].setAttribute("aria-label", `${row.label}: unscheduled. F2 to set dates.`);
      const deadline = planningDay(row.task?.deadline?.slice(0, 10));
      dom.deadline.hidden = deadline === null;
      if (deadline !== null) {
        dom.deadline.style.left = `${(deadline - timeline.startDay + 0.5) * timeline.pixelsPerDay}px`;
        dom.deadline.title = `Task deadline: ${row.task?.deadline} · edit in Sources`;
      }
    }
    applySyncMark(dom.element, mark);
    applySyncMark(dom.bar, mark);
    if (mark)
      attr(dom.element, "aria-busy", String(mark.status === "queued" || mark.status === "sending"));
    else dom.element.removeAttribute("aria-busy");
    dom.element.style.top = `${index * PLANNING_ROW_HEIGHT}px`;
    attr(dom.element, "aria-rowindex", String(index + 2));
    attr(dom.element, "aria-level", String(row.depth + 1));
    const selected = row.id === selectedId;
    dom.element.classList.toggle("is-selected", selected);
    attr(dom.element, "aria-selected", String(selected));
    dom.element.classList.toggle(
      "is-highlighted",
      highlighted.has(occurrenceByEntity.get(row.id) ?? ""),
    );
    dom.cells.forEach((cell, column) => {
      cell.tabIndex = selected && column === selectedColumn ? 0 : -1;
    });
  }
  function renderWindow(force = false) {
    if (disposed || !model) return;
    const window = planningRowWindow(rows.length, viewport.scrollTop, viewport.clientHeight);
    const key = JSON.stringify([
      window.start,
      window.finish,
      presentationVersion,
      timeline.startDay,
      timeline.pixelsPerDay,
      listMode,
    ]);
    if (!force && key === scrollWindow) {
      renderAxis();
      return;
    }
    scrollWindow = key;
    const activeId =
      document.activeElement?.closest<HTMLElement>("[data-planning-id]")?.dataset.planningId;
    const keep = new Set(rows.slice(window.start, window.finish).map((row) => row.id));
    if (selectedId && rowIndex.has(selectedId)) keep.add(selectedId);
    if (activeId && rowIndex.has(activeId)) keep.add(activeId);
    for (const [id, dom] of rowElements)
      if (!keep.has(id)) {
        dom.element.remove();
        rowElements.delete(id);
      }
    let cursor = body.querySelector<HTMLElement>(".planning-row");
    for (const id of [...keep].sort((left, right) => rowIndex.get(left)! - rowIndex.get(right)!)) {
      const index = rowIndex.get(id);
      if (index === undefined) continue;
      const row = rows[index];
      let dom = rowElements.get(id);
      if (!dom) {
        dom = makeRow(id);
        rowElements.set(id, dom);
      }
      updateRow(dom, row, index);
      if (dom.element === cursor) cursor = cursor.nextElementSibling as HTMLElement | null;
      else body.insertBefore(dom.element, cursor);
    }
    viewport.setAttribute("aria-rowcount", hideCounts() ? "-1" : String(rows.length + 1));
    renderAxis();
    scheduleDecorations();
    positionInline();
    deletions.refresh();
  }
  function renderAxis() {
    if (listMode) return;
    const left = Math.max(0, viewport.scrollLeft),
      width = Math.max(180, viewport.clientWidth - columnsWidth);
    const first = Math.max(0, Math.floor(left / timeline.pixelsPerDay)),
      last = Math.min(timeline.days, Math.ceil((left + width) / timeline.pixelsPerDay) + 1);
    const step =
      timeline.pixelsPerDay >= 20
        ? 1
        : timeline.pixelsPerDay >= 4
          ? 7
          : timeline.pixelsPerDay >= 0.4
            ? 30
            : Math.max(365, Math.ceil(48 / (timeline.pixelsPerDay * 365)) * 365);
    const key = `${timeline.startDay}:${timeline.pixelsPerDay}:${Math.floor(first / step)}:${Math.ceil(last / step)}`;
    if (axisWindow === key) return;
    axisWindow = key;
    const fragment = document.createDocumentFragment();
    const firstDate = new Date((timeline.startDay + first) * 86400000),
      lastDate = new Date((timeline.startDay + last - 1) * 86400000);
    const monthLabel = monthFormatter.format(firstDate),
      lastMonth = monthFormatter.format(lastDate);
    const month = el(
      "span",
      "planning-axis-month",
      `${monthLabel}${monthLabel === lastMonth ? "" : ` – ${lastMonth}`} · calendar days`,
    );
    month.style.left = `${left + 8}px`;
    fragment.append(month);
    for (let offset = Math.floor(first / step) * step; offset < last; offset += step) {
      const date = new Date((timeline.startDay + offset) * 86400000);
      const tick = el(
        "span",
        "planning-axis-tick",
        step === 1 ? `${date.getUTCDate()}` : tickFormatter.format(date),
      );
      tick.style.left = `${offset * timeline.pixelsPerDay}px`;
      tick.style.width = `${step * timeline.pixelsPerDay}px`;
      tick.title = planningDateAt(timeline.startDay + offset);
      if (date.getUTCDay() === 0 || date.getUTCDay() === 6) tick.classList.add("is-weekend");
      fragment.append(tick);
    }
    axis.replaceChildren(fragment);
  }
  function render() {
    if (disposed) return;
    prepare();
    host.classList.toggle("is-list", listMode);
    for (const [item, labels] of countedDialogLabels) {
      if (item.isConnected) {
        const value = hideCounts() ? labels.uncounted : labels.counted;
        text(item, value);
        if (labels.title) item.title = value;
      } else countedDialogLabels.delete(item);
    }
    renderControls();
    renderSummary();
    renderWindow(true);
    empty.hidden = rows.length > 0;
    viewport.hidden = !rows.length;
    text(emptyTitle, scopeId ? "No scoped rows in this view" : "Plan with your existing tasks");
    text(
      emptyText,
      scopeId
        ? "Include the scope to show its canonical phases, tasks and events in this saved view."
        : "Create a scope, add phases, then attach tasks from Sources. Planned dates stay separate from task workflow and deadlines.",
    );
    emptyAction.textContent = scopeId ? "Include scope" : "Create scope";
    if (
      inline &&
      inline.base.checksum !== snapshot.checksum &&
      !inline.pending &&
      JSON.stringify(inline.base.document.entities[inline.id]) !==
        JSON.stringify(snapshot.document.entities[inline.id])
    )
      text(inline.message, "This object changed. Your open draft is retained.");
    if (modal && modalBase !== snapshot.checksum && refreshReadonlyDialog) {
      refreshReadonlyDialog();
      modalBase = snapshot.checksum;
    }
    if (modal && modalBase !== snapshot.checksum) {
      const message = modal.querySelector<HTMLElement>(".planning-form-status");
      if (message)
        text(message, "The model changed while this dialog was open. Your draft is retained.");
    }
    const nextVersion = currentVersion();
    if (renderedVersion !== nextVersion) {
      renderedVersion = nextVersion;
      callbacks.rendered(
        snapshot.document.revision,
        snapshot.checksum,
        snapshot.projectionGeneration,
        snapshot.projectionEpoch,
      );
    }
    notifySelection();
    deletions.refresh();
  }
  function selectRow(id: string, column = selectedColumn, focus = true, reveal = false) {
    if (!rowIndex.has(id)) return;
    if (inline && inline.id !== id) {
      void finishEditing().then((done) => {
        if (done) selectRow(id, column, focus, reveal);
      });
      return;
    }
    const previous = selectedId,
      nextColumn = Math.min(listMode ? 2 : 3, Math.max(0, column));
    if (previous !== id || selectedColumn !== nextColumn) selectionGeneration++;
    selectedId = id;
    selectedColumn = nextColumn;
    selectionExplicitlyCleared = false;
    if (previous && previous !== id) {
      const old = rowElements.get(previous);
      if (old) {
        old.element.classList.remove("is-selected");
        old.element.setAttribute("aria-selected", "false");
        old.cells.forEach((cell) => {
          cell.tabIndex = -1;
        });
      }
    }
    const index = rowIndex.get(id)!;
    if (reveal || !rowElements.has(id)) {
      const top = index * PLANNING_ROW_HEIGHT;
      if (top < viewport.scrollTop) viewport.scrollTop = top;
      else if (
        top + PLANNING_ROW_HEIGHT >
        viewport.scrollTop + viewport.clientHeight - PLANNING_HEADER_HEIGHT
      )
        viewport.scrollTop =
          top + PLANNING_ROW_HEIGHT - viewport.clientHeight + PLANNING_HEADER_HEIGHT;
      renderWindow(true);
    }
    const dom = rowElements.get(id);
    if (dom) {
      updateRow(dom, rows[index], index);
      if (focus) dom.cells[selectedColumn].focus({ preventScroll: true });
    }
    renderControls();
    notifySelection();
    decorationVersion = "";
    scheduleDecorations();
  }
  function toggle(id: string) {
    if (!byId.get(id)?.childIds.length) return;
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    collapseVersion++;
    remember();
    render();
    selectRow(id, 0, true, true);
  }
  function setMode(value: boolean) {
    listMode = value;
    if (listMode) selectedColumn = Math.min(2, selectedColumn);
    scrollWindow = "";
    render();
  }
  function setZoom(width: number) {
    listMode = false;
    requestedDayWidth = width;
    fitMode = false;
    render();
    callbacks.zoom(width / 28);
  }
  function fit() {
    fitMode = true;
    useHorizon = false;
    render();
    callbacks.zoom(timeline.pixelsPerDay / 28);
  }

  async function commit(
    operations: Operation[],
    base: ModelSnapshot,
    selectId?: string,
  ): Promise<boolean> {
    if (disposed) return false;
    if (!operations.length) return true;
    const selection = selectionGeneration;
    try {
      const receipt = await context.submit(operations, base);
      if (!receipt) return false;
      if (disposed) return true;
      // Shared updates already contain every queued edit. An earlier acceptance receipt must
      // not replace them or move focus away from a later user action.
      if (!pendingEdits && !isOlderSnapshot(receipt, snapshot)) snapshot = receipt;
      const desired = selection === selectionGeneration ? selectId : undefined;
      const scopeChanged =
        !!desired &&
        planningKind(snapshot.document.entities[desired], profile) === "scope" &&
        scopeId !== desired;
      if (desired) {
        selectedId = desired;
        if (scopeChanged) scopeId = desired;
      }
      if (scopeChanged || currentVersion() !== renderedVersion) render();
      else if (desired && rowIndex.has(desired)) selectRow(desired, selectedColumn, false);
      announce("Queued for sync. You can continue editing.");
      return true;
    } catch (error) {
      context.report(error);
      return false;
    }
  }
  function closeInline(restore = true) {
    const old = inline;
    inline = undefined;
    old?.element.remove();
    if (restore && selectedId) selectRow(selectedId, selectedColumn, true, true);
  }
  function positionInline() {
    if (!inline) return;
    const hostBox = host.getBoundingClientRect(),
      anchor = rowElements
        .get(inline.id)
        ?.cells[Math.min(selectedColumn, 2)].getBoundingClientRect();
    if (!anchor) return;
    const width = Math.min(430, Math.max(250, hostBox.width - 20));
    inline.element.style.width = `${width}px`;
    inline.element.style.left = `${Math.max(8, Math.min(hostBox.width - width - 8, anchor.left - hostBox.left))}px`;
    const height = inline.element.offsetHeight;
    inline.element.style.top = `${Math.max(8, Math.min(hostBox.height - height - 8, anchor.bottom - hostBox.top + 3))}px`;
  }
  function dateWindow(
    start: HTMLInputElement,
    finish: HTMLInputElement,
    message: HTMLElement,
  ): { startDate: string | null; finishDate: string | null } | undefined {
    const startDate = readPlanningDate(start);
    const finishDate = readPlanningDate(finish);
    if (startDate === null && finishDate === null) {
      text(message, "Clear both dates to remove the schedule.");
      return { startDate: null, finishDate: null };
    }
    if (!startDate || !finishDate || finishDate < startDate) {
      const error =
        "Set both real dates (DD.MM.YYYY) with start on or before finish, or clear both.";
      start.setCustomValidity(error);
      text(message, error);
      return;
    }
    text(
      message,
      `${inclusiveDateDuration(startDate, finishDate)} calendar days · start and finish included`,
    );
    return { startDate, finishDate };
  }
  async function openInline(
    id: string,
    column = selectedColumn,
    proposal?: { startDate?: string; finishDate?: string; date?: string; base?: ModelSnapshot },
  ) {
    if (disposed) return;
    if (inline && !(await finishEditing())) return;
    const row = byId.get(id);
    if (!row) return;
    if (nativePlanningKind(snapshot.document.entities[id])) {
      context.editNative?.(id);
      return;
    }
    if (row.summary && column > 0) {
      announce("Summary dates are derived. Edit a child task or event to change the range.");
      return;
    }
    selectRow(id, column, false, true);
    const form = el("form", "planning-inline");
    form.setAttribute("role", "group");
    form.setAttribute("aria-label", `Edit ${labels[row.kind].toLowerCase()} in place`);
    const message = el("p", "planning-form-status");
    message.setAttribute("role", "alert");
    const actions = el("div", "planning-form-actions");
    const submit = el("button", "button primary", "Save");
    submit.type = "submit";
    const cancel = button("Cancel", () => {
      closeInline();
    });
    const state: InlineEdit = {
      id,
      row,
      base: proposal?.base ?? snapshot,
      element: form,
      message,
      submit,
      cancel,
    };
    form.append(el("strong", "", row.label));
    if (row.kind !== "task" && column === 0 && !proposal) {
      state.title = input("Planning title", "text", row.label);
      state.title.required = true;
      state.title.maxLength = 256;
      form.append(field("Title", state.title));
    } else if (row.kind === "task") {
      const start = planningDateInput("Planned start", proposal?.startDate ?? row.startDate ?? "");
      const finish = planningDateInput(
        "Planned finish",
        proposal?.finishDate ?? row.finishDate ?? "",
      );
      state.start = start;
      state.finish = finish;
      const dates = el("div", "planning-date-fields");
      dates.append(
        planningDateField("Planned start", start),
        planningDateField("Planned finish", finish),
      );
      form.append(dates);
      const describe = () => {
        dateWindow(start, finish, message);
      };
      state.start.addEventListener("input", describe);
      state.finish.addEventListener("input", describe);
      text(
        message,
        row.scheduleScopeId && row.scheduleScopeId !== scopeId
          ? "This shared task window is also used in its owning scope."
          : "Calendar dates only. Task status, owner and deadline stay in Sources.",
      );
    } else if (!row.summary) {
      state.date = planningDateInput("Event date", proposal?.date ?? row.startDate ?? "");
      form.append(
        planningDateField(row.kind === "milestone" ? "Milestone date" : "Target date", state.date),
      );
    }
    actions.append(
      submit,
      button(
        "Details…",
        () =>
          void finishEditing(false).then((done) => {
            if (done) void openDetails();
          }),
      ),
      cancel,
    );
    form.append(message, actions);
    host.append(form);
    inline = state;
    positionInline();
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void finishEditing();
    });
    form.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (
        event.key === "Enter" &&
        event.target instanceof HTMLButtonElement &&
        event.target.classList.contains("dialog-date-trigger")
      ) {
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeInline();
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void finishEditing();
      }
    });
    const focus = state.title ?? (column === 2 ? state.finish : state.start) ?? state.date;
    focus?.focus();
    state.title?.select();
  }
  function finishEditing(restore = true): Promise<boolean> {
    const state = inline;
    if (!state) return Promise.resolve(true);
    if (state.pending) return state.pending;
    state.pending = (async () => {
      let operations: Operation[] = [];
      try {
        if (state.title) {
          const label = state.title.value.trim();
          state.title.setCustomValidity(label ? "" : "Enter a title.");
          if (label !== state.row.label)
            operations = planningUpdateNodeOperations(state.base.document, profile, {
              nodeId: state.id,
              label,
            });
        } else if (state.start && state.finish) {
          const values = dateWindow(state.start, state.finish, state.message);
          if (!values) {
            state.element.reportValidity();
            return false;
          }
          if (
            values.startDate !== state.row.startDate ||
            values.finishDate !== state.row.finishDate
          )
            operations = planningSetScheduleOperations(state.base.document, profile, {
              taskId: state.id,
              scopeId: state.row.scheduleScopeId ?? scopeId,
              relationshipId: state.row.scheduleId ?? `plan-schedule-${createUuid()}`,
              ...values,
              viewId,
            });
        } else if (state.date) {
          const value = readPlanningDate(state.date);
          if (value === undefined) {
            text(state.message, dialogDateError("date"));
            state.date.reportValidity();
            return false;
          }
          if (value !== state.row.startDate)
            operations = planningUpdateNodeOperations(state.base.document, profile, {
              nodeId: state.id,
              ...(value ? { properties: { date: value } } : { unsetProperties: ["date"] }),
            });
        }
        if (!state.element.reportValidity()) return false;
      } catch (error) {
        text(state.message, error instanceof Error ? error.message : String(error));
        return false;
      }
      if (!operations.length) {
        closeInline(restore);
        return true;
      }
      const dateDraft = (control?: HTMLInputElement) => {
        if (!control) return undefined;
        const result = parseDialogDate(control.value, "date");
        return result.kind === "invalid" ? { ...result, input: control.value } : result;
      };
      const draft = () =>
        JSON.stringify([
          state.title?.value,
          dateDraft(state.start),
          dateDraft(state.finish),
          dateDraft(state.date),
        ]);
      const submittedDraft = draft();
      state.submit.disabled = true;
      text(state.message, "Applying edit…");
      const done = await commit(operations, state.base, state.id);
      if (inline !== state || disposed) return done;
      state.submit.disabled = false;
      if (done) {
        state.base = snapshot;
        state.row = byId.get(state.id) ?? state.row;
        if (submittedDraft === draft()) closeInline(restore && selectedId === state.id);
        else {
          text(
            state.message,
            "Submitted values queued. Your newer edits are retained; Enter applies them.",
          );
          return false;
        }
      } else
        text(
          state.message,
          "Not applied. Your draft is retained. Review the error before trying again.",
        );
      return done;
    })().finally(() => {
      state.pending = undefined;
    });
    return state.pending;
  }

  function dialog(title: string) {
    modal?.close();
    countedDialogLabels.clear();
    refreshReadonlyDialog = undefined;
    const element = el("dialog", "planning-dialog");
    element.setAttribute("aria-label", title);
    modal = element;
    modalBase = snapshot.checksum;
    const form = el("form"),
      body = el("div", "planning-dialog-body"),
      message = el("p", "planning-form-status");
    message.setAttribute("role", "alert");
    const header = el("div", "planning-dialog-heading");
    header.append(
      el("h2", "", title),
      button(
        "×",
        () => {
          element.close();
        },
        "Close dialog",
        "icon-button",
      ),
    );
    const actions = el("div", "planning-form-actions"),
      submit = el("button", "button primary", "Save");
    submit.type = "submit";
    const cancel = button("Cancel", () => {
      element.close();
    });
    actions.append(cancel, submit);
    form.append(header, body, message, actions);
    element.append(form);
    document.body.append(element);
    form.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.repeat || event.isComposing)) event.preventDefault();
    });
    element.addEventListener("close", () => {
      element.remove();
      if (modal === element) {
        modal = undefined;
        modalBase = undefined;
        refreshReadonlyDialog = undefined;
        countedDialogLabels.clear();
        if (selectedId && !disposed) selectRow(selectedId, selectedColumn, true, true);
      }
    });
    element.showModal();
    return { element, form, body, message, actions, submit, cancel };
  }
  function formSubmit(
    ui: ReturnType<typeof dialog>,
    base: ModelSnapshot,
    build: () => Operation[],
    selectId?: string,
  ) {
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      let operations: Operation[];
      try {
        operations = build();
        if (!ui.form.reportValidity()) return;
      } catch (error) {
        text(ui.message, error instanceof Error ? error.message : String(error));
        return;
      }
      if (!operations.length) {
        ui.element.close();
        return;
      }
      ui.submit.disabled = true;
      text(ui.message, "Applying edit…");
      void commit(operations, base, selectId).then((done) => {
        if (done) {
          ui.element.close();
          if (selectId && rowIndex.has(selectId)) selectRow(selectId, 0, true, true);
        } else {
          ui.submit.disabled = false;
          ui.cancel.disabled = false;
          text(
            ui.message,
            "Not saved. Your draft is retained. Review the error and reopen using the latest model.",
          );
        }
      });
    });
  }
  /**
   * Native relations writes are awaited (not optimistic): the host callback
   * resolves only on a confirmed server receipt, so close only then. On
   * rejection the dialog and its draft stay put for review/retry.
   */
  function formSubmitNative(ui: ReturnType<typeof dialog>, build: () => Promise<void>) {
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!ui.form.reportValidity() || ui.submit.disabled) return;
      ui.submit.disabled = true;
      text(ui.message, "Writing native planning relations…");
      void build()
        .then(() => ui.element.close())
        .catch((error) => {
          ui.submit.disabled = false;
          const message =
            error instanceof Error
              ? error.message
              : "The native relations write was not saved. Review the error and retry.";
          text(
            ui.message,
            message.includes("retained")
              ? message
              : `${message} Your draft is retained in this dialog.`,
          );
        });
    });
  }
  function openNativeNodeForm(kind: PlanningNodeKind) {
    const ui = dialog(`Create ${labels[kind].toLowerCase()}`);
    const requestId = `planning-node-${createUuid()}`;
    const title = input("Planning title", "text", "");
    title.required = true;
    title.maxLength = 200;
    const slug = input("Source slug", "text", "");
    slug.required = true;
    slug.maxLength = 200;
    slug.placeholder = "derived-from-title";
    let slugTouched = false;
    slug.addEventListener("input", () => {
      slugTouched = true;
    });
    title.addEventListener("input", () => {
      if (!slugTouched) slug.value = planningNodeSlugFromTitle(title.value);
    });
    const owner = input("Planner or owner", "text", "");
    owner.maxLength = 200;
    const notes = el("textarea");
    notes.rows = 3;
    notes.maxLength = 4000;
    notes.setAttribute("aria-label", "Description");
    ui.body.append(
      el(
        "p",
        "planning-explanation",
        "Creates a native planning record in Sources. Native creation is not canvas-undoable: remove its placement here, or edit or delete the source in Sources.",
      ),
      field("Title", title),
      field("Source slug", slug),
      field("Planner / owner", owner),
      field("Description", notes),
    );
    const fields = new Map<string, HTMLInputElement | HTMLSelectElement>();
    const dateFields = new Map<string, HTMLInputElement>();
    const addDate = (key: string, label: string) => {
      const value = planningDateInput(label, "");
      dateFields.set(key, value);
      ui.body.append(planningDateField(label, value));
    };
    if (kind === "scope") {
      addDate("horizonStart", "Horizon start");
      addDate("horizonFinish", "Horizon finish");
      addDate("statusDate", "Status date");
    }
    if (kind === "milestone" || kind === "syncpoint")
      addDate("date", kind === "milestone" ? "Milestone date" : "Target date");
    if (kind === "milestone") {
      const evidence = input("Completion evidence", "text", "");
      evidence.maxLength = 4000;
      fields.set("evidence", evidence);
      ui.body.append(field("Completion evidence", evidence));
    }
    if (kind === "syncpoint") {
      const policy = select(
        "Readiness policy",
        [
          ["all", "All required inputs"],
          ["any", "Any required input"],
          ["quorum", "At least a quorum"],
        ],
        "all",
      );
      const quorum = input("Required accepted inputs", "number", "1");
      quorum.min = "1";
      quorum.max = "10000";
      quorum.step = "1";
      const quorumField = field("Required accepted inputs", quorum);
      fields.set("policy", policy);
      fields.set("quorum", quorum);
      ui.body.append(field("Readiness policy", policy), quorumField);
      const refresh = () => {
        quorumField.hidden = policy.value !== "quorum";
        quorum.required = policy.value === "quorum";
      };
      policy.addEventListener("change", refresh);
      refresh();
    }
    const parentId = kind === "scope" ? undefined : parentForAdd();
    if (parentId)
      ui.body.prepend(
        el("p", "planning-explanation", `Under: ${byId.get(parentId)?.label ?? parentId}`),
      );
    ui.submit.textContent = "Create in Sources";
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (ui.submit.disabled || !context.createPlanningNode) return;
      if (!ui.form.reportValidity()) return;
      const label = title.value.trim();
      slug.setCustomValidity(
        isValidPlanningNodeSlug(slug.value.trim())
          ? ""
          : "Enter a slug of lowercase letters, digits and single hyphens.",
      );
      if (!label || slug.validationMessage) {
        ui.form.reportValidity();
        return;
      }
      const dates = readPlanningDates(dateFields);
      if (!dates) {
        ui.form.reportValidity();
        return;
      }
      const values = {
        ...dates,
        ...Object.fromEntries([...fields].map(([key, value]) => [key, value.value])),
      };
      if (
        values.horizonStart &&
        values.horizonFinish &&
        values.horizonStart > values.horizonFinish
      ) {
        text(ui.message, "The planning horizon start must not be after its finish.");
        return;
      }
      const quorumValue = Number(values.quorum);
      if (values.policy === "quorum" && (!Number.isInteger(quorumValue) || quorumValue < 1)) {
        text(ui.message, "A quorum policy requires a whole number of at least 1.");
        return;
      }
      ui.submit.disabled = true;
      text(ui.message, "Creating in Sources…");
      void context
        .createPlanningNode({
          kind,
          requestId,
          slug: slug.value.trim(),
          title: label,
          ...(owner.value.trim() ? { owner: owner.value.trim() } : {}),
          ...(notes.value.trim() ? { description: notes.value } : {}),
          ...(values.horizonStart ? { horizonStart: values.horizonStart } : {}),
          ...(values.horizonFinish ? { horizonFinish: values.horizonFinish } : {}),
          ...(values.statusDate ? { statusDate: values.statusDate } : {}),
          ...(values.date ? { date: values.date } : {}),
          ...(values.evidence ? { evidence: values.evidence } : {}),
          ...(kind === "syncpoint"
            ? {
                policy: values.policy as GatePolicy,
                ...(values.policy === "quorum" ? { quorum: quorumValue } : {}),
              }
            : {}),
          ...(parentId ? { parentId } : {}),
        })
        .then(() => ui.element.close())
        .catch((error: unknown) => {
          ui.submit.disabled = false;
          text(
            ui.message,
            error instanceof Error
              ? error.message
              : "Native creation failed. Your draft is retained; retry uses the same request and slug.",
          );
        });
    });
    queueMicrotask(() => title.focus());
  }

  /** Kind of a native planning source entity, or undefined for legacy/task rows. */
  function nativePlanningKind(entity: Entity | undefined): PlanningNodeKind | undefined {
    if (!entity) return;
    const kind = planningNativeKindForSourceType(entity.properties.sourceType);
    return kind && planningKind(entity, profile) === kind ? kind : undefined;
  }
  function nativeKindForType(typeId: string | undefined): PlanningNodeKind | undefined {
    const type = profile.nodeTypes.find((candidate) => candidate.id === typeId);
    if (type?.sourceKind !== "dot-local") return;
    if ((type.systemId ?? profile.id) !== "progress") return;
    return planningNativeKindForSourceType(type.localTypeId ?? type.id);
  }
  function hasNativeType(kind: PlanningNodeKind): boolean {
    return profile.nodeTypes.some(
      (candidate) =>
        candidate.sourceKind === "dot-local" &&
        (candidate.systemId ?? profile.id) === "progress" &&
        planningNativeKindForSourceType(candidate.localTypeId ?? candidate.id) === kind,
    );
  }
  async function openNodeForm(kind: PlanningNodeKind, id?: string) {
    if (!(await finishEditing(false))) return;
    const entity = id ? snapshot.document.entities[id] : undefined,
      base = snapshot;
    if (entity && nativePlanningKind(entity)) {
      context.editNative?.(entity.id);
      return;
    }
    const nativeCreate = !entity && context.nativePlanningCreation === true && hasNativeType(kind);
    if (nativeCreate) {
      openNativeNodeForm(kind);
      return;
    }
    const ui = dialog(`${entity ? "Edit" : "Add"} ${labels[kind].toLowerCase()}`);
    const title = input("Planning title", "text", entity?.label ?? "");
    title.required = true;
    title.maxLength = 256;
    const owner = input("Planner or owner", "text", String(entity?.properties.owner ?? ""));
    const notes = el("textarea");
    notes.rows = 3;
    notes.maxLength = 4096;
    notes.value = String(entity?.properties.description ?? "");
    notes.setAttribute("aria-label", "Description");
    ui.body.append(
      field("Title", title),
      field("Planner / owner", owner),
      field("Description", notes),
    );
    const fields = new Map<string, HTMLInputElement | HTMLSelectElement>();
    const dateFields = new Map<string, HTMLInputElement>();
    const addDate = (key: string, label: string) => {
      const value = planningDateInput(label, String(entity?.properties[key] ?? ""));
      dateFields.set(key, value);
      ui.body.append(planningDateField(label, value));
    };
    if (kind === "scope") {
      addDate("horizonStart", "Display horizon start");
      addDate("horizonFinish", "Display horizon finish");
      addDate("statusDate", "Status date");
    }
    if (kind === "milestone" || kind === "syncpoint")
      addDate("date", kind === "milestone" ? "Milestone date" : "Target date");
    if (kind === "milestone") {
      const state = select(
        "Milestone state",
        [
          ["pending", "Pending"],
          ["reached", "Reached"],
        ],
        String(entity?.properties.state ?? "pending"),
      );
      const evidence = input(
        "Completion evidence",
        "text",
        String(entity?.properties.evidence ?? ""),
      );
      evidence.maxLength = 4096;
      fields.set("state", state);
      fields.set("evidence", evidence);
      ui.body.append(field("Milestone state", state), field("Completion evidence", evidence));
      const refresh = () => {
        evidence.required = state.value === "reached";
      };
      state.addEventListener("change", refresh);
      refresh();
    }
    if (kind === "syncpoint") {
      const policy = select(
        "Readiness policy",
        [
          ["all", "All required inputs"],
          ["any", "Any required input"],
          ["quorum", "At least a quorum"],
        ],
        String(entity?.properties.policy ?? "all"),
      );
      const quorum = input(
        "Required accepted inputs",
        "number",
        String(entity?.properties.quorum ?? 1),
      );
      quorum.min = "1";
      quorum.max = "10000";
      quorum.step = "1";
      const quorumField = field("Required accepted inputs", quorum);
      fields.set("policy", policy);
      fields.set("quorum", quorum);
      ui.body.append(
        field("Readiness policy", policy),
        quorumField,
        el(
          "p",
          "planning-explanation",
          "Readiness uses explicit decisions pinned to the target. Task status never accepts an input automatically.",
        ),
      );
      const refresh = () => {
        quorumField.hidden = policy.value !== "quorum";
        quorum.required = policy.value === "quorum";
      };
      policy.addEventListener("change", refresh);
      refresh();
    }
    const initial = new Map<string, string>([
      ["owner", owner.value],
      ["description", notes.value],
      ...[...fields].map(([key, value]) => [key, value.value] as [string, string]),
      ...[...dateFields.keys()].map((key): [string, string] => [
        key,
        String(entity?.properties[key] ?? ""),
      ]),
    ]);
    const parentId =
      kind === "scope"
        ? undefined
        : entity
          ? (byId.get(entity.id)?.parentId ?? undefined)
          : parentForAdd();
    if (!entity && parentId)
      ui.body.prepend(
        el("p", "planning-explanation", `Under: ${byId.get(parentId)?.label ?? parentId}`),
      );
    const newId = id ?? `plan-${createUuid()}`;
    formSubmit(
      ui,
      base,
      () => {
        const label = title.value.trim();
        title.setCustomValidity(label ? "" : "Enter a title.");
        const dates = readPlanningDates(dateFields);
        if (!dates) return [];
        const values: Record<string, string> = {
          owner: owner.value,
          description: notes.value,
          ...dates,
          ...Object.fromEntries([...fields].map(([key, value]) => [key, value.value])),
        };
        if (kind === "syncpoint" && fields.get("policy")?.value !== "quorum") delete values.quorum;
        const properties: Properties = {},
          unsetProperties: string[] = [];
        for (const [key, value] of Object.entries(values)) {
          const date = dateFields.has(key);
          if (entity && value === initial.get(key)) continue;
          if (date && !value) {
            if (entity && Object.hasOwn(entity.properties, key)) unsetProperties.push(key);
          } else if (key === "quorum") properties[key] = Number(value);
          else if (entity || value) properties[key] = value;
        }
        if (
          entity &&
          label === entity.label &&
          !Object.keys(properties).length &&
          !unsetProperties.length
        )
          return [];
        if (entity)
          return planningUpdateNodeOperations(base.document, profile, {
            nodeId: entity.id,
            ...(label !== entity.label ? { label } : {}),
            ...(Object.keys(properties).length ? { properties } : {}),
            ...(unsetProperties.length ? { unsetProperties } : {}),
          });
        if (parentId && collapsed.delete(parentId)) collapseVersion++;
        return planningAddNodeOperations(base.document, profile, {
          id: newId,
          kind,
          label,
          properties,
          viewId,
          ...(parentId ? { parentId, relationshipId: `plan-contains-${createUuid()}` } : {}),
        });
      },
      newId,
    );
    queueMicrotask(() => title.focus());
  }
  async function openDetails() {
    if (!(await finishEditing(false))) return;
    const row = current();
    if (!row) return;
    if (row.task) context.editTask(row.id);
    else if (nativePlanningKind(snapshot.document.entities[row.id])) context.editNative?.(row.id);
    else await openNodeForm(row.kind as PlanningNodeKind, row.id);
  }
  async function editSelected() {
    const row = current();
    if (!row) return;
    if (row.summary) await openNodeForm(row.kind as PlanningNodeKind, row.id);
    else await openInline(row.id, Math.max(1, selectedColumn));
  }

  function picker(
    label: string,
    candidates: { id: string; label: string; detail?: string }[],
    initial?: string,
  ) {
    const wrapper = el("div", "planning-picker");
    const search = input(`Find ${label.toLowerCase()}`, "search");
    search.placeholder = `Search ${label.toLowerCase()}…`;
    const choices = el("select");
    choices.size = 6;
    choices.required = true;
    choices.setAttribute("aria-label", label);
    const count = el("small", "planning-explanation");
    let selected = initial;
    const populate = () => {
      const query = search.value.trim().toLocaleLowerCase();
      const matches = candidates.filter((item) =>
        `${item.label} ${item.detail ?? ""} ${item.id}`.toLocaleLowerCase().includes(query),
      );
      const current = matches.find((item) => item.id === selected),
        items = matches.slice(0, 150);
      if (current && !items.includes(current)) items.push(current);
      choices.replaceChildren(
        ...items.map(
          (item) => new Option(`${item.label}${item.detail ? ` · ${item.detail}` : ""}`, item.id),
        ),
      );
      if (selected && items.some((item) => item.id === selected)) choices.value = selected;
      setCountedDialogLabel(
        count,
        matches.length > items.length
          ? `${items.length} of ${matches.length} shown. Narrow the search.`
          : `${matches.length} available`,
        matches.length > items.length
          ? "More choices are available. Narrow the search."
          : matches.length
            ? "Matching choices available."
            : "No matching choices.",
      );
    };
    choices.addEventListener("change", () => {
      selected = choices.value;
    });
    search.addEventListener("input", populate);
    populate();
    wrapper.append(search, choices, count);
    return { wrapper, choices, search };
  }
  async function openTaskPicker() {
    if (!scopeId || !(await finishEditing(false))) return;
    const base = snapshot,
      parentId = parentForAdd() ?? scopeId,
      ui = dialog("Add an existing task");
    const candidates = entities
      .filter((entity) => planningKind(entity, profile) === "task" && !byId.has(entity.id))
      .map((entity) => ({
        id: entity.id,
        label: entity.label,
        detail: [entity.properties.taskOwner, entity.properties.status, entity.properties.sourceId]
          .filter(Boolean)
          .join(" · "),
      }));
    const tasks = picker("Task", candidates);
    ui.body.append(
      el(
        "p",
        "planning-explanation",
        `Under ${byId.get(parentId)?.label ?? parentId}. This references the existing task; its queue, source parent and workflow stay unchanged.`,
      ),
      tasks.wrapper,
    );
    const create = button("Create task in Sources ↗", () => {
      ui.element.close();
      context.createTask(parentId);
    });
    ui.body.append(create);
    if (!candidates.length) {
      ui.submit.disabled = true;
      ui.body.prepend(
        el(
          "p",
          "",
          "No unattached canonical tasks are available. Create or include a complete task source first.",
        ),
      );
    }
    ui.submit.textContent = "Add task";
    formSubmit(ui, base, () => {
      if (!tasks.choices.value) throw new Error("Select an existing task.");
      if (collapsed.delete(parentId)) collapseVersion++;
      return planningAttachTaskOperations(base.document, profile, {
        taskId: tasks.choices.value,
        parentId,
        relationshipId: `plan-contains-${createUuid()}`,
        viewId,
      });
    });
    queueMicrotask(() => tasks.search.focus());
  }
  async function openMove() {
    if (!(await finishEditing(false))) return;
    const row = current();
    if (!row?.parentRelationshipId) return;
    const descendants = new Set<string>([row.id]),
      pending = [...row.childIds];
    while (pending.length) {
      const id = pending.pop()!;
      if (descendants.has(id)) continue;
      descendants.add(id);
      pending.push(...(byId.get(id)?.childIds ?? []));
    }
    const base = snapshot,
      ui = dialog(`Move ${row.label}`),
      parents = picker(
        "Planning parent",
        model.rows
          .filter((item) => item.summary && !descendants.has(item.id))
          .map((item) => ({ id: item.id, label: item.label })),
        row.parentId ?? undefined,
      );
    ui.body.append(
      parents.wrapper,
      el(
        "p",
        "planning-explanation",
        "This changes planning grouping only. The task source parent, queue and schedule are preserved.",
      ),
    );
    formSubmit(
      ui,
      base,
      () =>
        parents.choices.value === row.parentId
          ? []
          : planningReparentOperations(base.document, profile, {
              nodeId: row.id,
              parentId: parents.choices.value,
              relationshipId: row.parentRelationshipId!,
              viewId,
            }),
      row.id,
    );
  }
  async function openLink(initialKind: "precedes" | "requires" | "relates") {
    if (!(await finishEditing(false))) return;
    if (initialKind !== "relates" && !context.updatePlanningRelations) {
      announce(
        "Native planning dependencies need a filesystem storage. Open a dot-local storage to add them; diagram edges are no longer created for precedes or readiness inputs.",
      );
      return;
    }
    const base = snapshot,
      ui = dialog(
        initialKind === "requires" ? "Add readiness prerequisite" : "Add planning relationship",
      );
    const kind = select(
      "Relationship kind",
      [
        ["precedes", "Timing dependency"],
        ["requires", "Readiness prerequisite"],
        ["relates", "Informational relation"],
      ],
      initialKind,
    );
    const endpoints = el("div", "planning-link-endpoints");
    let source: ReturnType<typeof picker>, target: ReturnType<typeof picker>;
    const dependency = select(
      "Dependency type",
      [
        ["FS", "FS · Finish → start"],
        ["SS", "SS · Start → start"],
        ["FF", "FF · Finish → finish"],
        ["SF", "SF · Start → finish"],
      ],
      "FS",
    );
    const lag = input("Lag in calendar days", "number", "0");
    lag.step = "1";
    lag.min = "-36500";
    lag.max = "36500";
    const required = input("Required readiness input", "checkbox");
    required.checked = true;
    const dependencyFields = el("div", "planning-date-fields");
    dependencyFields.append(field("Dependency", dependency), field("Lag · calendar days", lag));
    const requiredField = field("Required readiness input", required);
    const populate = () => {
      const allowed = (entity: Entity, source: boolean) => {
        const type = planningKind(entity, profile);
        return kind.value === "requires"
          ? source
            ? type === "syncpoint"
            : type === "task" || type === "milestone"
          : kind.value === "relates" || (type && !["scope", "phase"].includes(type));
      };
      source = picker(
        "Predecessor or gate",
        entities
          .filter((entity) => allowed(entity, true))
          .map((entity) => ({ id: entity.id, label: entity.label })),
        selectedId,
      );
      target = picker(
        "Successor or input",
        entities
          .filter((entity) => allowed(entity, false))
          .map((entity) => ({ id: entity.id, label: entity.label })),
      );
      endpoints.replaceChildren(
        field(kind.value === "requires" ? "Synchronization point" : "From", source.wrapper),
        field(kind.value === "requires" ? "Readiness input" : "To", target.wrapper),
      );
      dependencyFields.hidden = kind.value !== "precedes";
      requiredField.hidden = kind.value !== "requires";
    };
    kind.addEventListener("change", populate);
    populate();
    ui.body.append(
      field("Relationship", kind),
      endpoints,
      dependencyFields,
      requiredField,
      el(
        "p",
        "planning-explanation",
        "Timing constraints report conflicts without moving dates. Readiness inputs start pending and require an explicit evidence-backed decision.",
      ),
    );
    // Precedes/requires are native relations on the dependent/gate source;
    // relates stays a diagram edge. Branch on the live dialog kind.
    formSubmitNative(ui, async () => {
      if (!context.updatePlanningRelations)
        throw new Error(
          "Native planning dependencies need a filesystem storage. Open a dot-local storage to add them; diagram edges are no longer created for precedes or readiness inputs.",
        );
      if (kind.value === "precedes") {
        const lagDays = Number(lag.value);
        if (!Number.isSafeInteger(lagDays) || Math.abs(lagDays) > 36_500)
          throw new Error("Lag must be a whole number of calendar days between -36500 and 36500.");
        await context.updatePlanningRelations(
          planningDependencyWrite(base.document, profile, {
            dependentEntityId: target.choices.value,
            predecessorEntityId: source.choices.value,
            dependency: dependency.value as DependencyType,
            lagDays,
            action: "add",
          }),
        );
        showDependencies = true;
        dependencyToggle.checked = true;
      } else if (kind.value === "requires") {
        await context.updatePlanningRelations(
          planningGateDecisionWrite(base.document, profile, {
            syncpointEntityId: source.choices.value,
            targetEntityId: target.choices.value,
            decision: "pending",
            required: required.checked,
          }),
        );
      } else {
        // Switched back to relates after opening: submit as a diagram relation.
        const operations = planningLinkOperations(base.document, profile, {
          id: `plan-link-${createUuid()}`,
          kind: "relates",
          sourceId: source.choices.value,
          targetId: target.choices.value,
          viewId,
        });
        const accepted = await commit(operations, base);
        if (!accepted) throw new Error("The relation was not saved. Your draft is retained.");
      }
    });
  }
  async function openGate() {
    if (!(await finishEditing(false))) return;
    const row = current();
    if (!row?.gate) return;
    const ui = dialog(`Readiness · ${row.label}`);
    ui.submit.hidden = true;
    ui.cancel.textContent = "Close";
    const gateSummary = el("p", "planning-gate-summary");
    ui.body.append(
      gateSummary,
      el(
        "p",
        "planning-explanation",
        "Decisions apply to the current target snapshot. A changed target makes an earlier decision stale. Task status does not accept an input.",
      ),
    );
    const search = input("Filter readiness inputs", "search"),
      list = el("div", "planning-gate-inputs");
    search.placeholder = "Filter prerequisites…";
    let limit = 100;
    const render = () => {
      const gate = byId.get(row.id)?.gate;
      if (!gate) {
        countedDialogLabels.delete(gateSummary);
        text(gateSummary, "This synchronization point is no longer available.");
        list.replaceChildren();
        return;
      }
      const state = gate.state.replaceAll("-", " "),
        policy = gate.policy === "quorum" ? `at least ${gate.threshold}` : gate.policy;
      setCountedDialogLabel(
        gateSummary,
        `${state} · ${gate.accepted}/${gate.required} accepted · ${policy}`,
        `${state} · ${policy}`,
      );
      const matches = gate.clauses.filter((clause) =>
        `${clause.label} ${clause.state}`
          .toLocaleLowerCase()
          .includes(search.value.toLocaleLowerCase()),
      );
      list.replaceChildren();
      for (const clause of matches.slice(0, limit)) {
        const entry = el("div", "planning-gate-input");
        entry.append(
          el("strong", "", clause.label),
          el(
            "span",
            `planning-gate-state is-${clause.state}`,
            `${clause.state}${clause.required ? "" : " · optional"}`,
          ),
          el("small", "", clause.evidence ?? "No evidence recorded"),
          button("Review decision", () => {
            ui.element.close();
            void openDecision(clause, row.id);
          }),
        );
        list.append(entry);
      }
      if (!matches.length)
        list.append(el("p", "", "No matching inputs. Add a prerequisite to define this gate."));
      if (matches.length > limit) {
        const more = button("Show more", () => {
          limit += 100;
          render();
        });
        setCountedDialogLabel(more, `Show more (${matches.length - limit})`, "Show more", true);
        list.append(more);
      }
    };
    refreshReadonlyDialog = render;
    search.addEventListener("input", () => {
      limit = 100;
      render();
    });
    render();
    ui.body.append(search, list);
    ui.actions.prepend(
      button("Add prerequisite", () => {
        ui.element.close();
        void openLink("requires");
      }),
    );
  }
  async function openDecision(clause: PlanningClause, syncpointEntityId: string) {
    const base = snapshot,
      ui = dialog(`Readiness decision · ${clause.label}`);
    const decision = select(
      "Readiness decision",
      [
        ["pending", "Pending"],
        ["accepted", "Accepted"],
        ["rejected", "Rejected"],
      ],
      ["accepted", "rejected"].includes(clause.state) ? clause.state : "pending",
    );
    const evidence = el("textarea");
    evidence.rows = 3;
    evidence.maxLength = 4096;
    evidence.setAttribute("aria-label", "Evidence or reason");
    evidence.value = clause.evidence ?? "";
    const target = snapshot.document.entities[clause.targetId];
    ui.body.append(
      el(
        "p",
        "planning-explanation",
        `Target: ${target?.label ?? clause.targetId}. Decision is pinned to this target snapshot; later changes require review.`,
      ),
      field("Decision", decision),
      field("Evidence / reason", evidence),
    );
    if (typeof target?.properties.sourceChecksum === "string")
      ui.body.append(
        el(
          "code",
          "planning-binding",
          `Source ${String(target.properties.sourceId)} · ${target.properties.sourceChecksum.slice(0, 16)}…`,
        ),
      );
    const refresh = () => {
      evidence.required = decision.value !== "pending";
    };
    decision.addEventListener("change", refresh);
    refresh();
    formSubmitNative(ui, async () => {
      if (!context.updatePlanningRelations)
        throw new Error(
          "Native readiness decisions need a filesystem storage. Open a dot-local storage to record them.",
        );
      await context.updatePlanningRelations(
        planningGateDecisionWrite(base.document, profile, {
          syncpointEntityId,
          targetEntityId: clause.targetId,
          decision: decision.value as GateDecision,
          ...(evidence.value.trim() ? { evidence: evidence.value.trim() } : {}),
        }),
      );
    });
  }
  async function removeFromScope() {
    if (!(await finishEditing(false))) return;
    const row = current();
    if (!row?.parentRelationshipId) return;
    const base = snapshot,
      ui = dialog(`Remove ${row.label} from this scope?`);
    ui.submit.textContent = "Remove grouping";
    ui.body.append(
      el(
        "p",
        "",
        "The task or planning object remains in the model. Its source, workflow and shared schedule are preserved. A phase removes its whole branch from this scope.",
      ),
    );
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      let operations: Operation[];
      try {
        operations = planningRemoveFromScopeOperations(base.document, profile, {
          relationshipId: row.parentRelationshipId!,
        });
      } catch (error) {
        text(ui.message, error instanceof Error ? error.message : String(error));
        return;
      }
      const priorSelection = selectedId,
        priorColumn = selectedColumn;
      const parentId = row.parentId ?? undefined;
      // Native dialog focus restoration runs during close(); select the surviving parent afterward.
      ui.element.close();
      if (parentId) selectRow(parentId, 0, true, true);
      const focusedGeneration = selectionGeneration;
      void commit(operations, base).then((done) => {
        if (done || disposed || host.dataset.deletionState === "uncertain") return;
        if (
          selectionGeneration === focusedGeneration &&
          selectedId === parentId &&
          priorSelection &&
          rowIndex.has(priorSelection)
        )
          selectRow(priorSelection, priorColumn, true, true);
        announce("Removal was rejected. The grouping is restored.");
      });
    });
  }
  async function removeFromView(keys?: string[]) {
    if (!(await finishEditing(false)) || disposed) return;
    const row = current(),
      base = snapshot,
      index = row ? (rowIndex.get(row.id) ?? 0) : 0,
      column = selectedColumn;
    const selection = selectionGeneration;
    try {
      const operations = planningRemoveViewObjectsOperations(
        base.document,
        viewId,
        keys
          ? {
              occurrenceIds: keys
                .filter((key) => key.startsWith("node:") || key.startsWith("edge:"))
                .map((key) => key.slice(key.indexOf(":") + 1)),
            }
          : { entityIds: row ? [row.id] : [] },
      );
      if (!operations.length) return;
      const done = await commit(operations, base);
      if (done && !disposed && selection === selectionGeneration) {
        const next = rows[Math.min(index, rows.length - 1)]?.id;
        if (next) selectRow(next, column, true, true);
        announce(
          viewRemovalMessage(
            "Removed from this view. The object, its schedule and its relationships are preserved.",
            base.document.views[viewId],
          ),
        );
      }
    } catch (error) {
      context.report(error);
    }
  }
  async function deleteSelectedEverywhere() {
    if (!(await finishEditing(false)) || disposed) return;
    const row = current();
    if (!row) return;
    if (nativePlanningKind(snapshot.document.entities[row.id])) {
      const ui = dialog("Manage this planning record in Sources");
      ui.submit.hidden = true;
      ui.cancel.textContent = "Close";
      ui.body.append(
        el(
          "p",
          "",
          `“${row.label}” is a native planning source. Delete it through the source editor; deleting its diagram placement here does not remove the source.`,
        ),
        el(
          "p",
          "",
          "Delete without Shift removes only its placements from this view; its source and other views remain.",
        ),
        button("Open in Sources", () => {
          ui.element.close();
          context.editNative?.(row.id);
        }),
      );
      ui.cancel.focus();
      return;
    }
    if (row.task) {
      const ui = dialog("Manage this task in Sources");
      ui.submit.hidden = true;
      ui.cancel.textContent = "Close";
      ui.body.append(
        el(
          "p",
          "",
          `“${row.label}” is a source-owned task. Its source and workflow relationships protect it from deletion here. Open the task in Sources to review removal.`,
        ),
        el(
          "p",
          "",
          "Delete without Shift removes only its placements from this view; its task source, schedule and other views remain.",
        ),
        button("Open task in Sources", () => {
          ui.element.close();
          context.editTask(row.id);
        }),
      );
      ui.cancel.focus();
      return;
    }
    confirmGlobalRemoval([row.id], [], row.label, row.kind);
  }
  function confirmGlobalRemoval(
    entityIds: string[],
    relationshipIds: string[],
    label: string,
    kind?: PlanningRow["kind"],
  ) {
    const base = snapshot,
      ui = dialog(`Delete “${label}” everywhere?`);
    ui.submit.textContent = "Delete everywhere";
    ui.submit.classList.add("danger");
    ui.body.append(
      el(
        "p",
        "",
        relationshipIds.length
          ? "This deletes the selected relationship from the model and every view. Its endpoint objects remain."
          : "This deletes the selected object, its connected relationships and all of its placements from the model and every view.",
      ),
    );
    if (kind === "phase" || kind === "scope")
      ui.body.append(
        el(
          "p",
          "",
          kind === "scope"
            ? "Tasks, phases and events inside this scope are not selected for deletion and will remain. The deleted scope’s grouping relationships and schedules will be removed."
            : "Tasks and other planning objects inside this phase are not selected for deletion and will remain, along with their schedules. Their grouping relationships to this phase will be removed.",
        ),
      );
    ui.cancel.focus();
    ui.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (ui.submit.disabled) return;
      ui.submit.disabled = true;
      const parent = current()?.parentId,
        index = selectedId ? (rowIndex.get(selectedId) ?? 0) : 0;
      ui.element.close();
      const selection = selectionGeneration;
      const operations: Operation[] = [
        ...relationshipIds.map((relationshipId) => ({
          kind: "deleteRelationship" as const,
          relationshipId,
        })),
        ...entityIds.map((entityId) => ({
          kind: "deleteEntity" as const,
          entityId,
          cascade: true,
        })),
      ];
      const submitted = context.deleteEverywhere
        ? context.deleteEverywhere(entityIds, relationshipIds, base)
        : context.submit(operations, base);
      void submitted
        .then((receipt) => {
          if (!receipt || disposed) return;
          if (!pendingEdits && !isOlderSnapshot(receipt, snapshot)) snapshot = receipt;
          render();
          if (selection === selectionGeneration) {
            const next =
              parent && rowIndex.has(parent) ? parent : rows[Math.min(index, rows.length - 1)]?.id;
            if (next) selectRow(next, 0, true, true);
          }
          announce("Deletion queued for sync. You can continue editing.");
        })
        .catch(context.report);
    });
  }
  async function includeScope() {
    if (!scopeId || !(await finishEditing(false))) return;
    await commit(
      planningIncludeScopeOperations(snapshot.document, profile, { scopeId, viewId }),
      snapshot,
      selectedId ?? scopeId,
    );
  }
  async function removeLink(id: string) {
    if (!(await finishEditing(false))) return;
    const base = snapshot,
      operations = planningRemoveViewObjectsOperations(base.document, viewId, {
        relationshipIds: [id],
      });
    if (operations.length && (await commit(operations, base)) && !disposed) {
      announce(
        viewRemovalMessage(
          "Removed from this view. The relationship is preserved.",
          base.document.views[viewId],
        ),
      );
    }
  }
  async function deleteLinkEverywhere(id: string) {
    if (!(await finishEditing(false))) return;
    if (id.startsWith("native-dep:")) {
      // Synthesized link: deleting it removes the native dependency entry
      // from the dependent source (predecessor -> dependent direction flips).
      const link = model.links.find((candidate) => candidate.id === id);
      if (!link) return;
      const base = snapshot,
        ui = dialog("Delete this dependency everywhere?");
      ui.submit.textContent = "Delete dependency";
      ui.submit.classList.add("danger");
      ui.body.append(
        el(
          "p",
          "",
          "This removes the native dependency from its dependent source. Both objects remain; only the timing constraint is deleted.",
        ),
      );
      formSubmitNative(ui, async () => {
        if (!context.updatePlanningRelations)
          throw new Error(
            "Native planning dependencies need a filesystem storage. Open a dot-local storage to remove them.",
          );
        await context.updatePlanningRelations(
          planningDependencyWrite(base.document, profile, {
            dependentEntityId: link.targetId,
            predecessorEntityId: link.sourceId,
            dependency: link.dependency ?? "FS",
            action: "remove",
          }),
        );
      });
      return;
    }
    const edge = snapshot.document.relationships[id];
    if (!edge) return;
    confirmGlobalRemoval(
      [],
      [id],
      edge.label ??
        `${snapshot.document.entities[edge.sourceId]?.label ?? edge.sourceId} → ${snapshot.document.entities[edge.targetId]?.label ?? edge.targetId}`,
    );
  }
  function showDiagnostics() {
    const ui = dialog("Planning diagnostics");
    ui.submit.hidden = true;
    ui.cancel.textContent = "Close";
    for (const item of model.diagnostics) {
      const row = el("div", "planning-diagnostic");
      row.append(el("strong", "", `${item.severity} · ${item.code}`), el("p", "", item.message));
      for (const id of item.elementIds)
        if (rowIndex.has(id))
          row.append(
            button(byId.get(id)?.label ?? id, () => {
              ui.element.close();
              selectRow(id, 0, true, true);
            }),
          );
      ui.body.append(row);
    }
  }
  function showHelp() {
    const ui = dialog("Planning controls");
    ui.submit.hidden = true;
    ui.cancel.textContent = "Close";
    const list = el("dl", "planning-shortcuts");
    for (const [key, action] of [
      ["↑ / ↓", "Move to previous / next visible row in the same column"],
      ["Page Up / Page Down", "Move one viewport of rows"],
      ["← / →", "Move across title, start, finish and timeline cells"],
      ["Home / End", "First / last column; Ctrl/Cmd also goes to first / last row"],
      ["Space on title", "Expand or collapse a phase or scope"],
      [
        "Insert",
        "Add a phase under a selected scope/phase, or pick an existing task beside a selected item",
      ],
      [
        "Delete / Backspace",
        "Remove the selected row only from this saved view; keep its object, schedule and grouping",
      ],
      [
        "Shift+Delete",
        "Confirm deleting the selected object and its relationships everywhere; source-owned tasks open source-management guidance",
      ],
      [
        "Remove from scope button",
        "Separately remove the grouping relationship while retaining the task and schedule",
      ],
      [
        "F2 / Enter / double-click",
        "Edit the selected field in place; Enter saves and Escape cancels",
      ],
      ["Shift+click / Shift+F2", "Open full planning details or the canonical task in Sources"],
      ["Drag a task or event bar", "Propose moved dates; review and Save in the inline editor"],
      ["Tab", "Leave the navigation grid; move through fields while editing"],
      ["Ctrl/Cmd+Z", "Undo the last local edit"],
    ])
      list.append(el("dt", "", key), el("dd", "", action));
    ui.body.append(
      list,
      el(
        "p",
        "planning-explanation",
        "Calendar dates include both endpoints. Scope and phase dates are derived from the complete scope, including collapsed and hidden rows. Timing dependencies and readiness decisions are separate.",
      ),
    );
  }
  async function download(format: "json" | "yaml") {
    try {
      if (!(await finishEditing(false)) || !scopeId || disposed) return;
      const exported = withExportSync(
        buildPlanningExport(snapshot, profile, { scopeId }),
        pendingEdits,
      );
      const blob = new Blob([serializePlanningExport(exported, format)], {
        type: format === "json" ? "application/json" : "application/yaml",
      });
      const url = URL.createObjectURL(blob),
        anchor = el("a");
      anchor.href = url;
      anchor.download = `${modelId}-${scopeId}-planning.${format}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      announce(
        `${format.toUpperCase()} exported from the current diagram.${exported.sync ? " Pending sync metadata is included." : ""}`,
      );
    } catch (error) {
      context.report(error);
      announce("Export failed. Review the error and retry.");
    }
  }

  function dependencyPaths(
    edge: PlanningModel["links"][number],
    currentRows: PlanningRow[],
    currentTimeline: PlanningTimeline,
    currentIndex: Map<string, number>,
    view: ReturnType<typeof planningRowWindow>,
  ): SVGPathElement[] {
    const occurrence = occurrenceByRelationship.get(edge.id);
    if (edge.kind !== "precedes" || !occurrence || (visible && !visible.has(occurrence))) return [];
    const sourceIndex = currentIndex.get(edge.sourceId),
      targetIndex = currentIndex.get(edge.targetId);
    if (
      sourceIndex === undefined ||
      targetIndex === undefined ||
      sourceIndex < view.start ||
      sourceIndex >= view.finish ||
      targetIndex < view.start ||
      targetIndex >= view.finish
    )
      return [];
    const source = planningBar(currentRows[sourceIndex], currentTimeline),
      target = planningBar(currentRows[targetIndex], currentTimeline);
    if (!source || !target) return [];
    const type = edge.dependency ?? "FS";
    const x1 = source.x + (type[0] === "F" ? source.width : 0),
      x2 = target.x + (type[1] === "F" ? target.width : 0);
    const y1 = sourceIndex * PLANNING_ROW_HEIGHT + PLANNING_ROW_HEIGHT / 2,
      y2 = targetIndex * PLANNING_ROW_HEIGHT + PLANNING_ROW_HEIGHT / 2;
    const bend = Math.max(x1 + 12, (x1 + x2) / 2);
    const relationship = {
      "data-relationship-id": edge.id,
      "data-planning-memberships": JSON.stringify([
        ...new Set([
          ...membershipIds(currentRows[sourceIndex]),
          ...membershipIds(currentRows[targetIndex]),
        ]),
      ]),
    };
    const path = svg("path", {
      ...relationship,
      d: `M${x1},${y1} H${bend} V${y2} H${x2}`,
      class: edge.sourceId === selectedId || edge.targetId === selectedId ? "is-selected" : "",
    });
    const title = svg("title");
    title.textContent = `${currentRows[sourceIndex].label} → ${currentRows[targetIndex].label}: ${type}, lag ${edge.lagDays ?? 0} calendar days`;
    path.append(title);
    const arrow = svg("path", {
      ...relationship,
      d: `M${x2 - 4},${y2 - 3} L${x2},${y2} L${x2 - 4},${y2 + 3}`,
    });
    applySyncMark(path, relationshipMark(edge.id));
    applySyncMark(arrow, relationshipMark(edge.id));
    return [path, arrow];
  }
  function drawPendingDependencies() {
    const view = planningRowWindow(rows.length, viewport.scrollTop, viewport.clientHeight, 1);
    const existing = new Map<string, SVGPathElement[]>();
    for (const path of dependencyLayer.querySelectorAll<SVGPathElement>("[data-relationship-id]")) {
      const id = path.getAttribute("data-relationship-id")!;
      if (!snapshot.document.relationships[id] || !occurrenceByRelationship.has(id)) {
        path.remove();
        continue;
      }
      const paths = existing.get(id) ?? [];
      paths.push(path);
      existing.set(id, paths);
    }
    for (const id of pendingEdits?.marks.relationships.keys() ?? []) {
      const edge = modelLinksById.get(id);
      if (edge?.kind !== "precedes") continue;
      for (const path of existing.get(id) ?? []) path.remove();
      dependencyLayer.append(...dependencyPaths(edge, rows, timeline, rowIndex, view));
    }
    dependencyLayer.setAttribute("width", String(timeline.width));
    dependencyLayer.setAttribute("height", String(rows.length * PLANNING_ROW_HEIGHT));
  }
  function scheduleDecorations() {
    if (disposed || !model) return;
    // Sync decorations update immediately without rescheduling the expensive detail work.
    for (const element of host.querySelectorAll<HTMLElement | SVGPathElement>(
      "[data-relationship-id]",
    )) {
      const id = element.getAttribute("data-relationship-id")!;
      if (!snapshot.document.relationships[id] || !occurrenceByRelationship.has(id))
        element.remove();
      else applySyncMark(element, relationshipMark(id));
    }
    if (showDependencies && !listMode) drawPendingDependencies();
    const token = JSON.stringify([
      version,
      scopeId,
      selectedId,
      details.open,
      showDependencies,
      listMode,
      scrollWindow,
      hideCounts(),
    ]);
    if (decorationVersion === token) return;
    decorationVersion = token;
    const row = current(),
      currentModel = model,
      currentRows = rows,
      currentTimeline = timeline,
      currentIndex = rowIndex;
    text(
      detailsHeading,
      row ? `${row.label} · ${description(row, hideCounts())}` : "Select a planning row",
    );
    if (details.open) {
      detailsBody.inert = true;
      detailsBody.setAttribute("aria-busy", "true");
      context.idle.schedule("planning-selection", async (task) => {
        const fragment = document.createDocumentFragment();
        if (row) {
          const metadata = el("div", "planning-selection-meta");
          metadata.append(
            el(
              "strong",
              "",
              `${labels[row.kind]} · ${row.startDate ?? "Unscheduled"}${row.finishDate && row.finishDate !== row.startDate ? ` → ${row.finishDate}` : ""}`,
            ),
          );
          if (row.task)
            metadata.append(
              el(
                "span",
                "",
                `Owner: ${row.task.owner ?? "Unassigned"} · Status: ${row.task.status ?? "Unavailable"} · Deadline: ${row.task.deadline ?? "None"}`,
              ),
              button("Open task in Sources ↗", () => context.editTask(row.id)),
            );
          if (row.gate)
            metadata.append(
              el(
                "span",
                "",
                `Readiness: ${row.gate.state.replaceAll("-", " ")}${hideCounts() ? "" : ` · ${row.gate.accepted}/${row.gate.required} accepted`}`,
              ),
              button("Review prerequisites", () => void openGate()),
            );
          fragment.append(metadata);
          const connected = currentModel.links.filter(
            (edge) =>
              occurrenceByRelationship.has(edge.id) &&
              ["precedes", "requires", "relates"].includes(edge.kind) &&
              (edge.sourceId === row.id || edge.targetId === row.id),
          );
          if (!connected.length)
            fragment.append(el("p", "", "No relationships for this row in this view."));
          for (let i = 0; i < Math.min(connected.length, 100); i++) {
            if (i && i % 20 === 0) await task.checkpoint();
            const edge = connected[i],
              targetId = edge.sourceId === row.id ? edge.targetId : edge.sourceId;
            const caption = snapshot.document.entities[targetId]?.label ?? targetId;
            const card = el("div", "planning-relationship");
            card.dataset.relationshipId = edge.id;
            applySyncMark(card, relationshipMark(edge.id));
            const relationLabel = edge.informational
              ? relationshipCaption(
                  edge,
                  profile.edgeTypes.find((type) => type.id === edge.type),
                  profile.id,
                )
              : edge.kind;
            card.append(
              el(
                "span",
                "",
                `${edge.sourceId === row.id ? "→" : "←"} ${relationLabel}${edge.kind === "precedes" ? ` ${edge.dependency} · ${edge.lagDays ?? 0} calendar days` : edge.informational ? " · informational" : ""}`,
              ),
              button(caption, () => {
                if (rowIndex.has(targetId)) selectRow(targetId, 0, true, true);
                else context.openGraph(targetId);
              }),
              button(
                "Remove from view",
                () => void removeLink(edge.id),
                "Remove this relationship placement only from the current view",
              ),
              button(
                "Delete everywhere…",
                () => void deleteLinkEverywhere(edge.id),
                "Confirm deleting this relationship from the model and every view",
              ),
            );
            fragment.append(card);
          }
          if (connected.length > 100)
            fragment.append(
              el(
                "p",
                "",
                `${hideCounts() ? "More relationships are available" : `${connected.length - 100} more relationships`}. Inspect the graph or export for the full set.`,
              ),
            );
        }
        if (!task.isCurrent() || disposed || decorationVersion !== token || !details.open) return;
        detailsBody.replaceChildren(fragment);
        detailsBody.inert = false;
        detailsBody.removeAttribute("aria-busy");
      });
    } else context.idle.cancel("planning-selection");
    if (!showDependencies || listMode) {
      context.idle.cancel("planning-dependencies");
      dependencyLayer.replaceChildren();
      return;
    }
    const view = planningRowWindow(
      currentRows.length,
      viewport.scrollTop,
      viewport.clientHeight,
      1,
    );
    context.idle.schedule("planning-dependencies", async (task) => {
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < currentModel.links.length; i++) {
        if (i && i % 128 === 0) await task.checkpoint();
        const edge = currentModel.links[i];
        if (edge.kind !== "precedes") continue;
        fragment.append(...dependencyPaths(edge, currentRows, currentTimeline, currentIndex, view));
      }
      if (
        !task.isCurrent() ||
        disposed ||
        decorationVersion !== token ||
        listMode ||
        !showDependencies
      )
        return;
      for (const path of fragment.querySelectorAll("[data-relationship-id]"))
        applySyncMark(path, relationshipMark(path.getAttribute("data-relationship-id")!));
      dependencyLayer.setAttribute("width", String(currentTimeline.width));
      dependencyLayer.setAttribute("height", String(currentRows.length * PLANNING_ROW_HEIGHT));
      dependencyLayer.replaceChildren(fragment);
    });
  }

  let drag:
    | {
        id: string;
        row: PlanningRow;
        base: ModelSnapshot;
        startX: number;
        days: number;
        moved: boolean;
        pointerId: number;
        bar: HTMLElement;
      }
    | undefined;
  function endDrag() {
    if (!drag) return;
    drag.bar.style.removeProperty("--planning-drag");
    drag.bar.classList.remove("is-dragging");
    drag = undefined;
  }
  function beginBarMove(event: PointerEvent, id: string) {
    const row = byId.get(id);
    if (
      event.button !== 0 ||
      event.pointerType !== "mouse" ||
      event.shiftKey ||
      inline ||
      !row ||
      row.summary ||
      !row.startDate ||
      !row.finishDate
    )
      return;
    const bar = event.currentTarget as HTMLElement;
    drag = {
      id,
      row,
      base: snapshot,
      startX: event.clientX,
      days: 0,
      moved: false,
      pointerId: event.pointerId,
      bar,
    };
    bar.setPointerCapture(event.pointerId);
    selectRow(id, 3, false);
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) < 5 && !drag.moved) return;
    drag.moved = true;
    drag.days = Math.round(delta / timeline.pixelsPerDay);
    drag.bar.style.setProperty("--planning-drag", `${drag.days * timeline.pixelsPerDay}px`);
    drag.bar.classList.add("is-dragging");
    announce(
      `Proposed move ${drag.days >= 0 ? "+" : ""}${drag.days} calendar days. Release to review; Escape cancels.`,
    );
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const move = drag;
    endDrag();
    if (!move.moved || !move.days) return;
    try {
      const start = shiftPlanningDate(move.row.startDate!, move.days),
        finish = shiftPlanningDate(move.row.finishDate!, move.days);
      void openInline(
        move.id,
        3,
        move.row.kind === "task"
          ? { startDate: start, finishDate: finish, base: move.base }
          : { date: start, base: move.base },
      );
    } catch (error) {
      context.report(error);
    }
  };
  viewport.addEventListener("pointermove", onPointerMove);
  viewport.addEventListener("pointerup", onPointerUp);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener(
    "scroll",
    () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        renderWindow();
        positionInline();
      });
    },
    { passive: true },
  );
  viewport.addEventListener("keydown", (event) => {
    if (event.isComposing || (event.target as HTMLElement).closest("input,textarea,select")) return;
    if (drag && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      endDrag();
      announce("Date move cancelled.");
      return;
    }
    const row = current();
    if (!row) return;
    const index = rowIndex.get(row.id) ?? 0,
      modifier = event.ctrlKey || event.metaKey;
    let id = row.id,
      column = selectedColumn;
    if (event.key === "ArrowUp") id = rows[Math.max(0, index - 1)].id;
    else if (event.key === "ArrowDown") id = rows[Math.min(rows.length - 1, index + 1)].id;
    else if (event.key === "PageUp")
      id =
        rows[
          Math.max(
            0,
            index -
              Math.max(
                1,
                Math.floor((viewport.clientHeight - PLANNING_HEADER_HEIGHT) / PLANNING_ROW_HEIGHT),
              ),
          )
        ].id;
    else if (event.key === "PageDown")
      id =
        rows[
          Math.min(
            rows.length - 1,
            index +
              Math.max(
                1,
                Math.floor((viewport.clientHeight - PLANNING_HEADER_HEIGHT) / PLANNING_ROW_HEIGHT),
              ),
          )
        ].id;
    else if (event.key === "ArrowLeft") column = Math.max(0, column - 1);
    else if (event.key === "ArrowRight") column = Math.min(listMode ? 2 : 3, column + 1);
    else if (event.key === "Home") {
      column = 0;
      if (modifier) id = rows[0].id;
    } else if (event.key === "End") {
      column = listMode ? 2 : 3;
      if (modifier) id = rows.at(-1)!.id;
    } else if (event.key === " " && selectedColumn === 0) {
      event.preventDefault();
      event.stopPropagation();
      toggle(row.id);
      return;
    } else if (event.key === "Insert" && !modifier && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        if (row.summary) void openNodeForm("phase");
        else void openTaskPicker();
      }
      return;
    } else if (
      (event.key === "Delete" || event.key === "Backspace") &&
      !modifier &&
      !event.altKey
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat)
        void (event.key === "Delete" && event.shiftKey
          ? deleteSelectedEverywhere()
          : removeFromView());
      return;
    } else if (event.key === "F2" || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        if (event.shiftKey) void openDetails();
        else void openInline(row.id, selectedColumn);
      }
      return;
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      graphButton.focus();
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
    selectRow(id, column, true, true);
  });
  const resize = new ResizeObserver(() => {
    if (loaded && !disposed) {
      axisWindow = "";
      render();
    }
  });
  resize.observe(workspace);

  return {
    planning: true,
    beginDeletion: deletions.begin,
    observeDeletions: deletions.observe,
    setPendingEdits(state) {
      pendingEdits = state;
    },
    async load() {
      loaded = true;
      render();
    },
    update(next, nextProfile) {
      if (disposed || next.document.id !== modelId || isOlderSnapshot(next, snapshot)) return;
      if (profile !== nextProfile) {
        version = "";
        modelVersion = "";
        presentationVersion = "";
      }
      snapshot = next;
      profile = nextProfile;
      if (!pendingEdits) deletions.observe(next);
      render();
    },
    createNode(typeId) {
      const kind =
        planningNodeKind(
          profile.nodeTypes.find((type) => type.id === typeId),
          profile.id,
        ) ?? nativeKindForType(typeId);
      if (kind) void openNodeForm(kind);
      else
        announce("Tasks are canonical Sources. Use Add existing task or Create task in Sources.");
    },
    createRelationship(typeId) {
      const kind = planningRelationshipKind(
        profile.edgeTypes.find((type) => type.id === typeId),
        profile.id,
      );
      if (kind === "precedes" || kind === "requires" || kind === "relates") void openLink(kind);
      else if (kind === "contains") void openMove();
      else if (kind === "schedules") void editSelected();
    },
    editSelected: () => {
      void editSelected();
    },
    finishEditing,
    async dispatch(action) {
      const value = action as unknown as { kind: string; elementIds?: string[] };
      if (value.kind === "deleteElement" && value.elementIds) {
        await removeFromView(value.elementIds);
        return;
      }
      if (value.kind === "enableDefaultTools") callbacks.toolReset();
      else {
        announce("Use the planning toolbar for calendar and grouping changes.");
        callbacks.toolReset();
      }
    },
    async select(ids, options) {
      // Keep selection callbacks inside the caller's awaited navigation,
      // including a request to clear selection while an inline draft is open.
      if (inline && !(await finishEditing(false))) {
        if (!disposed) notifySelection(true);
        return;
      }
      if (disposed) return;
      const key = ids.find((id) => id.startsWith("node:")),
        entityId = key ? projection.nodes[key.slice(5)]?.entityId : undefined;
      if (!entityId) {
        const previous = selectedId && rowElements.get(selectedId);
        if (previous) {
          previous.element.classList.remove("is-selected");
          previous.element.setAttribute("aria-selected", "false");
          previous.cells.forEach((cell) => {
            cell.tabIndex = -1;
          });
        }
        selectedId = undefined;
        selectedColumn = 0;
        selectionExplicitlyCleared = true;
        selectionGeneration++;
        renderControls();
        notifySelection();
        decorationVersion = "";
        scheduleDecorations();
        return;
      }
      if (!byId.has(entityId)) {
        // Find uses view occurrence IDs and may point into a different scope.
        // Walk the canonical grouping edges once instead of rebuilding every scope.
        const containsTypes = new Set(
          profile.edgeTypes
            .filter((type) => planningRelationshipKind(type, profile.id) === "contains")
            .map((type) => type.id),
        );
        const parents = new Map<string, string[]>();
        for (const edge of Object.values(snapshot.document.relationships))
          if (containsTypes.has(edge.type)) {
            const values = parents.get(edge.targetId) ?? [];
            values.push(edge.sourceId);
            parents.set(edge.targetId, values);
          }
        const pending = [entityId],
          visited = new Set<string>(),
          candidates = new Set<string>();
        while (pending.length) {
          const id = pending.pop()!;
          if (visited.has(id)) continue;
          visited.add(id);
          if (
            scopes.some((scope) => scope.id === id) &&
            occurrenceByEntity.has(id) &&
            (!visible || visible.has(occurrenceByEntity.get(id)!))
          )
            candidates.add(id);
          pending.push(...(parents.get(id) ?? []));
        }
        const destination = scopes.find((scope) => candidates.has(scope.id));
        if (!destination) {
          announce(
            "This object is not grouped in a visible planning scope. Use Add existing task to include it, or open All model.",
          );
          return;
        }
        scopeId = destination.id;
        useHorizon = true;
        fitMode = true;
        render();
      }
      if (byId.has(entityId)) {
        let parent = byId.get(entityId)?.parentId,
          changed = false;
        const visited = new Set<string>();
        while (parent && !visited.has(parent)) {
          visited.add(parent);
          if (collapsed.delete(parent)) changed = true;
          parent = byId.get(parent)?.parentId;
        }
        if (changed) {
          collapseVersion++;
          render();
        }
        selectRow(entityId, 0, true, options?.center ?? true);
      }
    },
    setHighlights(ids) {
      const next = new Set(ids);
      if (sameSet(next, highlighted)) return;
      highlighted = next;
      for (const [id, dom] of rowElements)
        dom.element.classList.toggle(
          "is-highlighted",
          highlighted.has(occurrenceByEntity.get(id) ?? ""),
        );
    },
    async setVisibility(ids) {
      const next = ids ? new Set(ids) : undefined;
      if (sameSet(visible, next)) return;
      visible = next;
      visibilityVersion++;
      render();
    },
    zoom(multiplier) {
      setZoom(Math.max(0.5, Math.min(80, timeline.pixelsPerDay * multiplier)));
    },
    fit,
    center() {
      return {
        x: viewport.scrollLeft + viewport.clientWidth / 2,
        y: viewport.scrollTop + viewport.clientHeight / 2,
      };
    },
    position(event) {
      const box = viewport.getBoundingClientRect();
      return {
        x: event.clientX - box.left + viewport.scrollLeft,
        y: event.clientY - box.top + viewport.scrollTop,
      };
    },
    previewLink() {
      return [];
    },
    gestureState() {
      return drag ? "pan" : "idle";
    },
    cancelGesture() {
      if (!drag) return false;
      endDrag();
      return true;
    },
    startAutoConnect() {
      void openLink("precedes");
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
    geometryVersion(value) {
      return value.checksum === snapshot.checksum ? snapshotVersion(snapshot) : value;
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      loaded = false;
      context.idle.dispose();
      resize.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      endDrag();
      closeInline(false);
      modal?.close();
      deletions.dispose();
      rowElements.clear();
      countedDialogLabels.clear();
      host.replaceChildren();
      host.classList.remove("planning-editor", "is-list");
    },
  };
}
