import { z } from "zod";
import { previewLayoutDocument } from "./client/layout-preview.js";
import {
  MAX_EDGE_DISTANCE,
  MAX_NODE_DISTANCE,
  MAX_NODE_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  MIN_NODE_DISTANCE,
  MIN_NODE_EDGE_DISTANCE,
  resolveConnectionPreferences,
} from "./connection-preferences.js";
import {
  CONNECTION_ROUTINGS,
  DomainError,
  EDGE_LENGTH_PRIORITIES,
  EDGE_OVERLAPS,
  LAYOUT_DIRECTIONS,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
  type ModelSnapshot,
  type Profile,
  RELATION_DIRECTIONS,
} from "./contracts.js";
import { diagramDisplayOptionsSchema } from "./display-options.js";
import { MAX_GEOMETRY_NODES } from "./geometry-operations.js";
import { layoutActionOptions, SCHEMATIC_LAYOUT_DEFAULTS } from "./layout-actions.js";
import { compareViews, readabilityDefaults } from "./layout-readability.js";
import {
  type LayoutRoutingSelection,
  normalizeRoutingStrategy,
  ROUTING_STRATEGIES,
} from "./layout-routing-strategy.js";
import { identifierSchema, parseInput } from "./profiles.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";
import { planServerLayout } from "./server/layout-runner.js";
import { typedDefaults, typedLayoutsForView } from "./typed-layout/availability.js";

export { diagramDisplayOptionsSchema } from "./display-options.js";

const layerPreferences = {
  layerWrapping: z
    .boolean()
    .default(true)
    .describe(
      "Allow eligible wide semantic layers to wrap into several rows or columns. Semantic matrix coordinates stay intact.",
    ),
  maxLayerSpan: z
    .number()
    .finite()
    .min(MIN_LAYER_SPAN)
    .max(MAX_LAYER_SPAN)
    .optional()
    .describe(
      "Target cross-layer span in canvas units before orientation; omit for automatic sizing. Fixed or oversized objects can exceed this target.",
    ),
  edgeLengthPriority: z
    .enum(EDGE_LENGTH_PRIORITIES)
    .default("longest-first")
    .describe(
      "Longest-first prioritizes the longest connection before total edge length; total-first reverses these priorities. Constraints remain mandatory; this is a bounded improvement search, not a proof of optimality.",
    ),
};

// Omission must remain distinguishable from an explicit choice: resolve saved
// preferences before applying the default, rather than filling them in parsing.
const connectionPreferences = {
  preserveGroups: z
    .boolean()
    .optional()
    .describe(
      "Keep group frames and membership (default on for ArchiMate actions and specialized ArchiMate layouts). Request only.",
    ),
  routingStrategy: z
    .enum(ROUTING_STRATEGIES)
    .optional()
    .describe(
      "Request only. Balanced requires perpendicular, non-shared routes and protects manual paths by default. Route-only fixes nodes and settings. Conflicting overrides are rejected.",
    ),
  relationDirection: z
    .enum(RELATION_DIRECTIONS)
    .optional()
    .describe(
      "Presentation only. Inherits saved order; otherwise forward for ArchiMate presets and specialized ArchiMate layouts, reverse elsewhere.",
    ),
  connectionRouting: z
    .enum(CONNECTION_ROUTINGS)
    .optional()
    .describe(
      "Default connection style for edges without an explicit override. Omit to use the saved preference, or smooth for a new view.",
    ),
  minimumNodeDistance: z
    .number()
    .finite()
    .min(MIN_NODE_DISTANCE)
    .max(MAX_NODE_DISTANCE)
    .optional()
    .describe("Minimum gap between node and port envelopes. Inherits saved value, otherwise 24."),
  minimumNodeEdgeDistance: z
    .number()
    .finite()
    .min(MIN_NODE_EDGE_DISTANCE)
    .max(MAX_NODE_EDGE_DISTANCE)
    .optional()
    .describe(
      "Automatic perpendicular path clearance from unrelated nodes and ports. Inherits saved value, otherwise 10.",
    ),
  minimumEdgeDistance: z
    .number()
    .finite()
    .min(MIN_EDGE_DISTANCE)
    .max(MAX_EDGE_DISTANCE)
    .optional()
    .describe("Automatic perpendicular route separation. Inherits saved value, otherwise 18."),
  edgeOverlap: z
    .enum(EDGE_OVERLAPS)
    .optional()
    .describe(
      "Sharing of near-node tracks on automatic perpendicular paths. Inherits saved value, otherwise none.",
    ),
};

