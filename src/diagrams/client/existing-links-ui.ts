import "./existing-links-ui.css";
import type {
  DiagramDisplayOptions,
  EdgeType,
  ModelDocument,
  ModelSnapshot,
  Operation,
  Profile,
} from "../contracts.js";
import { endpointKey } from "../glsp/wire.js";
import { ALL_VIEW_ID, viewTypeFor } from "../projections.js";
import { effectiveSlotDisplay } from "../slot-presentation.js";
import { relationshipHelp } from "../type-help.js";
import { missingViewRelationships } from "../view-links.js";
import { edgeTypeForView } from "../view-representation.js";
import type { DiagramCanvas } from "./canvas.js";
import { renderPreviewEdge } from "./diagram-preview.js";
import { getDisplayOptions } from "./presentation-state.js";
import { type RouteSegment, routePath, routePoint, routeTangent } from "./routing.js";
import { isDynamicView } from "./view-presentation.js";

interface Context {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  viewId(): string;
  ready(): boolean;
  visibleFilter?(): boolean;
  canvas(): DiagramCanvas | undefined;
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  report(error: unknown): void;
  notify(message: string): void;
}

interface Displayed {
  modelId: string;
  checksum: string;
  viewId: string;
  canvas: DiagramCanvas;
  count: number;
  rendered: number;
  hideCounts: boolean;
  document: ModelDocument;
  display: DiagramDisplayOptions;
}

