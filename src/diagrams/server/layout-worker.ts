import { DomainError } from "../contracts.js";
import type { LayoutPlan } from "../layout.js";
import { isBalancedRouting } from "../layout-routing-strategy.js";
import type { ServerLayoutRequest, ServerLayoutResponse } from "./layout-runner.js";

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ServerLayoutRequest>) => void) | null;
  postMessage(message: ServerLayoutResponse): void;
};
let started = false;

// Install the receiver before loading dependencies. Bun can deliver an already
// posted message while a statically imported dependency awaits initialization.
scope.onmessage = async ({ data }) => {
  if (started) return;
  started = true;
  try {
    const { planFiniteLayout } = await import("../finite-layout.js");
    const balanced = isBalancedRouting(data.options);
    const preserveGroups = data.options.preserveGroups === true;
    const plan = await planFiniteLayout(
      data.document,
      data.profile,
      data.viewId,
      data.options,
      undefined,
      preserveGroups ||
        ("algorithm" in data.options &&
          (data.options.algorithm === "typed" || data.options.algorithm === "layered-enhanced"))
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
      error:
        error instanceof DomainError
          ? {
              code: error.code,
              message: error.message,
              status: error.status,
              details: error.details,
            }
          : {
              code: "LAYOUT_FAILED",
              message: error instanceof Error ? error.message : "Layout could not be completed.",
              status: 500,
              details: [],
            },
    });
  }
};
