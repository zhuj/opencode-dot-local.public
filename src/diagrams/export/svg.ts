import { z } from "zod";
import type {
  DiagramDisplayOptions,
  ModelSnapshot,
  Profile,
  ViewProjection,
} from "../contracts.js";
import { DomainError } from "../contracts.js";
import { diagramDisplayOptionsSchema } from "../display-options.js";
import { edgeLabelBindings } from "../edge-label-geometry.js";
import {
  embeddedContentDescriptor,
  isStructreeMarkdownSource,
  structreeMarkdownOverride,
} from "../embedded-content/catalog.js";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "../model-limits.js";
import {
  buildModelingScene,
  type ModelingSceneOptions,
  modelingSceneSvg,
} from "../modeling-scene.js";
import { identifierSchema } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

export const SVG_EXPORT_RENDERERS = [
  "graph",
  "use-case",
  "data-type",
  "class",
  "sequence",
  "er",
] as const;
export const SVG_EXPORT_LIMITS = {
  nodes: MAX_MODEL_ENTITIES,
  edges: MAX_MODEL_RELATIONSHIPS,
  bytes: 1_048_576,
};
export const SVG_EXPORT_MAX_BYTES = 16_777_216;
export const svgExportRequestSchema = z
  .object({
    viewId: z.union([identifierSchema, z.literal(ALL_VIEW_ID)]),
    snapshot: z.enum(["confirmed", "working"]).optional(),
    display: diagramDisplayOptionsSchema.optional(),
    /** IDs select logical occurrences, not canonical entities or viewport DOM rows. */
    nodeIds: z.array(identifierSchema).max(MAX_MODEL_ENTITIES).optional(),
    edgeIds: z.array(identifierSchema).max(MAX_MODEL_RELATIONSHIPS).optional(),
    limits: z
      .object({
        nodes: z.number().int().min(1).max(MAX_MODEL_ENTITIES).optional(),
        edges: z.number().int().min(0).max(MAX_MODEL_RELATIONSHIPS).optional(),
        bytes: z.number().int().min(4_096).max(SVG_EXPORT_MAX_BYTES).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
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
  counts: { nodes: number; edges: number };
  limits: { nodes: number; edges: number; bytes: number };
  geometry: "saved-view" | "derived-scene";
  completeness: "complete" | "blocked";
  files: { filename: string; mediaType: "image/svg+xml"; bytes: number }[];
  sync?: unknown;
}
export interface SvgExportResult {
  artifacts: { filename: string; mediaType: "image/svg+xml"; content: string }[];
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

export const svgCapabilities = () => ({
  schema: "dot-local.svg-capabilities.v1",
  readOnly: true,
  renderers: [...SVG_EXPORT_RENDERERS],
  scopes: ["saved-view", "visible-view"],
  limits: { ...SVG_EXPORT_LIMITS },
  maximumBytes: SVG_EXPORT_MAX_BYTES,
  snapshots: { server: ["confirmed"], browser: ["confirmed", "working"] },
  output: "Complete SVG file and manifest; blocked requests return no truncated artifact.",
});

const byteLength = (value: string) => new TextEncoder().encode(value).byteLength;
const escapeXml = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const filenamePart = (value: string) =>
  value
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 80) || "view";
export const svgExportFilename = (modelId: string, viewId: string, working = false) =>
  `${filenamePart(modelId)}-${filenamePart(viewId)}${working ? "-working" : ""}.svg`;

const MARKDOWN_COVERAGE_ID_LIMIT = 32;

function structreeMarkdownOmission(
  document: ModelSnapshot["document"],
  profile: Profile,
  view: ViewProjection,
): SvgExportDiagnostic | undefined {
  const setting = view.layout?.structreeMarkdown;
  if (setting === "hide") return;

  const sourceTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const bindings = edgeLabelBindings(document, view);
  const requested: string[] = [];
  for (const occurrence of Object.values(view.nodes)) {
    if (bindings.has(occurrence.id)) continue;
    const hint = view.nodeHints?.[occurrence.id]?.viewReferenceDisplay;
    if (setting !== "show" && hint !== "embed") continue;
    const entity = document.entities[occurrence.entityId];
    const content = embeddedContentDescriptor(entity, sourceTypes.get(entity?.type), profile.id);
    if (
      isStructreeMarkdownSource(content) &&
      (structreeMarkdownOverride(content, setting) ?? hint) === "embed"
    )
      requested.push(occurrence.id);
  }
  if (!requested.length) return;

  const occurrenceIds = requested.sort().slice(0, MARKDOWN_COVERAGE_ID_LIMIT);
  return {
    code: "SVG_STRUCTREE_MARKDOWN_UNSUPPORTED",
    severity: "warning",
    message: `The server graph SVG renderer does not support requested Structree Markdown for ${requested.length} node occurrence(s). Source bodies were not checked.`,
    coverage: {
      requestedOccurrences: requested.length,
      unsupportedOccurrences: requested.length,
      occurrenceIds,
      omittedOccurrenceIds: requested.length - occurrenceIds.length,
    },
  };
}

/** Shared browser/server compiler: no reads, uploads, layout, source refresh or writes. */
export function compileSvgExport(
  snapshot: ModelSnapshot,
  profile: Profile,
  value: SvgExportRequest,
  context: SvgExportContext = {},
): SvgExportResult {
  const request = svgExportRequestSchema.parse(value);
  const base = context.projection ?? projectView(snapshot.document, profile, request.viewId);
  if (base.id !== request.viewId)
    throw new DomainError(
      "SVG_VIEW_MISMATCH",
      "The export projection belongs to a different view.",
      [],
      400,
    );
  const renderer =
    request.display?.mode && request.display.mode !== "subsystem"
      ? "graph"
      : (profile.viewTypes?.find((type) => type.id === base.viewTypeId)?.renderer ?? "graph");
  const limits = { ...SVG_EXPORT_LIMITS, ...request.limits };
  const working = request.snapshot === "working";
  const manifest: SvgExportManifest = {
    schema: "dot-local.svg-export.v1",
    snapshot: working ? "working" : "confirmed",
    model: {
      id: snapshot.document.id,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      checksumScope: working ? "last-confirmed-model" : "confirmed-model",
    },
    view: {
      id: base.id,
      name: base.name,
      renderer,
      all: base.all,
      scope:
        context.projection || request.nodeIds || request.edgeIds ? "visible-view" : "saved-view",
    },
    display: request.display ?? {},
    counts: { nodes: 0, edges: 0 },
    limits,
    geometry: renderer === "graph" ? "saved-view" : "derived-scene",
    completeness: "complete",
    files: [],
    ...(working && context.sync !== undefined ? { sync: context.sync } : {}),
  };
  const diagnostics: SvgExportDiagnostic[] = [];
  const blocked = (code: string, message: string): SvgExportResult => ({
    artifacts: [],
    manifest: { ...manifest, completeness: "blocked", files: [] },
    completeness: "blocked",
    diagnostics: [...diagnostics, { code, severity: "error", message }],
  });
  const missingNodes = request.nodeIds?.filter((id) => !Object.hasOwn(base.nodes, id)) ?? [];
  const missingEdges = request.edgeIds?.filter((id) => !Object.hasOwn(base.edges, id)) ?? [];
  if (missingNodes.length || missingEdges.length)
    return blocked(
      "SVG_SCOPE_NOT_FOUND",
      "Some requested occurrences are not in this view. Refresh the view or select existing occurrence IDs; no incomplete file was returned.",
    );
  const nodeIds = request.nodeIds && new Set(request.nodeIds),
    edgeIds = request.edgeIds && new Set(request.edgeIds);
  const nodes = Object.fromEntries(
    Object.entries(base.nodes).filter(([id]) => !nodeIds || nodeIds.has(id)),
  );
  if (
    edgeIds &&
    [...edgeIds].some(
      (id) =>
        !nodes[base.edges[id].sourceOccurrenceId] || !nodes[base.edges[id].targetOccurrenceId],
    )
  )
    return blocked(
      "SVG_SCOPE_ENDPOINT_MISSING",
      "An explicitly selected connection has an endpoint outside the selected nodes. Include both endpoint occurrences.",
    );
  const edges = Object.fromEntries(
    Object.entries(base.edges).filter(
      ([id, edge]) =>
        (!edgeIds || edgeIds.has(id)) &&
        nodes[edge.sourceOccurrenceId] &&
        nodes[edge.targetOccurrenceId],
    ),
  );
  const view: ViewProjection = { ...base, nodes, edges };
  manifest.counts = { nodes: Object.keys(nodes).length, edges: Object.keys(edges).length };
  if (
    manifest.counts.nodes > limits.nodes ||
    (renderer !== "graph" && manifest.counts.edges > limits.edges)
  )
    return blocked(
      "SVG_SCOPE_LIMIT",
      "The complete view exceeds the SVG node or edge limit. Export a smaller logical scope or increase limits; no partial file was returned.",
    );
  if (!(SVG_EXPORT_RENDERERS as readonly string[]).includes(renderer))
    return blocked(
      "SVG_RENDERER_UNSUPPORTED",
      `SVG export is not available for the ${renderer} renderer. Open a graph view or use Export Mermaid; no graph substitute was downloaded.`,
    );

  let svg: string;
  if (renderer === "graph") {
    const rendered = renderViewSvg(snapshot, profile, view, limits.bytes, request.display, {
      maxNodes: limits.nodes,
      maxEdges: limits.edges,
      fullCaptions: true,
    });
    if (rendered.edges + rendered.omittedEdges > limits.edges)
      return blocked(
        "SVG_SCOPE_LIMIT",
        "The complete view exceeds the SVG node or edge limit. Export a smaller logical scope or increase limits; no partial file was returned.",
      );
    if (rendered.omittedNodes || rendered.omittedEdges)
      return blocked(
        "SVG_OUTPUT_LIMIT",
        "The complete SVG exceeds the output budget. Narrow the scope or increase the byte limit; no truncated file was returned.",
      );
    manifest.counts.edges = rendered.edges;
    svg = rendered.svg;
  } else {
    const scene = buildModelingScene(snapshot.document, profile, {
      renderer: renderer as ModelingSceneOptions["renderer"],
      entityIds: new Set(Object.values(nodes).map((node) => node.entityId)),
      relationshipIds: new Set(Object.values(edges).map((edge) => edge.relationshipId)),
    });
    svg = modelingSceneSvg(scene);
    diagnostics.push({
      code: "SVG_DERIVED_SCENE",
      severity: "info",
      message:
        "This export uses the same derived modeling scene as the canvas; stored graph positions and bends do not control this renderer.",
    });
  }
  // SVG metadata travels with the downloaded file, including the distinction
  // between a confirmed observation and local working geometry.
  const metadata = {
    schema: manifest.schema,
    snapshot: manifest.snapshot,
    model: manifest.model,
    view: manifest.view,
    display: manifest.display,
    counts: manifest.counts,
    geometry: manifest.geometry,
    ...(manifest.sync === undefined ? {} : { sync: manifest.sync }),
  };
  svg = svg
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(
      /<svg\b[^>]*>/,
      (opening) =>
        `${opening}<metadata id="dot-local-export-metadata">${escapeXml(JSON.stringify(metadata))}</metadata>`,
    );
  const filename = svgExportFilename(snapshot.document.id, request.viewId, working),
    bytes = byteLength(svg);
  manifest.files = [{ filename, mediaType: "image/svg+xml", bytes }];
  // Derived scenes use semantic objects, not graph card occurrences or their embed hints.
  const coverage =
    context.reportStructreeMarkdownOmissions && !working && renderer === "graph"
      ? structreeMarkdownOmission(snapshot.document, profile, view)
      : undefined;
  const result: SvgExportResult = {
    artifacts: [{ filename, mediaType: "image/svg+xml", content: svg }],
    manifest,
    diagnostics: coverage ? [...diagnostics, coverage] : diagnostics,
    completeness: "complete",
  };
  if (byteLength(JSON.stringify(result)) > limits.bytes)
    return blocked(
      "SVG_OUTPUT_LIMIT",
      "The complete SVG and export metadata exceed the output budget. Narrow the scope or increase the byte limit; no truncated file was returned.",
    );
  return result;
}
