import type { IncomingMessage, ServerResponse } from "node:http";
import { DomainError } from "../contracts.js";
import {
  evolutionApplyRequestSchema,
  evolutionArtifactIdSchema,
  evolutionCaptureRequestSchema,
  evolutionChangeRequestSchema,
  evolutionCompareRequestSchema,
  evolutionMergeApplySchema,
  evolutionMergeRequestSchema,
  evolutionOperationRequestSchema,
  evolutionScenarioCreateSchema,
} from "../evolution-requests.js";
import { modelEvolutionService } from "../evolution-runtime.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";

export async function modelEvolutionApi(
  models: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
): Promise<boolean> {
  const modelMatch = url.pathname.match(
    /^\/api\/models\/([^/]+)\/evolution\/(catalog|preview|operations\/preview|apply|snapshots|scenarios)$/,
  );
  const artifactMatch = url.pathname.match(
    /^\/api\/evolution\/(snapshots|scenarios)\/([^/]+)(?:\/(catalog|scenarios|preview|operations\/preview|apply|merge\/preview|merge\/apply))?$/,
  );
  const comparing = url.pathname === "/api/evolution/compare";
  if (!modelMatch && !artifactMatch && !comparing) return false;
  const evolution = await modelEvolutionService(models);
  const method = request.method ?? "GET";
  const decode = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      throw new DomainError("INVALID_ID", "The evolution ID is not valid URL encoding.", [], 400);
    }
  };
  const unsupported = () =>
    new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use the documented model evolution action and request method.",
      [],
      405,
    );
  let result: unknown;
  let status = 200;
  if (modelMatch) {
    const id = identifierSchema.parse(decode(modelMatch[1]));
    const action = modelMatch[2];
    if (action === "catalog" && method === "GET") result = await evolution.catalog(id);
    else if (action === "preview" && method === "POST")
      result = await evolution.previewChange(
        id,
        evolutionChangeRequestSchema.parse(await readJson(request)),
      );
    else if (action === "operations/preview" && method === "POST")
      result = await evolution.previewOperations(
        id,
        evolutionOperationRequestSchema.parse(await readJson(request)),
      );
    else if (action === "apply" && method === "POST")
      result = await evolution.applyChange(
        id,
        evolutionApplyRequestSchema.parse(await readJson(request)),
      );
    else if (action === "snapshots" && method === "GET") result = await evolution.listSnapshots(id);
    else if (action === "snapshots" && method === "POST") {
      result = await evolution.captureSnapshot(
        id,
        evolutionCaptureRequestSchema.parse(await readJson(request)),
      );
      status = 201;
    } else if (action === "scenarios" && method === "GET")
      result = await evolution.listScenarios(id);
    else throw unsupported();
  } else if (artifactMatch) {
    const kind = artifactMatch[1],
      id = evolutionArtifactIdSchema.parse(decode(artifactMatch[2])),
      action = artifactMatch[3];
    if (kind === "snapshots" && !action && method === "GET")
      result = await evolution.getSnapshot(id);
    else if (kind === "snapshots" && action === "scenarios" && method === "POST") {
      result = await evolution.createScenario(
        id,
        evolutionScenarioCreateSchema.parse(await readJson(request)),
      );
      status = 201;
    } else if (kind === "scenarios" && !action && method === "GET")
      result = await evolution.getScenario(id);
    else if (kind === "scenarios" && action === "catalog" && method === "GET")
      result = await evolution.catalogForScenario(id);
    else if (kind === "scenarios" && action === "preview" && method === "POST")
      result = await evolution.previewScenarioChange(
        id,
        evolutionChangeRequestSchema.parse(await readJson(request)),
      );
    else if (kind === "scenarios" && action === "operations/preview" && method === "POST")
      result = await evolution.previewScenarioOperations(
        id,
        evolutionOperationRequestSchema.parse(await readJson(request)),
      );
    else if (kind === "scenarios" && action === "apply" && method === "POST")
      result = await evolution.applyScenarioChange(
        id,
        evolutionApplyRequestSchema.parse(await readJson(request)),
      );
    else if (kind === "scenarios" && action === "merge/preview" && method === "POST")
      result = await evolution.previewScenarioMerge(
        id,
        evolutionMergeRequestSchema.parse(await readJson(request)),
      );
    else if (kind === "scenarios" && action === "merge/apply" && method === "POST")
      result = await evolution.applyScenarioMerge(
        id,
        evolutionMergeApplySchema.parse(await readJson(request)),
      );
    else throw unsupported();
  } else {
    if (method !== "POST") throw unsupported();
    const input = evolutionCompareRequestSchema.parse(await readJson(request));
    result = await evolution.compareStates(input.before, input.after);
  }
  json(response, status, result);
  return true;
}
