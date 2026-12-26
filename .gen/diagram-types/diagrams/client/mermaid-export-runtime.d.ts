import type { MermaidExportResult } from "../export/contracts.js";
export declare function loadMermaidRuntime(): Promise<import("mermaid").Mermaid>;
/** Serialized because Mermaid has process-global parser/render state; no external service receives content. */
export declare function renderMermaidExport(input: MermaidExportResult, signal?: AbortSignal): Promise<{
    result: MermaidExportResult;
    previews: Map<string, string>;
}>;
export declare function mermaidPreviewDocument(svg: string): string;
