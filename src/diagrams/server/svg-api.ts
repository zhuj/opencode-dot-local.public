import type { IncomingMessage, ServerResponse } from "node:http";
import { DomainError } from "../contracts.js";
import { svgCapabilities } from "../export/svg.js";
import { exportModelSvg } from "../export/svg-service.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";

/** Read-only structured export behind the same host, origin and JSON guards as Mermaid. */
export async function svgApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  json: (response: ServerResponse, status: number, value: unknown) => void,
  readJson: (request: IncomingMessage) => Promise<unknown>,
): Promise<boolean> {
  if (url.pathname === "/api/export/svg/capabilities") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      throw new DomainError("METHOD_NOT_ALLOWED", "Use GET for SVG capabilities.", [], 405);
    }
    json(response, 200, svgCapabilities());
    return true;
  }
  const match = url.pathname.match(/^\/api\/models\/([^/]+)\/export\/svg$/);
  if (!match) return false;
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use POST with a read-only structured SVG export request.",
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
    json(response, 200, await exportModelSvg(service, modelId, input, { signal: abort.signal }));
  } finally {
    response.off("close", closed);
  }
  return true;
}