const namespace = "http://www.w3.org/2000/svg";
const routeLimit = 100;

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(namespace, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

function pairKey(source: string, target: string): string {
  return source < target ? `${source}\0${target}` : `${target}\0${source}`;
}

function overlapBadge(
  route: RouteSegment[],
  offset: number,
  eligible: boolean,
  reversed: boolean,
): SVGGElement {
  const segment = route[Math.floor(route.length / 2)];
  const point = routePoint(segment, 0.5);
  const tangent = routeTangent(segment, 0.5);
  const scale = (offset * (reversed ? -1 : 1)) / (Math.hypot(tangent.x, tangent.y) || 1);
  const x = point.x - tangent.y * scale;
  const y = point.y + tangent.x * scale;
  const badge = svg("g", { class: "existing-link-overlap", "aria-hidden": "true" });
  badge.append(svg("circle", { cx: x, cy: y, r: 7 }));
  const symbol = svg("text", { x, y, "text-anchor": "middle", "dominant-baseline": "central" });
  symbol.textContent = eligible ? "+" : "×";
  badge.append(symbol);
  return badge;
}

/** Session-only previews of stored relationships that lack an occurrence in a saved view. */
export class ExistingLinksUI {
  private readonly host = document.getElementById("canvas-host")!;
  private readonly button = document.getElementById("show-existing-links") as HTMLButtonElement;
  private readonly status =
    document.getElementById("existing-links-status") ?? document.createElement("span");
  private readonly layer = svg("g", {
    class: "existing-link-previews",
    role: "group",
    "aria-label": "Existing relationship previews",
  });
  private readonly lifetime = new AbortController();
  private readonly observer: MutationObserver;
  private enabled = false;
  private saving = false;
  private displayed?: Displayed;
  private pressed?: { id: string; x: number; y: number };

  constructor(private readonly context: Context) {
    const { signal } = this.lifetime;
    if (!this.status.isConnected) {
      this.status.id = "existing-links-status";
      this.status.className = "existing-links-status";
      this.button.after(this.status);
    }
    this.status.hidden = false;
    this.status.setAttribute("role", "status");
    this.button.setAttribute("aria-describedby", this.status.id);
    this.button.addEventListener(
      "click",
      () => {
        this.enabled = !this.enabled;
        this.render();
      },
      { signal },
    );
    // Capture plain activation before the canvas can start a marquee or edit gesture.
    this.host.addEventListener(
      "pointerdown",
      (event) => {
        this.pressed = undefined;
        const id = this.targetId(event);
        if (
          !id ||
          !event.isPrimary ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this.pressed = { id, x: event.clientX, y: event.clientY };
      },
      { capture: true, signal },
    );
    this.host.addEventListener(
      "pointercancel",
      () => {
        this.pressed = undefined;
      },
      { capture: true, signal },
    );
    this.host.addEventListener(
      "click",
      (event) => {
        const id = this.targetId(event);
        if (!id || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const pressed = this.pressed;
        this.pressed = undefined;
        if (
          event.detail === 0 ||
          (pressed?.id === id &&
            Math.hypot(pressed.x - event.clientX, pressed.y - event.clientY) < 4)
        ) {
          void this.materialize(id);
        }
      },
      { capture: true, signal },
    );
    this.host.addEventListener(
      "keydown",
      (event) => {
        const id = this.targetId(event);
        if (!id || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) void this.materialize(id);
      },
      { capture: true, signal },
    );
    this.observer = new MutationObserver(() => {
      if (this.displayed?.rendered) this.mount();
    });
    this.render();
  }

  private targetId(event: Event): string | undefined {
    const link =
      event.target instanceof Element
        ? event.target.closest<SVGGElement>("[data-missing-relationship-id]")
        : undefined;
    return link && this.layer.contains(link) ? link.dataset.missingRelationshipId : undefined;
  }

  private statusText(text: string): void {
    this.button.title = text;
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  private mount(): void {
    const graph = this.host.querySelector("svg.sprotty-graph")?.firstElementChild;
    if (!(graph instanceof SVGGElement) || this.layer.parentNode === graph) return;
    // Keep the visual and hit-tested previews below GLSP nodes, ports, and real edges.
    graph.prepend(this.layer);
  }

  viewChanging(): void {
    this.observer.disconnect();
    this.pressed = undefined;
    this.displayed = undefined;
    this.layer.remove();
    this.layer.replaceChildren();
  }

  render(): void {
    const { context } = this;
    const snapshot = context.snapshot();
    const profile = context.profile();
    const viewId = context.viewId();
    const canvas = context.canvas();
    const view =
      snapshot && Object.hasOwn(snapshot.document.views, viewId)
        ? snapshot.document.views[viewId]
        : undefined;
    this.button.disabled = !profile || !view || viewId === ALL_VIEW_ID;
    const enabled = this.enabled && !this.button.disabled;
    this.button.setAttribute("aria-pressed", String(enabled));
    if (!enabled || !snapshot || !profile || !view || !canvas) {
      this.viewChanging();
      this.statusText(
        viewId === ALL_VIEW_ID
          ? "All model already includes every relationship."
          : "Preview existing model relationships omitted from this view.",
      );
      return;
    }
    if (!context.ready()) {
      this.viewChanging();
      this.statusText("Existing relationships will appear when the current view is ready.");
      return;
    }
    const cached = this.displayed;
    const hideCounts =
      isDynamicView(snapshot.document, viewId) || context.visibleFilter?.() === true;
    const display = getDisplayOptions(snapshot.document.id);
    if (
      cached?.checksum === snapshot.checksum &&
      cached.document === snapshot.document &&
      cached.display === display &&
      cached.canvas === canvas &&
      cached.viewId === viewId &&
      cached.hideCounts === hideCounts &&
      (cached.rendered || !cached.count)
    ) {
      if (cached.rendered) this.mount();
      return;
    }
    this.viewChanging();

    const model = snapshot.document;
    const displayedEndpoint = (occurrenceId: string, portId: string | undefined) =>
      endpointKey(
        occurrenceId,
        effectiveSlotDisplay(display, view.nodes[occurrenceId]?.entityId ?? "") === "collapsed"
          ? undefined
          : portId,
      );
    const types = new Map(profile.edgeTypes.map((type) => [type.id, type]));
    const candidates = missingViewRelationships(model, profile, viewId);
    const entries = candidates.slice(0, routeLimit).flatMap((candidate) => {
      const relationship = model.relationships[candidate.relationshipId];
      const source = displayedEndpoint(candidate.sourceOccurrenceId, relationship.sourcePortId);
      const target = displayedEndpoint(candidate.targetOccurrenceId, relationship.targetPortId);
      const route = canvas.previewLink(source, target, snapshot.checksum);
      return route.length
        ? [
            {
              candidate,
              relationship,
              route,
              pair: pairKey(source, target),
              reversed: source > target,
            },
          ]
        : [];
    });
    const presetEdges = viewTypeFor(profile, view.viewTypeId)?.edgeTypes;
    const allowedEdges = presetEdges && new Set(presetEdges);
    const occupiedPairs = new Set(
      Object.values(view.edges).flatMap((edge) => {
        const relation = model.relationships[edge.relationshipId];
        if (!relation || (allowedEdges && !allowedEdges.has(relation.type))) return [];
        return [
          pairKey(
            displayedEndpoint(edge.sourceOccurrenceId, relation.sourcePortId),
            displayedEndpoint(edge.targetOccurrenceId, relation.targetPortId),
          ),
        ];
      }),
    );
    const counts = new Map<string, number>();
    for (const { pair } of entries) counts.set(pair, (counts.get(pair) ?? 0) + 1);
    const offsets = new Map<string, number>();
    for (const { candidate, relationship, route, pair, reversed } of entries) {
      const type: EdgeType = types.get(relationship.type) ?? {
        id: relationship.type,
        label: relationship.type,
        sources: [],
        targets: [],
      };
      const help = relationshipHelp(
        type,
        model.entities[relationship.sourceId].label,
        model.entities[relationship.targetId].label,
        relationship.properties,
      );
      const availability = candidate.eligible
        ? "Activate to add this existing relationship to the view."
        : (candidate.reason ?? "This view excludes the relationship.");
      const name = `${help.title}. ${help.summary} ${availability}`;
      const group = renderPreviewEdge(
        route,
        edgeTypeForView(type, display, relationship),
        relationship.properties,
      );
      group.classList.add("existing-link-preview");
      group.dataset.missingRelationshipId = relationship.id;
      group.dataset.eligible = String(candidate.eligible);
      group.setAttribute("tabindex", "0");
      group.setAttribute("role", "button");
      group.setAttribute("aria-label", name);
      group.setAttribute("aria-disabled", String(!candidate.eligible));
      const title = svg("title");
      title.textContent = name;
      group.prepend(title);
      group.append(
        svg("path", { d: routePath(route), class: "existing-link-hit", "aria-hidden": "true" }),
      );
      if ((counts.get(pair) ?? 0) > 1 || occupiedPairs.has(pair)) {
        const index = offsets.get(pair) ?? 0;
        const offset = (index % 2 === 0 ? 1 : -1) * (14 + Math.floor(index / 2) * 17);
        group.append(overlapBadge(route, offset, candidate.eligible, reversed));
        offsets.set(pair, index + 1);
      }
      this.layer.append(group);
    }
    this.displayed = {
      modelId: model.id,
      checksum: snapshot.checksum,
      viewId,
      canvas,
      count: candidates.length,
      rendered: entries.length,
      hideCounts,
      document: model,
      display,
    };
    const blocked = candidates.filter((candidate) => !candidate.eligible).length;
    if (candidates.length === 0)
      this.statusText("No existing relationships are missing between the visible nodes.");
    else if (entries.length === 0)
      this.statusText("Existing relationships will appear when the current view is ready.");
    else
      this.statusText(
        hideCounts
          ? `Existing relationship previews${blocked ? "; some are excluded by the view preset" : ""}. Activate an eligible preview to add it to the view.`
          : `${entries.length} of ${candidates.length} existing relationship previews${blocked ? `, ${blocked} excluded by the view preset` : ""}. Activate an eligible preview to add it to the view.`,
      );
    if (entries.length) {
      this.mount();
      this.observer.observe(this.host, { childList: true, subtree: true });
    }
  }

  private async materialize(id: string): Promise<void> {
    if (this.saving) return;
    const { context, displayed } = this;
    const base = context.snapshot();
    const profile = context.profile();
    const canvas = context.canvas();
    const viewId = context.viewId();
    if (
      !this.enabled ||
      !base ||
      !profile ||
      !canvas ||
      !displayed ||
      !context.ready() ||
      viewId === ALL_VIEW_ID ||
      displayed.viewId !== viewId ||
      displayed.canvas !== canvas ||
      displayed.modelId !== base.document.id ||
      displayed.checksum !== base.checksum ||
      !Object.hasOwn(base.document.views, viewId)
    ) {
      this.render();
      return;
    }
    if (canvas.gestureState() !== "idle" || this.layer.closest("[data-palette-tool]")) return;
    const candidate = missingViewRelationships(base.document, profile, viewId).find(
      (item) => item.relationshipId === id,
    );
    if (!candidate) {
      this.render();
      return;
    }
    if (!candidate.eligible) {
      context.notify(candidate.reason ?? "This view excludes the relationship.");
      return;
    }
    const returnFocus = this.layer.contains(document.activeElement);
    this.saving = true;
    this.layer.setAttribute("aria-busy", "true");
    try {
      await context.submit(
        [{ kind: "includeObjects", viewId, relationshipIds: [id], includeRelations: false }],
        base,
      );
    } catch (error) {
      context.report(error);
    } finally {
      this.saving = false;
      this.layer.removeAttribute("aria-busy");
      this.render();
      if (returnFocus && document.activeElement === document.body && context.canvas() === canvas)
        this.button.focus();
    }
  }

  dispose(): void {
    this.viewChanging();
    this.lifetime.abort();
  }
}
