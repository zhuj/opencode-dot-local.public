import { type ModelSnapshot } from "../contracts.js";
import type { ObjectConversionPlan as CoreConversionPlan, ObjectConversionRequest } from "../object-conversion/contracts.js";
import type { ModelService } from "../service.js";
import type { ObjectMergePlan as CorePlan, EquivalenceChangeRequest, EquivalenceClass, ObjectMergeRequest } from "./contracts.js";
import { ObjectMergeJournal, type ObjectMergeJournalOptions } from "./journal.js";
import type { NativePeerMergePreview, NativePreparedMerge, NativeSourceMergePreview, NativeViewMergePreview } from "./native-contracts.js";
import { type EquivalenceListRequest, type ObjectMergeApplyRequest, type ObjectMergePlanPageRequest } from "./requests.js";
export interface ObjectMergePlan extends CorePlan {
    planId: string;
    modelId: string;
    baseRevision: number;
    baseChecksum: string;
    profileDigest: string;
    planDigest: string;
    proposedChecksum: string;
    createdAt: string;
    expiresAt: string;
    canApply: boolean;
    before: ModelSnapshot;
    native: boolean;
    nativeChanges?: NativeSourceMergePreview[];
    retainedViewChanges?: NativeViewMergePreview[];
    peerChanges?: NativePeerMergePreview[];
}
export type ObjectConversionPlan = ObjectMergePlan & CoreConversionPlan;
export interface ObjectMergeProjection {
    status: "fresh" | "pending" | "unknown";
    revision?: number;
    checksum?: string;
    code?: string;
}
export interface ObjectMergeReceipt {
    version: 1;
    kind: CorePlan["kind"];
    modelId: string;
    planId: string;
    planDigest: string;
    requestId: string;
    payloadHash: string;
    baseRevision: number;
    baseChecksum: string;
    revision: number;
    checksum: string;
    recordedAt: string;
    native: boolean;
    before: ModelSnapshot;
    after: ModelSnapshot;
    projection?: ObjectMergeProjection;
    sourceReceipt?: unknown;
}
export interface ObjectMergeApplyResult {
    before: ModelSnapshot;
    snapshot: ModelSnapshot;
    receipt: ObjectMergeReceipt;
    replayed: boolean;
    native: boolean;
    projection?: ObjectMergeProjection;
}
export interface NativeObjectMergeAdapter {
    prepareObjectMerge(modelId: string, request: ObjectMergeRequest): Promise<{
        plan: CorePlan & Pick<ObjectMergePlan, "nativeChanges" | "retainedViewChanges" | "peerChanges">;
        prepared?: NativePreparedMerge;
        proposedChecksum?: string;
    }>;
    checkPreparedObjectMergePublication?(modelId: string, prepared: NativePreparedMerge): Promise<void>;
    applyPreparedObjectMerge(modelId: string, request: {
        prepared: NativePreparedMerge;
        planId: string;
        requestId: string;
    }): Promise<{
        before: ModelSnapshot;
        snapshot?: ModelSnapshot;
        receipt: {
            revision: number;
            checksum: string;
        };
        replayed: boolean;
        projection: ObjectMergeProjection;
    }>;
}
export interface ObjectMergeServiceOptions extends ObjectMergeJournalOptions {
    planTtlMs?: number;
    nativeAdapter?: NativeObjectMergeAdapter;
}
export interface EquivalenceClassList {
    modelId: string;
    revision: number;
    checksum: string;
    profileDigest: string;
    classes: EquivalenceClass[];
    total: number;
    offset: number;
    nextOffset: number | null;
}
export interface EquivalenceClassDetails {
    modelId: string;
    revision: number;
    checksum: string;
    profileDigest: string;
    requestedMemberId: string;
    class: EquivalenceClass;
}
export declare const objectMergePlanDigest: (plan: ObjectMergePlan) => string;
/** Exact reviewed plans shared by UI and MCP. Applying never calls either semantic planner. */
export declare class ObjectMergeService {
    readonly models: ModelService;
    readonly options: ObjectMergeServiceOptions;
    readonly journal: ObjectMergeJournal;
    private readonly now;
    private readonly flights;
    constructor(models: ModelService, options: ObjectMergeServiceOptions);
    private assertGuard;
    private observe;
    listClasses(modelId: string, input?: EquivalenceListRequest): Promise<EquivalenceClassList>;
    getClass(modelId: string, memberId: string): Promise<EquivalenceClassDetails>;
    previewEquivalence(modelId: string, input: EquivalenceChangeRequest): Promise<ObjectMergePlan>;
    previewMerge(modelId: string, input: ObjectMergeRequest): Promise<ObjectMergePlan>;
    previewConversion(modelId: string, input: ObjectConversionRequest): Promise<ObjectConversionPlan>;
    private remember;
    private validateStored;
    getPlan(modelId: string, planId: string): Promise<ObjectMergePlan>;
    getPlanPage(modelId: string, planId: string, input?: ObjectMergePlanPageRequest): Promise<Record<string, unknown>>;
    private validateReceipt;
    getReceipt(modelId: string, requestId: string): Promise<ObjectMergeReceipt | null>;
    apply(modelId: string, input: ObjectMergeApplyRequest, kind?: CorePlan["kind"]): Promise<ObjectMergeApplyResult>;
    private result;
    private applyOnce;
    private receiptFor;
    private commit;
}
