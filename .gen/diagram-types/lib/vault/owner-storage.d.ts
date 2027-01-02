import type { OwnedStage } from "./owned-stage.ts";
import type { VaultPublicationTarget } from "./owner-binding.ts";
/** Internal composition only. The public runtime does not select this route. */
export declare const OWNER_BOUND_STORAGE: unique symbol;
export interface VaultMutationScope {
    verify(target: VaultPublicationTarget): Promise<void>;
    run<A>(work: () => Promise<A>): Promise<A>;
    retainStage(stage: OwnedStage): void;
    notePublication(): void;
}
