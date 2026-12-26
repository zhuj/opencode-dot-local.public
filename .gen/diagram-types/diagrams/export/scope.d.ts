import type { DiagramView, ModelSnapshot, Profile, TypeOrigin } from "../contracts.js";
import type { ExportContext, ExportDiagnostic, GraphIR, MermaidExportRequest } from "./contracts.js";
export declare function typeIdentity(type: string, specs: readonly ({
    id: string;
} & TypeOrigin)[], profileId: string): {
    system: string;
    kind: string;
};
export interface ScopedExport {
    graph: GraphIR;
    diagnostics: ExportDiagnostic[];
    companion?: unknown;
    view?: DiagramView;
    blocked: boolean;
}
export declare const diagnostic: (code: string, message: string, elementIds?: string[], severity?: ExportDiagnostic["severity"], axis?: ExportDiagnostic["axis"]) => ExportDiagnostic;
/** Freeze exactly the declared logical scope. Boundary endpoints are separate from explicit matches. */
export declare function resolveExportScope(snapshot: ModelSnapshot, profile: Profile, request: MermaidExportRequest, context?: ExportContext): ScopedExport;
