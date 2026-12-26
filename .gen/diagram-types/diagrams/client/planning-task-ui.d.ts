import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { SourceMutationResult } from "../dot-local/storage-contracts.js";
import type { ApiRequest } from "./storage-ui.js";
interface TaskDialogContext {
    modelId: string;
    queues: {
        id: string;
        label: string;
    }[];
    api: ApiRequest;
    openSources(): void;
    /** Local acceptance by the shared native transport queue, independent of backend duration. */
    submit?(request: TaskCreateRequest): Promise<void>;
    created?(result: SourceMutationResult): Promise<void>;
}
/** Uses the canonical retry-safe tasks contract; the queue may accept it before storage responds. */
export declare function openPlanningTaskDialog(context: TaskDialogContext): void;
export {};
