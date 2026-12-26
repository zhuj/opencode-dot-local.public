import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { type SafeRecordObservationRequest } from "./schemas.ts";
/** Record a dated measurement with a snapshot of the reviewed objective revision. */
export declare function recordSafeObservation(facade: ObjectFacade, request: SafeRecordObservationRequest, signal?: AbortSignal): Promise<{
    observation: StoredObject<{
        readonly id: string;
        readonly name: string;
        readonly description: string;
        readonly createdAt: Date;
        readonly updatedAt: Date;
        readonly archivedAt?: Date | null | undefined;
        readonly deletedAt?: Date | null | undefined;
        readonly tags: {
            readonly [x: string]: string;
        };
        readonly metadata: {
            readonly [x: string]: any;
        };
        readonly fileBindings?: readonly {
            readonly root: "project";
            readonly path: string;
            readonly role: "documentation" | "implementation" | "test";
            readonly symbol?: string | undefined;
        }[] | undefined;
        readonly reviews?: readonly {
            readonly id: string;
            readonly reviewedAt: string;
            readonly scope: readonly string[];
            readonly limitations: readonly string[];
            readonly workingTree: "clean" | "dirty" | "unknown";
            readonly commit?: string | undefined;
        }[] | undefined;
        readonly knowledgeGraph?: {
            readonly observations?: readonly string[] | undefined;
            readonly relations?: readonly {
                readonly target: {
                    readonly type: string;
                    readonly id: string;
                    readonly instance?: string | undefined;
                };
                readonly relationType: string;
            }[] | undefined;
            readonly entity?: {
                readonly name: string;
                readonly entityType: string;
                readonly instance: string;
            } | undefined;
        } | undefined;
        readonly flex?: readonly {
            readonly type: string;
            readonly schemaVersion?: number | undefined;
            readonly card: {
                readonly [x: string]: any;
            };
            readonly updatedAt?: string | undefined;
        }[] | undefined;
        readonly title: string;
        readonly measuredValue: number;
        readonly observedAt: string;
        readonly author: string;
        readonly note?: string | undefined;
        readonly evidences: readonly {
            readonly kind: "documentation" | "owner-decision" | "source" | "test-result";
            readonly recordedAt?: string | undefined;
            readonly id: string;
            readonly source: {
                readonly root: "project";
                readonly path: string;
                readonly locator?: string | undefined;
            };
            readonly description: string;
        }[];
        readonly retiredAt: null;
        readonly objectiveChecksum: string;
        readonly target: {
            readonly unit: string;
            readonly value: number;
            readonly direction?: "at-least" | "at-most" | "equal" | undefined;
        };
        readonly relations: {
            readonly objective: string;
            readonly followUpWorkItems?: readonly string[] | undefined;
        };
    }>;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
}>;
