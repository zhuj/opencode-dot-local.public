import "./schema-runtime.js";
import type { LayoutPlan } from "../layout.js";
import { throttleLayoutProgress } from "../layout-progress.js";
import { isBalancedRouting } from "../layout-routing-strategy.js";
import type { LayoutRequest, LayoutResponse } from "./schematic-layout-runner.js";

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<LayoutRequest>) => void) | null;
  postMessage(message: LayoutResponse): void;
};
let started = false;

// Install the receiver before importing planners; a posted request must not be
// lost while a dependency initializes. Each disposable worker owns one job.
scope.onmessage = async ({ data }) => {
  if (started) return;
  started = true;
  const progress = throttleLayoutProgress((update) =>
    scope.postMessage({ id: data.id, progress: update }),
  );
  try {
    progress({ stage: "preparing" });
    const { isSchematicLayout, planFiniteLayout } = await import("../finite-layout.js");
    const balanced = isBalancedRouting(data.options);
    const preserveGroups = data.options.preserveGroups === true;
    if (data.liveHierarchyRoutes) {
      if (!isSchematicLayout(data.options))
        throw new Error("Live hierarchy routing requires connection-only options.");
      const { planLiveHierarchyRoutes } = await import("../live-hierarchy-routing.js");
      const plan = await planLiveHierarchyRoutes(
        data.document,
        data.profile,
        data.viewId,
        data.options,
        progress,
        { budgetMs: Math.max(0, (data.deadlineAt ?? Date.now() + 3_000) - Date.now() - 20) },
      );
      scope.postMessage({ id: data.id, plan });
      return;
    }
    if (isSchematicLayout(data.options) || balanced || preserveGroups) {
      const { configureSchematicRuntime } = await import("../schematic-runtime.js");
      configureSchematicRuntime({ wasmUrl: new URL("./libavoid.wasm", import.meta.url).href });
    }
    const plan = await planFiniteLayout(
      data.document,
      data.profile,
      data.viewId,
      data.options,
      progress,
      preserveGroups ||
        data.options.algorithm === "typed" ||
        data.options.algorithm === "layered-enhanced"
        ? {
            budgetMs: Math.max(
              0,
              Math.min(5_000, (data.deadlineAt ?? Date.now() + 5_000) - Date.now() - 20),
            ),
            ...(balanced || preserveGroups
              ? {}
              : {
                  checkpoint: (plan: LayoutPlan) =>
                    scope.postMessage({ id: data.id, checkpoint: plan }),
                }),
          }
        : undefined,
    );
    scope.postMessage({ id: data.id, plan });
  } catch (error) {
    scope.postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
