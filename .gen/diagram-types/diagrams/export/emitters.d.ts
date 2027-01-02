import type { MermaidExportRequest, MermaidIR, MermaidTarget } from "./contracts.js";
/** Only typed IR produces syntax. User labels never become directives, identifiers, callbacks, or markup. */
export declare function emitMermaid(ir: MermaidIR, target: MermaidTarget, request: MermaidExportRequest): string;
export declare function validateGeneratedSource(source: string): string[];
