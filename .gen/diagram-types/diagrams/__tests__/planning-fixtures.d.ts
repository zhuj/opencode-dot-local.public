import { type PlanningNodeKind } from "../../subsystems/progress/planning/model.ts";
import type { Entity, ObjectMetadata, Operation, Profile, Properties } from "../contracts.js";
/** Semantic fixture only; native-source tests separately create real TaskContracts. */
export declare function planningTaskEntity(profile: Profile, id: string, properties?: Properties, metadata?: ObjectMetadata): Entity;
/**
 * Semantic fixture for a native planning source entity (planning_scope and
 * siblings). Mirrors {@link planningTaskEntity}: source-backed, complete and
 * read-only through diagram operations.
 */
export declare function planningNativeEntity(profile: Profile, kind: PlanningNodeKind, id: string, properties?: Properties, metadata?: ObjectMetadata): Entity;
export declare function planningFixture(primary?: string): {
    readonly document: import("../contracts.js").ModelDocument;
    profile: Profile;
    apply: (operations: Operation[]) => import("../contracts.js").ModelDocument;
    scope(id: string): import("../contracts.js").ModelDocument;
    add(id: string, kind: PlanningNodeKind, parentId?: string, properties?: Properties): import("../contracts.js").ModelDocument;
    task(id: string, properties?: Properties, metadata?: ObjectMetadata): import("../contracts.js").ModelDocument;
    native(kind: PlanningNodeKind, id: string, properties?: Properties, metadata?: ObjectMetadata): import("../contracts.js").ModelDocument;
    /** Attach any planning entity (native or legacy) under a scope/phase. */
    attachAny(entityId: string, parentId: string): import("../contracts.js").ModelDocument;
    attach(taskId: string, parentId: string): import("../contracts.js").ModelDocument;
    schedule(taskId: string, scopeId: string, startDate: string | null, finishDate: string | null): import("../contracts.js").ModelDocument;
};
