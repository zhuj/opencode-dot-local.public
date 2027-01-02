import { resolveConnectionPreferences } from "../connection-preferences.js";
import {
  bodiesOverlap,
  containerMemberOccurrences,
  containerMovementOccurrences,
  isContainerType,
} from "../container-presentation.js";
import type {
  Bounds,
  EdgeRouting,
  ModelSnapshot,
  NodeOccurrence,
  NodeType,
  Operation,
  Point,
  Profile,
  ViewProjection,
} from "../contracts.js";
import { cloneSelection, reuseSelection, reverseRelationships } from "../editing.js";
import {
  embeddedContentDescriptor,
  structreeMarkdownOverride,
} from "../embedded-content/catalog.js";
import { edgeKey, nodeKey } from "../glsp/wire.js";
import { dependencyKeys, type LayoutFix, planLayoutFix } from "../layout-fixes.js";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
import { isDfdDataFlow } from "../packs/dfd.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { distributeSelection } from "../selection-distribution.js";
import { type ViewReferenceAddress, viewReferenceAddress } from "../view-references.js";
import { AUTO_CONNECTION_TYPE, type DiagramCanvas, type GridSettings } from "./canvas.js";
import { confirmAction } from "./confirm-dialog.js";
import {
  type ConnectionSettingsAction,
  type ConnectionSettingsDraft,
  type ConnectionSettingsTarget,
  ConnectionSettingsUI,
} from "./connection-settings-ui.js";
import { chooseContainerEdit, showContainerMembers } from "./container-dialog.js";
import { viewPreview } from "./diagram-preview.js";
import { EditHistory } from "./edit-history.js";
import { type EditorAction, EditorActionsDialog } from "./editor-actions.js";
import { moveOffset, nodeCenter, nudgeOffset } from "./grid.js";
import { createUuid } from "./id.js";
import type { IdleWorkScope } from "./idle-work.js";
import type { LayoutDialogInitial, LayoutDialogLaunch } from "./layout-ui.js";
import { NodeActionUI } from "./node-action-ui.js";
import { isConceptType } from "./object-conversion-state.js";
import { confirmRelationshipReversal } from "./reverse-preview.js";
import { enhanceSearchableSelect } from "./searchable-select.js";
import { StructreeLegend } from "./structree-legend.js";
import { typeSelectOptions } from "./type-select-options.js";
import { isDynamicView } from "./view-presentation.js";

interface EditorContext {
  idleWork: IdleWorkScope;
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  viewId(): string;
  projection?(): ViewProjection | undefined;
  visibleFilter?(): boolean;
  selection(): string[];
  canvas(): DiagramCanvas | undefined;
  ready(): boolean;
  pending?(): boolean;
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  deleteEverywhere?(
    entityIds: string[],
    relationshipIds: string[],
    base: ModelSnapshot,
  ): Promise<ModelSnapshot | undefined>;
  submitLive(
    operations: Operation[],
    base: ModelSnapshot,
    rebase: (latest: ModelSnapshot) => Operation[] | undefined,
  ): Promise<ModelSnapshot | undefined>;
  replaySubmit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  cancelEdit?(id: string): ModelSnapshot | undefined;
  deactivate(): Promise<void>;
  createNode(type: string | undefined, position: Point): Promise<void>;
  canCreateType?(type: NodeType): boolean;
  openView(viewId: string, modelId?: string): Promise<void>;
  openViewInNewWindow?(viewId: string, modelId?: string): void;
  openLayout?(initial?: LayoutDialogInitial, launch?: LayoutDialogLaunch): Promise<void> | void;
  reviewLayout?(): void;
  applyConnections(
    settings: ConnectionSettingsDraft,
    target: ConnectionSettingsTarget,
    action?: ConnectionSettingsAction,
  ): Promise<boolean>;
  canRetryConnections?(target: ConnectionSettingsTarget): boolean;
  sourceAction?(objectId: string): (() => Promise<void>) | undefined;
  openObjectMerge?(entityIds: string[]): Promise<void>;
  openObjectConversion?(entityIds: string[], mode: ObjectConversionMode): Promise<void>;
  generateView?(entityIds: string[]): Promise<void>;
  linkContext?(): Promise<void> | void;
  exportSvg?(): Promise<void> | void;
  exportMermaid?(): Promise<void> | void;
  expandView?(entityIds: string[]): Promise<void>;
  readMarkdownBody?(objectId: string, signal: AbortSignal): Promise<string | undefined>;
  beforeNodeAction?(): Promise<boolean>;
  editProperties?(objectId: string): Promise<void>;
  revealUsage?(objectId: string, viewId: string): Promise<void>;
  usage(objectId: string, anchor: HTMLElement): void;
  toolsChanged(): void;
  notify(message: string): void;
  report(error: unknown): void;
}
interface Clipboard {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  selection: string[];
  count: number;
}

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const control = (event: KeyboardEvent) => event.ctrlKey || event.metaKey;
const editable = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    'input, textarea, select, [contenteditable="true"], dialog[open], .information-panel',
  );

export class EditorUI {
  readonly history: EditHistory;
  private clipboard?: Clipboard;
  private inline?: {
    element: HTMLElement;
    input: HTMLTextAreaElement;
    base: ModelSnapshot;
    key: string;
    objectId: string;
    kind: "node" | "edge";
    captionProperty?: "verb" | "data";
    saving: boolean;
    save: HTMLButtonElement;
  };
  private menu = get("canvas-context-menu");
  private menuReturnFocus?: HTMLElement | SVGElement;
  private menuResolveReturnFocus?: () => HTMLElement | undefined;
  private menuTrigger?: HTMLElement;
  private menuGeneration = 0;
  private actionContext = "";
  private menuPoint?: Point;
  private menuBend = false;
  private preferredNodes = new Map<string, string>();
  private preferredEdges = new Map<string, string>();
  private deferredSelection?: { viewId: string; checksum: string; ids: string[]; center?: boolean };
  private readonly nodeActions: NodeActionUI;
  private readonly actions: EditorActionsDialog;
  private readonly connectionSettings: ConnectionSettingsUI;
  private readonly structreeLegend = new StructreeLegend();

