import type { ModelDocument, Profile } from "./contracts.js";
import {
  edgeLabelLayoutInput,
  edgeLabelLayoutOptions,
  finishEdgeLabelLayout,
} from "./edge-label-layout.js";
import { type LayoutOptions, type LayoutPlan, planViewLayout } from "./layout.js";
import { resolveLayoutGroups } from "./layout-groups.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import {
  type LayoutRoutingSelection,
  normalizeRoutingStrategy,
} from "./layout-routing-strategy.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "./schematic-layout.js";
import { typedDefaults, typedLayoutsForView } from "./typed-layout/availability.js";
import type { TypedLayoutOptions } from "./typed-layout/contracts.js";
import type { TypedLayoutRuntime } from "./typed-layout/execution.js";

export type FiniteLayoutOptions = (
  | LayoutOptions
  | TypedLayoutOptions
  | (SchematicLayoutOptions & { algorithm?: "schematic" })
) &
  LayoutRoutingSelection & {
    /** Keep existing enclosing group frames and membership while arranging their contents. */
    preserveGroups?: boolean;
  };
/** Both bounded planners publish only complete plans through the same worker channel. */
export interface FiniteLayoutRuntime extends Omit<TypedLayoutRuntime, "checkpoint"> {
  checkpoint?(plan: LayoutPlan): void;
}

export function isSchematicLayout(
  options: FiniteLayoutOptions,
): options is SchematicLayoutOptions &
  LayoutRoutingSelection & { algorithm?: "schematic"; preserveGroups?: boolean } {
  return (
    !("algorithm" in options) ||
    options.algorithm === undefined ||
    options.algorithm === "schematic"
  );
}

export function planFiniteLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: SchematicLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime?: TypedLayoutRuntime,
): Promise<SchematicLayoutPlan>;
export function planFiniteLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: SchematicLayoutOptions | TypedLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime?: TypedLayoutRuntime,
): Promise<SchematicLayoutPlan>;
export function planFiniteLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime?: FiniteLayoutRuntime,
): Promise<LayoutPlan>;
/** Shared read-only planner. Browser and server workers own its CPU time and cancellation. */
export async function planFiniteLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime?: FiniteLayoutRuntime,
): Promise<LayoutPlan> {
  options = normalizeRoutingStrategy(options);
  if (options.algorithm === "typed") {
    const view = document.views[viewId];
    const id = options.layoutId;
    const layout = typedLayoutsForView(profile, view?.viewTypeId ?? "general").find(
      (item) => item.id === id,
    );
    if (layout?.systemId === "archimate4") {
      options = { ...typedDefaults(layout, view?.layout), ...options };
      // Without frames, keep the full specialized routing and quality search.
      if (options.preserveGroups) {
        const groups = resolveLayoutGroups(document, profile, viewId, options.display);
        if (groups.complete && !groups.fixedGroupIds.size && !groups.blockedNodeIds.size)
          options = { ...options, preserveGroups: false };
      }
    }
  }
  if (options.preserveGroups !== undefined && typeof options.preserveGroups !== "boolean")
    throw new Error("Preserve groups must be a boolean.");
  if (
    options.crossingPolicy !== undefined &&
    (!isSchematicLayout(options) || options.operation !== "route-only")
  )
    throw new Error(
      "Crossing policy requires route-only layout. Use routingStrategy for automatic layout.",
    );
  const anchored = edgeLabelLayoutInput(document, profile, viewId);
  if (anchored) {
    const finish = (plan: LayoutPlan) =>
      finishEdgeLabelLayout(document, profile, anchored, plan, options);
    return finish(
      await planFiniteLayout(
        anchored.document,
        profile,
        viewId,
        edgeLabelLayoutOptions(anchored, options),
        onProgress,
        runtime?.checkpoint
          ? { ...runtime, checkpoint: (plan) => runtime.checkpoint!(finish(plan)) }
          : runtime,
      ),
    );
  }
  if (options.routingStrategy === "balanced") {
    if (isSchematicLayout(options) && options.operation === "route-only") {
      const { planSchematicLayout } = await import("./schematic-layout.js");
      return planSchematicLayout(
        document,
        profile,
        viewId,
        { ...options, crossingPolicy: "balanced" },
        onProgress,
        { check: () => runtime?.signal?.throwIfAborted() },
      );
    }
    const { planBalancedAutoLayout } = await import("./balanced-auto-layout.js");
    return planBalancedAutoLayout(document, profile, viewId, options, onProgress, runtime);
  }
  if (
    options.preserveGroups &&
    !(isSchematicLayout(options) && options.operation === "route-only")
  ) {
    const { planBalancedAutoLayout } = await import("./balanced-auto-layout.js");
    return planBalancedAutoLayout(document, profile, viewId, options, onProgress, runtime);
  }
  if (isSchematicLayout(options)) {
    const { planSchematicLayout } = await import("./schematic-layout.js");
    return planSchematicLayout(document, profile, viewId, options, onProgress);
  }
  if (options.algorithm === "typed") {
    const { planTypedViewLayout } = await import("./typed-layout/engine.js");
    return planTypedViewLayout(document, profile, viewId, options, onProgress, runtime);
  }
  if (!["layered", "layered-enhanced", "radial", "grid", "circle"].includes(options.algorithm))
    throw new Error("Unknown layout algorithm.");
  return planViewLayout(document, profile, viewId, options, onProgress, runtime);
}
