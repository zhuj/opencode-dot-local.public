import { z } from "zod";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "../model-limits.js";
import { MERMAID_TARGETS, type MermaidExportRequest } from "./contracts.js";

const id = z.string().min(1).max(512);
const ids = z.array(id).max(MAX_MODEL_RELATIONSHIPS);
const source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("model") }).strict(),
  z.object({ kind: z.literal("view"), viewId: id }).strict(),
  z
    .object({
      kind: z.literal("visible-view"),
      viewId: id,
      nodeIds: ids,
      edgeIds: ids,
      filter: z.unknown().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("selection"),
      nodeIds: ids.optional(),
      edgeIds: ids.optional(),
      viewId: id.optional(),
      occurrenceIds: ids.optional(),
    })
    .strict(),
  z.object({ kind: z.literal("object"), objectId: id }).strict(),
  z.object({ kind: z.literal("relationship"), relationshipId: id }).strict(),
  z
    .object({
      kind: z.literal("query-result"),
      nodeIds: ids.optional(),
      edgeIds: ids.optional(),
      values: z.array(z.unknown()).max(MAX_MODEL_ENTITIES).optional(),
      query: z.string().max(64_000).optional(),
      parameters: z.record(z.string(), z.unknown()).optional(),
      complete: z.boolean().optional(),
      observationChecksum: z.string().max(128).optional(),
    })
    .strict(),
  z.object({ kind: z.literal("native-family"), systemId: id }).strict(),
  z.object({ kind: z.literal("estimation"), rootId: id.optional() }).strict(),
  z.object({ kind: z.literal("planning"), scopeId: id.optional() }).strict(),
]);
export const mermaidExportRequestSchema = z
  .object({
    source,
    representation: z.enum(["auto", ...MERMAID_TARGETS]).optional(),
    targetProfileId: z.enum(["local-12.4.1", "portable"]).optional(),
    snapshot: z.enum(["confirmed", "working"]).optional(),
    references: z.enum(["cards", "graph-preview-once", "document-sections"]).optional(),
    fidelity: z.enum(["annotated-projection", "require-supported-semantics"]).optional(),
    package: z.enum(["mmd", "markdown", "bundle"]).optional(),
    direction: z.enum(["TB", "LR", "BT", "RL"]).optional(),
    occurrences: z.enum(["canonical", "preserve"]).optional(),
    laneBy: z.enum(["pool", "lane", "status", "team"]).optional(),
    lanes: z
      .array(z.object({ id, label: z.string().max(4_096), nodeIds: ids }).strict())
      .max(256)
      .optional(),
    includeProperties: z.boolean().optional(),
    includeEvidence: z.boolean().optional(),
    includeSourceData: z.boolean().optional(),
    includeOwnedMembers: z.boolean().optional(),
    limits: z
      .object({
        nodes: z.number().int().min(1).max(MAX_MODEL_ENTITIES).optional(),
        edges: z.number().int().min(0).max(MAX_MODEL_RELATIONSHIPS).optional(),
        bytes: z.number().int().min(1_024).max(4_194_304).optional(),
        diagrams: z.number().int().min(1).max(32).optional(),
        referenceDepth: z.number().int().min(0).max(3).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export function parseMermaidRequest(value: unknown): MermaidExportRequest {
  return mermaidExportRequestSchema.parse(value);
}

export const exportLimits = (request: MermaidExportRequest) => ({
  nodes: 500,
  edges: 1_000,
  bytes: 1_048_576,
  diagrams: 8,
  referenceDepth: 1,
  ...request.limits,
});
