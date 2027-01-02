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
import { createPaletteShortcuts, paletteShortcutKey } from "./palette-shortcuts.js";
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

type ShortcutSection = "pinned" | "recent";
interface PaletteTool {
  readonly kind: "node" | "edge";
  readonly type: NodeType | EdgeType;
  readonly special?: boolean;
}
interface ToolControls {
  readonly shortcutKey: string;
  readonly row: HTMLElement;
  readonly item: HTMLButtonElement;
  readonly pin: HTMLButtonElement;
}

let paletteShortcuts: ReturnType<typeof createPaletteShortcuts> | undefined;

function pinIcon(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "M8 9.5v4.75M5 2.5h6L10 4v3l1.5 1.75v.75h-7v-.75L6 7V4z");
  svg.append(path);
  return svg;
}

/** Palette visibility and expansion are session state; they never change model membership. */
export function renderTypePalette(host: HTMLElement, ctx: PaletteContext): void {
  const { profile, state } = ctx;
  const shortcuts = (paletteShortcuts ??= createPaletteShortcuts(() => window.localStorage));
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
  const filterPanel = text("div", "", "palette-filter-options");
  filterPanel.id = "palette-extra-filters";
  const filterToggle = document.createElement("button");
  filterToggle.type = "button";
  filterToggle.className = "palette-filter-toggle";
  filterToggle.setAttribute("aria-controls", filterPanel.id);
  const setFiltersOpen = (open: boolean) => {
    filterPanel.hidden = !open;
    filterToggle.setAttribute("aria-expanded", String(open));
  };
  setFiltersOpen(state.expanded.get("filters") ?? false);
  filterToggle.addEventListener("click", () => {
    const open = filterPanel.hasAttribute("hidden");
    state.expanded.set("filters", open);
    setFiltersOpen(open);
  });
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
    (control === search ? filters : filterPanel).append(row);
  }
  const filterActions = text("div", "", "palette-filter-actions");
  const count = text("span", "", "palette-result-count");
  count.setAttribute("role", "status");
  count.setAttribute("aria-live", "polite");
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "palette-reset";
  reset.textContent = "Reset";
  reset.setAttribute("aria-label", "Reset filters");
  filterActions.append(filterToggle, count, reset);
  filters.append(filterActions, filterPanel);
  host.append(filters);

  const items: (ToolControls & { tool: PaletteTool; search: string })[] = [];
  const canonical = new Map<string, (typeof items)[number]>();
  const shortcutGroups = (
    [
      ["pinned", "Pinned"],
      ["recent", "Recently used"],
    ] as const
  ).map(([key, label]) => {
    const element = disclosure(host, label, key, true);
    element.classList.add("palette-shortcuts");
    const list = text("div", "", "palette-shortcut-list");
    element.append(list);
    return { key, element, list, rows: new Map<string, ToolControls>(), initial: true };
  });

  const makeTool = (
    parent: HTMLElement,
    { kind, type }: PaletteTool,
    shortcut?: ShortcutSection,
  ): ToolControls => {
    const shortcutKey = paletteShortcutKey(kind, profile.id, type);
    const row = text("div", "", "palette-item palette-pinnable-item");
    if (shortcut) row.dataset.shortcutId = type.id;
    else row.dataset.typeId = type.id;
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
    const shortcutLabel = shortcut === "pinned" ? "pinned" : "recent";
    const toolLabel = type.systemLabel ? `${type.label} · ${type.systemLabel}` : type.label;
    item.setAttribute(
      "aria-label",
      shortcut
        ? `Use ${shortcutLabel} ${kind === "node" ? "node" : "relationship"}: ${toolLabel}`
        : kind === "node"
          ? `Add ${type.label}`
          : `Connect ${type.label}`,
    );
    item.setAttribute(
      "aria-pressed",
      String(ctx.activeTool?.kind === kind && ctx.activeTool.type === type.id),
    );
    item.disabled = !ctx.enabled;
    if (shortcut) item.dataset.shortcutTool = "";
    else {
      item.dataset.typeId = type.id;
      item.dataset.systemId = type.systemId ?? profile.id;
    }
    item.dataset.kind = kind;
    item.addEventListener("click", () => {
      if (item.disabled) return;
      const focused = document.activeElement === item;
      recordUse(shortcutKey);
      if (focused && !item.isConnected) restoreToolFocus(shortcutKey, "item");
      ctx.activate(kind, type.id);
    });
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
      item.addEventListener("dragend", (event) => {
        if (event.dataTransfer?.dropEffect === "copy") recordUse(shortcutKey);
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
    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "palette-pin";
    pin.setAttribute(
      "aria-label",
      shortcut ? `Pin ${shortcutLabel} tool: ${toolLabel}` : `Pin ${toolLabel}`,
    );
    pin.append(pinIcon());
    updatePin(pin, shortcutKey, type.label);
    pin.addEventListener("click", () => {
      const focused = document.activeElement === pin;
      shortcuts.togglePin(shortcutKey);
      const original = canonical.get(shortcutKey);
      if (original) updatePin(original.pin, shortcutKey, type.label);
      refreshShortcuts();
      if (focused && !pin.isConnected) restoreToolFocus(shortcutKey, "pin");
    });
    row.append(
      item,
      pin,
      informationButton(help, {
        preview,
        label: shortcut ? `Details for ${shortcutLabel} tool: ${toolLabel}` : `About ${toolLabel}`,
      }),
    );
    parent.append(row);
    return { shortcutKey, row, item, pin };
  };
  const addTool = (parent: HTMLElement, tool: PaletteTool) => {
    const { type } = tool;
    const entry = {
      ...makeTool(parent, tool),
      tool,
      search:
        `${type.label} ${type.id} ${type.systemLabel ?? ""} ${type.group ?? ""} ${type.description ?? ""}`.toLowerCase(),
    };
    items.push(entry);
    canonical.set(entry.shortcutKey, entry);
  };

  const specials = disclosure(host, "Annotations & views", "specials", true);
  for (const type of nodes.filter((type) => type.special))
    addTool(specials, { kind: "node", type, special: true });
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
      for (const type of group.types) addTool(section, { kind, type });
    }
  }
  const empty = text(
    "p",
    "No types match these filters. Reset the filters or use Auto edge to choose a relationship from its endpoints.",
    "sidebar-empty palette-no-results",
  );
  host.append(empty);
  const eligible = new Set(canonical.keys());
  function updatePin(pin: HTMLButtonElement, key: string, label: string): void {
    const pinned = shortcuts.isPinned(key);
    pin.setAttribute("aria-pressed", String(pinned));
    pin.title = `${pinned ? "Unpin" : "Pin"} ${label}`;
  }
  function recordUse(key: string): void {
    if (shortcuts.recordUse(key) && filters.isConnected) refreshShortcuts();
  }
  function restoreToolFocus(key: string, control: "item" | "pin"): void {
    for (const candidate of [
      ...shortcutGroups.map(({ rows }) => rows.get(key)?.[control]),
      canonical.get(key)?.[control],
      search,
    ]) {
      candidate?.focus();
      if (document.activeElement === candidate) return;
    }
  }
  const updateSection = ({ element, key, initial }: (typeof sections)[number]) => {
    const visible = [...element.querySelectorAll<HTMLElement>(".palette-item")].some(
      (row) => !row.hidden,
    );
    element.hidden = !visible;
    const filtered = !!state.query.trim() || !!state.system || !!state.group;
    element.open = filtered && visible ? true : (state.expanded.get(key) ?? initial);
  };
  function syncShortcutVisibility(): void {
    for (const { rows } of shortcutGroups) {
      for (const [key, { row }] of rows) row.hidden = canonical.get(key)?.row.hidden ?? true;
    }
  }
  function refreshShortcuts(): void {
    const visible = shortcuts.visible(eligible);
    for (const group of shortcutGroups) {
      const { key, list, rows } = group;
      const keys = visible[key];
      const current = [...rows.keys()];
      if (keys.length === current.length && keys.every((entry, index) => entry === current[index]))
        continue;
      rows.clear();
      list.replaceChildren();
      for (const shortcutKey of keys) {
        const original = canonical.get(shortcutKey);
        if (original) {
          const controls = makeTool(list, original.tool, key);
          controls.row.hidden = original.row.hidden;
          rows.set(shortcutKey, controls);
        }
      }
      updateSection(group);
    }
  }

  const filter = () => {
    state.query = search.value;
    state.system = system.value;
    state.group = scope.value;
    const needle = state.query.trim().toLowerCase();
    const filtered = !!needle || !!state.system || !!state.group;
    for (const {
      row,
      tool: { type, special },
      search: searchText,
    } of items) {
      row.hidden =
        (!special && !!state.system && (type.systemId ?? profile.id) !== state.system) ||
        (!special && !!state.group && type.group !== state.group) ||
        (!!needle && !searchText.includes(needle));
    }
    syncShortcutVisibility();
    for (const section of [...sections].reverse()) updateSection(section);
    const extraFilterCount = Number(!!state.system) + Number(!!state.group);
    filterToggle.textContent = extraFilterCount ? `Filters (${extraFilterCount})` : "Filters";
    filterToggle.classList.toggle("has-active-filters", extraFilterCount > 0);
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
  refreshShortcuts();
  filter();
}