  constructor(private context: EditorContext) {
    enhanceSearchableSelect(get<HTMLSelectElement>("connection-type"));
    this.history = new EditHistory(
      () => this.renderHistory(),
      (message) => context.notify(message),
      context.idleWork,
    );
    this.actions = new EditorActionsDialog({
      actions: () => this.commands(),
      scope: () => this.selectionSummary(),
      identity: () => this.actionIdentity(),
      invoke: (id) => this.invoke(id),
    });
    this.connectionSettings = new ConnectionSettingsUI({
      state: () => {
        const snapshot = this.context.snapshot(),
          view = this.view();
        return snapshot && view ? { snapshot, view } : undefined;
      },
      ready: () => this.context.ready(),
      filtered: () => this.context.visibleFilter?.() === true,
      canRetry: (target) => this.context.canRetryConnections?.(target) === true,
      apply: (settings, target, action) => this.context.applyConnections(settings, target, action),
      report: (error) => this.context.report(error),
      ...(context.openLayout
        ? {
            previewBalanced: (target: ConnectionSettingsTarget, current: () => boolean) =>
              this.context.openLayout!(
                { preset: "route", routingStrategy: "balanced" },
                {
                  isCurrent: () =>
                    current() &&
                    this.context.snapshot()?.document.id === target.modelId &&
                    this.context.viewId() === target.viewId,
                  beforeOpen: () => {
                    const menu = get<HTMLDetailsElement>("view-menu");
                    menu.open = false;
                    menu.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
                  },
                },
              ),
          }
        : {}),
    });
    this.nodeActions = new NodeActionUI({
      snapshot: () => this.context.snapshot(),
      profile: () => this.context.profile(),
      viewId: () => this.context.viewId(),
      filtered: () => this.context.visibleFilter?.() === true,
      ready: () => this.context.ready(),
      sourceAction: (id) => this.context.sourceAction?.(id),
      editProperties: context.editProperties ? (id) => this.context.editProperties!(id) : undefined,
      editLabel: (key) => this.editLabel(key),
      select: async (key) => {
        await this.context.canvas()?.select([key]);
      },
      remove: (fromModel) => this.remove(fromModel),
      revealUsage: context.revealUsage
        ? (id, viewId) => this.context.revealUsage!(id, viewId)
        : undefined,
      openView: (viewId, modelId) => this.context.openView(viewId, modelId),
      report: (error) => this.context.report(error),
      openViewInNewWindow: context.openViewInNewWindow
        ? (viewId, modelId) => this.context.openViewInNewWindow!(viewId, modelId)
        : undefined,
      openObjectMerge: context.openObjectMerge ? (ids) => context.openObjectMerge!(ids) : undefined,
      openObjectConversion: context.openObjectConversion
        ? (ids, mode) => context.openObjectConversion!(ids, mode)
        : undefined,
      generateView: context.generateView ? (ids) => context.generateView!(ids) : undefined,
      expandView: context.expandView ? (ids) => context.expandView!(ids) : undefined,
      readMarkdownBody: context.readMarkdownBody
        ? (id, signal) => context.readMarkdownBody!(id, signal)
        : undefined,
    });
    get("undo-edit").addEventListener("click", () => void this.replay("undo"));
    get("redo-edit").addEventListener("click", () => void this.replay("redo"));
    get("edit-menu-trigger").setAttribute("aria-controls", "editor-actions-dialog");
    get("edit-menu-trigger").setAttribute("aria-haspopup", "dialog");
    get("edit-menu-trigger").addEventListener("click", () => {
      this.menuPoint = undefined;
      this.menuBend = false;
      this.openActions();
    });
    for (const [id, open] of [
      ["layout-view", () => this.openLayoutMenu()],
      ["export-view", () => this.openExportMenu()],
    ] as const) {
      const trigger = get(id);
      trigger.setAttribute("aria-controls", this.menu.id);
      trigger.setAttribute("aria-haspopup", "menu");
      trigger.setAttribute("aria-expanded", "false");
      trigger.addEventListener("click", open);
      trigger.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          open();
          if (event.key === "ArrowUp")
            [...this.menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
              .at(-1)
              ?.focus();
        }
      });
    }
    get("edit-selected").addEventListener("click", () =>
      this.invoke(this.nodes().length === 1 ? "node-actions" : "edit-label"),
    );
    get("expand-selection").addEventListener("click", () => this.invoke("expand-view"));
    get("arrange-selection").addEventListener("click", () => this.invoke("arrange-selection"));
    get<HTMLSelectElement>("connection-type").addEventListener("change", (event) => {
      const profile = this.context.profile();
      if (profile)
        this.preferredEdges.set(
          `${profile.id}@${profile.version}`,
          (event.target as HTMLSelectElement).value,
        );
      this.context.toolsChanged();
    });
    const helpFilter = get<HTMLInputElement>("interaction-help-filter");
    const applyHelpFilter = () => {
      const terms = helpFilter.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let visible = 0;
      for (const term of get<HTMLDialogElement>("interaction-help").querySelectorAll("dt")) {
        const detail =
          term.nextElementSibling instanceof HTMLElement ? term.nextElementSibling : undefined;
        const text = `${term.textContent ?? ""} ${detail?.textContent ?? ""}`.toLowerCase();
        const show = !terms.length || terms.every((value) => text.includes(value));
        term.hidden = !show;
        if (detail) detail.hidden = !show;
        if (show) visible += 1;
      }
      get("interaction-help-empty").hidden = visible > 0;
    };
    helpFilter.addEventListener("input", applyHelpFilter);
    helpFilter.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && helpFilter.value) {
        event.preventDefault();
        helpFilter.value = "";
        applyHelpFilter();
      }
    });
    get("editor-help").addEventListener("click", () => {
      const dialog = get<HTMLDialogElement>("interaction-help");
      dialog.showModal();
      helpFilter.value = "";
      applyHelpFilter();
      get("interaction-help-title").focus({ preventScroll: true });
      dialog.scrollTop = 0;
    });
    get("close-interaction-help").addEventListener("click", () =>
      get<HTMLDialogElement>("interaction-help").close(),
    );
    for (const id of ["show-grid", "snap-to-grid"])
      get(id).addEventListener("click", () => {
        const button = get(id);
        button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
        this.context.canvas()?.refreshGrid();
        this.context.notify(
          id === "show-grid"
            ? `Grid ${this.grid().visible ? "visible" : "hidden"}.`
            : `Grid snapping ${this.grid().enabled ? "on" : "off"} for node centers and manual bends.`,
        );
      });
    get("grid-size").addEventListener("change", () => this.context.canvas()?.refreshGrid());
    window.addEventListener("keydown", (event) => this.keydown(event), { capture: true });
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !this.menu.hidden &&
          event.target instanceof Node &&
          !this.menu.contains(event.target) &&
          !this.menuTrigger?.contains(event.target)
        )
          this.closeMenu(false);
      },
      { capture: true },
    );
    window.addEventListener("resize", () => this.closeMenu(false));
    this.menu.addEventListener("keydown", (event) => {
      const buttons = [...this.menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const target =
        event.key === "ArrowDown"
          ? buttons[(index + 1) % buttons.length]
          : event.key === "ArrowUp"
            ? buttons[(index + buttons.length - 1) % buttons.length]
            : event.key === "Home"
              ? buttons[0]
              : event.key === "End"
                ? buttons.at(-1)
                : undefined;
      if (target) {
        event.preventDefault();
        target.focus();
      }
      if (event.key === "Escape" || event.key === "Tab") this.closeMenu(true);
    });
    get("canvas-host").addEventListener(
      "dblclick",
      (event) => {
        if (
          event.target instanceof Element &&
          event.target.closest(
            ".estimation-editor, .planning-editor, .modeling-editor, .lens-editor",
          )
        )
          return;
        if (this.context.canvas()?.gestureState() !== "idle") return;
        const target = event.target instanceof Element ? event.target : undefined;
        if (
          target?.closest(
            ".sprotty-routing-handle, .sprotty-resize-handle, [data-connection-candidate], [data-bend-index], [data-endpoint], .workspace-port",
          )
        )
          return;
        const item = target?.closest<SVGElement>("[data-node-id], [data-edge-id]");
        const key = item?.dataset.nodeId ?? item?.dataset.edgeId;
        if (key?.startsWith("node:")) {
          event.preventDefault();
          event.stopImmediatePropagation();
          void this.openNodeActions(key).catch(this.context.report);
          return;
        }
        if (!this.context.ready()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (key) {
          void this.context
            .canvas()
            ?.select([key])
            .then(() => this.editLabel(key));
        } else {
          const point = this.context.canvas()?.position(event);
          if (point) void this.context.createNode(this.defaultNodeType(), point);
        }
      },
      { capture: true },
    );
  }

  private async openNodeActions(key: string): Promise<void> {
    if (!(await this.preparePlan()) || this.context.canvas()?.gestureState() !== "idle") return;
    await this.context.canvas()?.select([key]);
    this.cancelLabel();
    this.closeMenu(false);
    this.nodeActions.open(key);
  }

  /** Read absolute layout/history only after pending canvas geometry is durable. */
  private async preparePlan(): Promise<boolean> {
    const modelId = this.context.snapshot()?.document.id;
    const viewId = this.context.viewId();
    const canvas = this.context.canvas();
    if (this.context.beforeNodeAction && !(await this.context.beforeNodeAction())) return false;
    // A navigation can complete while the same flush is awaited by two actions.
    return (
      this.context.ready() &&
      this.context.snapshot()?.document.id === modelId &&
      this.context.viewId() === viewId &&
      this.context.canvas() === canvas
    );
  }

  private view() {
    const snapshot = this.context.snapshot();
    const profile = this.context.profile();
    const viewId = this.context.viewId();
    // A deleted active view can disappear from the snapshot before its replacement canvas finishes opening.
    if (
      !snapshot ||
      !profile ||
      (viewId !== ALL_VIEW_ID && !Object.hasOwn(snapshot.document.views, viewId))
    )
      return;
    return this.context.projection?.() ?? projectView(snapshot.document, profile, viewId);
  }
  private keys(): string[] {
    const view = this.view();
    return this.context
      .selection()
      .filter((id) =>
        id.startsWith("node:")
          ? !!view?.nodes[id.slice(5)]
          : id.startsWith("edge:") && !!view?.edges[id.slice(5)],
      );
  }
  private nodes(): NodeOccurrence[] {
    const view = this.view();
    return this.keys().flatMap((id) =>
      id.startsWith("node:") && view?.nodes[id.slice(5)] ? [view.nodes[id.slice(5)]] : [],
    );
  }
  private edges() {
    const view = this.view();
    return this.keys().flatMap((id) =>
      id.startsWith("edge:") && view?.edges[id.slice(5)] ? [view.edges[id.slice(5)]] : [],
    );
  }

  defaultNodeType(): string | undefined {
    const profile = this.context.profile();
    const view = this.view();
    if (!profile || !view) return;
    const id = this.preferredNodes.get(`${profile.id}@${profile.version}`);
    const allowed = profile.viewTypes?.find((type) => type.id === view.viewTypeId)?.nodeTypes;
    const creatable = profile.nodeTypes.filter(
      (type) => this.context.canCreateType?.(type) !== false,
    );
    return (
      creatable.find((type) => type.id === id && (!allowed || allowed.includes(type.id)))?.id ??
      creatable.find((type) => !allowed || allowed.includes(type.id))?.id
    );
  }
  rememberType(kind: "node" | "edge", id: string): void {
    const profile = this.context.profile();
    if (!profile) return;
    (kind === "node" ? this.preferredNodes : this.preferredEdges).set(
      `${profile.id}@${profile.version}`,
      id,
    );
    if (kind === "node")
      this.preferredEdges.set(`${profile.id}@${profile.version}`, AUTO_CONNECTION_TYPE);
    this.render();
  }
  resetConnectionType(): void {
    const profile = this.context.profile();
    if (profile) this.preferredEdges.set(`${profile.id}@${profile.version}`, AUTO_CONNECTION_TYPE);
    const select = get<HTMLSelectElement>("connection-type");
    if ([...select.options].some((option) => option.value === AUTO_CONNECTION_TYPE))
      select.value = AUTO_CONNECTION_TYPE;
  }
  connectionType(): string | undefined {
    return get<HTMLSelectElement>("connection-type").value || undefined;
  }
  orthogonal(): boolean {
    return resolveConnectionPreferences(this.view()?.layout).connectionRouting === "perpendicular";
  }
  grid(): GridSettings {
    const value = Number(get<HTMLSelectElement>("grid-size").value);
    return {
      enabled: get("snap-to-grid").getAttribute("aria-pressed") === "true",
      visible: get("show-grid").getAttribute("aria-pressed") === "true",
      size: [10, 20, 40].includes(value) ? value : 20,
    };
  }
  private referencedView(key: string): ViewReferenceAddress | undefined {
    if (!key.startsWith("node:")) return;
    const node = this.view()?.nodes[key.slice(5)];
    const entity = node && this.context.snapshot()?.document.entities[node.entityId];
    const type =
      entity && this.context.profile()?.nodeTypes.find((type) => type.id === entity.type);
    const owner = this.context.snapshot()?.document.id;
    return type?.special === "view" && entity && owner
      ? viewReferenceAddress(entity, owner)
      : undefined;
  }

  private embeddedContent(key: string) {
    if (!key.startsWith("node:")) return;
    const node = this.view()?.nodes[key.slice(5)];
    const entity = node && this.context.snapshot()?.document.entities[node.entityId];
    const profile = this.context.profile();
    const type = entity && profile?.nodeTypes.find((type) => type.id === entity.type);
    return embeddedContentDescriptor(entity, type, profile?.id);
  }

  /** Shared by Ctrl/Cmd+click and the explicit context action. */
  async openReferencedView(key: string): Promise<void> {
    try {
      if (!(await this.preparePlan()) || this.context.canvas()?.gestureState() !== "idle") return;
      const destination = this.referencedView(key);
      if (destination) await this.context.openView(destination.viewId, destination.modelId);
    } catch (error) {
      this.context.report(error);
    }
  }

  private async referenceDisplay(display: "card" | "embed"): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot(),
      view = this.view(),
      selected = this.nodes(),
      node = selected[0];
    if (!base || !view || selected.length !== 1 || this.keys().length !== 1 || !node) return;
    const key = nodeKey(node.id),
      content = this.embeddedContent(key);
    if (structreeMarkdownOverride(content, view.layout?.structreeMarkdown)) return;
    if (!this.referencedView(key) && !content) return;
    const nodeHints = {
      [node.id]: { ...view.nodeHints?.[node.id], viewReferenceDisplay: display },
    };
    const entity = base.document.entities[node.entityId],
      profile = this.context.profile();
    const type = profile?.nodeTypes.find((type) => type.id === entity?.type);
    const container = isContainerType(type, profile?.id);
    const memberBottom =
      container && profile
        ? Math.max(
            0,
            ...containerMemberOccurrences(base.document, profile, view, node.id)
              .map((id) => view.nodes[id]!)
              .filter((member) => bodiesOverlap(node, member))
              .map((member) => member.y + member.height - node.y),
          )
        : 0;
    const circular = type?.shape === "diamond" || type?.shape === "ellipse";
    const scale =
      display === "embed"
        ? Math.max(1, 360 / node.width, 240 / node.height)
        : Math.min(1, 220 / node.width, 96 / node.height);
    const nodes = {
      [node.id]: {
        ...this.bounds(node),
        width: container
          ? Math.max(node.width, display === "embed" ? 420 : 0)
          : circular
            ? node.width * scale
            : display === "embed"
              ? Math.max(360, node.width)
              : Math.min(220, node.width),
        height: container
          ? Math.max(node.height, display === "embed" ? memberBottom + 260 : 0)
          : circular
            ? node.height * scale
            : display === "embed"
              ? Math.max(240, node.height)
              : Math.min(96, node.height),
      },
    };
    await this.context.submit(
      [{ kind: "updateViewLayout", viewId: view.id, nodeHints, nodes }],
      base,
    );
  }

  private selectedContainer(): NodeOccurrence | undefined {
    const nodes = this.nodes(),
      snapshot = this.context.snapshot(),
      profile = this.context.profile();
    if (nodes.length !== 1 || !snapshot || !profile) return;
    const entity = snapshot.document.entities[nodes[0].entityId];
    return isContainerType(
      profile.nodeTypes.find((type) => type.id === entity?.type),
      profile.id,
    )
      ? nodes[0]
      : undefined;
  }

  private async editMembership(remove = false, containerOccurrenceId?: string): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot(),
      profile = this.context.profile(),
      view = this.view();
    if (!base || !profile || !view) return;
    const plan = await chooseContainerEdit(base, profile, view, {
      remove,
      containerOccurrenceId,
      ...(!containerOccurrenceId
        ? { memberOccurrenceIds: this.nodes().map((node) => node.id) }
        : {}),
    });
    if (
      plan &&
      this.context.snapshot()?.document.id === base.document.id &&
      this.context.viewId() === view.id
    ) {
      const saved = await this.context.submit(plan.operations, base);
      if (saved) this.context.notify(plan.summary);
    }
  }

  private async selectContainerMembers(): Promise<void> {
    const snapshot = this.context.snapshot(),
      profile = this.context.profile(),
      view = this.view(),
      container = this.selectedContainer();
    if (snapshot && profile && view && container)
      await this.context
        .canvas()
        ?.select(
          containerMemberOccurrences(snapshot.document, profile, view, container.id).map(nodeKey),
        );
  }

  private async prepareContainerMovement(): Promise<void> {
    if (!(await this.preparePlan())) return;
    const snapshot = this.context.snapshot(),
      profile = this.context.profile(),
      view = this.view(),
      container = this.selectedContainer();
    if (!snapshot || !profile || !view || !container) return;
    const members = containerMovementOccurrences(snapshot.document, profile, view, container.id);
    await this.context.canvas()?.select([container.id, ...members].map(nodeKey));
    this.context.notify(
      "Container and " +
        members.length +
        " visible member appearances selected. Drag the selection or use arrow keys to move them together.",
    );
  }

  private async toggleMembershipRelations(): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot(),
      profile = this.context.profile(),
      view = this.view(),
      container = this.selectedContainer();
    if (!base || !profile || !view || !container) return;
    showContainerMembers(base, profile, view, container.id);
    await this.context.submit(
      [
        {
          kind: "updateViewLayout",
          viewId: view.id,
          nodeHints: {
            [container.id]: {
              ...view.nodeHints?.[container.id],
              showMembership: !view.nodeHints?.[container.id]?.showMembership,
            },
          },
        },
      ],
      base,
    );
  }

  render(): void {
    const snapshot = this.context.snapshot();
    const profile = this.context.profile();
    const view = this.view();
    this.connectionSettings.render();
    this.structreeLegend.render(profile);
    const actionContext = this.actionIdentity();
    if (this.actionContext !== actionContext) {
      this.closeMenu(false);
      this.actions.close();
      this.actionContext = actionContext;
    } else this.actions.refresh();
    get("editing-toolbar").hidden = !snapshot;
    if (snapshot) this.history.observe(snapshot);
    const select = get<HTMLSelectElement>("connection-type");
    const selected = profile && this.preferredEdges.get(`${profile.id}@${profile.version}`);
    const allowed = profile?.viewTypes?.find((type) => type.id === view?.viewTypeId)?.edgeTypes;
    const options =
      profile?.edgeTypes.filter((type) => !allowed || allowed.includes(type.id)) ?? [];
    const signature = options.map((type) => type.id).join("|");
    if (select.dataset.options !== signature) {
      select.replaceChildren(
        new Option("Auto · choose endpoints first", AUTO_CONNECTION_TYPE),
        ...typeSelectOptions(options, { kind: "edge", fallbackSystemLabel: profile?.label }),
      );
      select.dataset.options = signature;
      select.value =
        selected && options.some((type) => type.id === selected) ? selected : AUTO_CONNECTION_TYPE;
    }
    select.value =
      selected && options.some((type) => type.id === selected) ? selected : AUTO_CONNECTION_TYPE;
    select.disabled = !this.context.ready() || !options.length;
    get<HTMLButtonElement>("edit-menu-trigger").disabled = !this.context.ready();
    get<HTMLButtonElement>("auto-edge").disabled = !this.context.ready();
    get<HTMLButtonElement>("layout-view").disabled = !this.context.ready();
    get<HTMLButtonElement>("export-view").disabled = !snapshot || !profile;
    const keys = this.keys(),
      nodes = this.nodes();
    get("selected-actions").hidden = !keys.length;
    const summary = this.selectionSummary();
    get("selection-summary").textContent = summary;
    get("selection-summary").dataset.compactLabel =
      snapshot &&
      view &&
      (isDynamicView(snapshot.document, view.id) || this.context.visibleFilter?.())
        ? "Selected"
        : String(keys.length);
    const selectionTrigger = get("selected-actions").querySelector("summary");
    selectionTrigger?.setAttribute("aria-label", `Selection actions: ${summary}`);
    selectionTrigger?.setAttribute("title", `Selection actions: ${summary}`);
    const edit = get<HTMLButtonElement>("edit-selected");
    edit.hidden = keys.length !== 1;
    edit.disabled = !this.context.ready();
    const expand = get<HTMLButtonElement>("expand-selection");
    expand.hidden = !nodes.length || !view || view.all || !this.context.expandView;
    expand.disabled = !this.context.ready();
    const arrange = get<HTMLButtonElement>("arrange-selection");
    arrange.hidden = !nodes.length || !this.context.openLayout;
    arrange.disabled = !this.context.ready();
    const arrangeLabel = nodes.length === 1 ? "Arrange from here…" : "Arrange selection…";
    const arrangeText = arrange.querySelector(".toolbar-command-label");
    if (arrangeText) arrangeText.textContent = arrangeLabel;
    arrange.title = arrangeLabel;
    arrange.setAttribute("aria-label", arrangeLabel);
    if (this.inline && this.inline.base.checksum !== snapshot?.checksum && !this.inline.saving) {
      const draft = this.inline;
      const object =
        snapshot &&
        (draft.kind === "node"
          ? snapshot.document.entities[draft.objectId]
          : snapshot.document.relationships[draft.objectId]);
      const before =
        draft.kind === "node"
          ? draft.base.document.entities[draft.objectId]
          : draft.base.document.relationships[draft.objectId];
      const presentId =
        draft.kind === "node"
          ? view?.nodes[draft.key.slice(5)]?.entityId
          : view?.edges[draft.key.slice(5)]?.relationshipId;
      if (!object || presentId !== draft.objectId || object.type !== before?.type || !snapshot)
        this.cancelLabel();
      else {
        const oldText = draft.captionProperty
          ? String(before?.properties[draft.captionProperty] ?? "")
          : (before?.label ?? "");
        const text = draft.captionProperty
          ? String(object.properties[draft.captionProperty] ?? "")
          : (object.label ?? "");
        if (draft.input.value === oldText) {
          const { selectionStart, selectionEnd, selectionDirection } = draft.input;
          draft.input.value = text;
          draft.input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
        }
        draft.base = snapshot;
        draft.save.disabled = false;
        draft.element.querySelector<HTMLElement>('[role="status"]')!.textContent = "";
      }
    }
    this.renderHistory();
    this.nodeActions.refresh();
  }
  rendered(checksum: string): void {
    const pending = this.deferredSelection;
    if (pending && pending.viewId === this.context.viewId() && pending.checksum === checksum) {
      this.deferredSelection = undefined;
      void this.context
        .canvas()
        ?.select(pending.ids, { center: pending.center })
        .catch(this.context.report);
    }
  }
  viewChanging(modelId: string): void {
    this.closeMenu(false);
    this.actions.close();
    this.cancelLabel();
    this.nodeActions.close();
    this.deferredSelection = undefined;
    this.resetConnectionType();
    if (modelId !== this.context.snapshot()?.document.id) this.history.reset();
  }
  flushConnectionSettings(): Promise<boolean> {
    return this.connectionSettings.flush();
  }
  hasUnsettledConnectionSettings(): boolean {
    return this.connectionSettings.hasUnsettled();
  }
  private renderHistory(): void {
    const undo = get<HTMLButtonElement>("undo-edit");
    const redo = get<HTMLButtonElement>("redo-edit");
    undo.disabled = !this.context.ready() || !this.history.canUndo;
    redo.disabled = !this.context.ready() || !this.history.canRedo;
    undo.title = `Undo ${this.history.undoLabel} (Ctrl+Z)`;
    redo.title = `Redo ${this.history.redoLabel} (Ctrl+Shift+Z)`;
  }
  private async replay(direction: "undo" | "redo"): Promise<void> {
    try {
      if (!(await this.preparePlan())) return;
      this.cancelLabel();
      await this.context.deactivate();
      const current = this.context.snapshot();
      const profile = this.context.profile();
      if (!current || !profile || !this.context.ready()) return;
      await this.history.replay(
        direction,
        current,
        profile,
        this.context.replaySubmit,
        this.context.cancelEdit,
      );
    } catch (error) {
      this.context.report(error);
    }
  }
  private run(action: () => void | Promise<unknown>): void {
    try {
      void Promise.resolve(action()).catch(this.context.report);
    } catch (error) {
      this.context.report(error);
    }
  }
  private focusCanvas(): void {
    get("canvas-host").querySelector<SVGElement>("svg.sprotty-graph")?.focus();
  }

  private actionIdentity(): string {
    const view = this.view();
    return JSON.stringify([
      this.context.snapshot()?.document.id,
      this.context.viewId(),
      this.keys()
        .map((key) => [
          key,
          key.startsWith("node:")
            ? view?.nodes[key.slice(5)]?.entityId
            : view?.edges[key.slice(5)]?.relationshipId,
        ])
        .sort(),
    ]);
  }

  private selectionSummary(): string {
    const nodes = this.nodes(),
      edges = this.edges(),
      view = this.view(),
      snapshot = this.context.snapshot();
    if (!nodes.length && !edges.length) return "Current view";
    const hideCounts =
      snapshot &&
      view &&
      (isDynamicView(snapshot.document, view.id) || this.context.visibleFilter?.());
    const parts = [
      nodes.length
        ? hideCounts
          ? nodes.length === 1
            ? "Node"
            : "Nodes"
          : `${nodes.length} node${nodes.length === 1 ? "" : "s"}`
        : "",
      edges.length
        ? hideCounts
          ? edges.length === 1
            ? "Relationship"
            : "Relationships"
          : `${edges.length} relationship${edges.length === 1 ? "" : "s"}`
        : "",
    ];
    return `${parts.filter(Boolean).join(" · ")} selected`;
  }

  private invoke(id: string): void {
    const action = this.commands().find((item) => item.id === id);
    if (action && !action.disabled) this.run(action.run);
  }
  private openActions(query = ""): void {
    const returnFocus = this.menu.hidden ? undefined : this.menuReturnFocus;
    this.closeMenu(false);
    this.actions.show(query, returnFocus);
  }
  private openLayoutMenu(): void {
    const trigger = get("layout-view");
    if (!this.menu.hidden && this.menuTrigger === trigger) {
      this.closeMenu(true);
      return;
    }
    this.menuPoint = undefined;
    this.menuBend = false;
    const actions = this.commands();
    const ids = ["layout-hierarchy", "layout-live", "layout-route", "layout-advanced"];
    ids.push(
      "layout-review",
      ...actions.filter((a) => a.group === "Layout fixes").map((a) => a.id),
    );
    const rect = trigger.getBoundingClientRect();
    this.openMenu(
      ids.flatMap((id) => actions.filter((item) => item.id === id)),
      rect.left,
      rect.bottom + 4,
      trigger,
      trigger,
      "Layout",
    );
  }
  private openExportMenu(): void {
    const trigger = get("export-view");
    if (!this.menu.hidden && this.menuTrigger === trigger) {
      this.closeMenu(true);
      return;
    }
    this.menuPoint = undefined;
    this.menuBend = false;
    const rect = trigger.getBoundingClientRect();
    this.openMenu(
      this.commands().filter((item) => item.group === "Export"),
      rect.left,
      rect.bottom + 4,
      trigger,
      trigger,
      "Export",
    );
  }

  async contextMenu(
    event: MouseEvent,
    target: { id?: string; position: Point; bend?: boolean },
  ): Promise<void> {
    if (!this.context.ready()) return;
    event.preventDefault();
    if (target.id && !this.keys().includes(target.id))
      await this.context.canvas()?.select([target.id]);
    this.menuPoint = target.position;
    this.menuBend = !!target.bend;
    this.openMenu(
      this.contextCommands(),
      event.clientX,
      event.clientY,
      get("canvas-host").querySelector<SVGElement>("svg.sprotty-graph") ?? undefined,
    );
  }
  openExternalMenu(
    items: EditorAction[],
    options: {
      x: number;
      y: number;
      returnFocus: HTMLElement;
      resolveReturnFocus?(): HTMLElement | undefined;
      title: string;
      invoke(id: string): void;
    },
  ): () => void {
    this.actions.close();
    this.openMenu(
      items,
      options.x,
      options.y,
      options.returnFocus,
      undefined,
      options.title,
      options.invoke,
      options.resolveReturnFocus,
    );
    const generation = this.menuGeneration;
    return () => {
      if (this.menuGeneration === generation) this.closeMenu(false);
    };
  }
  private openMenu(
    items: EditorAction[],
    x: number,
    y: number,
    returnFocus?: HTMLElement | SVGElement,
    trigger?: HTMLElement,
    title = this.selectionSummary(),
    invoke?: (id: string) => void,
    resolveReturnFocus?: () => HTMLElement | undefined,
  ): void {
    this.closeMenu(false);
    const generation = this.menuGeneration;
    const active = returnFocus ?? document.activeElement;
    if (
      (active instanceof HTMLElement || active instanceof SVGElement) &&
      active !== document.body &&
      !this.menu.contains(active)
    )
      this.menuReturnFocus = active;
    this.menuResolveReturnFocus = resolveReturnFocus;
    this.menuTrigger = trigger;
    this.menu.replaceChildren();
    this.menu.setAttribute("aria-label", title);
    const heading = document.createElement("div");
    heading.className = "context-menu-title";
    heading.textContent = title;
    this.menu.append(heading);
    const groups = new Map<string, HTMLElement>();
    let descriptionIndex = 0;
    for (const item of items) {
      let group = groups.get(item.group);
      if (!group) {
        group = document.createElement("div");
        group.className = "context-menu-group";
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", item.group);
        if (title !== item.group) {
          const label = document.createElement("span");
          label.className = "context-menu-group-label";
          label.textContent = item.group;
          label.setAttribute("aria-hidden", "true");
          group.append(label);
        }
        groups.set(item.group, group);
        this.menu.append(group);
      }
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.tabIndex = -1;
      button.dataset.actionId = item.id;
      button.disabled = !!item.disabled;
      button.classList.toggle("destructive", !!item.danger);
      if (item.description) button.title = item.description;
      const label = document.createElement("span");
      label.textContent = item.label;
      if (invoke && item.disabled && item.description) {
        const copy = document.createElement("span");
        copy.className = "context-menu-item-copy";
        const description = document.createElement("small");
        description.textContent = item.description;
        description.id = `context-menu-description-${generation}-${descriptionIndex++}`;
        button.setAttribute("aria-label", item.label);
        button.setAttribute("aria-describedby", description.id);
        copy.append(label, description);
        button.append(copy);
      } else button.append(label);
      if (item.shortcut) {
        const key = document.createElement("kbd");
        key.textContent = item.shortcut;
        button.append(key);
      }
      button.addEventListener("click", () => {
        if (generation !== this.menuGeneration) return;
        this.closeMenu(false);
        if (invoke) invoke(item.id);
        else if (
          ["open-more-actions", "open-align-actions", "open-connection-actions"].includes(item.id)
        )
          this.run(item.run);
        else this.invoke(item.id);
      });
      group.append(button);
    }
    this.menu.hidden = false;
    trigger?.setAttribute("aria-expanded", "true");
    this.menu.style.left = `${Math.max(8, Math.min(x, innerWidth - this.menu.offsetWidth - 8))}px`;
    this.menu.style.top = `${Math.max(8, Math.min(y, innerHeight - this.menu.offsetHeight - 8))}px`;
    this.menu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }
  private closeMenu(focus: boolean): void {
    this.menuGeneration++;
    const restore = focus || this.menu.contains(document.activeElement);
    const returnFocus = restore
      ? (this.menuResolveReturnFocus?.() ?? this.menuReturnFocus)
      : undefined;
    this.menuResolveReturnFocus = undefined;
    this.menuReturnFocus = undefined;
    this.menu.hidden = true;
    this.menuTrigger?.setAttribute("aria-expanded", "false");
    this.menuTrigger = undefined;
    if (restore) {
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      else this.focusCanvas();
    }
  }

  private contextCommands(): EditorAction[] {
    const keys = this.keys(),
      nodes = this.nodes(),
      edges = this.edges(),
      view = this.view();
    const available = this.commands();
    const ids = this.menuBend ? ["delete-bend"] : [];
    if (keys.length) {
      if (keys.length === 1) ids.push(nodes.length ? "node-actions" : "edit-label");
      ids.push("copy");
      if (keys.length > 1) ids.push("duplicate");
      if (nodes.length) {
        ids.push(
          "open-reference",
          "open-reference-new-window",
          "embed-reference",
          "card-reference",
          "link-context",
          "expand-view",
          "generate-concept",
          "convert-concepts",
          "merge",
          "arrange-selection",
          "add-members",
          "remove-members",
          "move-to-container",
          "move-with-members",
          "select-members",
          "show-membership",
        );
        if (nodes.length > 1) ids.push("open-align-actions");
        ids.push(
          nodes.every((node) => view?.nodeHints?.[node.id]?.pinned) ? "unpin-nodes" : "pin-nodes",
        );
      } else if (edges.length) ids.push("reverse", "open-connection-actions");
      ids.push("remove-view");
    } else
      ids.push(
        "paste",
        "select-all",
        "create-node",
        "fill-view",
        "layout-hierarchy",
        "layout-route",
        "layout-review",
      );
    ids.push("export-svg", "export-mermaid", "open-more-actions");
    const extra: EditorAction[] = [
      {
        id: "open-align-actions",
        label: "Align and distribute…",
        group: "Arrange",
        run: () => this.openActions("align"),
      },
      {
        id: "open-connection-actions",
        label: "Connection style…",
        group: "Connections",
        run: () => this.openActions("connections"),
      },
      {
        id: "open-more-actions",
        label: "More actions…",
        group: "More",
        shortcut: "Ctrl K",
        run: () => this.openActions(),
      },
    ];
    return ids.flatMap((id) => [...available, ...extra].filter((action) => action.id === id));
  }

  private commands(): EditorAction[] {
    const keys = this.keys(),
      nodes = this.nodes(),
      edges = this.edges(),
      view = this.view();
    const snapshot = this.context.snapshot(),
      item = keys[0];
    const objectId = item?.startsWith("node:")
      ? view?.nodes[item.slice(5)]?.entityId
      : item?.startsWith("edge:")
        ? view?.edges[item.slice(5)]?.relationshipId
        : undefined;
    const source = objectId && this.context.sourceAction?.(objectId);
    const hasSource = [
      ...nodes.map((node) => node.entityId),
      ...edges.map((edge) => edge.relationshipId),
    ].some((id) => this.context.sourceAction?.(id));
    const commands: EditorAction[] = [];
    const add = (
      id: string,
      label: string,
      group: string,
      run: EditorAction["run"],
      extra: Partial<EditorAction> = {},
    ) => commands.push({ id, label, group, run, ...extra });
    add("undo", "Undo", "Edit", () => this.replay("undo"), {
      shortcut: "Ctrl Z",
      disabled: !this.history.canUndo,
    });
    add("redo", "Redo", "Edit", () => this.replay("redo"), {
      shortcut: "Ctrl Shift Z",
      disabled: !this.history.canRedo,
    });
    if (keys.length === 1) {
      if (nodes.length)
        add(
          "node-actions",
          source ? "Edit source properties…" : "Edit properties and details…",
          "Edit",
          () => this.openNodeActions(keys[0]),
          { keywords: "node actions info", shortcut: "Double-click" },
        );
      add("edit-label", source ? "Edit source" : "Edit label", "Edit", () => this.editLabel(), {
        shortcut: "F2",
      });
    }
    if (keys.length) {
      add("copy", "Copy objects", "Edit", () => this.copy(), {
        shortcut: "Ctrl C",
        keywords: "clipboard",
      });
      if (!view?.all)
        add("cut", "Cut from view", "Edit", () => this.cut(), {
          shortcut: "Ctrl X",
          keywords: "clipboard",
        });
      add("duplicate", "Duplicate as new objects", "Edit", () => this.duplicate(), {
        shortcut: "Ctrl D",
        keywords: "clipboard copy",
        disabled: hasSource,
        description: hasSource
          ? "Create a new source in its owning editor; Copy and Paste can reuse this identity."
          : "Create independent objects and internal relationships with new IDs.",
      });
    }
    add("paste", "Paste shared objects", "Edit", () => this.paste(this.menuPoint), {
      shortcut: "Ctrl V",
      disabled: !this.clipboard,
      keywords: "clipboard reuse move",
      description: this.clipboard
        ? "Place the same objects and relationships in this view. Their identities stay shared."
        : "Copy objects first.",
    });
    add("paste-new", "Paste as new objects", "Edit", () => this.paste(this.menuPoint, true), {
      disabled: !this.clipboard,
      keywords: "clipboard duplicate independent",
      description:
        "Create independent objects with new IDs. Source projections must be reused or created in their owning editor.",
    });
    add("select-all", "Select all", "Selection", () => this.selectAll(), { shortcut: "Ctrl A" });
    if (keys.length)
      add("select-same", "Select same types", "Selection", () => this.selectSimilar(), {
        shortcut: "Ctrl Shift A",
      });
    if (nodes.length)
      add("select-neighbors", "Select neighbors", "Selection", () => this.selectNeighbors());
    if (this.menuBend)
      add(
        "delete-bend",
        "Delete bend",
        "Edit",
        () => {
          this.context.canvas()?.deleteSelectedBend();
        },
        { shortcut: "Delete" },
      );
    if (keys.length === 1 && objectId)
      add("info", "Info…", "Explore", () => this.context.usage(objectId, get("edit-menu-trigger")));
    if (keys.length === 1 && nodes.length === 1) {
      const destination = this.referencedView(keys[0]);
      if (destination) {
        add(
          "open-reference",
          "Open referenced view",
          "Explore",
          () => this.openReferencedView(keys[0]),
          { shortcut: "Ctrl/Cmd+click" },
        );
        if (this.context.openViewInNewWindow)
          add(
            "open-reference-new-window",
            "Open referenced view in new window",
            "Explore",
            () => this.context.openViewInNewWindow!(destination.viewId, destination.modelId),
            { description: "Keep this view open and open the referenced view in another window." },
          );
      }
      const content = this.embeddedContent(keys[0]);
      if (
        (destination || content) &&
        !structreeMarkdownOverride(content, view?.layout?.structreeMarkdown)
      ) {
        const embedded = view?.nodeHints?.[nodes[0].id]?.viewReferenceDisplay === "embed";
        add(
          embedded ? "card-reference" : "embed-reference",
          embedded
            ? "Show reference as card"
            : content
              ? "View embedded content"
              : "Embed read-only view",
          "View",
          () => this.referenceDisplay(embedded ? "card" : "embed"),
          {
            description: content
              ? "Show the source content and subsystem details inside this occurrence."
              : "Change this occurrence only. The target view and its objects retain their identities.",
          },
        );
      }
    }
    if (nodes.length) {
      if (this.context.linkContext)
        add("link-context", "Link design context…", "Explore", () => this.context.linkContext!());
      const container = this.selectedContainer();
      if (container) {
        add("add-members", "Add members…", "Membership", () =>
          this.editMembership(false, container.id),
        );
        add("remove-members", "Remove membership…", "Membership", () =>
          this.editMembership(true, container.id),
        );
        add("select-members", "Select members", "Membership", () => this.selectContainerMembers());
        add(
          "move-with-members",
          "Move container with visible members",
          "Arrange",
          () => this.prepareContainerMovement(),
          {
            description:
              "Select this frame and its visible assigned contents for drag or keyboard movement.",
          },
        );
        add(
          "show-membership",
          view?.nodeHints?.[container.id]?.showMembership
            ? "Hide membership connectors / inspect…"
            : "Show membership relations…",
          "Membership",
          () => this.toggleMembershipRelations(),
          {
            description:
              "Inspect source-backed membership and its provenance. Drag or arrow keys move visible members; Alt drag moves the frame.",
          },
        );
      }
      add(
        "move-to-container",
        "Move to group or pool…",
        "Membership",
        () => this.editMembership(),
        {
          description:
            "Explicitly change membership after validation. Dragging or resizing frames only changes layout.",
        },
      );
      if (!container)
        add("remove-members", "Remove membership…", "Membership", () => this.editMembership(true));
      if (this.context.expandView && view && !view.all)
        add(
          "expand-view",
          "Expand view…",
          "Explore",
          () => this.context.expandView!([...new Set(nodes.map((node) => node.entityId))]),
          { keywords: "neighbors related existing nodes edges" },
        );
      if (this.context.generateView)
        add("generate-view", "Generate view from selection…", "Explore", () =>
          this.context.generateView!([...new Set(nodes.map((node) => node.entityId))]),
        );
      if (this.context.openObjectConversion) {
        const ids = [...new Set(nodes.map((node) => node.entityId))],
          profile = this.context.profile();
        add(
          "generate-concept",
          "Generate equivalent concept…",
          "Explore",
          () => this.context.openObjectConversion!(ids, "equivalent-concept"),
          {
            description:
              "Create a universal concept for each selected object and link it with is-the-same.",
            keywords: "identity equivalent is-same universal concept",
          },
        );
        if (
          snapshot &&
          profile &&
          ids.every((id) => isConceptType(profile, snapshot.document.entities[id]?.type))
        )
          add(
            "convert-concepts",
            "Convert concepts / create specialized copies…",
            "Explore",
            () => this.context.openObjectConversion!(ids, "in-place"),
            {
              description:
                "Review target types, explicit relationship mappings and all affected views before applying.",
              keywords: "convert type specialize copy related merge",
            },
          );
      }
      if (this.context.openObjectMerge)
        add(
          "merge",
          new Set(nodes.map((node) => node.entityId)).size > 1
            ? "Merge selected objects…"
            : "Equivalence & merge…",
          "Explore",
          () => this.context.openObjectMerge!([...new Set(nodes.map((node) => node.entityId))]),
        );
      add("pin-nodes", "Pin selected nodes", "Arrange", () => this.pinSelected(true), {
        disabled: nodes.every((node) => view?.nodeHints?.[node.id]?.pinned),
        keywords: "lock protect position",
      });
      add("unpin-nodes", "Unpin selected nodes", "Arrange", () => this.pinSelected(false), {
        disabled: nodes.every((node) => !view?.nodeHints?.[node.id]?.pinned),
        keywords: "unlock position",
      });
      if (this.context.openLayout) {
        add(
          "arrange-selection",
          nodes.length === 1 ? "Arrange from here…" : "Arrange selected nodes…",
          "Arrange",
          () =>
            this.context.openLayout!({
              preset: "hierarchy",
              scope: nodes.length === 1 ? "all" : "selection",
              useSelectionAsRoots: nodes.length === 1,
            }),
          { keywords: "layout hierarchy root tidy" },
        );
        add(
          "route-selection",
          "Route connections for selected nodes…",
          "Arrange",
          () => this.context.openLayout!({ preset: "route", scope: "selection" }),
          { keywords: "edges tidy routing" },
        );
      }
      const profile = this.context.profile();
      const architecture =
        profile &&
        snapshot &&
        view &&
        !view.all &&
        nodes.every((node) => {
          const type = snapshot.document.entities[node.entityId]?.type;
          return (
            (profile.nodeTypes.find((t) => t.id === type)?.systemId ?? profile.id) === "archimate4"
          );
        });
      if (architecture) {
        const fix = (action: LayoutFix, title: string) =>
          add(action, `${title}…`, "Layout fixes", () => this.previewFix(action, title));
        if (nodes.length > 1) {
          fix("size-peers", "Match peer sizes");
          fix("align-domains", "Align by domain and aspect");
          fix("straighten-path", "Straighten Triggering path");
          fix("reduce-crossings", "Reduce crossings");
          fix("capability-tiles", "Arrange capability tiles");
          fix("nest-members", "Nest by recorded ownership");
        } else {
          fix("tidy-container", "Tidy container contents");
          fix("fit-container", "Fit container to contents");
        }
        fix("repair-connections", "Repair automatic connections");
        add("highlight-dependencies", "Highlight dependencies", "Layout fixes", () => {
          const ids = nodes.map((node) => node.id);
          const keys = dependencyKeys(snapshot.document, profile, view.id, ids);
          void this.context.canvas()?.select(keys);
        });
      }
      if (nodes.length > 1)
        for (const [mode, label] of [
          ["left", "Align left"],
          ["center", "Align centers"],
          ["right", "Align right"],
          ["top", "Align top"],
          ["middle", "Align middles"],
          ["bottom", "Align bottom"],
        ] as const) {
          add(`align-${mode}`, label, "Align and distribute", () => this.align(mode));
        }
      if (nodes.length > 2) {
        add("distribute-x", "Distribute horizontally", "Align and distribute", () =>
          architecture
            ? this.previewFix("distribute-x", "Distribute horizontally")
            : this.distribute("x"),
        );
        add("distribute-y", "Distribute vertically", "Align and distribute", () =>
          architecture
            ? this.previewFix("distribute-y", "Distribute vertically")
            : this.distribute("y"),
        );
      }
      add("fit-labels", "Fit nodes to labels", "Arrange", () => this.fitLabels(), {
        keywords: "resize text size",
      });
    }
    if (this.context.reviewLayout)
      add("layout-review", "Review layout", "Layout", () => this.context.reviewLayout!(), {
        disabled: !view,
        keywords: "readability review crossings alignment overlaps",
      });
    if (this.context.openLayout) {
      add(
        "layout-hierarchy",
        "Tidy hierarchy…",
        "Layout",
        () => this.context.openLayout!({ preset: "hierarchy", scope: "all" }),
        { keywords: "arrange tree levels readable" },
      );
      add(
        "layout-live",
        "Live hierarchy…",
        "Layout",
        () => this.context.openLayout!({ preset: "flow", scope: "all", live: true }),
        { keywords: "dynamic directed force" },
      );
      add(
        "layout-route",
        "Route connections…",
        "Layout",
        () => this.context.openLayout!({ preset: "route", scope: "all" }),
        {
          keywords: "tidy edges routing",
          description: "Keep node positions and tidy their connections.",
        },
      );
      add(
        "layout-advanced",
        "All layout options…",
        "Layout",
        () => this.context.openLayout!({ preset: "advanced" }),
        { keywords: "algorithm schematic layered radial circle grid" },
      );
    }
    if (this.context.exportSvg)
      add("export-svg", "Export SVG", "Export", () => this.context.exportSvg!(), {
        disabled: !view,
        keywords: "download vector image picture",
        description:
          "Download the current visible view as an SVG image, including its node positions and routes.",
      });
    if (this.context.exportMermaid)
      add("export-mermaid", "Export Mermaid…", "Export", () => this.context.exportMermaid!(), {
        keywords: "download diagram source",
        description: "Review the source scope and representation before downloading Mermaid.",
      });
    if (edges.length) {
      add("reverse", "Reverse shared relationships…", "Connections", () => this.reverse(), {
        shortcut: "Ctrl R",
        disabled: edges.some((edge) => this.context.sourceAction?.(edge.relationshipId)),
        description: "Preview the changed meaning and scope across all views.",
      });
      for (const [id, label, routing] of [
        ["default", "Reset shape to View default", "default"],
        ["smooth", "Smooth curves", "smooth"],
        ["straight", "Straight segments", "polyline"],
        ["rounded", "Rounded orthogonal corners", "orthogonal-rounded"],
        ["reset", "Clear bends & reset", "reset"],
      ] as const) {
        add(`route-${id}`, label, "Connections", () => this.route(routing), {
          keywords: "edges routes style",
        });
      }
    }
    add(
      "reset-view-edges",
      "Reset all edge configuration",
      "Connections",
      () => this.connectionSettings.resetEdges("reset"),
      {
        keywords: "whole entire view default shape reset styles connections bends",
        description: "Use the view defaults for every edge. Keep all middle points.",
        disabled: get<HTMLButtonElement>("reset-view-edges").disabled,
      },
    );
    add(
      "clear-view-edges",
      "Reset all edge configuration and remove middle points",
      "Connections",
      () => this.connectionSettings.resetEdges("clear"),
      {
        keywords: "whole entire view default shape reset styles connections bends clear",
        description:
          "Use the view defaults and generate fresh automatic paths. Undo restores the previous configuration.",
        disabled: get<HTMLButtonElement>("clear-view-edges").disabled,
      },
    );
    add(
      "connection-settings",
      "View connection settings…",
      "Connections",
      () => {
        get<HTMLDetailsElement>("view-menu").open = true;
        get<HTMLSelectElement>("connection-routing").focus({ preventScroll: true });
      },
      {
        keywords:
          "smooth direct perpendicular orthogonal edge gap spacing view default overlap padding",
      },
    );
    const nodeType = this.defaultNodeType();
    if (nodeType)
      add("create-node", "Add node…", "Create", () =>
        this.context.createNode(
          nodeType,
          this.menuPoint ?? this.context.canvas()?.center() ?? { x: 200, y: 160 },
        ),
      );
    for (const special of ["annotation", "view"] as const) {
      const type = this.context.profile()?.nodeTypes.find((type) => type.special === special);
      if (type)
        add(
          `create-${special}`,
          special === "view" ? "Add view reference…" : "Add annotation",
          "Create",
          () =>
            this.context.createNode(
              type.id,
              this.menuPoint ?? this.context.canvas()?.center() ?? { x: 200, y: 160 },
            ),
        );
    }
    if (nodes.length === 1 && snapshot)
      add("default-node-type", "Use as default node type", "Create", () =>
        this.rememberType("node", snapshot.document.entities[nodes[0].entityId].type),
      );
    for (const [id, elementId, label, group, keywords] of [
      [
        "fill-view",
        "prefill-view",
        "Fill with existing objects…",
        "Explore",
        "add model nodes edges",
      ],
      ["filter", "view-filter", "Filter view…", "View", "find query jq"],
      ["manage-views", "manage-views", "Manage views…", "View", "browse"],
      ["rename-view", "rename-view", "Rename view…", "View", "title"],
      ["duplicate-view", "duplicate-view", "Duplicate view", "View", "copy"],
      ["selection-view", "selection-view", "New subview from selection", "Explore", "create view"],
      ["view-sources", "view-sources", "View sources…", "View", "dynamic jq"],
      ["refresh-sources", "refresh-view-sources", "Refresh view sources", "View", "dynamic update"],
      ["schema", "schema-overview", "Schema overview…", "View", "types"],
      ["validate", "validate", "Validate model", "View", "diagnostics"],
      ["fit-diagram", "zoom-fit", "Fit diagram", "View", "zoom canvas"],
      [
        "existing-links",
        "show-existing-links",
        "Toggle existing links",
        "View",
        "relationships connections preview",
      ],
      ["grid", "show-grid", "Toggle grid", "View", "guides"],
      ["snap", "snap-to-grid", "Toggle snap to grid", "View", "align"],
      ["help", "editor-help", "Mouse and keyboard help", "View", "shortcuts"],
    ]) {
      const button = get<HTMLButtonElement>(elementId);
      if (button && !button.hidden)
        add(
          id,
          label,
          group,
          () => {
            button.click();
          },
          { disabled: button.disabled, keywords },
        );
    }
    if (keys.length) {
      if (!view?.all)
        add("remove-view", "Remove from view", "Remove", () => this.remove(false), {
          shortcut: "Delete",
          description: "Keep the objects in the model.",
        });
      add("delete-model", "Delete everywhere…", "Remove", () => this.remove(true), {
        shortcut: "Shift Delete",
        disabled: hasSource,
        danger: true,
        description: hasSource
          ? "Use Edit source to change or delete a source record."
          : "Delete from the model and all views, after confirmation.",
      });
    }
    return commands.map((command) => ({
      ...command,
      disabled: command.disabled || !this.context.ready(),
    }));
  }

  private async copy(): Promise<boolean> {
    if (!(await this.preparePlan())) return false;
    const snapshot = this.context.snapshot();
    const profile = this.context.profile();
    const selection = this.keys();
    if (!snapshot || !profile || !selection.length) return false;
    this.clipboard = {
      snapshot: structuredClone(snapshot),
      profile,
      viewId: this.context.viewId(),
      selection,
      count: 0,
    };
    this.context.notify(
      "Copied shared identities. Paste adds placements; Duplicate creates independent model objects.",
    );
    return true;
  }
  private async cut(): Promise<void> {
    if (await this.copy()) await this.remove(false);
  }
  private async paste(position?: Point, independent = false): Promise<void> {
    if (!(await this.preparePlan())) return;
    const source = this.clipboard;
    const target = this.context.snapshot();
    const profile = this.context.profile();
    if (!source || !target || !profile) return;
    if (
      target.document.profile.id !== source.snapshot.document.profile.id ||
      target.document.profile.version !== source.snapshot.document.profile.version
    ) {
      throw new Error("Paste requires the same profile and version as the copied objects.");
    }
    const view = projectView(source.snapshot.document, source.profile, source.viewId);
    const nodes = new Set(
      source.selection.filter((id) => id.startsWith("node:")).map((id) => id.slice(5)),
    );
    for (const id of source.selection)
      if (id.startsWith("edge:") && view.edges[id.slice(5)]) {
        const edge = view.edges[id.slice(5)];
        nodes.add(edge.sourceOccurrenceId);
        nodes.add(edge.targetOccurrenceId);
      }
    const points = [...nodes].map((id) => view.nodes[id]).filter(Boolean);
    let offset =
      position && points.length
        ? {
            x: position.x - Math.min(...points.map((node) => node.x)),
            y: position.y - Math.min(...points.map((node) => node.y)),
          }
        : { x: 24 * (source.count + 1), y: 24 * (source.count + 1) };
    if (points.length && this.grid().enabled) {
      offset = moveOffset(nodeCenter(points[0]), offset, this.grid());
    }
    const plan = (independent ? cloneSelection : reuseSelection)(
      source.snapshot.document,
      source.profile,
      source.viewId,
      source.selection,
      offset,
      (prefix) => `${prefix}-${createUuid()}`,
      { document: target.document, viewId: this.context.viewId(), profile },
    );
    const next = plan.operations.length
      ? await this.context.submit(plan.operations, target)
      : target;
    if (next) {
      source.count++;
      this.selectAfter(next, plan.selection, { center: true });
      this.context.notify(
        independent
          ? "Pasted independent objects with new identities."
          : plan.operations.length
            ? "Placed the same shared objects in this view."
            : "These objects are already in All model. Their existing placements are selected.",
      );
    }
  }
  private async duplicate(): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot();
    const profile = this.context.profile();
    if (!base || !profile) return;
    const grid = this.grid(),
      shift = grid.enabled ? grid.size : 24;
    const view = this.view(),
      edge = this.edges()[0];
    const anchor =
      this.nodes()[0] ?? (view && edge ? view.nodes[edge.sourceOccurrenceId] : undefined);
    const offset =
      anchor && grid.enabled
        ? moveOffset(nodeCenter(anchor), { x: shift, y: shift }, grid)
        : { x: shift, y: shift };
    const plan = cloneSelection(
      base.document,
      profile,
      this.context.viewId(),
      this.keys(),
      offset,
      (prefix) => `${prefix}-${createUuid()}`,
    );
    const next = await this.context.submit(plan.operations, base);
    if (next) this.selectAfter(next, plan.selection);
  }
  selectAfter(next: ModelSnapshot, ids: string[], options?: { center?: boolean }): void {
    this.deferredSelection = {
      viewId: this.context.viewId(),
      checksum: next.checksum,
      ids,
      center: options?.center,
    };
    if (this.context.ready()) this.rendered(next.checksum);
  }
  private async remove(fromModel: boolean): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot();
    const view = this.view();
    if (!base || !view) return;
    const keys = this.keys();
    if (!keys.length) return;
    if (!fromModel && view.all) {
      this.context.notify(
        "All model always shows every object. Remove it from a saved view, or use Shift+Delete to delete everywhere with confirmation.",
      );
      return;
    }
    const nodes = this.nodes();
    const edges = this.edges();
    if (
      fromModel &&
      [...nodes.map((node) => node.entityId), ...edges.map((edge) => edge.relationshipId)].some(
        (id) => this.context.sourceAction?.(id),
      )
    ) {
      this.context.notify("Use Edit source to change or delete a source record.");
      return;
    }
    const hideCounts =
      isDynamicView(base.document, view.id) || this.context.visibleFilter?.() === true;
    const confirmedSelection = keys.join("\0");
    if (
      fromModel &&
      !(await confirmAction({
        title: "Delete everywhere",
        message: `Delete ${hideCounts ? "the selected items" : `${keys.length} selected item${keys.length === 1 ? "" : "s"}`} everywhere? The objects and connected relationships will be removed from the model and every view.`,
        confirmLabel: "Delete everywhere",
        danger: true,
      }))
    )
      return;
    // DIA-05: the async confirm may have spanned model/selection changes.
    // Preserve the confirmed targets only: abort if the model switched or
    // a confirmed target vanished; never delete the new selection.
    const current = this.context.snapshot();
    if (!current || current.document.id !== base.document.id) {
      this.context.notify(
        "The model changed while confirmation was open. Review the selection again.",
      );
      return;
    }
    if (
      fromModel &&
      [...nodes.map((node) => node.entityId), ...edges.map((edge) => edge.relationshipId)].some(
        (id) => !(id in current.document.entities) && !(id in current.document.relationships),
      )
    ) {
      this.context.notify(
        "A confirmed item changed while confirmation was open. Review the selection again.",
      );
      return;
    }
    const operations: Operation[] = fromModel
      ? [...new Set(edges.map((edge) => edge.relationshipId))]
          .map((relationshipId) => ({ kind: "deleteRelationship" as const, relationshipId }))
          .concat([])
      : [...edges.map((edge) => edge.id), ...nodes.map((node) => node.id)].map((occurrenceId) => ({
          kind: "removeOccurrence",
          viewId: view.id,
          occurrenceId,
        }));
    if (fromModel)
      for (const entityId of new Set(nodes.map((node) => node.entityId)))
        operations.push({ kind: "deleteEntity", entityId, cascade: true });
    const selectionAtSend = confirmedSelection;
    const next =
      fromModel && this.context.deleteEverywhere
        ? await this.context.deleteEverywhere(
            [...new Set(nodes.map((node) => node.entityId))],
            [...new Set(edges.map((edge) => edge.relationshipId))],
            base,
          )
        : await this.context.submit(operations, base);
    if (next && this.keys().join("\0") === selectionAtSend) this.selectAfter(next, []);
  }
  private async reverse(): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot(),
      profile = this.context.profile();
    if (!base || !profile) return;
    const ids = [...new Set(this.edges().map((edge) => edge.relationshipId))];
    if (ids.some((id) => this.context.sourceAction?.(id))) {
      this.context.notify("Edit the owning source to change this relationship.");
      return;
    }
    if (!ids.length || !(await confirmRelationshipReversal(base.document, profile, ids))) return;
    if (this.context.snapshot()?.checksum !== base.checksum)
      throw new Error(
        "The model changed while the reversal preview was open. Review the current relationships again.",
      );
    const operations = reverseRelationships(base.document, ids);
    if (operations.length) await this.context.submit(operations, base);
  }
  private selectAll(): void {
    const view = this.view();
    if (view)
      void this.context
        .canvas()
        ?.select([
          ...Object.keys(view.nodes).map(nodeKey),
          ...Object.keys(view.edges).map(edgeKey),
        ]);
  }
  private selectSimilar(): void {
    const view = this.view();
    const snapshot = this.context.snapshot();
    if (!view || !snapshot) return;
    const nodes = new Set(
      this.nodes().map((node) => snapshot.document.entities[node.entityId].type),
    );
    const edges = new Set(
      this.edges().map((edge) => snapshot.document.relationships[edge.relationshipId].type),
    );
    void this.context.canvas()?.select([
      ...Object.values(view.nodes)
        .filter((node) => nodes.has(snapshot.document.entities[node.entityId].type))
        .map((node) => nodeKey(node.id)),
      ...Object.values(view.edges)
        .filter((edge) => edges.has(snapshot.document.relationships[edge.relationshipId].type))
        .map((edge) => edgeKey(edge.id)),
    ]);
  }
  private selectNeighbors(): void {
    const view = this.view();
    if (!view) return;
    const selected = new Set(this.keys());
    const keys = new Set(selected);
    for (const edge of Object.values(view.edges))
      if (
        selected.has(nodeKey(edge.sourceOccurrenceId)) ||
        selected.has(nodeKey(edge.targetOccurrenceId))
      ) {
        keys.add(edgeKey(edge.id));
        keys.add(nodeKey(edge.sourceOccurrenceId));
        keys.add(nodeKey(edge.targetOccurrenceId));
      }
    void this.context.canvas()?.select([...keys]);
  }
  async previewFix(
    action: LayoutFix,
    title: string,
    reviewed?: { document: ModelSnapshot["document"]; viewId: string; nodeIds: string[] },
  ): Promise<void> {
    const base = this.context.snapshot();
    const profile = this.context.profile();
    const viewId = this.context.viewId();
    const canvas = this.context.canvas();
    if (!base || !profile) return;
    if (reviewed && (base.document !== reviewed.document || viewId !== reviewed.viewId))
      return this.context.notify("View changed. Review the layout again.");
    const current = () =>
      this.context.ready() &&
      !this.context.pending?.() &&
      this.context.canvas() === canvas &&
      this.context.viewId() === viewId &&
      this.context.snapshot()?.checksum === base.checksum &&
      this.context.snapshot()?.document === base.document;
    // preparePlan can flush live positions. A cancelled preview must never cause that save.
    if (!current())
      return this.context.notify("Stop live layout and finish pending edits before previewing.");
    const plan = await planLayoutFix(base.document, profile, {
      viewId,
      action,
      nodeIds: reviewed?.nodeIds ?? this.nodes().map((node) => node.id),
    });
    if (!current()) return this.context.notify("View changed. Preview the layout again.");
    if (!(await this.confirmLayoutFix(title, profile, plan))) return;
    if (!current()) return this.context.notify("View changed. Preview the layout again.");
    await this.context.submit(plan.operations, base);
  }
  private confirmLayoutFix(
    title: string,
    profile: Profile,
    { proposed, readability }: Awaited<ReturnType<typeof planLayoutFix>>,
  ) {
    const { before, after, viewId } = readability;
    return confirmAction({
      title,
      preview: viewPreview(proposed, profile, viewId),
      message: `Crossings: ${before.crossings} to ${after.crossings}. Bends: ${before.bends} to ${after.bends}.`,
      confirmLabel: "Apply layout",
    });
  }
  private async geometry(bounds: Map<string, Bounds>): Promise<void> {
    const base = this.context.snapshot();
    const view = this.view();
    if (!base || !view || !bounds.size) return;
    const operations: Operation[] = [...bounds]
      .filter(([id, value]) =>
        (["x", "y", "width", "height"] as const).some((key) => value[key] !== view.nodes[id][key]),
      )
      .map(([occurrenceId, value]) => ({
        kind: "updateNodeOccurrence",
        viewId: view.id,
        occurrenceId,
        bounds: value,
      }));
    // A rigid translation carries the routes wholly inside the moved selection.
    for (const edge of Object.values(view.edges)) {
      const source = bounds.get(edge.sourceOccurrenceId);
      const target = bounds.get(edge.targetOccurrenceId);
      const previousSource = view.nodes[edge.sourceOccurrenceId];
      const previousTarget = view.nodes[edge.targetOccurrenceId];
      if (!source || !target || !edge.routingPoints?.length) continue;
      const dx = source.x - previousSource.x;
      const dy = source.y - previousSource.y;
      if (dx === target.x - previousTarget.x && dy === target.y - previousTarget.y && (dx || dy))
        operations.push({
          kind: "updateEdgeOccurrence",
          viewId: view.id,
          occurrenceId: edge.id,
          routingPoints: edge.routingPoints.map((point) => ({ x: point.x + dx, y: point.y + dy })),
        });
    }
    if (operations.length) await this.context.submit(operations, base);
  }
  private async align(
    mode: "left" | "center" | "right" | "top" | "middle" | "bottom",
  ): Promise<void> {
    if (!(await this.preparePlan())) return;
    const nodes = this.nodes();
    if (nodes.length < 2) return;
    const left = Math.min(...nodes.map((node) => node.x));
    const top = Math.min(...nodes.map((node) => node.y));
    const right = Math.max(...nodes.map((node) => node.x + node.width));
    const bottom = Math.max(...nodes.map((node) => node.y + node.height));
    await this.geometry(
      new Map(
        nodes.map((node) => [
          node.id,
          {
            ...this.bounds(node),
            x:
              mode === "left"
                ? left
                : mode === "right"
                  ? right - node.width
                  : mode === "center"
                    ? (left + right - node.width) / 2
                    : node.x,
            y:
              mode === "top"
                ? top
                : mode === "bottom"
                  ? bottom - node.height
                  : mode === "middle"
                    ? (top + bottom - node.height) / 2
                    : node.y,
          },
        ]),
      ),
    );
  }
  private async distribute(axis: "x" | "y"): Promise<void> {
    if (!(await this.preparePlan())) return;
    const view = this.view();
    if (!view) return;
    const nodes = this.nodes();
    if (nodes.length < 3) return;
    const result = distributeSelection(
      nodes.map((node) => ({ ...node, pinned: view.nodeHints?.[node.id]?.pinned === true })),
      axis,
      resolveConnectionPreferences(view.layout).minimumNodeDistance,
    );
    if (result.kind === "pinned-conflict") {
      this.context.notify(
        "Not enough space to distribute nodes at the minimum gap. Unpin a node and retry.",
      );
      return;
    }
    await this.geometry(result.bounds);
  }
  private bounds({ x, y, width, height }: NodeOccurrence): Bounds {
    return { x, y, width, height };
  }
  private async fitLabels(): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot();
    const profile = this.context.profile();
    if (!base || !profile) return;
    const measure = document.createElement("canvas").getContext("2d")!;
    measure.font = "600 13px system-ui";
    const entries = this.nodes()
      .filter(
        (node) =>
          profile.nodeTypes.find((type) => type.id === base.document.entities[node.entityId].type)
            ?.shape !== "junction",
      )
      .map((node) => {
        const label = base.document.entities[node.entityId].label;
        const lines = label.split("\n");
        const width = Math.max(
          100,
          Math.min(
            420,
            Math.ceil(Math.max(...lines.map((line) => measure.measureText(line).width)) + 40),
          ),
        );
        const count = lines.reduce(
          (sum, line) =>
            sum + Math.max(1, Math.ceil(measure.measureText(line).width / (width - 32))),
          0,
        );
        return [
          node.id,
          { ...this.bounds(node), width, height: Math.max(62, count * 17 + 36) },
        ] as [string, Bounds];
      });
    await this.geometry(new Map(entries));
  }
  private async pinSelected(pinned: boolean): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot(),
      view = this.view();
    if (!base || !view) return;
    const nodeHints = Object.fromEntries(
      this.nodes().map((node) => [node.id, { ...view.nodeHints?.[node.id], pinned }]),
    );
    if (Object.keys(nodeHints).length)
      await this.context.submit([{ kind: "updateViewLayout", viewId: view.id, nodeHints }], base);
  }
  private async route(routing: EdgeRouting | "reset" | "default"): Promise<void> {
    if (!(await this.preparePlan())) return;
    const base = this.context.snapshot();
    if (!base) return;
    const operations: Operation[] = this.edges().map((edge) => ({
      kind: "updateEdgeOccurrence",
      viewId: this.context.viewId(),
      occurrenceId: edge.id,
      ...(routing === "default"
        ? { routing: null }
        : routing === "reset"
          ? { routing: null, routingPoints: [], routeMode: "auto", labelPlacement: null }
          : { routing, routeMode: "manual" }),
    }));
    if (operations.length) await this.context.submit(operations, base);
  }

  private async nudge(direction: string): Promise<void> {
    if (!(await this.preparePlan())) return;
    const selected = this.nodes(),
      view = this.view();
    if (!selected.length || !view) return;
    const ids = selected.map((node) => nodeKey(node.id));
    const nodes = (this.context.canvas()?.movementSelection?.(ids) ?? ids).flatMap((id) =>
      id.startsWith("node:") && view.nodes[id.slice(5)] ? [view.nodes[id.slice(5)]] : [],
    );
    const grid = this.grid();
    const step = grid.enabled ? grid.size : 1;
    const { x: dx, y: dy } = nudgeOffset(
      selected[0],
      {
        x: direction === "ArrowLeft" ? -step : direction === "ArrowRight" ? step : 0,
        y: direction === "ArrowUp" ? -step : direction === "ArrowDown" ? step : 0,
      },
      grid,
    );
    await this.geometry(
      new Map(
        nodes.map((node) => [node.id, { ...this.bounds(node), x: node.x + dx, y: node.y + dy }]),
      ),
    );
  }

  editLabel(key = this.keys()[0]): void {
    const base = this.context.snapshot();
    const view = this.view();
    if (!base || !view || !key || this.keys().length !== 1) return;
    this.cancelLabel();
    const node = key.startsWith("node:") ? view.nodes[key.slice(5)] : undefined;
    const edge = key.startsWith("edge:") ? view.edges[key.slice(5)] : undefined;
    const object = node
      ? base.document.entities[node.entityId]
      : edge
        ? base.document.relationships[edge.relationshipId]
        : undefined;
    if (!object) return;
    const source = this.context.sourceAction?.(object.id);
    if (source) {
      this.run(source);
      return;
    }
    const profile = this.context.profile();
    const edgeType = edge && profile?.edgeTypes.find((type) => type.id === object.type);
    const customVerb = !!edgeType && edgeType.universalKind === "custom";
    const dataFlow = !!edgeType && isDfdDataFlow(edgeType, profile?.id);
    const captionProperty = customVerb
      ? ("verb" as const)
      : dataFlow
        ? ("data" as const)
        : undefined;
    const originalText = captionProperty
      ? String(object.properties[captionProperty] ?? "")
      : (object.label ?? "");
    const element = document.createElement("section");
    element.className = "inline-label-editor";
    element.setAttribute("role", "dialog");
    element.setAttribute(
      "aria-label",
      customVerb ? "Edit relationship verb" : dataFlow ? "Edit data carried" : "Edit label",
    );
    const input = document.createElement("textarea");
    input.setAttribute(
      "aria-label",
      customVerb ? "Verb" : dataFlow ? "Data carried" : "Label text",
    );
    input.maxLength = 256;
    input.value = originalText;
    input.rows = Math.min(5, Math.max(1, input.value.split("\n").length));
    const actions = document.createElement("div");
    actions.className = "inline-label-actions";
    const save = document.createElement("button");
    save.type = "button";
    save.className = "button primary";
    save.textContent = "Save";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "button secondary";
    cancel.textContent = "Cancel";
    const help = document.createElement("small");
    help.textContent = captionProperty
      ? `Enter saves · Esc cancels · ${customVerb ? "A verb" : "Data carried"} uses one line`
      : "Enter saves · Ctrl+Enter adds a line · Esc cancels";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    actions.append(save, cancel);
    element.append(input, help, status, actions);
    document.body.append(element);
    const owner = [
      ...get("canvas-host").querySelectorAll<SVGElement>("[data-node-id], [data-edge-id]"),
    ].find((item) => (item.dataset.nodeId ?? item.dataset.edgeId) === key);
    const rect = owner?.getBoundingClientRect() ?? get("canvas-host").getBoundingClientRect();
    element.style.left = `${Math.max(8, Math.min(innerWidth - 320, rect.x + rect.width / 2 - 150))}px`;
    element.style.top = `${Math.max(8, Math.min(innerHeight - 210, rect.y + rect.height / 2 - 30))}px`;
    const draft = {
      element,
      input,
      base,
      key,
      objectId: object.id,
      kind: node ? ("node" as const) : ("edge" as const),
      captionProperty,
      saving: false,
      save,
    };
    this.inline = draft;
    const commit = async () => {
      if (draft.saving || save.disabled) return;
      if (captionProperty && (!input.value.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(input.value))) {
        status.textContent = customVerb
          ? "Enter a nonblank verb on one line."
          : "Enter the data carried on one nonblank line.";
        input.focus();
        return;
      }
      const current = node
        ? draft.base.document.entities[object.id]
        : draft.base.document.relationships[object.id];
      const currentText = captionProperty
        ? String(current?.properties[captionProperty] ?? "")
        : (current?.label ?? "");
      if (!current || input.value === currentText) {
        this.cancelLabel();
        this.focusCanvas();
        return;
      }
      draft.saving = true;
      save.disabled = true;
      input.disabled = true;
      cancel.disabled = true;
      const operation: Operation = node
        ? { kind: "updateEntity", entityId: object.id, label: input.value }
        : captionProperty
          ? {
              kind: "updateRelationship",
              relationshipId: object.id,
              properties: { [captionProperty]: input.value },
            }
          : { kind: "updateRelationship", relationshipId: object.id, label: input.value || null };
      let next: ModelSnapshot | undefined;
      try {
        next = await this.context.submitLive([operation], draft.base, (latest) => {
          const current = node
            ? latest.document.entities[object.id]
            : latest.document.relationships[object.id];
          const profile = this.context.profile();
          if (!profile || (view.id !== ALL_VIEW_ID && !latest.document.views[view.id])) return;
          const currentView = projectView(latest.document, profile, view.id);
          const presentId = node
            ? currentView.nodes[key.slice(5)]?.entityId
            : currentView.edges[key.slice(5)]?.relationshipId;
          return current?.type === object.type && presentId === object.id ? [operation] : undefined;
        });
      } catch (error) {
        this.context.report(error);
      } finally {
        draft.saving = false;
        input.disabled = false;
        cancel.disabled = false;
        save.disabled = false;
      }
      if (next) {
        this.cancelLabel();
        this.selectAfter(next, [key]);
        this.focusCanvas();
      } else {
        this.render();
        if (this.inline === draft) {
          status.textContent = "Could not save. Your draft is still here.";
          input.focus();
        }
      }
    };
    save.addEventListener("click", () => this.run(commit));
    cancel.addEventListener("click", () => {
      this.cancelLabel();
      this.focusCanvas();
    });
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        this.cancelLabel();
        this.focusCanvas();
      } else if (event.key === "Enter" && (!control(event) || captionProperty)) {
        event.preventDefault();
        this.run(commit);
      } else if (event.key === "Enter") {
        event.preventDefault();
        input.setRangeText("\n", input.selectionStart, input.selectionEnd, "end");
        input.rows = Math.min(5, input.value.split("\n").length);
      }
    });
    input.focus();
    input.select();
  }
  private cancelLabel(): void {
    if (this.inline?.saving) return;
    this.inline?.element.remove();
    this.inline = undefined;
  }

  private keydown(event: KeyboardEvent): void {
    // Captured proposal geometry is read-only even when focus leaves its controls.
    // Inert canvas children alone cannot fence this window capture listener.
    if (document.querySelector(".agent-canvas-proposal-overlay")) return;
    if (event.defaultPrevented || event.isComposing || editable(event.target)) return;
    // Specialized views own structural gestures; history and Find remain shared.
    if (
      event.target instanceof Element &&
      event.target.closest(
        ".estimation-editor, .planning-editor, .modeling-editor, .lens-editor",
      ) &&
      !(control(event) && ["z", "y", "f"].includes(event.key.toLowerCase()))
    )
      return;
    if (event.key === "Escape") {
      if (!this.menu.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.closeMenu(true);
        return;
      }
      if (this.context.canvas()?.cancelGesture()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    if (!this.menu.hidden || !this.context.ready()) return;
    // Keyboard interaction with surrounding controls must not move or delete canvas objects.
    if (
      !control(event) &&
      event.target instanceof Element &&
      event.target.closest(
        'button, a, summary, [role="button"], [role="tab"], [role="separator"], [role="slider"], [role="spinbutton"], [role="combobox"], [role="listbox"], [role="treeitem"], [role="treegrid"]',
      )
    )
      return;
    const key = event.key.toLowerCase();
    const mod = control(event);
    if (this.context.canvas()?.gestureState() !== "idle") {
      if (
        event.key === "Delete" ||
        event.key === "Backspace" ||
        event.key === "F2" ||
        (mod && ["z", "y", "x", "v", "d", "r", "a"].includes(key))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.context.notify("Finish the current gesture or press Esc to cancel it first.");
      }
      return;
    }
    let run: (() => void | Promise<unknown>) | undefined;
    if (mod && key === "k")
      run = () => {
        this.menuPoint = undefined;
        this.menuBend = false;
        this.openActions();
      };
    else if (
      (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) &&
      this.keys().length
    ) {
      run = () => {
        this.menuPoint = undefined;
        this.menuBend = false;
        const rect = get("canvas-host").getBoundingClientRect();
        this.openMenu(this.contextCommands(), rect.x + rect.width / 2, rect.y + rect.height / 2);
      };
    } else if (mod && key === "z") run = () => this.replay(event.shiftKey ? "redo" : "undo");
    else if (mod && key === "y") run = () => this.replay("redo");
    else if (mod && key === "a")
      run = () => (event.shiftKey ? this.selectSimilar() : this.selectAll());
    else if (mod && key === "c" && this.keys().length) run = () => this.copy();
    else if (mod && key === "x" && this.keys().length) run = () => this.cut();
    else if (mod && key === "v" && this.clipboard) run = () => this.paste();
    else if (mod && key === "d" && this.keys().length) run = () => this.duplicate();
    else if (mod && key === "r" && this.edges().length) run = () => this.reverse();
    else if (event.key === "?" && !mod && !event.altKey) run = () => get("editor-help").click();
    else if (event.key === "F2" && this.keys().length === 1) run = () => this.editLabel();
    else if (!mod && !event.altKey && (event.key === "Delete" || event.key === "Backspace"))
      run = () => {
        if (event.repeat) return;
        if (event.shiftKey) return this.remove(true);
        if (!this.context.canvas()?.deleteSelectedBend()) return this.remove(false);
      };
    else if (
      !mod &&
      !event.altKey &&
      !event.shiftKey &&
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) &&
      this.nodes().length
    )
      run = () => this.nudge(event.key);
    if (run) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.run(run);
    }
  }
}
