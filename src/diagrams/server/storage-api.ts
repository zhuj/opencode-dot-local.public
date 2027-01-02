import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { DomainError } from "../contracts.js";
import { sourceTypePattern } from "../dot-local/domain-sources.js";
import type { StorageBackend } from "../dot-local/storage-contracts.js";

const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const sourceType = z.string().regex(sourceTypePattern);
const object = z.record(z.string(), z.unknown());
const body = z.string().max(800_000);
const create = z.object({ type: sourceType, object, body: body.optional() }).strict();
const update = z.object({ object, body, expectedChecksum: checksum }).strict();
const patch = z
  .object({ patch: object, body: body.optional(), expectedChecksum: checksum })
  .strict();
const deletion = z.object({ expectedChecksum: checksum }).strict();
const preview = z
  .object({ type: sourceType, input: z.unknown(), repair: z.boolean().optional() })
  .strict();
const search = z
  .object({
    query: z.string().trim().min(1).max(4000),
    mode: z.enum(["fulltext", "hybrid", "semantic"]).optional(),
    types: z.array(sourceType).max(64).optional(),
    topN: z.number().int().min(1).max(100).optional(),
    rerank: z.boolean().optional(),
  })
  .strict();
const query = z
  .object({
    table: z.string().max(96),
    columns: z.array(z.string().max(96)).min(1).max(256).optional(),
    where: z
      .array(
        z
          .object({
            field: z.string().max(96),
            op: z.string().max(24),
            value: z.unknown().optional(),
            path: z
              .array(z.union([z.string().max(96), z.number().int().nonnegative()]))
              .max(12)
              .optional(),
          })
          .strict(),
      )
      .max(16)
      .optional(),
    limit: z.number().int().min(1).max(500).optional(),
    offset: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();

export async function storageApi(
  backend: StorageBackend,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
  write: <T>(id: string, work: () => Promise<T>) => Promise<T> = (_id, work) => work(),
): Promise<boolean> {
  const method = request.method ?? "GET";
  const path = url.pathname;
  if (path === "/api/storages" && method === "GET") {
    json(response, 200, await backend.listStorages());
    return true;
  }
  if (!path.startsWith("/api/storages/")) return false;
  let parts: string[];
  try {
    parts = path.slice("/api/storages/".length).split("/").map(decodeURIComponent);
  } catch {
    throw new DomainError("INVALID_STORAGE_REQUEST", "Invalid URL encoding.", [], 400);
  }
  const [id, action, type, objectId] = parts;
  if (!id || parts.length > 4)
    throw new DomainError("INVALID_STORAGE_REQUEST", "Invalid storage operation path.", [], 400);
  let result: unknown;
  let status = 200;
  if (action === "status" && parts.length === 2 && method === "GET")
    result = await backend.storageStatus(id);
  else if (action === "source-types" && parts.length === 2 && method === "GET")
    result = await backend.sourceTypes(id);
  else if (action === "source-schema" && parts.length === 3 && method === "GET")
    result = await backend.sourceSchema(id, sourceType.parse(type));
  else if (action === "sources" && parts.length === 2 && method === "GET") {
    result = await backend.listSources(id, {
      type: url.searchParams.get("type") || undefined,
      text: url.searchParams.get("text") || undefined,
      limit: url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : undefined,
      offset: url.searchParams.has("offset") ? Number(url.searchParams.get("offset")) : undefined,
    });
  } else if (action === "sources" && parts.length === 2 && method === "POST") {
    const input = create.parse(await readJson(request));
    result = await write(id, () => backend.createSource(id, input));
    status = 201;
  } else if (action === "sources" && parts.length === 4 && method === "GET")
    result = await backend.getSource(id, sourceType.parse(type), objectId);
  else if (action === "sources" && parts.length === 4 && method === "PUT") {
    const parsedType = sourceType.parse(type);
    const input = update.parse(await readJson(request));
    result = await write(id, () => backend.updateSource(id, parsedType, objectId, input));
  } else if (action === "sources" && parts.length === 4 && method === "PATCH") {
    const parsedType = sourceType.parse(type);
    const input = patch.parse(await readJson(request));
    result = await write(id, () => backend.patchSource(id, parsedType, objectId, input));
  } else if (action === "sources" && parts.length === 4 && method === "DELETE") {
    const parsedType = sourceType.parse(type);
    const input = deletion.parse(await readJson(request));
    result = await write(id, () =>
      backend.deleteSource(id, parsedType, objectId, input.expectedChecksum),
    );
  } else if (action === "source-validate" && parts.length === 2 && method === "POST") {
    const input = preview.parse(await readJson(request));
    result = await backend.previewSource(id, input.type, input.input, input.repair);
  } else if (action === "search" && parts.length === 2 && method === "POST") {
    const input = search.parse(await readJson(request));
    if (input.rerank) {
      const abort = new AbortController();
      const closed = () => {
        if (!response.writableEnded) abort.abort();
      };
      response.once("close", closed);
      try {
        if (response.destroyed) closed();
        result = await backend.searchStorage(id, input, abort.signal);
        abort.signal.throwIfAborted();
      } finally {
        response.off("close", closed);
      }
    } else result = await backend.searchStorage(id, input);
  } else if (action === "index" && type === "tables" && parts.length === 3 && method === "GET")
    result = await backend.indexTables(id);
  else if (action === "index" && type === "query" && parts.length === 3 && method === "POST")
    result = await backend.queryIndex(id, query.parse(await readJson(request)));
  else if (action === "index" && type === "rebuild" && parts.length === 3 && method === "POST") {
    z.object({})
      .strict()
      .parse(await readJson(request));
    result = await backend.rebuildIndex(id);
  } else
    throw new DomainError(
      "NOT_FOUND",
      "Storage operation does not exist for this method.",
      [],
      404,
    );
  json(response, status, result);
  return true;
}
