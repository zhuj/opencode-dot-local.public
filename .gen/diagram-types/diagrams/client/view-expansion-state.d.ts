import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { type GraphQueryRequest, type GraphQuerySelection } from "../graph-query.js";
import { type PrefillSelection } from "./view-prefill-state.js";
export interface ViewExpansionDraft {
    seedIds: string[];
    edgeTypeIds: string[];
    mode: "neighbors" | "selection" | "paths";
    incomingDepth: number;
    outgoingDepth: number;
    maxPathDepth: number;
    edgeMode: "traversed" | "all";
    maxNodes: number;
    maxEdges: number;
    custom: boolean;
    expression: string;
    previousExpression?: string;
}
export declare function viewExpansionDraft(seedIds: readonly string[], edgeTypeIds: readonly string[]): ViewExpansionDraft;
/** The query always reads the loaded model; the destination restricts its reviewed output. */
export declare function compileViewExpansion(snapshot: ModelSnapshot, profile: Profile, viewId: string, draft: ViewExpansionDraft): GraphQueryRequest;
/** Compile before touching either draft, so invalid builder settings cannot discard raw work. */
export declare function expansionDraftToJq(snapshot: ModelSnapshot, profile: Profile, viewId: string, draft: ViewExpansionDraft): void;
/** Validate the current destination and count the entire reviewed selection, including endpoint context. */
export declare function checkedExpansionSelection(snapshot: ModelSnapshot, profile: Profile, viewId: string, draft: ViewExpansionDraft, result: GraphQuerySelection | undefined): PrefillSelection;
/** Add only missing semantic references; existing occurrences retain geometry and membership support. */
export declare function expansionAdditions(snapshot: ModelSnapshot, viewId: string, selection: PrefillSelection): PrefillSelection & {
    operations: Operation[];
};
