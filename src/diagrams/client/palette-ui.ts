import { planningNativeKindForSourceType } from "../../subsystems/progress/planning/vocabulary.ts";
import type { EdgeType, NodeType, Profile } from "../contracts.js";
import {
  isDotLocalSourceSystem,
  isDotLocalSourceType,
  isRetiredDotLocalType,
} from "../dot-local/catalog.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import { allowsEdgeType, allowsNodeType } from "../projections.js";
import { isRelationObjectType } from "../relation-object-identity.js";
import { type HelpContent, typeHelp } from "../type-help.js";
import { AUTO_CONNECTION_TYPE } from "./connection-gesture.js";
import {
  bpmnPaletteGlyph,
  dfdPaletteGlyph,
  nodePaletteGlyph,
  nodePreview,
  relationshipPreview,
} from "./diagram-preview.js";
import { edgePreview } from "./edge-preview.js";
import { attachInformation, informationButton } from "./information-ui.js";
import "./palette-ui.css";

export interface PaletteState {
  query: string;
  system: string;
  group: string;
  expanded: Map<string, boolean>;
}
interface PaletteContext {
  profile: Profile;
  viewTypeId?: string;
  enabled: boolean;
  supportsSourceObjects?: boolean;
  activeTool?: { kind: "node" | "edge"; type: string };
  connectionType?: string;
  state: PaletteState;
  activate(kind: "node" | "edge", id: string): void;
  auto(): void;
}

const text = (tag: keyof HTMLElementTagNameMap, value: string, className = ""): HTMLElement => {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
};
const guide = (title: string, summary: string, details: string[] = []): HelpContent => ({
  title,
  summary,
  details,
  links: [{ label: "Platform modeling guide", url: "/assets/modeling-guide.html#palette" }],
});
export const AUTO_EDGE_HELP = guide(
  "Auto edge",
  "Choose two endpoints, then choose a relationship that is valid in that direction.",
  [
    "Auto is the default for connection handles and ports. Click the wand to pick the first and second node with two clicks. Normal node dragging still moves the node.",
    "The chooser validates A → B and B → A independently, including endpoint types, ports, view restrictions and existing topology. Universal relationships have their own section.",
    "Preview a choice to see its notation and meaning. Required properties are collected before anything is saved. Escape or Cancel abandons the connection.",
    "An explicitly selected node enters placement mode. After placement, cancellation or a one-off relationship, the default connection choice is Auto again.",
  ],
);

