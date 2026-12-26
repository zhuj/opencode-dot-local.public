import type { ModelSnapshot, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";
import type { LayoutRunOptions } from "./schematic-layout-runner.js";
interface LayoutPlanInput {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
}
/**
 * Reuses completed calculations, never authoritative model reads or writes.
 * A preview and Apply can share a result only for the same immutable working
 * document and identical versioned inputs.
 * Serializing the profile also detects in-place profile edits. Values cross a
 * JSON boundary so callers cannot mutate the retained plan.
 */
export declare class CompletedLayoutPlans {
    private readonly maxEntries;
    private readonly maxCharacters;
    private readonly entries;
    private readonly documentIds;
    private nextDocumentId;
    private characters;
    constructor(maxEntries?: number, maxCharacters?: number);
    plan(input: LayoutPlanInput, options: FiniteLayoutOptions, compute: () => Promise<LayoutPlan>, run?: LayoutRunOptions): Promise<LayoutPlan>;
}
export declare const completedLayoutPlans: CompletedLayoutPlans;
export {};