const crossingPolicy = z
  .enum(["avoid", "balanced"])
  .optional()
  .describe(
    "Request-only policy for route-only Schematic or preset route. Omit or choose avoid for existing routing behavior. Balanced trades clean point crossings against route length and bends, rejects shared segments, and requires effective connectionRouting perpendicular and edgeOverlap none. It changes only route and label geometry, never saved view settings.",
  );

function crossingOptionsIssues(
  options: {
    crossingPolicy?: "avoid" | "balanced";
    operation?: string;
    preset?: string;
    connectionRouting?: string;
    edgeOverlap?: string;
  },
  ctx: z.RefinementCtx,
): void {
  if (options.crossingPolicy === undefined) return;
  if (options.preset !== "route" && options.operation !== "route-only")
    ctx.addIssue({
      code: "custom",
      path: ["crossingPolicy"],
      message: "Crossing policy is available only for the route preset or route-only operation.",
    });
  if (options.crossingPolicy !== "balanced") return;
  if (options.connectionRouting !== undefined && options.connectionRouting !== "perpendicular")
    ctx.addIssue({
      code: "custom",
      path: ["connectionRouting"],
      message: "Balanced routing requires perpendicular connections.",
    });
  if (options.edgeOverlap !== undefined && options.edgeOverlap !== "none")
    ctx.addIssue({
      code: "custom",
      path: ["edgeOverlap"],
      message:
        "Balanced routing requires edgeOverlap: none; clean crossings do not permit shared segments.",
    });
}

const manualProtection = z
  .boolean()
  .optional()
  .describe(
    "Protect authored paths and endpoints. Defaults on for ArchiMate presets, specialized ArchiMate layouts and balanced routing.",
  );

function routingOptionsIssues(
  options: LayoutRoutingSelection & { operation?: string; preset?: string },
  ctx: z.RefinementCtx,
): void {
  crossingOptionsIssues(options, ctx);
  try {
    normalizeRoutingStrategy(options);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      path: ["routingStrategy"],
      message: error instanceof Error ? error.message : "Routing strategy options conflict.",
    });
  }
}

