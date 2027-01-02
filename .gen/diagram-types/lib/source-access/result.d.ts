import type { ReadDocument, ReadObject, SyncIssue } from "../types.ts";
import type { SourceReadObject } from "./types.ts";
export declare function withAssurance(document: ReadDocument, issues: readonly SyncIssue[]): SourceReadObject;
export declare function safeIssues(issues: readonly SyncIssue[]): readonly SyncIssue[];
export declare function publicObject(document: ReadDocument): ReadObject;
