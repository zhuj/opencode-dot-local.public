import { type DiscoveryStep, discoveryIntents } from "./discovery-intents.ts";

export interface RecommendationRequest {
  readonly intent?: string | undefined;
  readonly subsystem?: string | undefined;
}

export interface DiscoveryBlock {
  readonly kind: "catalog" | "profile" | "runtime" | "not_mounted" | "disabled";
  readonly reason: string;
}

const normalize = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, " ");

/** Select from a fixed intent table; caller phrases never become tool names, arguments or output. */
export function recommendTools(
  request: RecommendationRequest,
  blocked: (step: DiscoveryStep) => DiscoveryBlock | undefined,
  includeGuidance = false,
): Record<string, unknown> {
  const intent = request.intent === undefined ? undefined : normalize(request.intent);
  const owner = request.subsystem === undefined ? undefined : normalize(request.subsystem);
  const owned = discoveryIntents.filter((row) => owner === undefined || row.owner === owner);
  const base = {
    version: includeGuidance ? 2 : 3,
    detail: "recommended",
    catalogGrantsPermissions: false,
  };
  if (owned.length === 0)
    return {
      ...base,
      status: "unknown_subsystem",
      recommendedTools: [],
      explanation:
        "Unknown subsystem. List supported intents without a subsystem to find its owner.",
    };
  if (intent === undefined)
    return {
      ...base,
      status: "browse",
      supportedIntents: owned.map((row) => ({
        intent: row.intent,
        subsystem: row.owner,
        layer: row.layer,
        available: row.steps.every((step) => step.optional || !blocked(step)),
      })),
    };

  const matches = owned.filter((row) => row.intent === intent || row.aliases?.includes(intent));
  // An explicit subsystem can select a qualified variant of the otherwise canonical phrase.
  const chosen =
    matches.find((row) => row.intent === intent) ?? (matches.length === 1 ? matches[0] : undefined);
  if (!chosen) {
    if (matches.length > 1)
      return {
        ...base,
        status: "ambiguous_intent",
        recommendedTools: [],
        choices: matches.map((row) => ({ intent: row.intent, subsystem: row.owner })),
        explanation:
          "Select the canonical intent or name its owning subsystem. No operation was selected.",
      };
    const mismatch = discoveryIntents.some(
      (row) => row.intent === intent || row.aliases?.includes(intent),
    );
    return {
      ...base,
      status: mismatch ? "subsystem_mismatch" : "unknown_intent",
      recommendedTools: [],
      explanation: mismatch
        ? "That intent does not belong to the specified subsystem. Browse supported intent/owner pairs."
        : "No exact intent match. Browse supported intent/owner pairs without sending record content.",
    };
  }

  const blockedBy = chosen.steps.flatMap((step) => {
    const block = blocked(step);
    return block
      ? [{ tool: step.tool, ...block, ...(step.optional ? { optional: true } : {}) }]
      : [];
  });
  const canRoute = blockedBy.every((block) => block.optional);
  // If the flow cannot finish here, keep inspect/recovery guidance, never a partial write path.
  const recommend = (step: DiscoveryStep): boolean =>
    !blocked(step) && (canRoute || (step.mode !== "write" && step.mode !== "prepare"));
  const steps = chosen.steps.filter(recommend);
  const present = ({ effect, ...step }: DiscoveryStep) =>
    includeGuidance ? { ...step, effect } : step;
  return {
    ...base,
    status: canRoute ? "routed" : "blocked",
    intent: chosen.intent,
    owner: chosen.owner,
    layer: chosen.layer,
    recommendedTools: steps.map(({ tool }) => tool),
    steps: steps.map(present),
    ...(chosen.alternatives
      ? { alternatives: chosen.alternatives.filter(recommend).map(present) }
      : {}),
    ...(includeGuidance && chosen.constraints ? { constraints: chosen.constraints } : {}),
    ...(blockedBy.length ? { blockedBy } : {}),
    ...(!canRoute
      ? {
          explanation:
            "Cannot complete this intent on this server. Available reads may help diagnose it; do not substitute another writer.",
        }
      : {}),
  };
}