/** The same read-only planner is used by HTTP, MCP and the browser worker. */
export const schematicOptionsSchema = z
  .object({
    ...connectionPreferences,
    crossingPolicy,
    algorithm: z.literal("schematic").optional(),
    operation: z.enum(["arrange-route", "route-only"]).default(SCHEMATIC_LAYOUT_DEFAULTS.operation),
    arrangement: z.enum(["staggered", "banded"]).default(SCHEMATIC_LAYOUT_DEFAULTS.arrangement),
    direction: z.enum(LAYOUT_DIRECTIONS).default(SCHEMATIC_LAYOUT_DEFAULTS.direction),
    spacing: z.number().finite().min(24).max(400).default(SCHEMATIC_LAYOUT_DEFAULTS.spacing),
    routingSpace: z
      .enum(["auto", "compact"])
      .default(SCHEMATIC_LAYOUT_DEFAULTS.routingSpace)
      .describe(
        "Auto permits extra routing space for large diagrams; compact keeps the compact layout strategy.",
      ),
    nodeIds: z.array(identifierSchema).min(1).max(MAX_GEOMETRY_NODES).optional(),
    rootIds: z
      .array(identifierSchema)
      .min(1)
      .max(MAX_GEOMETRY_NODES)
      .optional()
      .describe(
        "Selected presentation roots for enhanced layered placement followed by routing. Does not limit scope or change relationship direction.",
      ),
    respectPins: z.boolean().default(SCHEMATIC_LAYOUT_DEFAULTS.respectPins),
    preserveManualRoutes: manualProtection,
    caption: z.enum(["label", "type", "both", "hidden"]).default(SCHEMATIC_LAYOUT_DEFAULTS.caption),
    display: diagramDisplayOptionsSchema
      .optional()
      .describe(
        "Transient global presentation. Subsystem notation is the default; Structree hides slots unless temporarily revealed, and Structree with slots shows them. Never saved in a view.",
      ),
    edgeRoles: z
      .record(
        z.string().min(1).max(256),
        z
          .object({
            role: z.enum(["hierarchy", "traceability", "dependency", "association", "annotation"]),
            direction: z.enum(["forward", "reverse"]).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
  .superRefine(routingOptionsIssues);

export const layoutActionOptionsSchema = z
  .object({
    ...connectionPreferences,
    crossingPolicy,
    preset: z.enum(["hierarchy", "flow", "route"]),
    direction: z.enum(LAYOUT_DIRECTIONS).optional(),
    spacing: z.number().finite().min(24).max(400).optional(),
    nodeIds: z.array(identifierSchema).min(1).max(MAX_GEOMETRY_NODES).optional(),
    rootIds: z.array(identifierSchema).min(1).max(MAX_GEOMETRY_NODES).optional(),
    respectPins: z.boolean().optional(),
    preserveManualRoutes: manualProtection,
    display: diagramDisplayOptionsSchema.optional(),
  })
  .strict()
  .superRefine(routingOptionsIssues)
  .describe(
    "Shared editor actions: semantic hierarchy, flow in the selected relationship order, or connections only. Roots are explicit and do not imply selection-only scope.",
  );

export const typedLayoutOptionsSchema = z
  .object({
    ...connectionPreferences,
    algorithm: z.literal("typed"),
    layoutId: z.string().min(1).max(96),
    readabilityFirst: z.boolean().optional(),
    direction: z
      .enum(LAYOUT_DIRECTIONS)
      .optional()
      .describe("Inherits saved ArchiMate direction; otherwise uses the natural direction."),
    spacing: z.number().finite().min(24).max(400).optional(),
    nodeIds: z.array(identifierSchema).min(1).max(MAX_GEOMETRY_NODES).optional(),
    respectPins: z.boolean().optional(),
    preserveManualRoutes: manualProtection,
    routeEdges: z.boolean().default(true),
    ...layerPreferences,
    display: diagramDisplayOptionsSchema.optional(),
  })
  .strict()
  .superRefine(routingOptionsIssues);

const positionOptions = {
  ...connectionPreferences,
  respectPins: z.boolean().default(false),
  preserveManualRoutes: manualProtection,
  direction: z.enum(LAYOUT_DIRECTIONS).default("right"),
  spacing: z.number().finite().min(1).max(400).default(72),
  rootIds: z.array(identifierSchema).min(1).max(MAX_GEOMETRY_NODES).optional(),
  nodeIds: z.array(identifierSchema).min(1).max(MAX_GEOMETRY_NODES).optional(),
  resetRoutes: z
    .boolean()
    .default(false)
    .describe(
      "Reset scoped incident edges to View default: clear shape overrides, bends and manual route protection, even if node positions are already arranged.",
    ),
  display: diagramDisplayOptionsSchema.optional(),
};

export const layeredLayoutOptionsSchema = z
  .object({ algorithm: z.literal("layered"), ...positionOptions })
  .strict()
  .superRefine(routingOptionsIssues);

export const positionLayoutOptionsSchema = z
  .object({ algorithm: z.enum(["radial", "grid", "circle"]), ...positionOptions })
  .strict()
  .superRefine(routingOptionsIssues);

export const enhancedLayeredLayoutOptionsSchema = z
  .object({
    algorithm: z.literal("layered-enhanced"),
    ...positionOptions,
    respectPins: z.boolean().default(false),
    preserveManualRoutes: manualProtection,
    resetRoutes: z
      .boolean()
      .default(false)
      .describe(
        "Reset scoped incident edges to View default: clear shape overrides, bends and manual route protection. Overrides route protection; saved pins remain fixed only when respectPins is true.",
      ),
    ...layerPreferences,
    edgeLengthPriority: z
      .enum(EDGE_LENGTH_PRIORITIES)
      .default("longest-first")
      .describe(
        "For each semantic layer, score only connections to its immediately preceding layer. Longest-first prioritizes the longest connection; total-first prioritizes total length.",
      ),
  })
  .strict()
  .superRefine(routingOptionsIssues);

export const layoutPlanInputSchema = z
  .object({
    viewId: z.union([z.literal(ALL_VIEW_ID), identifierSchema]),
    options: z
      .union([
        layoutActionOptionsSchema,
        typedLayoutOptionsSchema,
        layeredLayoutOptionsSchema,
        enhancedLayeredLayoutOptionsSchema,
        positionLayoutOptionsSchema,
        schematicOptionsSchema,
      ])
      .prefault({}),
  })
  .strict();

export async function planSnapshotLayout(
  snapshot: ModelSnapshot,
  profile: Profile,
  input: unknown,
) {
  const { viewId, options: parsedOptions } = parseInput(
    layoutPlanInputSchema,
    input,
    "INVALID_LAYOUT_OPTIONS",
    "Layout options are invalid.",
  );
  // An explicit strategy owns its dependent fields before saved defaults are
  // resolved. Omitted manual protection must stay distinct from explicit false.
  const options = normalizeRoutingStrategy(parsedOptions);
  const modelId = snapshot.document.id,
    revision = snapshot.document.revision,
    checksum = snapshot.checksum;
  const saved = (
    viewId === ALL_VIEW_ID ? snapshot.document.allLayout : snapshot.document.views[viewId]
  )?.layout;
  if ("readabilityFirst" in options && options.readabilityFirst) {
    const compatible = typedLayoutsForView(
      profile,
      snapshot.document.views[viewId]?.viewTypeId ?? "general",
    );
    if (
      options.routingStrategy === "balanced" ||
      !compatible.some(
        (layout) => layout.id === options.layoutId && layout.systemId === "archimate4",
      )
    )
      throw new DomainError(
        "INVALID_LAYOUT_OPTIONS",
        "Readability requires a compatible ArchiMate layout without Balanced routing.",
      );
  }
  const normalized =
    "preset" in options
      ? layoutActionOptions(snapshot.document, profile, viewId, options)
      : "algorithm" in options && options.algorithm === "typed"
        ? {
            spacing: 72,
            ...typedDefaults(
              typedLayoutsForView(
                profile,
                snapshot.document.views[viewId]?.viewTypeId ?? "general",
              ).find((layout) => layout.id === options.layoutId),
              saved,
            ),
            ...(options.readabilityFirst ? readabilityDefaults(saved) : {}),
            ...options,
          }
        : options;
  const preferences = resolveConnectionPreferences(saved, normalized);
  const plan = await planServerLayout(snapshot.document, profile, viewId, {
    ...normalized,
    ...preferences,
  });
  const readable = normalized.algorithm === "typed" && normalized.readabilityFirst;
  const proposed = readable
    ? previewLayoutDocument(
        snapshot.document,
        profile,
        projectView(snapshot.document, profile, viewId),
        plan.operations,
      )
    : undefined;
  return {
    modelId,
    viewId,
    readOnly: true as const,
    revision,
    checksum,
    plan,
    ...(proposed
      ? { readability: compareViews(snapshot.document, proposed, profile, viewId) }
      : {}),
    changeSet: {
      expectedRevision: revision,
      expectedChecksum: checksum,
      operations: plan.operations,
    },
  };
}
