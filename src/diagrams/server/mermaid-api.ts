import type { IncomingMessage, ServerResponse } from "node:http";
import { DomainError } from "../contracts.js";
import { exportModelMermaid, mermaidCapabilities } from "../export/service.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";

/** Read-only POST accepts a bounded structured scope/query; existing host request guards still apply. */
export async function mermaidApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  json: (response: ServerResponse, status: number, value: unknown) => void,
  readJson: (request: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (url.pathname === "/api/export/mermaid/capabilities") {
    if (request.method !== "GET")
      throw new DomainError("METHOD_NOT_ALLOWED", "Use GET for Mermaid capabilities.", [], 405);
    json(response, 200, mermaidCapabilities());
    return true;
  }
  const match = url.pathname.match(/^\/api\/models\/([^/]+)\/export\/mermaid$/);
  if (!match) return false;
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use POST with a read-only structured export request.",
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
  const input = await readJson(request),
    abort = new AbortController();
  const closed = () => {
    if (!response.writableEnded) abort.abort();
  };
  response.once("close", closed);
  try {
    json(
      response,
      200,
      await exportModelMermaid(service, modelId, input, { signal: abort.signal }),
    );
  } finally {
    response.off("close", closed);
  }
  return true;
}
