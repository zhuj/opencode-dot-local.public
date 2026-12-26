import { z } from "zod";
import { DomainError, type ModelSnapshot, type Profile } from "../contracts.js";
import { type GraphQueryRequest, graphQueryRequestSchema } from "../graph-query.js";
import type { ModelService } from "../service.js";
import { viewReferenceAddress } from "../view-references.js";
import { compileMermaidExport } from "./compiler.js";
import {
  type ExportSource,
  MERMAID_PROFILES,
  MERMAID_TARGETS,
  type MermaidExportRequest,
} from "./contracts.js";
import { exportLimits, mermaidExportRequestSchema } from "./request.js";
import { resolveExportScope } from "./scope.js";

const querySource = graphQueryRequestSchema
  .extend({ kind: z.literal("query"), viewId: z.string().max(512).optional() })
  .strict();
export const mermaidServiceRequestSchema = mermaidExportRequestSchema.extend({
  source: z.union([mermaidExportRequestSchema.shape.source, querySource]),
});
export type MermaidServiceRequest = Omit<MermaidExportRequest, "source"> & {
  source: ExportSource | (GraphQueryRequest & { kind: "query"; viewId?: string });
};
export const mermaidCapabilities = () => ({
  schema: "dot-local.mermaid-capabilities.v1",
  readOnly: true,
  targets: [...MERMAID_TARGETS],
  profiles: MERMAID_PROFILES,
  limits: exportLimits({ source: { kind: "model" } }),
  supportedScopes: [
    "model",
    "view",
    "visible-view",
    "selection",
    "object",
    "relationship",
    "query",
    "query-result",
    "native-family",
    "estimation",
    "planning",
  ],
  verification: {
    server: "structural-only; browser DOM required for pinned Mermaid parser/render",
    browser: "mermaid@12.4.1 strict isolated preview",
  },
});

/** Host resolution only. All syntax/identity logic lives in the same pure compiler used by the client. */
export async function exportModelMermaid(
  service: Pick<ModelService, "getModel" | "getModelProfile" | "queryModel">,
  modelId: string,
  value: unknown,
  options: { signal?: AbortSignal } = {},
) {
  const input = mermaidServiceRequestSchema.parse(value);
  if (input.snapshot === "working")
    throw new DomainError(
      "MERMAID_WORKING_CLIENT_ONLY",
      "Working snapshots are exported in the client with explicit sync state. The server reads confirmed source snapshots.",
      [],
      400,
    );
  let snapshot: ModelSnapshot, request: MermaidExportRequest;
  if (input.source.kind === "query") {
    const { kind: _kind, viewId, ...query } = input.source;
    const result = await service.queryModel(modelId, query, viewId, options);
    snapshot = await service.getModel(modelId);
    if (snapshot.checksum !== result.checksum || snapshot.document.revision !== result.revision)
      throw new DomainError(
        "CONFLICT",
        "Sources changed after query evaluation. Run the export again against one observation.",
        [],
        409,
      );
    request = {
      ...input,
      source: {
        kind: "query-result",
        nodeIds: result.selection?.nodeIds ?? [],
        edgeIds: result.selection?.edgeIds ?? [],
        ...(result.values ? { values: result.values } : {}),
        query: query.expression,
        parameters: query.parameters,
        complete: true,
        observationChecksum: result.checksum,
      },
    };
  } else {
    snapshot = await service.getModel(modelId);
    request = { ...input, source: input.source };
  }
  options.signal?.throwIfAborted();
  const profile = service.getModelProfile(snapshot.document);
  const referencedModels = new Map<string, { snapshot: ModelSnapshot; profile: Profile }>();
  const limits = exportLimits(request),
    visited = new Set<string>();
  const collect = async (
    current: ModelSnapshot,
    currentProfile: Profile,
    source: ExportSource,
    depth: number,
  ) => {
    if (depth >= limits.referenceDepth || referencedModels.size >= limits.diagrams) return;
    const scoped = resolveExportScope(current, currentProfile, { ...request, source });
    if (scoped.blocked) return;
    for (const node of scoped.graph.nodes) {
      const entity = node.source;
      if (
        !entity ||
        currentProfile.nodeTypes.find((type) => type.id === entity.type)?.special !== "view"
      )
        continue;
      const address = viewReferenceAddress(entity, current.document.id),
        key = address && `${address.modelId}/${address.viewId}`;
      if (!address || !key || visited.has(key) || referencedModels.size >= limits.diagrams)
        continue;
      visited.add(key);
      options.signal?.throwIfAborted();
      try {
        const cached =
          address.modelId === modelId
            ? { snapshot, profile }
            : referencedModels.get(address.modelId);
        const target = cached?.snapshot ?? (await service.getModel(address.modelId));
        const targetProfile = cached?.profile ?? service.getModelProfile(target.document);
        if (address.modelId !== modelId)
          referencedModels.set(address.modelId, { snapshot: target, profile: targetProfile });
        if (request.references === "document-sections")
          await collect(target, targetProfile, { kind: "view", viewId: address.viewId }, depth + 1);
      } catch (error) {
        if (error instanceof DomainError && (error.status === 404 || error.status === 403))
          continue;
        throw error;
      }
    }
  };
  if (request.references && request.references !== "cards")
    await collect(snapshot, profile, request.source, 0);
  return compileMermaidExport(snapshot, profile, request, { referencedModels });
}
