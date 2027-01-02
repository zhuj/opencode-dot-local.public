import { type ModelDocument, type ViewSourceRetention } from "../contracts.js";
import type { ParsedFile } from "./transaction-preparation.js";
/** Describe only preservation constraints, without exposing retained raw records to query input. */
export declare function retainedViewSources(files: readonly ParsedFile[], document: ModelDocument): Record<string, ViewSourceRetention>;
/** A source-only edit replaces the observed part and retains the exact unobserved part. */
export declare function preserveHiddenViewSources(rawValue: unknown, beforeValue: unknown, afterValue: unknown): unknown;
