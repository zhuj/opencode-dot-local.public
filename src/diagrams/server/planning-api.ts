import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { serializePlanningExport } from "../../subsystems/progress/planning/export.ts";
import {
  buildPlanningExport,
  buildPlanningModel,
  planningKind,
} from "../../subsystems/progress/planning/model.ts";
import { DomainError } from "../contracts.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";

const scopeSchema = z.object({ scopeId: identifierSchema.optional() }).strict();
const exportSchema = scopeSchema.extend({ format: z.enum(["json", "yaml"]).default("json") });

export async function planningApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  json: (response: ServerResponse, status: number, value: unknown) => void,
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/models\/([^/]+)\/planning(?:\/(export))?$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "GET") {
    response.setHeader("Allow", "GET");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use GET to read or export a planning diagram.",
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
  for (const key of url.searchParams.keys())
    if (url.searchParams.getAll(key).length > 1)
      throw new DomainError("INVALID_INPUT", "Query parameters must occur only once.", [], 400);
  const query = Object.fromEntries(url.searchParams),
    exportOptions = match[2] ? exportSchema.parse(query) : undefined;
  const options = exportOptions ?? scopeSchema.parse(query),
    snapshot = await service.getModel(modelId),
    profile = service.getModelProfile(snapshot.document);
  if (
    options.scopeId &&
    planningKind(snapshot.document.entities[options.scopeId], profile) !== "scope"
  )
    throw new DomainError(
      "PLANNING_SCOPE_NOT_FOUND",
      "The requested planning scope does not exist.",
      [],
      404,
    );
  if (!match[2]) {
    json(response, 200, {
      modelId,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      planning: buildPlanningModel(snapshot.document, profile, options),
    });
    return true;
  }
  const format = exportOptions?.format ?? "json";
  const content = serializePlanningExport(buildPlanningExport(snapshot, profile, options), format);
  response.writeHead(200, {
    "Content-Type":
      format === "yaml" ? "application/yaml; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="${modelId}${options.scopeId ? `-${options.scopeId}` : ""}-planning.${format}"`,
    "Cache-Control": "no-store",
    "X-Planning-Revision": String(snapshot.document.revision),
    "X-Planning-Checksum": snapshot.checksum,
  });
  response.end(content);
  return true;
}
