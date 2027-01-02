import { type DiagramView } from "../contracts.js";
import type { SourceObject, SourceTypeSummary } from "./storage-contracts.js";
import type { ParsedFile } from "./transaction-preparation.js";
export declare const VIEW_SOURCE_TYPE = "view";
export declare const viewSourceType: SourceTypeSummary;
export declare function viewSourceObjects(files: readonly ParsedFile[], modelId: string): SourceObject[];
export declare function viewSourceSchema(storageId: string): Record<string, unknown>;
export declare function parseViewSourceObject(input: unknown): DiagramView;
