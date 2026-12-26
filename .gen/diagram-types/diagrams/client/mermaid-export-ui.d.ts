import type { ModelSnapshot, Profile, ViewProjection } from "../contracts.js";
import "./mermaid-export-ui.css";
export interface MermaidExportUIContext {
    snapshot(): ModelSnapshot | undefined;
    profile(): Profile | undefined;
    projection(): ViewProjection | undefined;
    selection(): readonly string[];
    sync?(): unknown;
    report?(error: unknown): void;
}
/** Common shell entry point; all graph/specialized scopes call the same read-only export flow. */
export declare function openMermaidExport(context: MermaidExportUIContext): Promise<void>;
