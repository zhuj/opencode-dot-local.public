import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve } from "node:path";
import { z } from "zod";
import { type ChangeSet, DomainError, type SafeCopyRequest } from "../contracts.js";
import { relationshipOptions } from "../domain.js";
import {
  type SourcePerformanceReporter,
  SourcePerformanceTrace,
  sourcePerformanceHeaders,
  traceSourceRequest,
} from "../dot-local/performance.js";
import { DotLocalRepository, type DotLocalRepositoryOptions } from "../dot-local/repository.js";
import { attachGlsp } from "../glsp/server.js";
import { graphQueryRequestSchema } from "../graph-query.js";
import { planSnapshotLayout } from "../layout-planning.js";
import { modelCreationOutcome } from "../model-creation.js";
import { identifierSchema, ProfileRegistry } from "../profiles.js";
import { allowsEdgeType, projectView } from "../projections.js";
import { buildSchemaOverview, schemaOverviewOptionsSchema } from "../schema-overview.js";
import { seedExamples } from "../seed.js";
import { loadProfileDirectory, ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";
import { viewSourcesSchema } from "../view-filters.js";
import { embeddedContentApi } from "./embedded-content-api.js";
import { logServerError, publicError } from "./errors.js";
import { estimationApi } from "./estimation-api.js";
import { mermaidApi } from "./mermaid-api.js";
import { modelEvolutionApi } from "./model-evolution-api.js";
import {
  contentSecurityPolicy,
  isLoopbackAddress,
  isLoopbackBindHost,
  normalizeHost,
  serverUrl,
  validateServerRequest,
} from "./network.js";
import { objectMergeApi } from "./object-merge-api.js";
import { planningApi } from "./planning-api.js";
import { planningNodeApi } from "./planning-node-api.js";
import { planningRelationsApi } from "./planning-relations-api.js";
import { planningTaskApi } from "./planning-task-api.js";
import { storageApi } from "./storage-api.js";
import { svgApi } from "./svg-api.js";
import { viewEvolutionApi } from "./view-evolution-api.js";
import { viewPreviewApi } from "./view-preview-api.js";

const queryRequestSchema = graphQueryRequestSchema.extend({
  viewId: z.union([identifierSchema, z.literal("@all")]).optional(),
});
const sourceRequestSchema = z
  .object({
    expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    expectedChecksum: z.string().regex(/^[a-f0-9]{64}$/),
    sources: viewSourcesSchema,
  })
  .strict();

const BODY_LIMIT = 1024 * 1024;
const responsePerformance = new SourcePerformanceTrace();
function json(response: ServerResponse, status: number, value: unknown): void {
  const { body, bytes } = responsePerformance.measure(
    "response.json",
    () => {
      const body = JSON.stringify(value);
      return { body, bytes: Buffer.byteLength(body ?? "", "utf8") };
    },
    (result) => ({ bytes: result.bytes }),
  );
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": String(bytes),
    ...sourcePerformanceHeaders(bytes),
  });
  response.end(body);
}
async function readJson(request: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? ""))
    throw new DomainError(
      "UNSUPPORTED_MEDIA_TYPE",
      "Use application/json for request bodies.",
      [],
      415,
    );
  if (request.headers["x-diagram-client"] !== "1")
    throw new DomainError(
      "CLIENT_HEADER_REQUIRED",
      "The X-Diagram-Client header is required.",
      [],
      403,
    );
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let failed = false;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        if (!failed)
          reject(
            new DomainError("BODY_TOO_LARGE", "Request bodies are limited to 1 MiB.", [], 413),
          );
        failed = true;
        chunks.length = 0;
        return;
      }
      if (!failed) chunks.push(chunk);
    });
    request.on("end", () => {
      if (failed) return;
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new DomainError("INVALID_JSON", "Request body is not valid JSON.", [], 400));
      }
    });
    request.on("error", reject);
    request.on("aborted", () =>
      reject(new DomainError("ABORTED", "Request was interrupted.", [], 400)),
    );
  });
}

