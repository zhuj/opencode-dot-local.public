import { formatLogMessage } from "../../logging.js";
import {
  MAX_EDGE_DISTANCE,
  MAX_NODE_DISTANCE,
  MAX_NODE_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  MIN_NODE_DISTANCE,
  MIN_NODE_EDGE_DISTANCE,
  resolveConnectionPreferences,
} from "../connection-preferences.js";
import type { ConnectionRouting, EdgeOverlap, RelationDirection } from "../contracts.js";
import {
  isDocumentationUrl,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
  type ModelSnapshot,
  type Profile,
} from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { ForceLayoutOptions } from "../force-layout.js";
import { type LayoutOptions, MAX_LAYOUT_SPACING, MIN_LAYOUT_SPACING } from "../layout.js";
import {
  defaultLayoutOptions,
  type LayoutActionPreset,
  layoutActionOptions,
} from "../layout-actions.js";
import { compareViews, readabilityDefaults } from "../layout-readability.js";
import {
  edgeOverlapForRoutingStrategy,
  type RoutingStrategy,
  routingStrategyFor,
} from "../layout-routing-strategy.js";
import { projectView } from "../projections.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "../schematic-layout.js";
import { MAX_SCHEMATIC_SPACING, MIN_SCHEMATIC_SPACING } from "../schematic-types.js";
import { type HelpContent, typeHelp } from "../type-help.js";
import { typedDefaults, typedLayoutsForView } from "../typed-layout/availability.js";
import { viewPreview } from "./diagram-preview.js";
import {
  closeTransientInformation,
  disposeInformation,
  hasPinnedInformation,
  informationButton,
} from "./information-ui.js";
import { readLayerLayoutPreferences } from "./layout-layer-options.js";
import { measureViewEdgeLengths } from "./layout-metrics.js";
import { renderViewEdgeLengths } from "./layout-metrics-ui.js";
import { completedLayoutPlans } from "./layout-plan-cache.js";
import { previewLayoutDocument } from "./layout-preview.js";
import { createLayoutProgress } from "./layout-progress.js";
import { layoutProgressState } from "./layout-progress-label.js";
import { initialLayoutScope, type LayoutScope, resolveLayoutScope } from "./layout-scope.js";
import { getDisplayOptions } from "./presentation-state.js";
import { logClientError } from "./request-errors.js";
import { ROUTING_STRATEGY_OPTIONS } from "./routing-strategy-options.js";
import { createLayoutRunner } from "./schematic-layout-runner.js";
import { isDynamicView, layoutWarningsForView } from "./view-presentation.js";
import "./layout-ui.css";

export interface LayoutDialogInitial {
  algorithm?: LayoutOptions["algorithm"] | "schematic";
  operation?: SchematicLayoutOptions["operation"];
  crossingPolicy?: SchematicLayoutOptions["crossingPolicy"];
  routingStrategy?: RoutingStrategy;
  preserveGroups?: boolean;
  scope?: "all" | "selection";
  preset?: "hierarchy" | "flow" | "route" | "advanced";
  useSelectionAsRoots?: boolean;
  live?: boolean;
}

/** A caller may withdraw a pending launch while settings and edits are being saved. */
export interface LayoutDialogLaunch {
  isCurrent(): boolean;
  beforeOpen?(): void;
}

interface LayoutContext {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  selection: string[];
  filtered?: boolean;
  /** Visible occurrence IDs, including context nodes, when a temporary filter is active. */
  visibleNodeIds?: readonly string[];
  initial?: LayoutDialogInitial;
  isCurrent(): boolean;
  apply(options: FiniteLayoutOptions): Promise<void> | void;
  startLive?(options?: Partial<ForceLayoutOptions>): Promise<void> | void;
  report(error: unknown): void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag);
  item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function select(choices: readonly (readonly [string, string])[]): HTMLSelectElement {
  const control = element("select");
  control.append(...choices.map(([value, label]) => new Option(label, value)));
  return control;
}

function help(title: string, summary: string, details: string[] = []): HelpContent {
  return { title, summary, details, links: [] };
}

const layoutAlgorithms = [
  ["layered", "Layered"],
  ["layered-enhanced", "Layered enhanced"],
  ["schematic", "Schematic"],
  ["radial", "Radial hierarchy"],
  ["grid", "Grid"],
  ["circle", "Circle"],
] as const satisfies readonly (readonly [LayoutOptions["algorithm"] | "schematic", string])[];

