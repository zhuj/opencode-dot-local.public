import type { BigIntStats } from "node:fs";
import type { Provenance, RecoveryFailure, RecoveryIssue, Revision, TextMode } from "./types.ts";
export declare class RecoveryError extends Error {
    readonly issue: RecoveryIssue;
    constructor(issue: RecoveryIssue);
}
export declare function reject(code: string, message: string): never;
export declare function unreachable(value: never): never;
export declare function textMode(value: unknown): TextMode;
export declare function issueFrom(error: unknown): RecoveryIssue;
export declare const failure: (error: unknown) => RecoveryFailure;
export declare function checkSignal(signal?: AbortSignal): void;
export declare function closeCaptured(resource: {
    close(): Promise<void>;
}, issues: RecoveryIssue[]): Promise<void>;
export declare function utf8Path(value: string): void;
export declare function components(value: string, allowRoot?: boolean): string[];
export declare function integer(value: number, maximum: number, minimum?: number): number;
export declare const sameIdentity: (left: BigIntStats, right: BigIntStats) => boolean;
export declare function revision(stat: BigIntStats): Revision;
export declare function provenance(before: Revision, after: Revision | null, expected?: string): Provenance;
export declare function revisionIssues(value: Provenance): RecoveryIssue[];
