import { z } from "zod";
import type { DiagramDisplayOptions, ModelSnapshot, Profile, ViewProjection } from "../contracts.js";
export declare const SVG_EXPORT_RENDERERS: readonly ["graph", "use-case", "data-type", "class", "sequence", "er"];
export declare const SVG_EXPORT_LIMITS: {
    nodes: number;
    edges: number;
    bytes: number;
};
export declare const SVG_EXPORT_MAX_BYTES = 16777216;
export declare const svgExportRequestSchema: z.ZodObject<{
    viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
    snapshot: z.ZodOptional<z.ZodEnum<{
        confirmed: "confirmed";
        working: "working";
    }>>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    edgeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    limits: z.ZodOptional<z.ZodObject<{
        nodes: z.ZodOptional<z.ZodNumber>;
        edges: z.ZodOptional<z.ZodNumber>;
        bytes: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type SvgExportRequest = z.infer<typeof svgExportRequestSchema>;
export interface SvgExportDiagnostic {
    code: string;
    severity: "info" | "warning" | "error";
    message: string;
    /** Present only for confirmed server graph exports that omit requested Structree Markdown. */
    coverage?: {
        requestedOccurrences: number;
        unsupportedOccurrences: number;
        occurrenceIds: string[];
        omittedOccurrenceIds: number;
    };
}
export interface SvgExportManifest {
    schema: "dot-local.svg-export.v1";
    snapshot: "confirmed" | "working";
    model: {
        id: string;
        revision: number;
        checksum: string;
        checksumScope: "confirmed-model" | "last-confirmed-model";
    };
    view: {
        id: string;
        name: string;
        renderer: string;
        scope: "saved-view" | "visible-view";
        all: boolean;
    };
    display: DiagramDisplayOptions;
    counts: {
        nodes: number;
        edges: number;
    };
    limits: {
        nodes: number;
        edges: number;
        bytes: number;
    };
    geometry: "saved-view" | "derived-scene";
    completeness: "complete" | "blocked";
    files: {
        filename: string;
        mediaType: "image/svg+xml";
        bytes: number;
    }[];
    sync?: unknown;
}
export interface SvgExportResult {
    artifacts: {
        filename: string;
        mediaType: "image/svg+xml";
        content: string;
    }[];
    manifest: SvgExportManifest;
    diagnostics: SvgExportDiagnostic[];
    completeness: SvgExportManifest["completeness"];
}
export interface SvgExportContext {
    /** Current logical display membership; never a viewport or DOM sample. */
    projection?: ViewProjection;
    /** Working exports retain the confirmed-base checksum and disclose local sync state. */
    sync?: unknown;
    /** Server compilation is the final graph artifact; the browser may replace it with a DOM SVG. */
    reportStructreeMarkdownOmissions?: true;
}
export declare const svgCapabilities: () => {
    schema: string;
    readOnly: boolean;
    renderers: ("class" | "data-type" | "er" | "graph" | "sequence" | "use-case")[];
    scopes: string[];
    limits: {
        nodes: number;
        edges: number;
        bytes: number;
    };
    maximumBytes: number;
    snapshots: {
        server: string[];
        browser: string[];
    };
    output: string;
};
export declare const svgExportFilename: (modelId: string, viewId: string, working?: boolean) => string;
/** Shared browser/server compiler: no reads, uploads, layout, source refresh or writes. */
export declare function compileSvgExport(snapshot: ModelSnapshot, profile: Profile, value: SvgExportRequest, context?: SvgExportContext): SvgExportResult;