export async function openLayoutDialog(ctx: LayoutContext): Promise<void> {
  if (document.querySelector("dialog.layout-dialog[open]") || !ctx.isCurrent()) return;
  const { snapshot, profile, viewId } = ctx;
  const model = snapshot.document;
  const view = projectView(model, profile, viewId);
  const typedLayouts = view.all ? [] : typedLayoutsForView(profile, view.viewTypeId);
  const dynamic = ctx.filtered === true || isDynamicView(model, viewId);
  const filtered = ctx.filtered === true;
  const selected = [
    ...new Set(ctx.selection.filter((id) => id.startsWith("node:")).map((id) => id.slice(5))),
  ].filter((id) => Object.hasOwn(view.nodes, id));
  const initialPreset =
    ctx.initial?.preset && ctx.initial.preset !== "advanced" ? ctx.initial.preset : undefined;
  const initialOptions =
    initialPreset || ctx.initial?.useSelectionAsRoots
      ? layoutActionOptions(model, profile, viewId, {
          preset: initialPreset ?? "hierarchy",
          ...(ctx.initial?.useSelectionAsRoots && selected.length ? { rootIds: selected } : {}),
        })
      : defaultLayoutOptions(model, profile, viewId);
  const initialSchematic = "operation" in initialOptions ? initialOptions : undefined;
  const initialPreferences = resolveConnectionPreferences(view.layout, initialOptions);
  const previous = document.activeElement;
  closeTransientInformation();

  return new Promise((resolve) => {
    const dialog = element("dialog", "layout-dialog");
    dialog.setAttribute("aria-labelledby", "layout-title");
    const heading = element("h2", "", "Auto layout");
    heading.id = "layout-title";
    const description = element(
      "p",
      "layout-description",
      `Layout changes to ${view.name} can be undone in one step.`,
    );
    const form = element("form");
    let liveMode = ctx.initial?.live === true;
    let activePreset: LayoutActionPreset | "live" | undefined = liveMode ? "live" : initialPreset;
    const presets = element("div", "layout-presets");
    presets.setAttribute("role", "group");
    presets.setAttribute("aria-label", "Layout goal");
    const presetButtons = new Map<LayoutActionPreset | "live", HTMLButtonElement>();
    for (const [value, label, detail] of [
      ["hierarchy", "Tidy hierarchy", "Semantic levels and routed connections"],
      ["flow", "Flow", "Follow relationship direction"],
      ["route", "Connections", "Keep nodes in place"],
      ["live", "Live hierarchy", "Move and settle continuously"],
    ] as const) {
      if (value === "live" && !ctx.startLive) continue;
      const choice = element("button", "layout-preset");
      choice.type = "button";
      choice.dataset.layoutPreset = value;
      choice.append(element("strong", "", label), element("span", "", detail));
      choice.setAttribute("aria-label", label);
      choice.setAttribute("aria-pressed", String(value === activePreset));
      presets.append(choice);
      presetButtons.set(value, choice);
    }
    const intent = element("p", "layout-intent");
    intent.setAttribute("role", "status");
    const basic = element("fieldset", "layout-settings layout-basic-settings");
    const advanced = element("details", "layout-advanced");
    advanced.append(element("summary", "", "Advanced options"));
    advanced.open = ctx.initial?.preset === "advanced" || ctx.initial?.algorithm !== undefined;
    const settings = element("fieldset", "layout-settings");
    const algorithm = select(layoutAlgorithms);
    if (typedLayouts.length) {
      const group = element("optgroup");
      group.label = "Specialized for this view type";
      for (const layout of typedLayouts) {
        const option = new Option(layout.label, layout.id);
        option.title = layout.description;
        group.append(option);
      }
      algorithm.append(group);
    }
    const selectedTyped = () => typedLayouts.find((layout) => layout.id === algorithm.value);
    algorithm.value =
      ctx.initial?.algorithm ??
      (initialOptions.algorithm === "typed"
        ? initialOptions.layoutId
        : (initialOptions.algorithm ?? "schematic"));
    const typedDescription = element("div", "layout-typed-description");
    typedDescription.dataset.testid = "typed-layout-description";
    const updateTypedDescription = () => {
      const layout = selectedTyped();
      typedDescription.hidden = !typedLayouts.length;
      typedDescription.replaceChildren(
        element(
          "p",
          "",
          layout?.description ??
            "This view type has specialized layouts in the Algorithm menu. Choose one to preview its arrangement before applying it.",
        ),
      );
      if (layout) {
        typedDescription.append(
          element(
            "p",
            "layout-typed-note",
            "Uses existing view occurrences and recorded relationships. Applying changes positions and routes; it does not assign work, schedule items, or change model relationships.",
          ),
        );
        typedDescription.append(
          element(
            "p",
            "layout-typed-note",
            balancedSelected()
              ? "Arranges the view with this algorithm, then computes balanced routes. Preview shows the complete result before it can be applied."
              : "Improves placement and connections in successive passes for up to 5 seconds. Each pass is checked; the preview keeps the best verified result.",
          ),
        );
        const links = element("div", "layout-typed-links");
        for (const source of layout.documentation)
          if (isDocumentationUrl(source.url)) {
            const link = element("a", "", source.label);
            link.href = source.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            links.append(link);
          }
        typedDescription.append(links);
      }
    };
    const operation = select([
      ["arrange-route", "Arrange + route"],
      ["route-only", "Route only"],
    ]);
    operation.value = ctx.initial?.operation ?? initialSchematic?.operation ?? "arrange-route";
    const arrangement = select([
      ["staggered", "Staggered"],
      ["banded", "Banded"],
    ]);
    arrangement.value = initialSchematic?.arrangement ?? view.layout?.arrangement ?? "staggered";
    const routingSpace = select([
      ["auto", "Auto (expand dense views)"],
      ["compact", "Keep compact placement"],
    ]);
    routingSpace.value = initialSchematic?.routingSpace ?? view.layout?.routingSpace ?? "auto";
    const captions = select([
      ["type", "Relationship type"],
      ["label", "Label / verb"],
      ["both", "Label and type"],
      ["hidden", "Hidden"],
    ]);
    captions.value = initialSchematic?.caption ?? view.layout?.caption ?? "type";
    const direction = select([
      ["right", "Left → right"],
      ["left", "Right → left"],
      ["down", "Top → bottom"],
      ["up", "Bottom → top"],
    ]);
    direction.value = initialOptions.direction;
    const relationDirection = select([
      ["reverse", "Target → source"],
      ["forward", "Source → target"],
    ]);
    relationDirection.value = initialPreferences.relationDirection;
    const connectionRouting = select([
      ["smooth", "Smooth"],
      ["direct", "Direct (straight)"],
      ["perpendicular", "Automatic perpendicular"],
    ]);
    connectionRouting.value = initialPreferences.connectionRouting;
    const routingStrategy = select(ROUTING_STRATEGY_OPTIONS);
    routingStrategy.value =
      ctx.initial?.routingStrategy ??
      (ctx.initial?.crossingPolicy === "balanced"
        ? "balanced"
        : routingStrategyFor(initialOptions));
    const balancedSelected = () => !liveMode && routingStrategy.value === "balanced";
    const selectedEdgeOverlap = (): EdgeOverlap =>
      edgeOverlapForRoutingStrategy(routingStrategy.value as RoutingStrategy);
    let nonBalancedShape = initialPreferences.connectionRouting;
    let previousStrategy = routingStrategy.value;
    let manualProtectionExplicit = false;
    let balancedManualDefaultApplied = routingStrategy.value === "balanced";
    const minimumEdgeDistance = element("input");
    minimumEdgeDistance.type = "number";
    minimumEdgeDistance.required = true;
    minimumEdgeDistance.min = String(MIN_EDGE_DISTANCE);
    minimumEdgeDistance.max = String(MAX_EDGE_DISTANCE);
    minimumEdgeDistance.step = "any";
    minimumEdgeDistance.value = String(initialPreferences.minimumEdgeDistance);
    minimumEdgeDistance.inputMode = "decimal";
    const minimumNodeDistance = element("input");
    minimumNodeDistance.type = "number";
    minimumNodeDistance.required = true;
    minimumNodeDistance.min = String(MIN_NODE_DISTANCE);
    minimumNodeDistance.max = String(MAX_NODE_DISTANCE);
    minimumNodeDistance.step = "any";
    minimumNodeDistance.value = String(initialPreferences.minimumNodeDistance);
    minimumNodeDistance.inputMode = "decimal";
    const minimumNodeEdgeDistance = element("input");
    minimumNodeEdgeDistance.type = "number";
    minimumNodeEdgeDistance.required = true;
    minimumNodeEdgeDistance.min = String(MIN_NODE_EDGE_DISTANCE);
    minimumNodeEdgeDistance.max = String(MAX_NODE_EDGE_DISTANCE);
    minimumNodeEdgeDistance.step = "any";
    minimumNodeEdgeDistance.value = String(initialPreferences.minimumNodeEdgeDistance);
    minimumNodeEdgeDistance.inputMode = "decimal";
    const selectedLabel =
      !dynamic && selected.length ? `Selected nodes (${selected.length})` : "Selected nodes";
    const roots = select([
      ["automatic", "Automatic roots"],
      ["selection", selectedLabel],
    ]);
    roots.options[1].disabled = !selected.length;
    roots.value = ctx.initial?.useSelectionAsRoots && selected.length ? "selection" : "automatic";
    const spacing = element("input");
    spacing.type = "number";
    spacing.min = String(MIN_LAYOUT_SPACING);
    spacing.max = String(MAX_LAYOUT_SPACING);
    spacing.step = "any";
    spacing.required = true;
    spacing.value = String(initialOptions.spacing);
    spacing.inputMode = "numeric";
    const scope = select([
      ...(filtered ? [["visible", "Filtered diagram"] as const] : []),
      ["all", filtered ? "Entire view (including hidden nodes)" : "Entire view"],
      ["selection", selectedLabel],
    ]);
    const selectionScopeOption = [...scope.options].find((option) => option.value === "selection")!;
    selectionScopeOption.disabled = selected.length < 2;
    scope.value = initialLayoutScope(filtered, ctx.initial?.scope);
    const resetRoutes = element("input");
    resetRoutes.type = "checkbox";
    const respectPins = element("input");
    respectPins.type = "checkbox";
    respectPins.checked = initialOptions.respectPins === true;
    const preserveManual = element("input");
    preserveManual.type = "checkbox";
    preserveManual.checked = initialOptions.preserveManualRoutes === true;
    const preserveGroups = element("input");
    preserveGroups.type = "checkbox";
    preserveGroups.checked =
      (ctx.initial?.preserveGroups ?? initialOptions.preserveGroups) === true;
    if (routingStrategy.value === "balanced") {
      connectionRouting.value = "perpendicular";
      preserveManual.checked = true;
    }
    const routeConnections = element("input");
    routeConnections.type = "checkbox";
    routeConnections.checked = true;
    const layerWrapping = element("input");
    layerWrapping.type = "checkbox";
    layerWrapping.checked = view.layout?.layerWrapping !== false;
    const maxLayerSpan = element("input");
    maxLayerSpan.type = "number";
    maxLayerSpan.min = String(MIN_LAYER_SPAN);
    maxLayerSpan.max = String(MAX_LAYER_SPAN);
    maxLayerSpan.step = "any";
    maxLayerSpan.placeholder = "Automatic";
    maxLayerSpan.inputMode = "numeric";
    maxLayerSpan.value =
      view.layout?.maxLayerSpan === undefined ? "" : String(view.layout.maxLayerSpan);
    const edgeLengthPriority = select([
      ["longest-first", "Longest connection first"],
      ["total-first", "Total connection length first"],
    ]);
    edgeLengthPriority.value = view.layout?.edgeLengthPriority ?? "longest-first";
    let fieldSequence = 0;
    const field = (
      name: string,
      control: HTMLSelectElement | HTMLInputElement,
      content: HelpContent,
      inline = false,
    ): HTMLElement => {
      const container = element(
        "div",
        inline ? "layout-field layout-field-inline" : "layout-field",
      );
      const caption = element("div", "layout-field-caption");
      const label = element("label", "", name);
      control.id = `layout-field-${fieldSequence++}`;
      control.dataset.layoutOption = name.toLowerCase().replaceAll(" ", "-");
      label.htmlFor = control.id;
      caption.append(
        label,
        informationButton(content, { container: dialog, label: `About ${name.toLowerCase()}` }),
      );
      if (inline) container.append(control, caption);
      else container.append(caption, control);
      return container;
    };
    settings.append(
      field(
        "Algorithm",
        algorithm,
        help(
          "Layout algorithm",
          "Schematic arranges semantic hierarchies and updates automatic connections using each edge’s chosen shape.",
          [
            "Automatic perpendicular paths use short rounded corners, separate self-loop tracks and captions relative to route segments. You can change options or cancel while the preview is being calculated.",
            "Routing strategy controls shared paths and point crossings. Other parallel perpendicular tracks keep the requested minimum gap.",
            "Layered puts each level of the hierarchy in a single row or column. Layered enhanced groups nodes by type within each level and looks for shorter connections. These arrange positions by default; Balanced routes adds a routing pass after placement.",
            "Schematic with selected hierarchy roots reuses enhanced layered placement, then routes connections around the resulting nodes.",
            "Radial hierarchy arranges levels outward from roots. Grid forms rows and columns. Circle places nodes around the perimeter.",
            "Specialized choices are available for compatible typed views. Their subsystem algorithms arrange recorded organization, process, realization, deployment, or planning relationships.",
          ],
        ),
      ),
    );
    settings.append(typedDescription);
    const operationField = field(
      "Operation",
      operation,
      help(
        "Schematic operation",
        "Arrange + route moves nodes and routes their connections, with the selected protection options.",
        [
          "Route only preserves every node position and size. With a selection, it routes connections touching the selected occurrences, including self-loops.",
        ],
      ),
    );
    const arrangementField = field(
      "Arrangement",
      arrangement,
      help(
        "Schematic arrangement",
        "Staggered makes a compact diagram with alternating level offsets. Banded aligns semantic levels into rows or columns.",
        [
          "Both use the selected direction. Saved band and order hints take precedence within the automatic arrangement.",
          "Automatic routing space can expand dense diagrams into separate routing bands. Choose Keep compact placement to retain the compact arrangement.",
        ],
      ),
    );
    const routingSpaceField = field(
      "Routing space",
      routingSpace,
      help(
        "Routing space",
        "Auto gives dense, fully movable diagrams extra routing space to finish quickly. Compact keeps the chosen Staggered or Banded placement.",
        [
          "Automatic expansion can produce a much wider or taller diagram. It preserves semantic levels, direction and explicit order hints.",
          "Pinned nodes, unselected nodes and preserved manual routes keep their existing protections. Compact routing can take longer on dense views.",
          "The choice is saved per view. Route only keeps every node position in either mode.",
        ],
      ),
    );
    settings.append(operationField, arrangementField, routingSpaceField);
    settings.append(
      field(
        "Direction",
        direction,
        help(
          "Layer direction",
          "Choose where successive hierarchy levels appear: left to right, right to left, top to bottom, or bottom to top.",
          [
            "Direction applies to both Layered options, specialized layouts, and Schematic Arrange + route. Radial hierarchy, Grid and Circle do not use an axis direction. Route only keeps node positions.",
            "This changes diagram geometry; relationship sources, targets and arrow meaning stay unchanged.",
            "Relationship direction in either Layered option, or a reversed relationship role in Schematic, chooses hierarchy order independently of the layout direction.",
          ],
        ),
      ),
    );
    const relationField = field(
      "Relationship direction",
      relationDirection,
      help(
        "Hierarchy relationship direction",
        "Choose which end of a relationship establishes the presentation hierarchy. The default is Target → source.",
        [
          "This order applies to hierarchical layouts and live hierarchy. Per-type relationship roles can override it. Source and target IDs and arrow meaning stay unchanged.",
          "For a Feature → Project ownership relation, choose Target → source and Top → bottom to place the Project above its Features. The relationship itself is unchanged.",
        ],
      ),
    );
    const rootsField = field(
      "Hierarchy roots",
      roots,
      help(
        "Hierarchy roots",
        "Use automatic roots or make the selected occurrences the presentation roots.",
        [
          "Select one or more nodes before opening Auto layout to make them roots. Other components retain automatic roots. Root choice is specific to this layout operation.",
          "Roots do not limit scope: choose Filtered diagram or Entire view to arrange their neighbors too. With Schematic, roots use enhanced layered placement followed by routing; relationship meaning and arrow direction stay unchanged.",
          "Selected roots rank their connected components by relationship distance, in either direction. This replaces semantic band and relationship-role ordering for placement; roles still guide connection routing. Other components keep automatic roots.",
        ],
      ),
    );
    settings.append(relationField, rootsField);
    const connectionField = field(
      "Default edge shape",
      connectionRouting,
      help(
        "Default edge shape",
        "Edges set to View default inherit this shape. Individual edge overrides keep their chosen shape.",
        [
          "Smooth is the default for new views. Direct uses straight connections. Automatic perpendicular uses right-angle routes with the requested minimum gap.",
          "Balanced routes use Automatic perpendicular for this run. With Connections, the saved view default stays unchanged; an arranging layout saves its usual view preferences.",
          "Moving a node never changes its connections’ shape choices. Use View to reset all overrides or remove every middle point explicitly.",
        ],
      ),
    );
    const nodeGapField = field(
      "Node to node distance",
      minimumNodeDistance,
      help(
        "Node to node distance",
        "Minimum gap between node outlines and their visible port tabs, in diagram units.",
        [
          "Layer spacing can add more room between hierarchy levels. Route only keeps nodes fixed, so it cannot increase their separation.",
          "Pinned nodes and protected manual-route endpoints can constrain separation when their protection is enabled.",
        ],
      ),
    );
    const nodeEdgeGapField = field(
      "Node to edge distance",
      minimumNodeEdgeDistance,
      help(
        "Node to edge distance",
        "Minimum gap between automatically routed perpendicular edges and unrelated node outlines or port tabs.",
        [
          "Connections still meet their own source and target. Smooth and direct shapes keep their chosen geometry; this control applies to obstacle-avoiding perpendicular routes.",
        ],
      ),
    );
    const edgeGapField = field(
      "Edge to edge distance",
      minimumEdgeDistance,
      help(
        "Edge to edge distance",
        "Minimum separation between parallel perpendicular tracks, in diagram units.",
        [
          "The routing strategy can allow shared runs near common endpoints. Named ports remain attached; the preview reports constrained routes.",
        ],
      ),
    );
    const routingStrategyField = field(
      "Routing strategy",
      routingStrategy,
      help(
        "Routing strategy",
        "Choose how perpendicular connections handle shared tracks and point crossings.",
        [
          "Separate paths uses the standard router with padded tracks. Sharing options permit short common runs near shared endpoints, either for the same relationship type or across types.",
          "Balanced routes favors short, separate paths and permits clear point crossings when avoiding them would require a long detour. Parallel runs keep the requested edge gap; an allowed crossing does not need that gap at its exact intersection.",
          "Balanced routes runs after the selected layout arranges nodes. Connections keeps every node fixed. Explicit edge shapes and protected manual routes remain constraints.",
          "Balanced routes defaults to preserving manual routes. You can explicitly release that protection; later preset changes keep your choice.",
          "The balanced strategy applies to this run. Preview warnings identify unresolved connections and retained geometry that still needs attention.",
        ],
      ),
    );
    routingStrategyField.classList.add("layout-routing-strategy");
    const routingStrategyHint = element("p", "layout-routing-hint");
    routingStrategyHint.id = `${routingStrategy.id}-hint`;
    routingStrategy.setAttribute("aria-describedby", routingStrategyHint.id);
    routingStrategyField.append(routingStrategyHint);
    settings.append(
      connectionField,
      routingStrategyField,
      nodeGapField,
      nodeEdgeGapField,
      edgeGapField,
    );
    const spacingField = field(
      "Layer spacing",
      spacing,
      help(
        "Layer spacing",
        "Preferred gap between hierarchy levels or arranged rows, in diagram units.",
        [
          "The node to node distance remains a minimum. Increase layer spacing to give a hierarchy more room without spreading every sibling apart.",
        ],
      ),
    );
    settings.append(spacingField);
    const wrappingField = field(
      "Wrap wide layers",
      layerWrapping,
      help(
        "Wrap wide layers",
        "Place elements from the same semantic layer in several rows or columns when a single strip would be too wide.",
        [
          "Layer order, selected roots, pinned objects, named ports and protected manual-route endpoints remain constraints.",
          "With a horizontal layout, a layer wraps into columns; with a vertical layout, it wraps into rows. Semantic planning matrices keep their coordinate meaning.",
        ],
      ),
      true,
    );
    const layerDetails = element("details", "layout-layer-settings");
    layerDetails.append(element("summary", "", "Advanced connection layout"));
    const layerGrid = element("div", "layout-layer-grid");
    const spanField = field(
      "Target layer span",
      maxLayerSpan,
      help(
        "Target layer span",
        `Cross-axis target from ${MIN_LAYER_SPAN} to ${MAX_LAYER_SPAN} canvas units. Leave blank for Automatic.`,
        [
          "This is the span of one layer before rotating it into the selected direction, not a cap on the whole diagram.",
          "A wide object, pin, protected route, or several components can exceed the target. Clearance and protected geometry take priority.",
        ],
      ),
    );
    const priorityField = field(
      "Connection length priority",
      edgeLengthPriority,
      help(
        "Connection length priority",
        "Choose which edge-length objective wins when candidate layouts trade off long individual connections against the total.",
        [
          "Longest connection first compares the maximum connection length, then total length. Total connection length first compares the total, then the maximum.",
          "Layered enhanced scores only connections from a layer to the one immediately before it in the hierarchy. This placement score does not create new routes; Balanced routes adds a separate routing pass.",
          "The preview measures every visible connection across the whole view. Those numbers are not the optimization score and can increase even when the scored connections get shorter.",
        ],
      ),
    );
    layerGrid.append(spanField, priorityField);
    layerDetails.append(layerGrid);
    settings.append(wrappingField, layerDetails);
    settings.append(
      field(
        "Scope",
        scope,
        help(
          "Layout scope",
          "Arrange the filtered diagram, the entire view, or explicitly selected nodes.",
          [
            "With a temporary filter, Filtered diagram is the default and hidden nodes stay fixed. Entire view explicitly includes hidden nodes. Preview includes fixed surrounding context used to avoid obstacles.",
            "Routing can update connections touching the scoped nodes while keeping their other endpoints fixed. Connections can use one node, including a node with self-loops. Arranging needs at least two nodes.",
          ],
        ),
      ),
    );
    const captionField = field(
      "Captions",
      captions,
      help("Relationship captions", "Choose the text shown on connections in this view.", [
        "Label / verb uses an explicit label, a custom relationship verb, or DFD data. Relationship type uses the semantic type name. Label and type combines distinct values. Hidden removes the caption without changing the relationship.",
        "Captions stay horizontal and can be placed relative to a route segment. The setting is saved only when you apply the layout.",
      ]),
    );
    const pinsField = field(
      "Respect pinned nodes",
      respectPins,
      help("Pinned occurrences", "Keep nodes pinned in this view at their current position.", [
        "On by default for ArchiMate actions. Pins belong to a view. Route only keeps every node fixed regardless of this setting.",
        "Nodes explicitly pinned or dragged during a live-layout session remain fixed for that session.",
      ]),
      true,
    );
    const preserveField = field(
      "Preserve manual routes",
      preserveManual,
      help("Manual connections", "Keep bends that you edited manually.", [
        "On by default for ArchiMate actions and Balanced routes. When enabled, both endpoints of a preserved route stay fixed so its saved bends stay in place.",
        "In standard Layered enhanced, turning protection off lets endpoints move without creating new routes. Balanced routes then routes eligible connections after placement. Use Reset edge routes in a standard strategy to clear saved bends and shape overrides explicitly.",
        "Routing layouts can replace unprotected bends with automatic routes that retain named endpoint ports.",
      ]),
      true,
    );
    const groupsField = field(
      "Preserve groups and swimlanes",
      preserveGroups,
      help(
        "Preserve groups and swimlanes",
        "Keep group boundaries and membership; rearrange nodes inside each group.",
        [
          "On by default for ArchiMate actions. Applies to the selected finite placement algorithm and follows the chosen scope, pins and manual-route protection.",
          "Connections keeps all node positions and group boundaries fixed, so this option is unavailable for route-only runs.",
        ],
      ),
      true,
    );
    groupsField.classList.add("layout-group-protection");
    const groupsHint = element(
      "p",
      "layout-routing-hint",
      "Keep group boundaries and membership; rearrange nodes inside each group.",
    );
    groupsHint.id = `${preserveGroups.id}-hint`;
    preserveGroups.setAttribute("aria-describedby", groupsHint.id);
    groupsField.append(groupsHint);
    const resetField = field(
      "Reset edge routes",
      resetRoutes,
      help(
        "Reset edge routes",
        "Clear bends and shape overrides on connections attached to nodes in the chosen scope, even if their positions stay unchanged.",
        [
          "The edge shape resets to View default and route protection becomes Automatic. Named endpoint ports stay in place.",
          "In Layered enhanced, resetting bends overrides manual-route protection but still respects the pinned-node option.",
        ],
      ),
      true,
    );
    const routeField = field(
      "Route connections",
      routeConnections,
      help(
        "Specialized layout routing",
        "Update automatic connections after arranging nodes, using their chosen edge shape. Perpendicular paths route around obstacles.",
        [
          "Turn this off for a faster position-only arrangement. Saved bends attached to moved endpoints are cleared; preserved manual routes and their endpoints stay fixed.",
        ],
      ),
      true,
    );
    settings.append(captionField, pinsField, preserveField, resetField, routeField);
    const roles = element("details", "layout-role-settings");
    roles.append(element("summary", "", "Relationship roles"));
    const rolesDescription = element(
      "p",
      "layout-role-description",
      "Override how relationship types influence this view’s hierarchy. Auto uses the subsystem semantics; reversing a role changes presentation only.",
    );
    rolesDescription.append(
      informationButton(
        help(
          "Relationship roles",
          "Roles guide the arrangement without changing relationship meaning.",
          [
            "Hierarchy places parent and child levels. Traceability, dependency and association connections are routed without defining hierarchy. Annotation connections join notes to their subjects.",
            "Auto uses the subsystem definition. A direction override is available after choosing an explicit role; it changes the hierarchy presented in this view, not the semantic source and target.",
          ],
        ),
        { container: dialog, label: "About relationship roles" },
      ),
    );
    roles.append(rolesDescription);
    const roleControls = new Map<
      string,
      { role: HTMLSelectElement; direction: HTMLSelectElement }
    >();
    const usedTypes = new Set(
      Object.values(view.edges).map((edge) => model.relationships[edge.relationshipId]?.type),
    );
    for (const type of profile.edgeTypes
      .filter((type) => usedTypes.has(type.id))
      .sort((a, b) => a.label.localeCompare(b.label))) {
      const row = element("div", "layout-role-row");
      const label = element("span", "layout-role-caption", type.label);
      label.title = `${type.systemId ?? profile.id} · ${type.id}`;
      label.append(
        informationButton(typeHelp(type, "edge"), {
          container: dialog,
          label: `About ${type.label}`,
        }),
      );
      const role = select([
        ["", "Auto"],
        ["hierarchy", "Hierarchy"],
        ["traceability", "Traceability"],
        ["dependency", "Dependency"],
        ["association", "Association"],
        ["annotation", "Annotation"],
      ]);
      role.value =
        initialSchematic?.edgeRoles?.[type.id]?.role ??
        view.layout?.edgeRoles?.[type.id]?.role ??
        "";
      role.setAttribute("aria-label", `Role for ${type.label}`);
      const roleDirection = select([
        ["", "View direction"],
        ["reverse", "Target → source"],
        ["forward", "Source → target"],
      ]);
      roleDirection.value =
        initialSchematic?.edgeRoles?.[type.id]?.direction ??
        view.layout?.edgeRoles?.[type.id]?.direction ??
        "";
      roleDirection.setAttribute("aria-label", `Direction for ${type.label}`);
      roleControls.set(type.id, { role, direction: roleDirection });
      row.append(label, role, roleDirection);
      roles.append(row);
    }
    settings.append(roles);
    const purpose = element("select");
    purpose.append(new Option("Standard layout", ""));
    for (const layout of typedLayouts) {
      if (layout.systemId !== "archimate4") continue;
      const option = new Option(layout.label, layout.id);
      option.title = layout.description;
      purpose.append(option);
    }
    if (purpose.options.length > 1)
      basic.append(
        field(
          "Readability first",
          purpose,
          help(
            "ArchiMate view purpose",
            "Choose a compatible pattern for the question this view answers.",
            [
              "Keep the pattern and avoid crossings before shortening routes. Balanced uses its own routing trade-off instead.",
            ],
          ),
        ),
      );
    for (const control of [scope, direction, relationDirection]) {
      const container = control.closest(".layout-field");
      if (container) basic.append(container);
    }
    const distances = element("fieldset", "layout-distance-settings");
    distances.append(element("legend", "", "Minimum distance · diagram units"));
    for (const [container, control, label, fullLabel] of [
      [nodeGapField, minimumNodeDistance, "Node–node", "Node to node distance"],
      [nodeEdgeGapField, minimumNodeEdgeDistance, "Node–edge", "Node to edge distance"],
      [edgeGapField, minimumEdgeDistance, "Edge–edge", "Edge to edge distance"],
    ] as const) {
      container.querySelector("label")!.textContent = label;
      control.setAttribute("aria-label", fullLabel);
      distances.append(container);
    }
    basic.append(distances);
    for (const control of [connectionRouting, routingStrategy, roots]) {
      const container = control.closest(".layout-field");
      if (container) basic.append(container);
    }
    const protections = element("div", "layout-protections");
    protections.append(pinsField, preserveField, groupsField);
    basic.append(protections);
    advanced.append(settings);
    const preview = element("div", "layout-preview");
    const previewContent = element("div", "layout-preview-content");
    preview.append(previewContent);
    const previewTitle = element("h3", "", "Preview");
    const status = element("p", "layout-status");
    status.setAttribute("role", "status");
    const comparison = element("p", "layout-comparison");
    comparison.hidden = true;
    const qualityDetails = element("details", "layout-quality");
    qualityDetails.hidden = true;
    qualityDetails.dataset.testid = "typed-layout-quality";
    const lengthDetails = element("details", "layout-quality layout-edge-lengths");
    lengthDetails.hidden = true;
    lengthDetails.dataset.testid = "layout-edge-lengths";
    lengthDetails.open = true;
    const retry = element("button", "button secondary layout-retry", "Retry preview");
    retry.type = "button";
    retry.hidden = true;
    const warnings = element("ul", "layout-warnings");
    const stale = element(
      "p",
      "layout-stale",
      "The diagram changed. Apply will calculate the layout from the current view; reopen this dialog to refresh its preview.",
    );
    stale.setAttribute("role", "status");
    const cancel = element("button", "button secondary", "Cancel");
    cancel.type = "button";
    const apply = element("button", "button primary", "Apply layout");
    apply.type = "submit";
    const applyNote = element("p", "layout-apply-note");
    applyNote.id = "layout-apply-note";
    applyNote.hidden = true;
    applyNote.setAttribute("role", "status");
    apply.setAttribute("aria-describedby", applyNote.id);
    const actions = element("div", "dialog-actions layout-actions");
    const live = element("button", "button secondary layout-live-action", "Start live layout");
    live.type = "button";
    live.hidden = !ctx.startLive;
    live.title =
      "Arrange this canvas continuously with adjustable forces and automatic buffered saving";
    const hierarchicalLive = element(
      "button",
      "button secondary layout-live-action",
      "Start hierarchical live layout",
    );
    hierarchicalLive.type = "button";
    hierarchicalLive.hidden = !ctx.startLive;
    hierarchicalLive.title =
      "Settle into directed layers, reduce crossings, and route automatic connections around nodes";
    const liveScopeNote = element(
      "p",
      "layout-intent layout-live-scope",
      "Live layout uses the entire saved view, including nodes hidden by the temporary filter.",
    );
    liveScopeNote.hidden = true;
    actions.append(applyNote, live, hierarchicalLive, cancel, apply);
    form.append(
      presets,
      intent,
      basic,
      advanced,
      previewTitle,
      preview,
      status,
      comparison,
      lengthDetails,
      qualityDetails,
      retry,
      warnings,
      stale,
      liveScopeNote,
      actions,
    );
    dialog.append(heading, description, form);

    let scheduled: number | undefined;
    let applied = false,
      pending = false,
      closed = false,
      generation = 0;
    let progress: ReturnType<typeof createLayoutProgress> | undefined;
    const runner = createLayoutRunner();
    const cancelWork = () => {
      generation++;
      pending = false;
      runner.cancel();
      if (scheduled !== undefined) window.clearTimeout(scheduled);
      scheduled = undefined;
      progress?.dispose();
      progress = undefined;
    };
    const currentScope = () =>
      resolveLayoutScope({
        scope: scope.value as LayoutScope,
        viewNodeIds: Object.keys(view.nodes),
        visibleNodeIds: ctx.visibleNodeIds,
        selectedNodeIds: selected,
        minimumNodes: algorithm.value === "schematic" && operation.value === "route-only" ? 1 : 2,
        ...(roots.value === "selection" && !roots.disabled ? { rootIds: selected } : {}),
      });
    const availability = () => {
      const current = ctx.isCurrent();
      if (!current && (pending || scheduled !== undefined)) {
        cancelWork();
        status.textContent = "Preview cancelled because the diagram changed.";
        preview.dataset.layoutState = "cancelled";
        preview.setAttribute("aria-busy", "false");
      }
      const scopeError = liveMode ? undefined : currentScope().error;
      const balancedPreview = balancedSelected();
      const routeOnly = algorithm.value === "schematic" && operation.value === "route-only";
      const balancedUnavailable =
        balancedPreview &&
        (!current ||
          pending ||
          scheduled !== undefined ||
          !["ready", "partial"].includes(preview.dataset.layoutState ?? "") ||
          (preview.dataset.layoutState === "partial" && preview.dataset.pendingChanges === "0"));
      const emptyGroupPreview =
        !liveMode &&
        preserveGroups.checked &&
        !routeOnly &&
        current &&
        !pending &&
        scheduled === undefined &&
        ["ready", "partial"].includes(preview.dataset.layoutState ?? "") &&
        preview.dataset.pendingChanges === "0";
      apply.disabled = applied || !!scopeError || balancedUnavailable || emptyGroupPreview;
      applyNote.hidden = !emptyGroupPreview;
      applyNote.textContent = emptyGroupPreview
        ? `No changes proposed.${warnings.hidden ? "" : " Review constraints."}`
        : "";
      apply.textContent =
        balancedPreview && preview.dataset.layoutState === "partial"
          ? preview.dataset.balancedAfterPlacement === "true"
            ? "Apply layout with valid routes"
            : "Apply valid routes"
          : routeOnly
            ? "Route connections"
            : "Apply layout";
      live.disabled = applied || !current || Object.keys(view.nodes).length < 2;
      hierarchicalLive.disabled = live.disabled;
      retry.disabled = applied || !current || !!scopeError;
      stale.textContent = balancedPreview
        ? "The diagram changed. Reopen this dialog to review a current balanced routing preview before applying."
        : "The diagram changed. Apply will calculate the layout from the current view; reopen this dialog to refresh its preview.";
      stale.hidden = current || applied;
    };
    const controlState = () => {
      const schematic = algorithm.value === "schematic";
      const typed = !!selectedTyped();
      const enhanced = algorithm.value === "layered-enhanced";
      const layered = algorithm.value === "layered" || enhanced;
      const wrappingAvailable = enhanced || !!selectedTyped()?.layerAxis;
      const routeOnly = schematic && operation.value === "route-only";
      const balanced = balancedSelected();
      purpose.disabled = balanced;
      if (balanced) purpose.value = "";
      spacing.min = String(
        schematic || typed || liveMode ? MIN_SCHEMATIC_SPACING : MIN_LAYOUT_SPACING,
      );
      spacing.max = String(
        schematic || typed || liveMode ? MAX_SCHEMATIC_SPACING : MAX_LAYOUT_SPACING,
      );
      for (const field of [
        operationField,
        arrangementField,
        routingSpaceField,
        captionField,
        roles,
      ])
        field.hidden = !schematic;
      if (balanced) {
        connectionRouting.value = "perpendicular";
        if (routeOnly) captionField.hidden = roles.hidden = true;
      }
      pinsField.hidden = preserveField.hidden = false;
      groupsField.hidden = liveMode;
      preserveGroups.disabled = liveMode || routeOnly;
      routeField.hidden = !typed || balanced;
      routeConnections.disabled = balanced;
      const hierarchical = layered || algorithm.value === "radial";
      relationField.hidden = !(hierarchical || schematic || typed || liveMode);
      connectionField.hidden = routingStrategyField.hidden = liveMode;
      routingStrategy.disabled = liveMode;
      connectionRouting.disabled = balanced;
      spacingField.hidden = routeOnly;
      minimumNodeDistance.disabled = routeOnly;
      const rootsAvailable = !liveMode && (hierarchical || typed || (schematic && !routeOnly));
      rootsField.hidden = !rootsAvailable;
      resetField.hidden = schematic || typed || balanced;
      resetRoutes.disabled = balanced;
      wrappingField.hidden = !wrappingAvailable;
      layerWrapping.disabled = !wrappingAvailable;
      spanField.hidden = !wrappingAvailable;
      maxLayerSpan.disabled = !wrappingAvailable || !layerWrapping.checked;
      layerDetails.hidden = !(enhanced || typed);
      edgeLengthPriority.disabled = !(enhanced || typed);
      direction.disabled = !liveMode && (!(schematic || typed || layered) || routeOnly);
      arrangement.disabled = routeOnly;
      routingSpace.disabled = routeOnly;
      respectPins.disabled = routeOnly;
      relationDirection.disabled =
        (balanced && routeOnly) || !(hierarchical || schematic || typed || liveMode);
      roots.disabled = !rootsAvailable;
      selectionScopeOption.disabled = selected.length < (routeOnly ? 1 : 2);
      selectionScopeOption.text = selectedLabel;
      for (const { role, direction } of roleControls.values()) direction.disabled = !role.value;
      const scopeField = scope.closest<HTMLElement>(".layout-field");
      if (scopeField) scopeField.hidden = liveMode;
      advanced.hidden = liveMode;
      preview.hidden = previewTitle.hidden = liveMode;
      apply.hidden = liveMode;
      live.hidden = !ctx.startLive || liveMode || !advanced.open;
      hierarchicalLive.hidden = !ctx.startLive || (!liveMode && !advanced.open);
      liveScopeNote.hidden = !filtered || !ctx.startLive || liveMode || !advanced.open;
      hierarchicalLive.classList.toggle("primary", liveMode);
      hierarchicalLive.classList.toggle("secondary", !liveMode);
      heading.textContent = liveMode ? "Live hierarchy" : "Auto layout";
      const routesConnections =
        balanced ||
        schematic ||
        (typed && routeConnections.checked) ||
        (preserveGroups.checked && !routeOnly && (!typed || routeConnections.checked));
      const strategyHelp: Record<RoutingStrategy, string> = {
        separate:
          "Use standard routing with separate perpendicular tracks and padding near common endpoints.",
        balanced:
          "Favor short, separate perpendicular routes. Clear point crossings are allowed when they avoid long detours. Uses Automatic perpendicular.",
        "share-by-type":
          "Allow short shared runs near common endpoints only for connections with the same relationship type.",
        "share-all": "Allow short shared runs near common endpoints across relationship types.",
      };
      routingStrategyHint.textContent =
        strategyHelp[routingStrategy.value as RoutingStrategy] +
        (balanced
          ? routeOnly
            ? " Nodes stay in place; manual routes follow the protection setting below."
            : " Runs after the chosen layout places nodes; manual routes follow the protection setting below."
          : !routesConnections
            ? " This algorithm arranges positions only; this choice sets the preference for perpendicular routing."
            : connectionRouting.value !== "perpendicular"
              ? " Affects perpendicular connections; smooth and direct edges keep their chosen shape."
              : "");
      const connectionIntent = routesConnections
        ? ", then route connections"
        : ", keeping the chosen position-only behavior";
      intent.textContent = liveMode
        ? `${filtered ? "Entire saved view, including nodes hidden by the temporary filter. " : ""}Move the whole view into directed layers, then route automatic connections when movement settles. You can pause, drag, pin, and undo changes.`
        : balanced && routeOnly
          ? "Balance route length and clear point crossings. Node positions, sizes and saved view settings stay unchanged; manual routes follow the protection setting below."
          : balanced
            ? `Arrange nodes using ${algorithm.selectedOptions[0]?.textContent ?? "the selected layout"}, then route eligible connections with short, separate perpendicular paths. Clear point crossings are allowed. Pins and manual routes follow the protection settings below.`
            : routeOnly
              ? "Route existing connections around nodes. Node positions and sizes stay unchanged."
              : preserveGroups.checked
                ? "Arrange nodes within their current group boundaries and check connection clearance with the chosen edge shape. Frames and membership stay fixed; constraints may keep some geometry unchanged."
                : roots.value === "selection"
                  ? `Arrange from the selected roots${scope.value === "all" ? " across the entire view" : scope.value === "visible" ? " within the filtered diagram" : " within the selected nodes"}${connectionIntent}. Relationship meaning stays unchanged.`
                  : selectedTyped()
                    ? `Use ${selectedTyped()!.label} for this view’s recorded relationships${routeConnections.checked ? ", with routed connections" : ". This run arranges positions only"}.`
                    : !routesConnections
                      ? "Arrange node positions with the chosen algorithm. This run does not create connection routes; saved bends follow the reset setting in Advanced options."
                      : activePreset === "flow"
                        ? `Follow ${relationDirection.value === "reverse" ? "target-to-source" : "source-to-target"} direction in aligned levels. Model relationships and arrow meaning stay unchanged.`
                        : "Arrange semantic levels and route connections around nodes. Pins and manual connections follow the protection settings below.";
      if (!liveMode && filtered)
        intent.textContent +=
          scope.value === "all"
            ? " This explicitly includes nodes hidden by the temporary filter."
            : scope.value === "visible"
              ? " Nodes hidden by the temporary filter stay fixed; the preview includes that fixed context."
              : "";
      for (const [value, choice] of presetButtons)
        choice.setAttribute("aria-pressed", String(value === activePreset));
      updateTypedDescription();
    };
    const readOptions = (): FiniteLayoutOptions => {
      if (!spacing.checkValidity())
        throw new Error(`Enter spacing from ${spacing.min} to ${spacing.max} diagram units.`);
      if (!minimumNodeDistance.checkValidity())
        throw new Error(
          `Enter a node to node distance from ${MIN_NODE_DISTANCE} to ${MAX_NODE_DISTANCE} diagram units.`,
        );
      if (!minimumNodeEdgeDistance.checkValidity())
        throw new Error(
          `Enter a node to edge distance from ${MIN_NODE_EDGE_DISTANCE} to ${MAX_NODE_EDGE_DISTANCE} diagram units.`,
        );
      if (!minimumEdgeDistance.checkValidity())
        throw new Error(
          `Enter an edge to edge distance from ${MIN_EDGE_DISTANCE} to ${MAX_EDGE_DISTANCE} diagram units.`,
        );
      const resolvedScope = currentScope();
      if (resolvedScope.error) throw new Error(resolvedScope.error);
      const options = {
        display: getDisplayOptions(snapshot.document.id),
        routingStrategy: routingStrategy.value as RoutingStrategy,
        direction: direction.value as LayoutOptions["direction"],
        spacing: spacing.valueAsNumber,
        relationDirection: relationDirection.value as RelationDirection,
        connectionRouting: connectionRouting.value as ConnectionRouting,
        minimumEdgeDistance: minimumEdgeDistance.valueAsNumber,
        edgeOverlap: selectedEdgeOverlap(),
        minimumNodeDistance: minimumNodeDistance.valueAsNumber,
        minimumNodeEdgeDistance: minimumNodeEdgeDistance.valueAsNumber,
        respectPins: respectPins.checked,
        preserveManualRoutes: preserveManual.checked,
        ...(algorithm.value === "schematic" && operation.value === "route-only"
          ? {}
          : { preserveGroups: preserveGroups.checked }),
        ...(resolvedScope.nodeIds ? { nodeIds: resolvedScope.nodeIds } : {}),
      };
      const typed = selectedTyped();
      const enhanced = algorithm.value === "layered-enhanced";
      const layerOptions =
        typed || enhanced
          ? readLayerLayoutPreferences({
              wrappingAvailable: enhanced || !!typed?.layerAxis,
              layerWrapping: layerWrapping.checked,
              maxLayerSpan: maxLayerSpan.value,
              edgeLengthPriority: edgeLengthPriority.value,
            })
          : {};
      if (typed)
        return {
          ...options,
          algorithm: "typed",
          layoutId: typed.id,
          ...(purpose.value === typed.id && !balancedSelected() ? { readabilityFirst: true } : {}),
          ...layerOptions,
          respectPins: respectPins.checked,
          preserveManualRoutes: preserveManual.checked,
          routeEdges: balancedSelected() || routeConnections.checked,
        };
      const mode = layoutAlgorithms.find(([id]) => id === algorithm.value)?.[0];
      if (!mode) throw new Error("Choose a supported layout algorithm.");
      if (mode !== "schematic")
        return {
          ...options,
          algorithm: mode,
          ...(mode === "layered-enhanced" ? layerOptions : {}),
          ...(mode !== "grid" && mode !== "circle"
            ? {
                relationDirection: relationDirection.value as LayoutOptions["relationDirection"],
                ...(roots.value === "selection" ? { rootIds: [...selected] } : {}),
              }
            : {}),
          resetRoutes: !balancedSelected() && resetRoutes.checked,
        };
      const edgeRoles: NonNullable<SchematicLayoutOptions["edgeRoles"]> = {
        ...view.layout?.edgeRoles,
      };
      for (const [id, controls] of roleControls) {
        if (!controls.role.value) delete edgeRoles[id];
        else
          edgeRoles[id] = {
            role: controls.role.value as NonNullable<
              SchematicLayoutOptions["edgeRoles"]
            >[string]["role"],
            ...(controls.direction.value
              ? { direction: controls.direction.value as RelationDirection }
              : {}),
          };
      }
      return {
        ...options,
        algorithm: "schematic",
        operation: operation.value as SchematicLayoutOptions["operation"],
        arrangement: arrangement.value as SchematicLayoutOptions["arrangement"],
        routingSpace: routingSpace.value as NonNullable<SchematicLayoutOptions["routingSpace"]>,
        caption: captions.value as SchematicLayoutOptions["caption"],
        respectPins: respectPins.checked,
        preserveManualRoutes: preserveManual.checked,
        edgeRoles,
        ...(roots.value === "selection" ? { rootIds: [...selected] } : {}),
      };
    };
    const draw = async () => {
      scheduled = undefined;
      if (closed || liveMode || !ctx.isCurrent()) {
        availability();
        return;
      }
      const request = ++generation;
      const started = performance.now();
      runner.cancel();
      retry.hidden = true;
      status.classList.remove("layout-error");
      qualityDetails.hidden = true;
      qualityDetails.replaceChildren();
      qualityDetails.dataset.testid = "typed-layout-quality";
      delete preview.dataset.balancedAfterPlacement;
      comparison.hidden = true;
      lengthDetails.hidden = true;
      lengthDetails.replaceChildren();
      controlState();
      const schematic =
        balancedSelected() ||
        algorithm.value === "schematic" ||
        (!!selectedTyped() && routeConnections.checked) ||
        preserveGroups.checked;
      pending = true;
      preview.dataset.layoutState = "pending";
      preview.setAttribute("aria-busy", "true");
      status.textContent = balancedSelected()
        ? "Calculating layout and balanced routes. Review the preview before applying."
        : "Calculating preview. You can apply the layout now.";
      preview.dataset.pendingChanges = "0";
      warnings.hidden = true;
      const indicator = progress ?? createLayoutProgress(preview, { label: "Preparing preview…" });
      progress = indicator;
      availability();
      try {
        const options = readOptions();
        const controls = {
          onProgress: (update) => {
            if (!closed && request === generation) {
              const progress = layoutProgressState(update);
              indicator.update(dynamic ? { ...progress, progress: null } : progress);
            }
          },
        } satisfies import("./schematic-layout-runner.js").LayoutRunOptions;
        const next = await completedLayoutPlans.plan(
          { snapshot, profile, viewId },
          options,
          () => runner.plan(model, profile, viewId, options, controls),
          controls,
        );
        if (closed || request !== generation || !ctx.isCurrent()) return;
        const { operations, nodeCount, edgeCount } = next;
        const proposed = previewLayoutDocument(model, profile, view, operations);
        previewContent.replaceChildren(
          viewPreview(proposed, profile, viewId, undefined, undefined, ctx.filtered === true, {
            showConnectionCaptions: true,
          }),
        );
        if (typedLayouts.some((layout) => layout.systemId === "archimate4")) {
          const { before, after, complete } = compareViews(model, proposed, profile, viewId);
          comparison.hidden = false;
          comparison.textContent = complete
            ? `Current → preview · overlaps ${before.nodeOverlaps} → ${after.nodeOverlaps} · obstacles ${before.routeObstacles} → ${after.routeObstacles} · crossings ${before.crossings} → ${after.crossings} · main path ${before.mainPathCrossings} → ${after.mainPathCrossings} · bends ${before.bends} → ${after.bends} · length ${before.length} → ${after.length}`
            : "Readability comparison unavailable for this view size or group structure.";
        }
        if (
          options.algorithm === "layered-enhanced" ||
          options.algorithm === "typed" ||
          (balancedSelected() &&
            !(algorithm.value === "schematic" && operation.value === "route-only"))
        ) {
          const display = getDisplayOptions(model.id);
          renderViewEdgeLengths(
            lengthDetails,
            measureViewEdgeLengths(model, profile, viewId, display),
            measureViewEdgeLengths(proposed, profile, viewId, display),
            "edgeLengthPriority" in options ? options.edgeLengthPriority : undefined,
          );
          if (options.algorithm === "layered-enhanced")
            lengthDetails
              .querySelector("table")
              ?.before(
                element(
                  "p",
                  "",
                  "Placement scores only connections between each layer and the one immediately before it. The whole-view comparison below includes all visible connections.",
                ),
              );
        }
        preview.dataset.layoutState = "ready";
        preview.dataset.pendingChanges = String(operations.length);
        status.textContent = operations.length
          ? !nodeCount && !edgeCount
            ? "View presentation settings to update"
            : dynamic
              ? "Layout changes ready to apply"
              : `${nodeCount} ${nodeCount === 1 ? "node" : "nodes"} to move · ${edgeCount} ${edgeCount === 1 ? "route" : "routes"} to ${schematic ? "update" : "reset"}`
          : "Current diagram shown";
        if (schematic && (next as Partial<SchematicLayoutPlan>).stats?.channelRouting)
          status.textContent += " · Extra routing space";
        if (next.layeredRefinement) {
          const result = next.layeredRefinement;
          status.textContent +=
            ` · ${result.iterations} ${result.iterations === 1 ? "pass" : "passes"}` +
            (result.wrappedLayers
              ? ` · ${result.wrappedLayers} wrapped ${result.wrappedLayers === 1 ? "layer" : "layers"}`
              : "") +
            (result.stopReason === "budget" ? " · Time budget reached" : "");
        }
        const refinement = (next as Partial<SchematicLayoutPlan>).stats?.typedRefinement;
        if (refinement) {
          const reasons = {
            quality: "Quality target reached",
            converged: "Best stable result",
            budget: "Time budget reached",
            "positions-only": "Positions arranged",
          };
          status.textContent += ` · ${refinement.iterations} ${refinement.iterations === 1 ? "pass" : "passes"} · ${(refinement.elapsedMs / 1000).toFixed(2)}s · ${reasons[refinement.stopReason]}`;
          const before = refinement.qualityBefore,
            after = refinement.qualityAfter;
          if (before && after) {
            qualityDetails.hidden = false;
            qualityDetails.append(
              element("summary", "", "Layout quality · initial routing → final routing"),
            );
            const table = element("table");
            for (const [label, key] of [
              ["Overlapping tracks", "overlaps"],
              ["Crossings", "crossings"],
              ["Bends", "bends"],
              ["Direction reversals", "axisReversals"],
              ["Route length (diagram units)", "length"],
            ] as const) {
              const row = element("tr"),
                heading = element("th", "", label);
              heading.scope = "row";
              row.append(
                heading,
                element("td", "", `${Math.round(before[key])} → ${Math.round(after[key])}`),
              );
              table.append(row);
            }
            qualityDetails.append(
              table,
              element(
                "p",
                "",
                "Node clearance and endpoint connections are verified before a pass is accepted. Protected manual routes keep their saved geometry.",
              ),
            );
          }
        }
        const balancedRouting = (next as Partial<SchematicLayoutPlan>).stats?.balancedRouting;
        if (balancedRouting) {
          const afterPlacement = balancedRouting.beforeStage === "after-layout";
          const requestedArrangement = !(
            algorithm.value === "schematic" && operation.value === "route-only"
          );
          preview.dataset.balancedAfterPlacement = String(afterPlacement);
          const unresolved = balancedRouting.unresolved.length;
          const residualGeometry = (
            [
              "invalidRoutes",
              "overlaps",
              "nodeCollisions",
              "captionCollisions",
              "invalidCrossings",
              "selfIntersections",
              "spacingViolations",
            ] as const
          ).some((key) => balancedRouting.after[key] > 0);
          if (unresolved || residualGeometry) {
            preview.dataset.layoutState = "partial";
            status.textContent =
              (afterPlacement
                ? `${nodeCount} ${nodeCount === 1 ? "node" : "nodes"} to move · `
                : requestedArrangement
                  ? "Node positions kept · "
                  : "") +
              `${balancedRouting.validProposalEdges.length} valid ${balancedRouting.validProposalEdges.length === 1 ? "route" : "routes"} proposed` +
              (unresolved
                ? ` · ${unresolved} unresolved ${unresolved === 1 ? "connection" : "connections"}`
                : "") +
              (residualGeometry ? " · Retained geometry still needs attention" : "");
            apply.textContent = afterPlacement
              ? "Apply layout with valid routes"
              : "Apply valid routes";
          }
          qualityDetails.hidden = false;
          qualityDetails.open = true;
          qualityDetails.dataset.testid = "balanced-routing-quality";
          qualityDetails.replaceChildren(
            element(
              "summary",
              "",
              afterPlacement
                ? "Balanced routing · after placement → after routing"
                : "Balanced routing · current → proposed visible geometry",
            ),
          );
          const table = element("table");
          const header = element("tr");
          for (const label of [
            "Metric",
            afterPlacement ? "After placement" : "Current",
            afterPlacement ? "After routing" : "Proposed",
          ]) {
            const cell = element("th", "", label);
            cell.scope = "col";
            header.append(cell);
          }
          table.append(header);
          for (const [label, key] of [
            ["Rendered route length (diagram units)", "totalLength"],
            ["Clean point crossings", "cleanCrossings"],
            ["Shared segments", "overlaps"],
            ["Node collisions", "nodeCollisions"],
            ["Caption collisions", "captionCollisions"],
            ["Invalid rendered routes", "invalidRoutes"],
            ["Unclean crossings", "invalidCrossings"],
            ["Self intersections", "selfIntersections"],
            ["Insufficient edge spacing", "spacingViolations"],
            ["Unresolved routes (failed searches)", "unresolvedRoutes"],
          ] as const) {
            const row = element("tr"),
              heading = element("th", "", label);
            heading.scope = "row";
            row.append(
              heading,
              element("td", "", String(Math.round(balancedRouting.before[key]))),
              element("td", "", String(Math.round(balancedRouting.after[key]))),
            );
            table.append(row);
          }
          qualityDetails.append(
            table,
            element(
              "p",
              "",
              `Routing: ${balancedRouting.runtimeMs.toFixed(1)} ms · ${balancedRouting.refinements} refinement ${balancedRouting.refinements === 1 ? "pass" : "passes"}` +
                (balancedRouting.budgetExhausted ? " · Search budget reached" : "") +
                (afterPlacement
                  ? ". This compares the chosen arrangement before and after balanced routing, not the saved diagram. Both columns include protected and retained connections."
                  : ". Metrics include unchanged protected routes and retained unresolved connections.") +
                " The first column has not been searched for balanced routes, so its unresolved count is zero even when collisions are present.",
            ),
          );
          if (unresolved) {
            const list = element("ul", "balanced-routing-unresolved");
            for (const item of balancedRouting.unresolved)
              list.append(element("li", "", `${item.edgeId}: ${item.reason}`));
            qualityDetails.append(
              element(
                "p",
                "",
                afterPlacement
                  ? "Placement changes and valid routes can be applied. These connections have no balanced route proposal; their geometry remains as produced by placement and needs attention:"
                  : "Only the valid proposal can be applied. These connections remain unchanged and need attention:",
              ),
              list,
            );
          }
          if (residualGeometry)
            qualityDetails.append(
              element(
                "p",
                "balanced-routing-residual",
                afterPlacement
                  ? "The visible result still has geometry issues on routes retained after placement. Inspect the metrics and warnings; applying the layout and valid routes does not resolve every connection."
                  : "The visible result still has geometry issues on retained routes. Inspect the metrics and warnings; applying the valid proposal does not repair protected or out-of-scope connections.",
              ),
            );
        }
        warnings.replaceChildren(
          ...layoutWarningsForView(model, viewId, next.warnings, ctx.filtered === true).map(
            (message) => element("li", "", message),
          ),
        );
        warnings.hidden = !next.warnings.length;
        for (const warning of next.warnings)
          console.warn(formatLogMessage(`[Model Studio] Layout preview: ${warning}`), {
            modelId: model.id,
            viewId,
            generation: request,
          });
        console.info(formatLogMessage("[Model Studio] Layout preview completed."), {
          modelId: model.id,
          viewId,
          generation: request,
          durationMs: Math.round(performance.now() - started),
          nodeCount,
          edgeCount,
          ...("stats" in next ? { stats: next.stats } : {}),
        });
      } catch (error) {
        if (
          closed ||
          request !== generation ||
          (error instanceof Error && error.name === "AbortError")
        )
          return;
        logClientError(error, `Layout preview for ${model.id}/${viewId}`);
        status.textContent = error instanceof Error ? error.message : String(error);
        status.classList.add("layout-error");
        retry.hidden = false;
        preview.dataset.layoutState = "error";
        preview.dataset.pendingChanges = "0";
      } finally {
        indicator.finish();
        if (!closed && request === generation) {
          pending = false;
          preview.setAttribute("aria-busy", "false");
          progress = undefined;
          availability();
        }
      }
    };
    const close = () => dialog.close();
    const schedule = () => {
      cancelWork();
      controlState();
      comparison.hidden = true;
      lengthDetails.hidden = true;
      qualityDetails.hidden = true;
      if (liveMode) {
        warnings.replaceChildren();
        retry.hidden = true;
        status.textContent = "";
        preview.dataset.layoutState = "idle";
        preview.setAttribute("aria-busy", "false");
        availability();
        return;
      }
      const scopeError = currentScope().error;
      if (scopeError) {
        warnings.replaceChildren();
        warnings.hidden = true;
        retry.hidden = true;
        status.classList.remove("layout-error");
        status.textContent = scopeError;
        previewContent.replaceChildren(
          element("div", "view-preview-empty", "Choose a scope to preview."),
        );
        preview.dataset.layoutState = "idle";
        preview.dataset.pendingChanges = "0";
        preview.setAttribute("aria-busy", "false");
        availability();
        return;
      }
      preview.dataset.layoutState = ctx.isCurrent() ? "pending" : "cancelled";
      preview.setAttribute("aria-busy", String(ctx.isCurrent()));
      if (!closed && ctx.isCurrent())
        progress = createLayoutProgress(preview, { label: "Preparing preview…" });
      scheduled = window.setTimeout(
        () => {
          void draw();
        },
        algorithm.value === "schematic" ? 120 : 0,
      );
      availability();
    };
    form.addEventListener("input", schedule);
    routingStrategy.addEventListener("input", () => {
      if (routingStrategy.value === "balanced") {
        if (previousStrategy !== "balanced")
          nonBalancedShape = connectionRouting.value as ConnectionRouting;
        connectionRouting.value = "perpendicular";
        if (!balancedManualDefaultApplied && !manualProtectionExplicit)
          preserveManual.checked = true;
        balancedManualDefaultApplied = true;
      } else if (previousStrategy === "balanced") {
        connectionRouting.value = nonBalancedShape;
      }
      previousStrategy = routingStrategy.value;
    });
    connectionRouting.addEventListener("input", () => {
      if (routingStrategy.value !== "balanced")
        nonBalancedShape = connectionRouting.value as ConnectionRouting;
    });
    preserveManual.addEventListener("input", () => {
      manualProtectionExplicit = true;
    });
    const edited = new Set<HTMLInputElement | HTMLSelectElement>();
    for (const control of [
      direction,
      relationDirection,
      respectPins,
      preserveGroups,
      minimumNodeDistance,
      connectionRouting,
      spacing,
    ])
      control.addEventListener("input", () => edited.add(control));
    const useDefaults = (defaults: Partial<FiniteLayoutOptions>) => {
      if (!edited.has(direction) && defaults.direction) direction.value = defaults.direction;
      if (!edited.has(relationDirection) && defaults.relationDirection)
        relationDirection.value = defaults.relationDirection;
      if (!edited.has(respectPins)) respectPins.checked = defaults.respectPins === true;
      if (!edited.has(preserveGroups) && ctx.initial?.preserveGroups === undefined)
        preserveGroups.checked = defaults.preserveGroups === true;
      if (!manualProtectionExplicit)
        preserveManual.checked = balancedSelected() || defaults.preserveManualRoutes === true;
    };
    const usePreset = (preset: LayoutActionPreset | "live") => {
      purpose.value = "";
      activePreset = preset;
      liveMode = preset === "live";
      if (!liveMode) {
        const resolved = layoutActionOptions(model, profile, viewId, {
          preset: preset as LayoutActionPreset,
          routingStrategy: routingStrategy.value as RoutingStrategy,
          ...(edited.has(direction)
            ? { direction: direction.value as SchematicLayoutOptions["direction"] }
            : {}),
          spacing: spacing.checkValidity() ? spacing.valueAsNumber : 72,
          ...(edited.has(relationDirection)
            ? { relationDirection: relationDirection.value as RelationDirection }
            : {}),
          connectionRouting: connectionRouting.value as ConnectionRouting,
          minimumEdgeDistance: minimumEdgeDistance.valueAsNumber,
          edgeOverlap: selectedEdgeOverlap(),
          minimumNodeDistance: minimumNodeDistance.valueAsNumber,
          minimumNodeEdgeDistance: minimumNodeEdgeDistance.valueAsNumber,
          ...(roots.value === "selection" && preset !== "route" ? { rootIds: selected } : {}),
        });
        algorithm.value =
          resolved.algorithm === "typed" ? resolved.layoutId : (resolved.algorithm ?? "schematic");
        useDefaults(resolved);
        spacing.value = String(resolved.spacing);
        if (resolved.algorithm === "typed" && !balancedSelected())
          routeConnections.checked = resolved.routeEdges !== false;
        if ("operation" in resolved) {
          operation.value = resolved.operation;
          arrangement.value = resolved.arrangement;
          routingSpace.value = resolved.routingSpace ?? "auto";
          captions.value = resolved.caption;
          for (const [id, controls] of roleControls) {
            controls.role.value = resolved.edgeRoles?.[id]?.role ?? "";
            controls.direction.value = resolved.edgeRoles?.[id]?.direction ?? "";
          }
        }
        if (preset === "route") roots.value = "automatic";
      }
      schedule();
    };
    for (const [preset, choice] of presetButtons)
      choice.addEventListener("click", () => usePreset(preset));
    advanced.addEventListener("toggle", () => {
      controlState();
      availability();
    });
    roots.addEventListener("change", () => {
      if (roots.value === "selection") purpose.value = "";
      if (roots.value === "selection" && selectedTyped()) algorithm.value = "schematic";
      schedule();
    });
    purpose.addEventListener("change", () => {
      const layout = typedLayouts.find((item) => item.id === purpose.value);
      if (!layout) return usePreset("hierarchy");
      activePreset = undefined;
      liveMode = false;
      algorithm.value = layout.id;
      roots.value = "automatic";
      routeConnections.checked = true;
      useDefaults(typedDefaults(layout, view.layout));
      const defaults = readabilityDefaults(view.layout);
      if (!edited.has(spacing)) spacing.value = String(defaults.spacing);
      if (!edited.has(minimumNodeDistance))
        minimumNodeDistance.value = String(defaults.minimumNodeDistance);
      if (!edited.has(connectionRouting) && !balancedSelected())
        connectionRouting.value = defaults.connectionRouting;
      schedule();
    });
    algorithm.addEventListener("change", () => {
      purpose.value = "";
      activePreset = undefined;
      liveMode = false;
      const layout = selectedTyped();
      if (layout) {
        roots.value = "automatic";
        useDefaults(typedDefaults(layout, view.layout));
        if (spacing.valueAsNumber < MIN_SCHEMATIC_SPACING)
          spacing.value = String(MIN_SCHEMATIC_SPACING);
      }
      schedule();
    });
    retry.addEventListener("click", schedule);
    const startHierarchy = () => {
      if (
        !ctx.isCurrent() ||
        !ctx.startLive ||
        !spacing.reportValidity() ||
        !minimumNodeDistance.reportValidity() ||
        !minimumNodeEdgeDistance.reportValidity() ||
        !minimumEdgeDistance.reportValidity()
      )
        return;
      const flow = direction.value as ForceLayoutOptions["direction"];
      const horizontal = flow === "right" || flow === "left";
      const bodySpan = Object.values(view.nodes).reduce(
        (span, node) => Math.max(span, horizontal ? node.width : node.height),
        0,
      );
      applied = true;
      availability();
      close();
      void Promise.resolve(
        ctx.startLive({
          mode: "hierarchical",
          direction: flow,
          relationDirection: relationDirection.value as RelationDirection,
          minimumNodeDistance: minimumNodeDistance.valueAsNumber,
          minimumNodeEdgeDistance: minimumNodeEdgeDistance.valueAsNumber,
          minimumEdgeDistance: minimumEdgeDistance.valueAsNumber,
          respectPins: respectPins.checked,
          preserveManualRoutes: preserveManual.checked,
          linkDistance: bodySpan + spacing.valueAsNumber,
        }),
      ).catch(ctx.report);
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (applied || closed || !form.reportValidity()) return;
      if (liveMode) {
        startHierarchy();
        return;
      }
      if (balancedSelected() || (preserveGroups.checked && !preserveGroups.disabled)) {
        availability();
        if (apply.disabled) return;
      }
      try {
        const options = readOptions();
        applied = true;
        availability();
        cancelWork();
        close();
        void Promise.resolve(ctx.apply(options)).catch(ctx.report);
      } catch (error) {
        ctx.report(error);
      }
    });
    cancel.addEventListener("click", close);
    live.addEventListener("click", () => {
      if (!ctx.isCurrent() || !ctx.startLive) return;
      close();
      void Promise.resolve(ctx.startLive()).catch(ctx.report);
    });
    hierarchicalLive.addEventListener("click", startHierarchy);
    dialog.addEventListener("cancel", (event) => {
      if (hasPinnedInformation(dialog)) event.preventDefault();
    });
    const timer = window.setInterval(availability, 200);
    dialog.addEventListener(
      "close",
      () => {
        closed = true;
        cancelWork();
        runner.dispose();
        window.clearInterval(timer);
        disposeInformation(dialog);
        dialog.remove();
        if (previous instanceof HTMLElement && previous.isConnected)
          previous.focus({ preventScroll: true });
        resolve();
      },
      { once: true },
    );
    document.body.append(dialog);
    previewContent.append(element("div", "view-preview-empty", "Calculating layout preview…"));
    controlState();
    availability();
    dialog.showModal();
    (liveMode ? direction : advanced.open ? algorithm : scope).focus({ preventScroll: true });
    schedule();
  });
}
