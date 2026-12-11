import type { Entity, Relationship } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
export declare function mergeObjectFields<T extends Entity | Relationship>(members: readonly T[], survivorId: string, resolutions: ObjectMergeResolutions, conflicts: ObjectMergeConflict[]): T;
