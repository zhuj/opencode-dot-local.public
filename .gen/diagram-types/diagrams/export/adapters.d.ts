import type { ModelSnapshot, Profile } from "../contracts.js";
import type { ExportDiagnostic, GraphIR, MermaidExportRequest, MermaidIR, MermaidTarget } from "./contracts.js";
export interface AdaptedExport {
    target: MermaidTarget;
    ir: MermaidIR;
    diagnostics: ExportDiagnostic[];
    companion?: unknown;
    extraGraphs?: {
        name: string;
        graph: GraphIR;
    }[];
}
export declare function recommendedTarget(graph: GraphIR, snapshot: ModelSnapshot, profile: Profile, request: MermaidExportRequest): MermaidTarget;
export declare function adaptMermaid(graph: GraphIR, target: MermaidTarget, snapshot: ModelSnapshot, profile: Profile, request: MermaidExportRequest): AdaptedExport;
