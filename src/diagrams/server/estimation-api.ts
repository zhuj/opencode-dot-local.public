import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { serializeEstimationExport } from "../../subsystems/estimation/export.js";
import {
  buildEstimationExport,
  buildEstimationTree,
  calculateEstimation,
} from "../../subsystems/estimation/model.js";
import { estimationKind } from "../../subsystems/estimation/vocabulary.js";
import { DomainError } from "../contracts.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";

const scopeSchema = z.object({ rootId: identifierSchema.optional() }).strict();
const exportSchema = scopeSchema.extend({ format: z.enum(["json", "yaml"]).default("json") });

/** Read one guarded source observation; exporting never changes graph data or geometry. */
export async function estimationApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  json: (response: ServerResponse, status: number, value: unknown) => void,
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/models\/([^/]+)\/estimation(?:\/(export))?$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "GET") {
    response.setHeader("Allow", "GET");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use GET to read or export an estimation diagram.",
      [],
      405,
    );
  }
  let modelId: string;
  try {
    modelId = decodeURIComponent(match[1]);
  } catch {
    throw new DomainError("INVALID_ID", "Model id is not valid URL encoding.", [], 400);
  }
  identifierSchema.parse(modelId);
  const query = Object.fromEntries(url.searchParams);
  for (const key of url.searchParams.keys()) {
    if (url.searchParams.getAll(key).length > 1)
      throw new DomainError("INVALID_INPUT", "Query parameters must occur only once.", [], 400);
  }
  const exportOptions = match[2] ? exportSchema.parse(query) : undefined;
  const options = exportOptions ?? scopeSchema.parse(query);
  const snapshot = await service.getModel(modelId);
  const profile = service.getModelProfile(snapshot.document);
  if (options.rootId) {
    const entity = snapshot.document.entities[options.rootId];
    const type = entity && profile.nodeTypes.find((candidate) => candidate.id === entity.type);
    if (!type || !estimationKind(type, profile.id))
      throw new DomainError(
        "ESTIMATION_NODE_NOT_FOUND",
        "The requested estimation root or subtree was not found.",
        [],
        404,
      );
  }
  const scope = options.rootId ? { rootId: options.rootId } : {};
  if (!match[2]) {
    json(response, 200, {
      modelId,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      tree: buildEstimationTree(snapshot.document, profile, scope),
      calculation: calculateEstimation(snapshot.document, profile, scope),
    });
    return true;
  }
  const format = exportOptions?.format ?? "json";
  const exported = buildEstimationExport(snapshot, profile, scope);
  const content = serializeEstimationExport(exported, format);
  const filename = `${modelId}${options.rootId ? `-${options.rootId}` : ""}-estimation.${format}`;
  response.writeHead(200, {
    "Content-Type":
      format === "yaml" ? "application/yaml; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Estimation-Revision": String(snapshot.document.revision),
    "X-Estimation-Checksum": snapshot.checksum,
  });
  response.end(content);
  return true;
}