export interface ServerOptions {
  dataDirectory?: string;
  storagePaths?: string[];
  storageParent?: string;
  primarySource?: DotLocalRepositoryOptions["primarySource"];
  searchReranker?: DotLocalRepositoryOptions["searchReranker"];
  objectRoot?: DotLocalRepositoryOptions["objectRoot"];
  trustLegacyStorage?: boolean;
  host?: string;
  port?: number;
  profileDirectory?: string;
  publicDirectory?: string;
  /** Optional shared binaries; only jq.wasm and libavoid.wasm are exposed under /assets/. */
  publicWasmDirectory?: string;
  demo?: boolean;
  geometryFlushDelayMs?: number;
  /** Derived indexes are rebuildable; false is useful for controlled comparisons. */
  deferIndex?: boolean;
  indexIdleMs?: number;
  /** Structured phase events share the HTTP X-Request-ID; headers summarize inclusive timings. */
  onPerformance?: SourcePerformanceReporter;
  /** The application supplies its shared stdio registration factory through this adapter. */
  mcp?: (service: ModelService) => {
    handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
    close(): Promise<void>;
  };
  /**
   * CLI `--no-security-restrictions` opt-out: skip the agent loopback gates.
   * Auth/bootstrap/expiry are disabled by the agent host itself; this flag only
   * permits the server bind. Unset preserves the loopback requirement exactly.
   */
  agentSecurityRestrictionsDisabled?: boolean;
  /** Optional editor-only agent application. Disabled hosts create no queue or runtime. */
  agent?: (service: ModelService) => Promise<{
    handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean>;
    listening(url: string): void;
    close(): Promise<void>;
  }>;
}
export async function startServer(options: ServerOptions) {
  const host = normalizeHost(options.host ?? "127.0.0.1");
  const registry = new ProfileRegistry();
  await loadProfileDirectory(registry, options.profileDirectory);
  if (options.storagePaths && options.dataDirectory)
    throw new DomainError(
      "INVALID_STORAGE_OPTIONS",
      "Choose --storage or the legacy --data repository.",
      [],
      400,
    );
  if (!options.storagePaths && !options.dataDirectory)
    throw new DomainError(
      "STORAGE_REQUIRED",
      "Choose an explicit project storage or a legacy data directory.",
      [],
      400,
    );
  const repository = options.dataDirectory
    ? new FileModelRepository(options.dataDirectory)
    : new DotLocalRepository(options.storagePaths ?? [resolve(".local")], registry, {
        storageParent: options.storageParent,
        primarySource: options.primarySource,
        objectRoot: options.objectRoot,
        trustLegacyStorage: options.trustLegacyStorage,
        searchReranker: options.searchReranker,
        onPerformance: options.onPerformance,
        deferIndex: options.deferIndex,
        indexIdleMs: options.indexIdleMs,
      });
  const service = new ModelService(repository, registry, {
    geometryFlushDelayMs: options.geometryFlushDelayMs ?? 500,
    onPerformance: options.onPerformance,
  });
  if (options.demo) await seedExamples(service);
  await service.startWatching();
  let mcp: ReturnType<NonNullable<ServerOptions["mcp"]>> | undefined;
  let agent: Awaited<ReturnType<NonNullable<ServerOptions["agent"]>>> | undefined;
  try {
    mcp = options.mcp?.(service);
    if (options.agent) {
      if (!options.agentSecurityRestrictionsDisabled && !(await isLoopbackBindHost(host)))
        throw new DomainError(
          "AGENT_LOOPBACK_REQUIRED",
          "The editor agent workspace requires a loopback bind.",
          [],
          400,
        );
      agent = await options.agent(service);
    }
  } catch (error) {
    await mcp?.close();
    service.dispose();
    if (repository instanceof DotLocalRepository) await repository.close();
    throw error;
  }
  const publicDirectory = resolve(options.publicDirectory ?? "dist/editor");
  const publicWasmDirectory =
    options.publicWasmDirectory === undefined ? undefined : resolve(options.publicWasmDirectory);
  const clients = new Set<ServerResponse>();
  let port = options.port ?? 3216;
  let shuttingDown = false;
  let closing: Promise<void> | undefined;
  const server = createServer((request, response) => {
    const requestId = randomUUID();
    return traceSourceRequest(requestId, async () => {
      response.setHeader("X-Request-ID", requestId);
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Referrer-Policy", "no-referrer");
      response.setHeader("X-Frame-Options", "DENY");
      response.setHeader("Content-Security-Policy", contentSecurityPolicy());
      try {
        if (shuttingDown)
          throw new DomainError(
            "SERVICE_CLOSING",
            "The server is closing. Reconnect before editing.",
            [],
            503,
          );
        const url = validateServerRequest(request, server, host);
        response.setHeader("Content-Security-Policy", contentSecurityPolicy(url.origin));
        const path = url.pathname;
        const method = request.method ?? "GET";
        if (agent && (await agent.handle(request, response, url))) return;
        if (path === "/mcp" && mcp) return await mcp.handle(request, response);
        if (path === "/api/health" && method === "GET")
          return json(response, 200, { status: "ok", framework: "GLSP", version: "0.10.0" });
        if (path === "/api/storage-mode" && method === "GET")
          return json(response, 200, {
            kind: repository instanceof DotLocalRepository ? "dot-local" : "legacy",
            ...(options.storageParent ? { storageParent: resolve(options.storageParent) } : {}),
          });
        if (
          repository instanceof DotLocalRepository &&
          (await planningTaskApi(repository, request, response, url, readJson, json, (id, work) =>
            service.withMandatoryWrite(id, work),
          ))
        )
          return;
        if (
          repository instanceof DotLocalRepository &&
          (await planningNodeApi(repository, request, response, url, readJson, json, (id, work) =>
            service.withMandatoryWrite(id, work),
          ))
        )
          return;
        if (
          repository instanceof DotLocalRepository &&
          (await planningRelationsApi(
            repository,
            request,
            response,
            url,
            readJson,
            json,
            (id, work) => service.withMandatoryWrite(id, work),
          ))
        )
          return;
        if (
          repository instanceof DotLocalRepository &&
          (await storageApi(repository, request, response, url, readJson, json, (id, work) =>
            service.withMandatoryWrite(id, work),
          ))
        )
          return;
        if (path === "/api/profiles" && method === "GET")
          return json(response, 200, service.profiles());
        if (path === "/api/models" && method === "GET")
          return json(response, 200, await service.listModels());
        if (path === "/api/storage-issues" && method === "GET") {
          await service.listModels();
          return json(response, 200, service.storageIssues());
        }
        if (path === "/api/models" && method === "POST") {
          const input = (await readJson(request)) as Parameters<ModelService["createModel"]>[0];
          const result = await modelCreationOutcome(service.createModel(input));
          return json(response, 201, "snapshot" in result ? result.snapshot : result);
        }
        if (path === "/api/events" && method === "GET") {
          response.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          });
          response.write(": connected\n\n");
          clients.add(response);
          request.on("close", () => clients.delete(response));
          return;
        }
        if (await estimationApi(service, request, response, url, json)) return;
        if (await planningApi(service, request, response, url, json)) return;
        if (await viewPreviewApi(service, request, response, url)) return;
        if (await embeddedContentApi(service, request, response, url)) return;
        if (await mermaidApi(service, request, response, url, json, readJson)) return;
        if (await svgApi(service, request, response, url, json, readJson)) return;
        if (await viewEvolutionApi(service, request, response, url, readJson, json)) return;
        if (await modelEvolutionApi(service, request, response, url, readJson, json)) return;
        if (await objectMergeApi(service, request, response, url, readJson, json)) return;
        const viewAction = path.match(
          /^\/api\/models\/([^/]+)\/views\/([^/]+)\/(sources|refresh)$/,
        );
        if (viewAction) {
          let modelId: string, viewId: string;
          try {
            modelId = decodeURIComponent(viewAction[1]);
            viewId = decodeURIComponent(viewAction[2]);
          } catch {
            throw new DomainError(
              "INVALID_ID",
              "The model or view id is not valid URL encoding.",
              [],
              400,
            );
          }
          if (viewAction[3] === "sources" && method === "GET") {
            const snapshot = await service.getModel(modelId);
            const view = Object.hasOwn(snapshot.document.views, viewId)
              ? snapshot.document.views[viewId]
              : undefined;
            if (!view)
              throw new DomainError(
                "view_not_found",
                "The requested ordinary view was not found.",
                [],
                404,
              );
            return json(response, 200, {
              modelId,
              viewId,
              revision: snapshot.document.revision,
              checksum: snapshot.checksum,
              sources: view.sources ?? [],
              sourceMembership: view.sourceMembership ?? { nodeIds: [], edgeIds: [] },
            });
          }
          if (viewAction[3] === "sources" && method === "PUT") {
            const input = sourceRequestSchema.parse(await readJson(request));
            return json(response, 200, await service.setViewSources(modelId, viewId, input));
          }
          if (viewAction[3] === "refresh" && method === "POST") {
            z.object({})
              .strict()
              .parse(await readJson(request));
            const abort = new AbortController();
            const closed = () => {
              if (!response.writableEnded) abort.abort();
            };
            response.once("close", closed);
            if (response.destroyed) abort.abort();
            try {
              return json(
                response,
                200,
                await service.refreshViewSources(modelId, viewId, { signal: abort.signal }),
              );
            } finally {
              response.off("close", closed);
            }
          }
          throw new DomainError(
            "METHOD_NOT_ALLOWED",
            "Use GET/PUT for view sources or POST for refresh.",
            [],
            405,
          );
        }
        const match = path.match(
          /^\/api\/models\/([^/]+)(?:\/(changes|activity|preview|validate|targets|profile|relationship-options|safe-copy|flush-layout|layout-plan|schema-overview|query))?$/,
        );
        if (match) {
          let id: string;
          try {
            id = decodeURIComponent(match[1]);
          } catch {
            throw new DomainError("INVALID_ID", "Model id is not valid URL encoding.", [], 400);
          }
          const action = match[2];
          if (action === "query" && method === "GET") {
            const options = z
              .object({
                cardOffset: z.coerce.number().int().min(0).max(128).optional(),
                cardLimit: z.coerce.number().int().min(1).max(128).optional(),
              })
              .strict()
              .parse(Object.fromEntries(url.searchParams));
            return json(response, 200, await service.querySchema(id, options));
          }
          if (action === "query" && method === "POST") {
            const { viewId, ...input } = queryRequestSchema.parse(await readJson(request));
            const abort = new AbortController();
            const closed = () => {
              if (!response.writableEnded) abort.abort();
            };
            response.once("close", closed);
            if (response.destroyed) abort.abort();
            try {
              return json(
                response,
                200,
                await service.queryModel(id, input, viewId, { signal: abort.signal }),
              );
            } finally {
              response.off("close", closed);
            }
          }
          if (!action && method === "GET") return json(response, 200, await service.getModel(id));
          if (action === "layout-plan" && method === "POST") {
            const input = await readJson(request);
            const snapshot = await service.getModel(id);
            return json(
              response,
              200,
              await planSnapshotLayout(snapshot, service.getModelProfile(snapshot.document), input),
            );
          }
          if (action === "schema-overview" && method === "POST") {
            const input = schemaOverviewOptionsSchema.parse(await readJson(request));
            const snapshot = await service.getModel(id);
            return json(response, 200, {
              modelId: id,
              revision: snapshot.document.revision,
              checksum: snapshot.checksum,
              schema: buildSchemaOverview(service.getModelProfile(snapshot.document), input),
            });
          }
          if (action === "activity" && method === "POST") {
            const input = z
              .object({
                clientId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u),
                active: z.boolean(),
              })
              .strict()
              .parse(await readJson(request));
            service.noteEditorActivity(id, input.clientId, input.active);
            response.writeHead(204);
            response.end();
            return;
          }
          if (action === "changes" && method === "POST")
            return json(
              response,
              200,
              request.headers["x-diagram-delta"] === "1"
                ? await service.applyDelta(
                    id,
                    (await readJson(request)) as ChangeSet,
                    typeof request.headers["x-diagram-delta-base"] === "string"
                      ? request.headers["x-diagram-delta-base"]
                      : undefined,
                  )
                : await service.apply(id, (await readJson(request)) as ChangeSet),
            );
          if (action === "flush-layout" && method === "POST") {
            z.object({})
              .strict()
              .parse(await readJson(request));
            await service.flushGeometry(id);
            return json(response, 200, await service.getModel(id));
          }
          if (action === "preview" && method === "POST")
            return json(
              response,
              200,
              await service.preview(id, (await readJson(request)) as ChangeSet),
            );
          if (action === "safe-copy" && method === "POST")
            return json(
              response,
              201,
              await service.copyWithUnifiedSafe(id, (await readJson(request)) as SafeCopyRequest),
            );
          if (action === "validate" && method === "GET")
            return json(response, 200, await service.validate(id));
          if (action === "profile" && method === "GET") {
            const snapshot = await service.getModel(id);
            return json(response, 200, {
              revision: snapshot.document.revision,
              checksum: snapshot.checksum,
              profile: service.getModelProfile(snapshot.document),
              ...(url.searchParams.get("includeSnapshot") === "1" ? { snapshot } : {}),
            });
          }
          if (action === "relationship-options" && method === "GET") {
            const snapshot = await service.getModel(id);
            const profile = service.getModelProfile(snapshot.document);
            const sourceId = url.searchParams.get("sourceId") ?? "";
            const targetId = url.searchParams.get("targetId") ?? "";
            const ports = {
              sourcePortId: url.searchParams.get("sourcePortId") ?? undefined,
              targetPortId: url.searchParams.get("targetPortId") ?? undefined,
            };
            let options = relationshipOptions(
              snapshot.document,
              profile,
              sourceId,
              targetId,
              ports,
            );
            const viewId = url.searchParams.get("viewId");
            if (viewId) {
              const view = projectView(snapshot.document, profile, viewId);
              const visible = new Set(Object.values(view.nodes).map((node) => node.entityId));
              if (!visible.has(sourceId) || !visible.has(targetId))
                throw new DomainError(
                  "ENDPOINT_NOT_VISIBLE",
                  "Both endpoints must be visible in the selected view.",
                );
              options = options.filter((option) =>
                allowsEdgeType(profile, view.viewTypeId, option.typeId),
              );
            }
            return json(response, 200, {
              revision: snapshot.document.revision,
              checksum: snapshot.checksum,
              options,
            });
          }
          if (action === "targets" && method === "GET") {
            const edgeType = url.searchParams.get("edgeType") ?? "";
            const sourceId = url.searchParams.get("sourceId") ?? "";
            const sourcePortId = url.searchParams.get("sourcePortId") ?? undefined;
            const targetId = url.searchParams.get("targetId");
            const targetPortId = url.searchParams.get("targetPortId") ?? undefined;
            if (targetPortId && !targetId)
              throw new DomainError(
                "INVALID_TARGET",
                "targetId is required with targetPortId.",
                [],
                400,
              );
            return json(
              response,
              200,
              targetId
                ? [
                    {
                      targetId,
                      ...(await service.checkRelationship(id, edgeType, sourceId, targetId, {
                        sourcePortId,
                        targetPortId,
                      })),
                    },
                  ]
                : await service.allowedTargets(id, edgeType, sourceId, sourcePortId),
            );
          }
          throw new DomainError(
            "METHOD_NOT_ALLOWED",
            "This operation does not support the request method.",
            [],
            405,
          );
        }
        if (path.startsWith("/api/"))
          throw new DomainError("NOT_FOUND", "API endpoint does not exist.", [], 404);
        if (method !== "GET" && method !== "HEAD")
          throw new DomainError(
            "METHOD_NOT_ALLOWED",
            "Static assets support GET and HEAD.",
            [],
            405,
          );
        const relative =
          path === "/"
            ? "index.html"
            : /^\/assets\/[A-Za-z0-9_.-]+$/.test(path)
              ? path.slice(1)
              : undefined;
        if (!relative) throw new DomainError("NOT_FOUND", "Page does not exist.", [], 404);
        let bytes: Buffer;
        try {
          const wasm =
            relative === "assets/jq.wasm"
              ? "jq.wasm"
              : relative === "assets/libavoid.wasm"
                ? "libavoid.wasm"
                : undefined;
          bytes = await readFile(
            publicWasmDirectory !== undefined && wasm !== undefined
              ? join(publicWasmDirectory, wasm)
              : join(publicDirectory, relative),
          );
        } catch {
          throw new DomainError(
            "NOT_FOUND",
            "Asset does not exist. Restore the distribution assets, or run bun run build from the source checkout.",
            [],
            404,
          );
        }
        const types: Record<string, string> = {
          ".html": "text/html; charset=utf-8",
          ".js": "text/javascript; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".ttf": "font/ttf",
          ".woff2": "font/woff2",
          ".svg": "image/svg+xml",
          ".wasm": "application/wasm",
        };
        response.writeHead(200, {
          "Content-Type": types[extname(relative)] ?? "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        response.end(method === "HEAD" ? undefined : bytes);
      } catch (error) {
        if (response.destroyed && error instanceof Error && error.name === "AbortError") return;
        const result = publicError(error);
        logServerError(
          error,
          `${request.method ?? "GET"} ${(request.url ?? "/").split("?", 1)[0]}`,
          result,
          { requestId },
        );
        if (!response.headersSent) json(response, result.status, { error: result.error });
        else response.end();
      }
    });
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 10000;
  server.keepAliveTimeout = 2000;
  server.maxHeadersCount = 50;
  try {
    await new Promise<void>((resolveListening, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolveListening();
      });
    });
  } catch (error) {
    await agent?.close();
    await mcp?.close();
    service.dispose();
    if (repository instanceof DotLocalRepository) await repository.close();
    throw error;
  }
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No server address");
  port = address.port;
  let glsp: Awaited<ReturnType<typeof attachGlsp>>;
  try {
    if (
      options.agent &&
      !options.agentSecurityRestrictionsDisabled &&
      !isLoopbackAddress(address.address)
    )
      throw new DomainError(
        "AGENT_LOOPBACK_REQUIRED",
        "The editor agent workspace requires a loopback bind.",
        [],
        400,
      );
    glsp = await attachGlsp(server, service, { host });
  } catch (error) {
    await agent?.close();
    await mcp?.close();
    service.dispose();
    server.close();
    if (repository instanceof DotLocalRepository) await repository.close();
    throw error;
  }
  const unsubscribe = service.subscribeMetadata((modelId, version, persistence) => {
    const event =
      "event: modelChanged\ndata: " +
      JSON.stringify({
        modelId,
        ...version,
        ...(persistence === undefined ? {} : { persistence }),
      }) +
      "\n\n";
    for (const client of clients) {
      if (client.writableLength > 1024 * 1024) {
        client.end();
        clients.delete(client);
      } else client.write(event);
    }
  });
  const heartbeat = setInterval(() => {
    for (const client of clients) client.write(": heartbeat\n\n");
  }, 15000);
  heartbeat.unref();
  agent?.listening(serverUrl(host, port));
  return {
    server,
    service,
    host,
    port,
    url: serverUrl(host, port),
    ...(mcp ? { mcpUrl: `${serverUrl(host, port)}/mcp` } : {}),
    close(): Promise<void> {
      return (closing ??= (async () => {
        shuttingDown = true;
        let failure: unknown;
        try {
          await agent?.close();
        } catch (error) {
          failure = error;
        }
        try {
          await mcp?.close();
        } catch (error) {
          failure =
            failure === undefined
              ? error
              : new AggregateError([failure, error], "Editor shutdown failed.");
        }
        try {
          await service.close();
        } catch (error) {
          failure =
            failure === undefined
              ? error
              : new AggregateError([failure, error], "Editor shutdown failed.");
        }
        clearInterval(heartbeat);
        unsubscribe();
        for (const client of clients) client.end();
        clients.clear();
        await glsp.dispose();
        if (server.listening)
          await new Promise<void>((resolveClose, reject) => {
            server.close((error) => (error ? reject(error) : resolveClose()));
            server.closeIdleConnections();
          });
        if (repository instanceof DotLocalRepository) await repository.close();
        if (failure !== undefined) throw failure;
      })());
    },
  };
}
