import { type ModelSnapshot } from "./contracts.js";
export interface CommittedModelProjectionBlock {
    readonly committed: true;
    readonly receipt: {
        readonly modelId: string;
    };
    readonly projection: {
        readonly status: "blocked";
        readonly code: string;
        readonly message: string;
    };
}
export declare function modelCreationOutcome(work: Promise<ModelSnapshot>): Promise<{
    readonly snapshot: ModelSnapshot;
} | CommittedModelProjectionBlock>;
