import type { ObjectFacade } from "../../lib/types.ts";
import { type IntentBatch } from "./intent-comparison.ts";
export declare function intentBatch(facade: ObjectFacade, request: IntentBatch, options: {
    publish: boolean;
    signal: AbortSignal;
}): Promise<{
    schema: string;
    previewId?: string | undefined;
    persisted?: boolean | undefined;
    partial: boolean;
    items: ({
        matched: {
            type: string;
            id: string;
            checksum: string;
        } | null;
        fields: string[];
        relations: string[];
        impact: {
            type: string;
            id: string;
            checksum: string;
        }[];
        bodyChanged: boolean;
        unchanged: boolean;
        status: string;
        requestId: string;
        type: string;
        id: string;
        conflicts: readonly string[];
    } | {
        status: string;
        state: "changed-after-publication" | "published" | "unresolved";
        receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
        currentChecksum: string | undefined;
        requestId: string;
        type: string;
        id: string;
        conflicts: readonly string[];
    } | {
        status: string;
        code: string;
        requestId: string;
        type: string;
        id: string;
        conflicts: readonly string[];
    })[];
    impactScope: string;
    recovery: string;
}>;
