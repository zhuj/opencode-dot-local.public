import type { SafeObjective, SafeValueStream } from "../schemas.ts";
declare const direct: {
    readonly safe_portfolio: "portfolio";
    readonly safe_art: "art";
    readonly safe_team: "agileTeam";
    readonly safe_pi: "pi";
    readonly safe_iteration: "iteration";
    readonly safe_capability: "capability";
    readonly safe_risk: "risk";
    readonly safe_observation: undefined;
    readonly safe_assignment: undefined;
};
export type NativeDisplayInput = {
    readonly type: keyof typeof direct;
} | ({
    readonly type: "safe_value_stream";
} & Pick<SafeValueStream, "kind">) | ({
    readonly type: "safe_objective";
} & Pick<SafeObjective, "kind" | "relations">);
/** One-way hint for a decoded native source. Never replaces its type, relations, or write path. */
export declare function safeModeledDisplayType(input: NativeDisplayInput): "agileTeam" | "art" | "artOutcome" | "capability" | "developmentValueStream" | "iteration" | "keyResult" | "operationalValueStream" | "pi" | "piObjective" | "piOutcome" | "portfolio" | "portfolioOutcome" | "risk" | "teamOutcome" | undefined;
/** Only unconditional correspondences. A stored child→parent link points opposite to the
 * modeled owning/scheduling edge. Project membership stays native, not a synthetic SAFe edge. */
export declare const safeSourceRelationDisplays: {
    readonly safe_portfolio: {
        readonly projects: {
            readonly direction: "native-only";
        };
    };
    readonly safe_art: {
        readonly valueStream: {
            readonly direction: "reverse";
            readonly modeledEdge: "organizes";
        };
        readonly project: {
            readonly direction: "native-only";
        };
    };
    readonly safe_pi: {
        readonly art: {
            readonly direction: "reverse";
            readonly modeledEdge: "schedules";
        };
    };
    readonly safe_team: {
        readonly art: {
            readonly direction: "reverse";
            readonly modeledEdge: "organizes";
        };
    };
    readonly safe_iteration: {
        readonly pi: {
            readonly direction: "reverse";
            readonly modeledEdge: "schedules";
        };
    };
};
export {};
