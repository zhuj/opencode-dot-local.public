import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { DomainError } from "../contracts.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";
import type { ViewReconciliationRequest } from "../view-evolution/contracts.js";
import {
  createViewReconciliationRequestSchema,
  viewReconciliationApplySchema,
} from "../view-evolution/schemas.js";
import { viewSourcesSchema } from "../view-filters.js";

const previewRequest = createViewReconciliationRequestSchema(viewSourcesSchema);
const receiptId = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => !/[\u0000-\u001f\u007f]/u.test(value));
const revertRequest = z.object({ receiptId, requestId: receiptId }).strict();

export async function viewEvolutionApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
): Promise<boolean> {
  const match = url.pathname.match(
    /^\/api\/models\/([^/]+)\/view-updates(?:\/(preview|apply|history|revert))?$/,
  );
  if (!match) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(match[1]);
  } catch {
    throw new DomainError("INVALID_ID", "The model ID is not valid URL encoding.", [], 400);
  }
  const modelId = identifierSchema.parse(decoded);
  const action = match[2];
  if (!action && request.method === "GET") {
    const viewIds = url.searchParams.getAll("viewId").map((value) => identifierSchema.parse(value));
    if (viewIds.length > 64)
      throw new DomainError("INVALID_INPUT", "Check at most 64 views in one request.", [], 400);
    json(
      response,
      200,
      await service.viewEvolutionStatus(modelId, viewIds.length ? viewIds : undefined),
    );
  } else if (action === "preview" && request.method === "POST") {
    const input = previewRequest.parse(await readJson(request)) as ViewReconciliationRequest;
    const abort = new AbortController();
    const closed = () => {
      if (!response.writableEnded) abort.abort();
    };
    response.once("close", closed);
    if (request.aborted || response.destroyed) abort.abort();
    try {
      json(
        response,
        200,
        await service.planViewReconciliation(modelId, input, { signal: abort.signal }),
      );
    } finally {
      response.off("close", closed);
    }
  } else if (action === "apply" && request.method === "POST") {
    const input = viewReconciliationApplySchema.parse(await readJson(request));
    json(response, 200, await service.applyViewReconciliation(modelId, input));
  } else if (action === "history" && request.method === "GET") {
    const id = url.searchParams.get("receiptId");
    if (id) json(response, 200, await service.getViewUpdateReceipt(modelId, receiptId.parse(id)));
    else
      json(
        response,
        200,
        await service.listViewUpdateReceipts(
          modelId,
          z.coerce
            .number()
            .int()
            .min(1)
            .max(100)
            .parse(url.searchParams.get("limit") ?? 20),
        ),
      );
  } else if (action === "revert" && request.method === "POST") {
    json(
      response,
      200,
      await service.revertViewReconciliation(modelId, revertRequest.parse(await readJson(request))),
    );
  } else
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Read view update status with GET; preview and apply updates with POST.",
      [],
      405,
    );
  return true;
}
