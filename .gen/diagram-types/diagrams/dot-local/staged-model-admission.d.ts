import { DomainError } from "../contracts.js";
export declare function stagedModelScopeMismatch(message: string): DomainError;
export interface StagedModelAdmission {
    readonly primaryModelId: string | undefined;
    readonly tuple: string;
}
/** Compare only admission fields. Ordinary manifest revisions and presentation remain replayable. */
export declare function stagedModelAdmission(contents: string, root: string): StagedModelAdmission;
export declare function requireSameModelAdmission(actual: StagedModelAdmission, expected: StagedModelAdmission): void;
/** Resolve the model directory lexically; callers must prove the matching held model lease. */
export declare function stagedModelTarget(modelsRoot: string, target: string): string | undefined;
