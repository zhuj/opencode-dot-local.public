import type { ModelSnapshot, Profile } from "../contracts.js";
import { type ExportContext, type MermaidExportRequest, type MermaidExportResult } from "./contracts.js";
/** Pure, bounded compiler used by the browser, HTTP, and MCP. It never mutates its inputs or sources. */
export declare function compileMermaidExport(snapshot: ModelSnapshot, profile: Profile, input: MermaidExportRequest, context?: ExportContext): MermaidExportResult;
/** Verification is attached only after the actual pinned runtime has parsed/rendered every diagram. */
export declare function recordMermaidVerification(result: MermaidExportResult, status: "passed" | "failed", render?: boolean, message?: string, runtimeVersion?: string): MermaidExportResult;