function wand(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 64 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("palette-wand");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute(
    "d",
    "M23 20 40 3l4 4-17 17z M36 7l4 4 M18 4v6 M15 7h6 M48 13v6 M45 16h6 M29 1v4 M27 3h4",
  );
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.7");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

/** Palette visibility and expansion are session state; they never change model membership. */
export function renderTypePalette(host: HTMLElement, ctx: PaletteContext): void {
  const { profile, state } = ctx;
  const creatable = (type: NodeType | EdgeType) =>
    !isLegacyStructreeType(type) &&
    !isRetiredDotLocalType(type) &&
    // Native planning records are created through the planning canvas and
    // source editors, never as source-less entities from the generic palette.
    !(
      type.sourceKind === "dot-local" &&
      planningNativeKindForSourceType(type.localTypeId ?? type.id) !== undefined
    ) &&
    (ctx.supportsSourceObjects !== false ||
      (!isDotLocalSourceType(type) &&
        (type.systemId || !isDotLocalSourceSystem(profile.id, profile.version))));
  const nodes = profile.nodeTypes.filter(
    (type) =>
      !isRelationObjectType(type, profile.id) &&
      creatable(type) &&
      (!ctx.viewTypeId || allowsNodeType(profile, ctx.viewTypeId, type.id)),
  );
  const edges = profile.edgeTypes.filter(
    (type) =>
      creatable(type) && (!ctx.viewTypeId || allowsEdgeType(profile, ctx.viewTypeId, type.id)),
  );
  const all = [...nodes, ...edges];
  const systems = [
    ...new Map(
      all.map((type) => [type.systemId ?? profile.id, type.systemLabel ?? profile.label]),
    ).entries(),
  ];
  const scopes = [
    ...new Set(all.map((type) => type.group).filter((name): name is string => !!name)),
  ].sort();
  if (state.system && !systems.some(([id]) => id === state.system)) state.system = "";
  if (state.group && !scopes.includes(state.group)) state.group = "";

  const sections: { element: HTMLDetailsElement; key: string; initial: boolean }[] = [];
  const disclosure = (
    parent: HTMLElement,
    label: string,
    key: string,
    initial: boolean,
  ): HTMLDetailsElement => {
    const details = document.createElement("details");
    details.className = "palette-disclosure";
    details.dataset.paletteSection = key;
    details.open = state.expanded.get(key) ?? initial;
    const summary = text("summary", label);
    details.append(summary);
    parent.append(details);
    const entry = { element: details, key, initial };
    sections.push(entry);
    // toggle events can be queued by filter-driven expansion. Record only deliberate user input.
    summary.addEventListener("click", () => state.expanded.set(key, !details.open));
    return details;
  };
  const filters = text("div", "", "palette-filters");
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Find a type…";
  search.setAttribute("aria-label", "Search palette");
  search.value = state.query;
  search.maxLength = 200;
  search.autocomplete = "off";
  const system = document.createElement("select");
  system.setAttribute("aria-label", "Palette system");
  system.append(
    new Option("All systems", ""),
    ...systems.map(([id, label]) => new Option(label, id)),
  );
  system.value = state.system;
  const scope = document.createElement("select");
  scope.setAttribute("aria-label", "Palette group");
  scope.append(new Option("All scopes", ""), ...scopes.map((name) => new Option(name, name)));
  scope.value = state.group;
  for (const [control, help] of [
    [
      search,
      guide(
        "Search palette",
        "Find node and relationship types by name, system, scope or description.",
        [
          "A search temporarily opens matching groups. Clearing it restores your section choices. It never filters the model or a saved view.",
        ],
      ),
    ],
    [
      system,
      guide("Palette system", "Show creation tools from one modeling system or all systems.", [
        "Every model can combine systems. Annotations, view references and Auto remain available across system filters.",
      ]),
    ],
    [
      scope,
      guide("Palette scope", "Narrow the tools to a modeling layer or purpose.", [
        "Scopes come from the system definitions. Use All scopes to see every eligible group. The active view type can still restrict which tools are available.",
      ]),
    ],
  ] as const) {
    const row = text("div", "", "palette-filter-row");
    control.dataset.fieldInformation = "true";
    attachInformation(control, help);
    row.append(control, informationButton(help));
    filters.append(row);
  }
  const filterActions = text("div", "", "palette-filter-actions");
  const count = text("span", "", "palette-result-count");
  count.setAttribute("role", "status");
  count.setAttribute("aria-live", "polite");
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "palette-reset";
  reset.textContent = "Reset filters";
  filterActions.append(count, reset);
  filters.append(filterActions);
  host.append(filters);

  const items: { row: HTMLElement; type: NodeType | EdgeType; special: boolean; search: string }[] =
    [];
  const makeTool = (
    parent: HTMLElement,
    kind: "node" | "edge",
    type: NodeType | EdgeType,
    special = false,
  ) => {
    const row = text("div", "", "palette-item");
    row.dataset.typeId = type.id;
    const item = document.createElement("button");
    item.type = "button";
    item.className = "palette-tool";
    const mark =
      kind === "edge"
        ? edgePreview(type as EdgeType)
        : (bpmnPaletteGlyph(type as NodeType, profile.id) ??
          dfdPaletteGlyph(type as NodeType, profile.id) ??
          nodePaletteGlyph(type as NodeType, profile.id) ??
          text("span", "", `palette-mark palette-node ${(type as NodeType).shape}`));
    mark.style.setProperty("--type-color", type.color ?? "#466da7");
    const label = text("span", type.label, "palette-tool-name");
    label.append(text("small", type.systemLabel ?? "", "palette-system-tag"));
    item.append(mark, label);
    item.setAttribute(
      "aria-label",
      kind === "node" ? `Add ${type.label}` : `Connect ${type.label}`,
    );
    item.setAttribute(
      "aria-pressed",
      String(ctx.activeTool?.kind === kind && ctx.activeTool.type === type.id),
    );
    item.disabled = !ctx.enabled;
    item.dataset.typeId = type.id;
    item.dataset.kind = kind;
    item.dataset.systemId = type.systemId ?? profile.id;
    item.addEventListener("click", () => ctx.activate(kind, type.id));
    if (kind === "node") {
      item.draggable = true;
      item.addEventListener("dragstart", (event) => {
        if (item.disabled || !event.dataTransfer) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.setData("application/x-glsp-node-type", type.id);
        event.dataTransfer.effectAllowed = "copy";
      });
    }
    const preview =
      kind === "node"
        ? () => nodePreview(type as NodeType, profile.id)
        : () => {
            const edge = type as EdgeType;
            const source = profile.nodeTypes.find(
              (node) =>
                edge.connections?.[0]?.source === node.id ||
                (!edge.connections?.length && edge.sources.includes(node.id)),
            );
            const target = profile.nodeTypes.find(
              (node) =>
                edge.connections?.[0]?.target === node.id ||
                (!edge.connections?.length && edge.targets.includes(node.id)),
            );
            return relationshipPreview(
              edge,
              { label: "A", type: source },
              { label: "B", type: target },
            );
          };
    const help = () => typeHelp(type, kind);
    attachInformation(item, help, { preview });
    row.append(
      item,
      informationButton(help, {
        preview,
        label: `About ${type.label}${type.systemLabel ? ` · ${type.systemLabel}` : ""}`,
      }),
    );
    parent.append(row);
    items.push({
      row,
      type,
      special,
      search:
        `${type.label} ${type.id} ${type.systemLabel ?? ""} ${type.group ?? ""} ${type.description ?? ""}`.toLowerCase(),
    });
  };

  const specials = disclosure(host, "Annotations & views", "specials", true);
  for (const type of nodes.filter((type) => type.special)) makeTool(specials, "node", type, true);
  const nodeSection = disclosure(host, "Nodes", "nodes", true);
  const relationships = disclosure(host, "Relationships", "relationships", true);
  relationships.classList.add("palette-relationships");
  const autoRow = text("div", "", "palette-item palette-auto-item");
  const auto = document.createElement("button");
  auto.type = "button";
  auto.className = "palette-tool auto-edge-tool";
  auto.dataset.kind = "edge";
  auto.dataset.typeId = AUTO_CONNECTION_TYPE;
  auto.disabled = !ctx.enabled;
  auto.setAttribute("aria-label", "Auto edge");
  const autoSelected =
    ctx.activeTool?.kind !== "node" &&
    (!ctx.connectionType || ctx.connectionType === AUTO_CONNECTION_TYPE);
  auto.setAttribute("aria-pressed", String(autoSelected));
  const autoLabel = text("span", "Auto edge", "palette-tool-name");
  autoLabel.append(text("small", "Choose endpoints first", "palette-system-tag"));
  auto.append(wand(), autoLabel);
  auto.addEventListener("click", ctx.auto);
  attachInformation(auto, AUTO_EDGE_HELP);
  autoRow.append(auto, informationButton(AUTO_EDGE_HELP));
  relationships.append(autoRow);
  const edgeSection = disclosure(relationships, "Defined relationships", "defined-edges", false);
  for (const [kind, types, parent] of [
    ["node", nodes.filter((type) => !type.special), nodeSection],
    ["edge", edges, edgeSection],
  ] as const) {
    const groups = new Map<string, { label: string; types: (NodeType | EdgeType)[] }>();
    for (const type of types) {
      const systemId = type.systemId ?? profile.id;
      const scope = type.group ?? (kind === "node" ? "Nodes" : "Relationships");
      const key = `${kind}:${systemId}:${scope}`;
      const systemLabel = type.systemLabel ?? profile.label;
      if (!groups.has(key))
        groups.set(key, {
          label: scope === systemLabel ? systemLabel : `${systemLabel} · ${scope}`,
          types: [],
        });
      groups.get(key)!.types.push(type);
    }
    for (const [key, group] of groups) {
      const section = disclosure(parent, group.label, key, kind === "node");
      section.dataset.paletteGroup = group.types[0].group ?? "";
      for (const type of group.types) makeTool(section, kind, type);
    }
  }
  const empty = text(
    "p",
    "No types match these filters. Reset the filters or use Auto edge to choose a relationship from its endpoints.",
    "sidebar-empty palette-no-results",
  );
  host.append(empty);
  const filter = () => {
    state.query = search.value;
    state.system = system.value;
    state.group = scope.value;
    const needle = state.query.trim().toLowerCase();
    const filtered = !!needle || !!state.system || !!state.group;
    for (const item of items) {
      item.row.hidden =
        (!item.special && !!state.system && (item.type.systemId ?? profile.id) !== state.system) ||
        (!item.special && !!state.group && item.type.group !== state.group) ||
        (!!needle && !item.search.includes(needle));
    }
    for (const { element, key, initial } of [...sections].reverse()) {
      const visible = [...element.querySelectorAll<HTMLElement>(".palette-item")].some(
        (row) => !row.hidden,
      );
      element.hidden = !visible;
      element.open = filtered && visible ? true : (state.expanded.get(key) ?? initial);
    }
    const visible = items.filter((item) => !item.row.hidden).length;
    empty.hidden = visible > 0;
    count.textContent = `${visible} ${visible === 1 ? "type" : "types"}${filtered ? ` of ${items.length}` : ""}`;
    reset.hidden = !state.query && !state.system && !state.group;
  };
  reset.addEventListener("click", () => {
    search.value = "";
    system.value = "";
    scope.value = "";
    filter();
    search.focus();
  });
  search.addEventListener("input", filter);
  system.addEventListener("change", filter);
  scope.addEventListener("change", filter);
  filter();
}
