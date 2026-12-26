import type { IncomingMessage, ServerResponse } from "node:http";
import { DomainError } from "../contracts.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { embeddedContentRevision, embeddedContext } from "../embedded-content/catalog.js";
import { boundEmbeddedContent, buildEmbeddedContent } from "../embedded-content/index.js";
import { identifierSchema } from "../profiles.js";
import type { ModelService } from "../service.js";

/** Native bodies and canonical joins are read together. Nothing is materialized into the view. */
export async function embeddedContentApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/models\/([^/]+)\/embedded-content$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "GET") {
    response.setHeader("Allow", "GET");
    throw new DomainError("METHOD_NOT_ALLOWED", "Embedded content uses GET.", [], 405);
  }
  let modelId: string;
  try {
    modelId = decodeURIComponent(match[1]!);
  } catch {
    throw new DomainError("INVALID_ID", "Invalid model ID.", [], 400);
  }
  identifierSchema.parse(modelId);
  const entityId = identifierSchema.parse(url.searchParams.get("entityId"));
  const version = url.searchParams.get("version");
  if (
    !version ||
    version.length > 128 ||
    [...url.searchParams.keys()].some(
      (key) => !["entityId", "version"].includes(key) || url.searchParams.getAll(key).length !== 1,
    )
  )
    throw new DomainError("INVALID_INPUT", "Supply an entity and one content version.", [], 400);
  const snapshot = await service.getModel(modelId),
    profile = service.getModelProfile(snapshot.document);
  if (embeddedContentRevision(snapshot.document) !== version)
    throw new DomainError(
      "PREVIEW_CHANGED",
      "The source model changed. Refresh the preview.",
      [],
      409,
    );
  const target = embeddedContext(snapshot.document, profile, entityId);
  if (!target)
    throw new DomainError(
      "PREVIEW_UNAVAILABLE",
      "This object has no embedded content template.",
      [],
      404,
    );
  const { entity, type, descriptor } = target;
  let source: Awaited<ReturnType<DotLocalRepository["getSource"]>> | undefined;
  if (descriptor.source) {
    if (!(service.repository instanceof DotLocalRepository))
      throw new DomainError("SOURCE_UNAVAILABLE", "The source reader is unavailable.", [], 404);
    source = await service.repository.getSource(
      modelId,
      descriptor.source.type,
      descriptor.source.id,
    );
    if (source.checksum !== descriptor.source.checksum || source.entityId !== entityId)
      throw new DomainError("PREVIEW_CHANGED", "The source changed. Refresh the preview.", [], 409);
  }
  const content = buildEmbeddedContent({
    document: snapshot.document,
    profile,
    entity,
    type,
    system: descriptor.system,
    kind: descriptor.kind,
    source,
    now: new Date().toISOString(),
  });
  if (!content)
    throw new DomainError(
      "PREVIEW_UNAVAILABLE",
      "This object has no embedded content template.",
      [],
      404,
    );
  if (source?.partial)
    content.sections.unshift({
      kind: "notice",
      text: "This source is partial. Open its source to inspect unresolved fields.",
    });
  const body = JSON.stringify(source?.partial ? boundEmbeddedContent(content) : content);
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
  return true;
}
