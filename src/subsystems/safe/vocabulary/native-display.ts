import type { SafeType } from "../registry.ts";
import type {
  SafeArt,
  SafeIteration,
  SafeObjective,
  SafePi,
  SafePortfolio,
  SafeTeam,
  SafeValueStream,
} from "../schemas.ts";

const direct = {
  safe_portfolio: "portfolio",
  safe_art: "art",
  safe_team: "agileTeam",
  safe_pi: "pi",
  safe_iteration: "iteration",
  safe_capability: "capability",
  safe_risk: "risk",
  safe_observation: undefined,
  safe_assignment: undefined,
} as const satisfies Record<
  Exclude<SafeType, "safe_value_stream" | "safe_objective">,
  string | undefined
>;

const streamDisplay = {
  development: "developmentValueStream",
  operational: "operationalValueStream",
} as const satisfies Record<SafeValueStream["kind"], string>;

export type NativeDisplayInput =
  | { readonly type: keyof typeof direct }
  | ({ readonly type: "safe_value_stream" } & Pick<SafeValueStream, "kind">)
  | ({ readonly type: "safe_objective" } & Pick<SafeObjective, "kind" | "relations">);

/** One-way hint for a decoded native source. Never replaces its type, relations, or write path. */
export function safeModeledDisplayType(input: NativeDisplayInput) {
  if (input.type === "safe_value_stream") {
    return streamDisplay[input.kind];
  }
  if (input.type === "safe_objective") {
    if (input.kind === "pi-objective") return "piObjective";
    if (input.kind === "key-result") return "keyResult";
    const { portfolio, art, pi, team } = input.relations;
    if (portfolio) return "portfolioOutcome";
    if (art) return "artOutcome";
    if (team && !pi) return "teamOutcome";
    if (pi && !team) return "piOutcome";
    // A PI and a team identify two scopes. Do not choose the author's intended outcome level.
    return undefined;
  }
  return direct[input.type];
}

type NativeRelations = {
  safe_portfolio: SafePortfolio;
  safe_art: SafeArt;
  safe_pi: SafePi;
  safe_team: SafeTeam;
  safe_iteration: SafeIteration;
};
type RelationDisplay =
  | { readonly direction: "native-only" }
  | { readonly direction: "reverse"; readonly modeledEdge: "organizes" | "schedules" };

/** Only unconditional correspondences. A stored child→parent link points opposite to the
 * modeled owning/scheduling edge. Project membership stays native, not a synthetic SAFe edge. */
export const safeSourceRelationDisplays = {
  safe_portfolio: { projects: { direction: "native-only" } },
  safe_art: {
    valueStream: { direction: "reverse", modeledEdge: "organizes" },
    project: { direction: "native-only" },
  },
  safe_pi: { art: { direction: "reverse", modeledEdge: "schedules" } },
  safe_team: { art: { direction: "reverse", modeledEdge: "organizes" } },
  safe_iteration: { pi: { direction: "reverse", modeledEdge: "schedules" } },
} as const satisfies {
  [K in keyof NativeRelations]: Partial<
    Record<keyof NativeRelations[K]["relations"], RelationDisplay>
  >;
};
