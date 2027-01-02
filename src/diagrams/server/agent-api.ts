import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AcpError } from "../agent/adapters/acp.js";
import {
  type AgentAnswerInput,
  type AgentAttachmentDeleteInput,
  type AgentChildSessionInput,
  type AgentContextPreviewInput,
  type AgentDiagramAttachmentInput,
  AgentError,
  type AgentProposalController,
  type AgentRunInput,
  type AgentSessionDeleteInput,
  type AgentSessionInput,
  type AgentSessionModelsInput,
  type AgentToolCallInput,
} from "../agent/contracts.js";
import { type AgentService, boundedString, recordInput } from "../agent/service.js";
import type { VoiceProviderDiscovery, VoiceTranscriber } from "../agent/voice-to-text.js";
import { LAYOUT_DIRECTIONS } from "../contracts.js";
import { publicError } from "./errors.js";

const BODY_LIMIT = 128 * 1024;

const VOICE_PANELS = ["agent", "inspector", "sidebar"] as const;
const EMPTY_VOICE_ARGUMENTS = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

/** The only voice-command actions the server will ever return. */
const VOICE_ACTION_TOOLS = [
  {
    name: "export_svg",
    description: "Export the current view as an SVG file download",
    parameters: {
      type: "object",
      properties: { viewName: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "navigate",
    description: "Open a model view by name",
    parameters: {
      type: "object",
      properties: {
        modelName: { type: "string" },
        viewName: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search",
    description: "Find text in the current view",
    parameters: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "export_mermaid",
    description: "Open Mermaid export, e.g. 'export this view as Mermaid'",
    parameters: {
      type: "object",
      properties: { viewName: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "zoom_in",
    description: "Zoom in on the current view, e.g. 'zoom in'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "zoom_out",
    description: "Zoom out on the current view, e.g. 'zoom out'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "zoom_fit",
    description: "Fit the current view to the canvas, e.g. 'zoom to fit'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "open_panel",
    description: "Open an editor panel, e.g. 'open the inspector'",
    parameters: {
      type: "object",
      properties: { panel: { type: "string", enum: VOICE_PANELS } },
      required: ["panel"],
      additionalProperties: false,
    },
  },
  {
    name: "layout_view",
    description: "Apply hierarchical layout to the current view, e.g. 'lay out this view'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "set_layout_direction",
    description: "Apply layout in a direction, e.g. 'lay out this view from left to right'",
    parameters: {
      type: "object",
      properties: { direction: { type: "string", enum: LAYOUT_DIRECTIONS } },
      required: ["direction"],
      additionalProperties: false,
    },
  },
  {
    name: "find_next",
    description: "Go to the next find result, e.g. 'next match'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "find_previous",
    description: "Go to the previous find result, e.g. 'previous match'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "find_clear",
    description: "Clear the current find query, e.g. 'clear search'",
    parameters: EMPTY_VOICE_ARGUMENTS,
  },
  {
    name: "select",
    description:
      "Select nodes in the current view by name and/or type, e.g. 'select the payment service' or 'select all tasks'",
    parameters: {
      type: "object",
      properties: { name: { type: "string" }, type: { type: "string" } },
      minProperties: 1,
      additionalProperties: false,
    },
  },
  {
    name: "find_view",
    description:
      "Find and open a view matching an element name and/or a model or view name, e.g. 'find a view where the payment service appears'",
    parameters: {
      type: "object",
      properties: {
        elementName: { type: "string" },
        modelName: { type: "string" },
        viewName: { type: "string" },
      },
      minProperties: 1,
      additionalProperties: false,
    },
  },
] as const;

type VoiceActionName = (typeof VOICE_ACTION_TOOLS)[number]["name"];

/** Strictly narrows model output to the allowlist; anything else becomes no action. */
function validateVoiceAction(intent: { name: string; args: Record<string, unknown> } | null): {
  name: VoiceActionName;
  args: Record<string, string>;
} | null {
  if (!intent) return null;
  const allowed = (name: string): name is VoiceActionName =>
    VOICE_ACTION_TOOLS.some((tool) => tool.name === name);
  if (!allowed(intent.name)) return null;
  const name = intent.name;
  // Strict schema: unknown keys or present-but-invalid values reject the
  // whole intent instead of silently degrading to a different action.
  const allowedKeys: Record<VoiceActionName, readonly string[]> = {
    export_svg: ["viewName"],
    navigate: ["modelName", "viewName"],
    search: ["query"],
    export_mermaid: ["viewName"],
    zoom_in: [],
    zoom_out: [],
    zoom_fit: [],
    open_panel: ["panel"],
    layout_view: [],
    set_layout_direction: ["direction"],
    find_next: [],
    find_previous: [],
    find_clear: [],
    select: ["name", "type"],
    find_view: ["elementName", "modelName", "viewName"],
  };
  if (Object.keys(intent.args).some((key) => !allowedKeys[name].includes(key))) return null;
  const INVALID = Symbol("invalid");
  const stringArg = (key: string): string | typeof INVALID | undefined => {
    const value = intent.args[key];
    if (value === undefined) return undefined;
    return typeof value === "string" && value.trim() && value.length <= 256
      ? value.trim()
      : INVALID;
  };
  if (name === "export_svg" || name === "export_mermaid") {
    const viewName = stringArg("viewName");
    if (viewName === INVALID) return null;
    return { name, args: viewName ? { viewName } : {} };
  }
  if (name === "open_panel") {
    const panel = VOICE_PANELS.find((panel) => panel === intent.args.panel);
    return panel ? { name, args: { panel } } : null;
  }
  if (name === "set_layout_direction") {
    const direction = LAYOUT_DIRECTIONS.find((direction) => direction === intent.args.direction);
    return direction ? { name, args: { direction } } : null;
  }
  if (name === "navigate" || name === "search" || name === "select" || name === "find_view") {
    const args: Record<string, string> = {};
    for (const key of allowedKeys[name]) {
      const value = stringArg(key);
      if (value === INVALID) return null;
      if (value !== undefined) args[key] = value;
    }
    return Object.keys(args).length ? { name, args } : null;
  }
  return { name, args: {} };
}
function json(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}
async function body(request: IncomingMessage, limit = BODY_LIMIT): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? ""))
    throw new AgentError("UNSUPPORTED_MEDIA_TYPE", "Use application/json.", 415);
  if (request.headers["x-diagram-client"] !== "1")
    throw new AgentError("CLIENT_HEADER_REQUIRED", "The X-Diagram-Client header is required.", 403);
  const length = Number(request.headers["content-length"] ?? 0);
  if (!Number.isFinite(length) || length > limit)
    throw new AgentError("BODY_TOO_LARGE", `Agent request body exceeds ${limit / 1024} KiB.`, 413);
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    bytes += chunk.length;
    if (bytes > limit)
      throw new AgentError(
        "BODY_TOO_LARGE",
        `Agent request body exceeds ${limit / 1024} KiB.`,
        413,
      );
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AgentError("INVALID_JSON", "The request body is not valid JSON.");
  }
}
/** Raw audio upload reader: bounded by the provider chain's largest cap. */
async function readBoundedBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    bytes += chunk.length;
    if (bytes > limit)
      throw new AgentError(
        "VOICE_AUDIO_TOO_LARGE",
        "The recording exceeds the configured voice provider size limit.",
        413,
      );
    chunks.push(chunk);
  }
  if (!bytes) throw new AgentError("INVALID_INPUT", "Expected recorded audio.", 400);
  return Buffer.concat(chunks);
}

function safeOrigin(request: IncomingMessage, url: URL): void {
  const origin = request.headers.origin;
  if (origin !== undefined && origin !== url.origin)
    throw new AgentError("AGENT_ORIGIN", "Agent requests require the editor origin.", 403);
  if (request.headers["sec-fetch-site"] === "cross-site")
    throw new AgentError("AGENT_ORIGIN", "Cross-site agent requests are not allowed.", 403);
}
function tokenValid(candidate: unknown, expected: string): boolean {
  return (
    typeof candidate === "string" &&
    Buffer.byteLength(candidate) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(candidate), Buffer.from(expected))
  );
}
function authenticated(
  request: IncomingMessage,
  token: string,
  expiresAt: number = Number.POSITIVE_INFINITY,
): void {
  if (!tokenValid(request.headers["x-agent-token"], token) || Date.now() >= expiresAt)
    throw new AgentError(
      "AGENT_AUTH_REQUIRED",
      "Refresh the editor agent connection before sending this request.",
      403,
    );
}

/** The enclosing editor server still validates Host, origin and loopback binding. */
export function createAgentApi({
  service,
  token,
  bootstrapCode,
  bootstrapExpiresAt,
  bootstrapLifetimeMs,
  onBootstrapCode,
  voice,
  proposals,
  securityRestrictionsDisabled,
}: {
  service: AgentService;
  token: string;
  bootstrapCode?: string;
  bootstrapExpiresAt?: number;
  /** Session-token and bootstrap-code lifetime; the code regenerates at half this interval. */
  bootstrapLifetimeMs?: number;
  /** Announced with each regenerated bootstrap code (the host prints it to the console). */
  onBootstrapCode?: (code: string, expiresAt: number) => void;
  /** Optional voice-dictation transcriber (host-built provider chain). */
  voice?: VoiceTranscriber;
  proposals?: AgentProposalController;
  /** Trusted-network mode: ordinary routes bypass token auth. Origin, body, and schema checks still apply. */
  securityRestrictionsDisabled?: boolean;
}) {
  if (token.length < 24)
    throw new AgentError(
      "AGENT_TOKEN",
      "The agent host requires a cryptographically random session token.",
    );
  const lifetimeMs = bootstrapLifetimeMs ?? 10 * 60_000;
  if (!Number.isFinite(lifetimeMs) || lifetimeMs < 1)
    throw new AgentError("AGENT_TOKEN", "The agent host requires a positive agent token lifetime.");
  // The bootstrap code is delivered out-of-band (printed by the host at
  // startup, and again on every regeneration) and exchanged for the session
  // token, so unauthenticated HTTP reads never learn the token (DIA-01).
  // Both credentials live for one lifetime (default 10 minutes): the code
  // regenerates at half-life with a fresh failure budget, stops accepting
  // guesses after 10 failures, and the session token can be renewed for a
  // fresh one while it is still valid (LIB-05).
  // In trusted-network mode the token never expires or rotates and no bootstrap
  // codes are announced. Config supplies the permanent token to same-origin clients
  // for routes that still require it, including child execution and reconciliation.
  let currentToken = token;
  let tokenExpiresAt = securityRestrictionsDisabled
    ? Number.POSITIVE_INFINITY
    : Date.now() + lifetimeMs;
  let code = bootstrapCode ?? randomBytes(24).toString("base64url");
  if (code.length < 16)
    throw new AgentError(
      "AGENT_TOKEN",
      "The agent host requires a cryptographically random bootstrap code.",
    );
  let bootstrapDeadline = bootstrapExpiresAt ?? Date.now() + lifetimeMs;
  let bootstrapFailures = 0;
  const regeneration = securityRestrictionsDisabled
    ? undefined
    : setInterval(
        () => {
          code = randomBytes(24).toString("base64url");
          bootstrapDeadline = Date.now() + lifetimeMs;
          bootstrapFailures = 0;
          try {
            onBootstrapCode?.(code, bootstrapDeadline);
          } catch {
            // Announcement is best-effort; the rotated code remains valid.
          }
        },
        Math.max(1, lifetimeMs / 2),
      );
  regeneration?.unref?.();
  const streams = new Set<ServerResponse>();
  const streamGenerations = new Map<ServerResponse, number>();
  let tokenGeneration = 0;
  let closed = false;

  function rotateSessionToken(): void {
    // Disabled mode: the token is permanent, so renewal never rotates it.
    if (securityRestrictionsDisabled) return;
    currentToken = randomBytes(32).toString("base64url");
    tokenExpiresAt = Date.now() + lifetimeMs;
    tokenGeneration += 1;
    // Streams admitted under the previous credential retire immediately;
    // their clients reconnect with the fresh token (send/flush also refuse
    // to write once the generation moves on).
    for (const [response, generation] of streamGenerations)
      if (generation !== tokenGeneration) response.end();
  }

  function stream(request: IncomingMessage, response: ServerResponse, url: URL): void {
    if (streams.size >= 16)
      throw new AgentError("AGENT_STREAM_LIMIT", "Too many agent event connections are open.", 429);
    const cursor = request.headers["last-event-id"] ?? url.searchParams.get("after") ?? "0";
    const after = Number(cursor);
    if (!Number.isSafeInteger(after) || after < 0)
      throw new AgentError("INVALID_CURSOR", "Event cursor must be a nonnegative integer.");
    streams.add(response);
    streamGenerations.set(response, tokenGeneration);
    const queue: string[] = [];
    let pendingBytes = 0;
    let draining = false;
    let ended = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let unsubscribe: (() => void) | undefined;
    // Single idempotent terminal path: overflow, close, and errors all
    // retire the stream before any further write is attempted (DIA-03).
    const cleanup = () => {
      if (ended) return;
      ended = true;
      if (heartbeat) clearInterval(heartbeat);
      unsubscribe?.();
      streams.delete(response);
      streamGenerations.delete(response);
      queue.length = 0;
      pendingBytes = 0;
    };
    const credentialValid = () =>
      streamGenerations.get(response) === tokenGeneration && Date.now() < tokenExpiresAt;
    const flush = () => {
      if (ended || draining || !response.headersSent) return;
      if (!credentialValid()) {
        cleanup();
        response.end();
        return;
      }
      while (queue.length) {
        const next = queue.shift()!;
        pendingBytes -= Buffer.byteLength(next);
        if (!response.write(next)) {
          draining = true;
          return;
        }
      }
    };
    const send = (name: string, value: unknown, sequence?: number) => {
      if (ended) return;
      if (!credentialValid()) {
        cleanup();
        response.end();
        return;
      }
      const frame = `${sequence === undefined ? "" : `id: ${sequence}\n`}event: ${name}\ndata: ${JSON.stringify(value)}\n\n`;
      pendingBytes += Buffer.byteLength(frame);
      if (queue.length >= 128 || pendingBytes > 4 * 1024 * 1024) {
        cleanup();
        response.end();
        return;
      }
      queue.push(frame);
      flush();
    };
    response.on("drain", () => {
      draining = false;
      flush();
    });
    // Registered before fallible setup so a replay/snapshot failure cannot
    // leak the subscription or the stream slot (DIA-03).
    response.on("close", cleanup);
    response.on("error", cleanup);
    request.on("error", cleanup);
    let replay: ReturnType<AgentService["replay"]>;
    let snapshot: ReturnType<AgentService["snapshot"]> | undefined;
    try {
      // Registration, replay and snapshot capture are synchronous: no gap can drop an event.
      // Headers are deferred until capture succeeds so a setup failure can
      // still produce a sanitized error response instead of a bare 200.
      unsubscribe = service.subscribe((event) => send("agent", event, event.sequence));
      replay = service.replay(after);
      if (
        !after ||
        replay.reset ||
        (replay.events.length && replay.events.at(-1)!.sequence < replay.sequence)
      ) {
        snapshot = service.snapshot();
      }
    } catch (error) {
      cleanup();
      throw error;
    }
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    if (snapshot) send("snapshot", snapshot, snapshot.sequence);
    else for (const event of replay.events) send("agent", event, event.sequence);
    flush();
    if (!ended) {
      heartbeat = setInterval(() => {
        if (!credentialValid()) {
          cleanup();
          response.end();
          return;
        }
        if (!ended && !draining && !queue.length) response.write(": heartbeat\n\n");
      }, 20_000);
      heartbeat.unref?.();
    }
  }

  return {
    async handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
      if (url.pathname !== "/api/agent" && !url.pathname.startsWith("/api/agent/")) return false;
      try {
        if (closed) throw new AgentError("AGENT_CLOSING", "The agent host is stopping.", 503);
        safeOrigin(request, url);
        const method = request.method ?? "GET";
        let parts: string[];
        try {
          parts = url.pathname
            .slice("/api/agent".length)
            .split("/")
            .filter(Boolean)
            .map(decodeURIComponent);
        } catch {
          throw new AgentError("INVALID_PATH", "The API path is malformed.");
        }
        const [area, id, action] = parts;
        const isConfig =
          (method === "GET" || method === "HEAD") && area === "config" && parts.length === 1;
        const isBootstrap = method === "POST" && area === "bootstrap" && parts.length === 1;
        const isChildren = area === "sessions" && action === "children" && parts.length === 3;
        const isChildAdmission =
          area === "admissions" &&
          parts.length === 2 &&
          url.searchParams.get("operation") === "child_session";
        // Explicit child execution and reconciliation still require the editor token in keyless mode.
        if (
          isChildren ||
          isChildAdmission ||
          (!securityRestrictionsDisabled && !isConfig && !isBootstrap)
        )
          authenticated(request, currentToken, tokenExpiresAt);
        const configPayload = async (includeToken: boolean) => {
          const profiles = service.dependencies.catalogs?.profiles
            ? await service.dependencies.catalogs.profiles()
            : service.dependencies.profiles;
          return {
            enabled: true,
            token: includeToken ? currentToken : null,
            tokenExpiresAt,
            tokenLifetimeMs: lifetimeMs,
            voiceToText: {
              timeoutMs: voice?.totalTimeoutMs ?? null,
              available: (voice?.providers ?? []).some(
                (provider) =>
                  provider.available &&
                  provider.capabilities.includes("transcribe") &&
                  (provider.kind === "command" || provider.keyConfigured === true),
              ),
              actionsAvailable: voice?.actionsAvailable ?? false,
              providers: (voice?.providers ?? []) as VoiceProviderDiscovery[],
            },
            workspaceId: service.dependencies.workspaceId,
            profiles,
            limits: service.limits,
            skillSets: service.dependencies.skillSets ?? [],
          };
        };
        if (isConfig) {
          json(
            response,
            200,
            await configPayload(
              securityRestrictionsDisabled ||
                (tokenValid(request.headers["x-agent-token"], currentToken) &&
                  Date.now() < tokenExpiresAt),
            ),
          );
          return true;
        }
        if (isBootstrap) {
          const input = await body(request);
          recordInput(input, ["code"]);
          const candidate = (input as { code?: unknown }).code;
          if (typeof candidate !== "string")
            throw new AgentError("INVALID_INPUT", "Expected a bootstrap code string.", 400);
          if (!securityRestrictionsDisabled) {
            if (Date.now() > bootstrapDeadline)
              throw new AgentError(
                "AGENT_BOOTSTRAP_EXPIRED",
                "The agent bootstrap code expired. Restart the editor to mint a new one.",
                403,
              );
            if (bootstrapFailures >= 10 || !tokenValid(candidate, code)) {
              bootstrapFailures += 1;
              throw new AgentError(
                "AGENT_BOOTSTRAP_REQUIRED",
                "Invalid agent bootstrap code.",
                403,
              );
            }
            // A host idle past one lifetime still has a valid regenerated
            // code path: mint a usable session instead of returning the
            // already-expired token (renewal cannot help — it requires the
            // expired credential itself).
            if (Date.now() >= tokenExpiresAt) rotateSessionToken();
          }
          json(response, 200, await configPayload(true));
          return true;
        }
        if (method === "POST" && area === "bootstrap" && id === "renew" && parts.length === 2) {
          // Authenticated above: a still-valid token trades itself for a
          // fresh one with a full lifetime. The previous token is invalid
          // from this moment; other tabs recover through the bootstrap
          // prompt on their next rejected request.
          rotateSessionToken();
          json(response, 200, await configPayload(true));
          return true;
        }
        if (method === "POST" && area === "voice" && id === "transcribe" && parts.length === 2) {
          if (!voice)
            throw new AgentError(
              "VOICE_UNAVAILABLE",
              "No voice-to-text provider is configured on this host.",
              503,
            );
          const formatByType: Record<string, string> = {
            "audio/webm": "webm",
            "audio/ogg": "ogg",
            "audio/wav": "wav",
            "audio/x-wav": "wav",
            "audio/mp4": "mp4",
            "audio/mpeg": "mp3",
          };
          const contentType = (request.headers["content-type"] ?? "")
            .split(";")[0]
            .trim()
            .toLowerCase();
          const format = formatByType[contentType];
          if (!format)
            throw new AgentError(
              "VOICE_AUDIO_UNSUPPORTED",
              "Recorded audio must be webm, ogg, wav, mp4, or mp3.",
              415,
            );
          if (!voice.begin())
            throw new AgentError(
              "VOICE_BUSY",
              "A transcription is already in progress. Try again in a moment.",
              429,
            );
          try {
            const audio = await readBoundedBody(request, voice.maxAudioBytes);
            const languageParam = url.searchParams.get("lang") ?? undefined;
            const language =
              languageParam && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(languageParam)
                ? languageParam
                : undefined;
            const controller = new AbortController();
            const onClose = () => controller.abort();
            response.once("close", onClose);
            try {
              const result = await voice.transcribe({
                audio,
                format,
                language,
                signal: controller.signal,
                preAcquired: true,
              });
              json(response, 200, {
                text: result.text,
                provider: result.providerLabel,
                attemptedProviders: result.attemptedExternalLabels,
              });
            } finally {
              response.removeListener("close", onClose);
            }
          } finally {
            voice.end();
          }
          return true;
        }
        if (method === "POST" && area === "voice" && id === "command" && parts.length === 2) {
          if (!voice?.actionsAvailable)
            throw new AgentError(
              "VOICE_ACTIONS_DISABLED",
              "Voice actions are not enabled on this host.",
              403,
            );
          if (!voice.begin())
            throw new AgentError(
              "VOICE_BUSY",
              "A transcription is already in progress. Try again in a moment.",
              429,
            );
          try {
            const input = await body(request);
            recordInput(input, ["transcript"]);
            const transcript = boundedString(
              (input as { transcript?: unknown }).transcript,
              "voice transcript",
              8000,
            );
            const controller = new AbortController();
            const onClose = () => controller.abort();
            response.once("close", onClose);
            try {
              const result = await voice.interpret({
                transcript,
                tools: [...VOICE_ACTION_TOOLS],
                signal: controller.signal,
                preAcquired: true,
              });
              json(response, 200, {
                transcript,
                action: validateVoiceAction(result.intent),
                provider: result.providerLabel,
                attemptedProviders: result.attemptedExternalLabels,
              });
            } finally {
              response.removeListener("close", onClose);
            }
          } finally {
            voice.end();
          }
          return true;
        }
        if (method === "GET" && area === "events" && parts.length === 1) {
          stream(request, response, url);
          return true;
        }
        if (
          method === "GET" &&
          (area === "activity" || area === "sessions") &&
          parts.length === 1
        ) {
          json(response, 200, service.snapshot());
          return true;
        }
        if (method === "GET" && area === "sessions" && id === "search" && parts.length === 2) {
          json(
            response,
            200,
            service.searchSessions({
              search: url.searchParams.get("search") ?? undefined,
              archived: url.searchParams.get("archived") ?? undefined,
              status: url.searchParams.get("status") ?? undefined,
              cursor: url.searchParams.get("cursor") ?? undefined,
              limit: url.searchParams.has("limit")
                ? Number(url.searchParams.get("limit"))
                : undefined,
            }),
          );
          return true;
        }
        if (method === "GET" && isChildren) {
          json(
            response,
            200,
            service.listChildSessions(id, {
              before: url.searchParams.get("before") ?? undefined,
              limit: url.searchParams.has("limit")
                ? Number(url.searchParams.get("limit"))
                : undefined,
            }),
          );
          return true;
        }
        if (method === "POST" && isChildren) {
          json(
            response,
            202,
            await service.admitChildSession(id, (await body(request)) as AgentChildSessionInput),
          );
          return true;
        }
        if (method === "GET" && area === "sessions" && action === "history" && parts.length === 3) {
          json(
            response,
            200,
            service.history(id, {
              before: url.searchParams.get("before") ?? undefined,
              limit: url.searchParams.has("limit")
                ? Number(url.searchParams.get("limit"))
                : undefined,
            }),
          );
          return true;
        }
        if (method === "GET" && area === "sessions" && action === "export" && parts.length === 3) {
          const exported = service.exportSession(id);
          response.setHeader(
            "Content-Disposition",
            `attachment; filename="agent-session-${exported.session.id}.json"`,
          );
          json(response, 200, exported);
          return true;
        }
        if (method === "GET" && area === "sessions" && parts.length === 2) {
          json(response, 200, await service.sessionDetail(id));
          return true;
        }
        if (method === "POST" && area === "sessions" && parts.length === 1) {
          json(
            response,
            201,
            await service.createSession((await body(request)) as AgentSessionInput),
          );
          return true;
        }
        if (method === "POST" && area === "sessions" && action === "runs" && parts.length === 3) {
          json(response, 202, await service.admitRun(id, (await body(request)) as AgentRunInput));
          return true;
        }
        if (method === "POST" && area === "sessions" && action === "models" && parts.length === 3) {
          json(
            response,
            200,
            await service.sessionModels(id, (await body(request)) as AgentSessionModelsInput),
          );
          return true;
        }
        if (method === "PATCH" && area === "sessions" && parts.length === 2) {
          json(
            response,
            200,
            service.updateSession(
              id,
              (await body(request)) as Parameters<AgentService["updateSession"]>[1],
            ),
          );
          return true;
        }
        if (method === "DELETE" && area === "sessions" && parts.length === 2) {
          json(
            response,
            200,
            service.deleteSession(id, (await body(request)) as AgentSessionDeleteInput),
          );
          return true;
        }
        if (method === "GET" && area === "runs" && parts.length === 2) {
          const run = service.journal.get("run", id);
          if (!run) throw new AgentError("RUN_NOT_FOUND", "That run was not found.", 404);
          json(response, 200, run);
          return true;
        }
        if (method === "PATCH" && area === "runs" && parts.length === 2) {
          json(
            response,
            200,
            service.editQueuedRun(
              id,
              (await body(request)) as Parameters<AgentService["editQueuedRun"]>[1],
            ),
          );
          return true;
        }
        if (method === "POST" && area === "runs" && action === "retry" && parts.length === 3) {
          json(response, 202, await service.retryRun(id, await body(request)));
          return true;
        }
        if (method === "POST" && area === "runs" && action === "cancel" && parts.length === 3) {
          recordInput(await body(request), ["requestId"]);
          json(response, 200, service.cancelRun(id));
          return true;
        }
        if (
          method === "POST" &&
          area === "attention" &&
          action === "answer" &&
          parts.length === 3
        ) {
          json(
            response,
            200,
            service.answerAttention(id, (await body(request)) as AgentAnswerInput),
          );
          return true;
        }
        if (method === "GET" && area === "admissions" && parts.length === 2) {
          const operation = url.searchParams.get("operation") ?? "run";
          if (
            ![
              "session",
              "session_models",
              "child_session",
              "run",
              "tool",
              "answer",
              "session_update",
              "session_delete",
              "attachment",
              "attachment_delete",
              "proposal.apply",
              "proposal.reject",
            ].includes(operation)
          )
            throw new AgentError("INVALID_OPERATION", "Unknown admission operation.");
          json(
            response,
            200,
            service.journal.admissionStatus(operation, boundedString(id, "requestId", 128)),
          );
          return true;
        }
        if (method === "POST" && area === "attachments" && parts.length === 1) {
          json(
            response,
            201,
            await service.captureAttachment((await body(request)) as AgentDiagramAttachmentInput),
          );
          return true;
        }
        if (method === "GET" && area === "attachments" && parts.length === 2) {
          json(response, 200, service.attachment(id));
          return true;
        }
        if (method === "DELETE" && area === "attachments" && parts.length === 2) {
          json(
            response,
            200,
            service.deleteAttachment(id, (await body(request)) as AgentAttachmentDeleteInput),
          );
          return true;
        }
        if (method === "POST" && area === "context" && id === "preview" && parts.length === 2) {
          json(
            response,
            200,
            await service.previewContext((await body(request)) as AgentContextPreviewInput),
          );
          return true;
        }
        if (area === "proposals") {
          if (!proposals)
            throw new AgentError(
              "PROPOSALS_UNAVAILABLE",
              "Prepared change review is unavailable.",
              503,
            );
          if (method === "GET" && parts.length === 1) {
            json(response, 200, {
              proposals: await proposals.list({
                sessionId: url.searchParams.get("sessionId") ?? undefined,
              }),
            });
            return true;
          }
          if (method === "GET" && parts.length === 2) {
            json(
              response,
              200,
              await proposals.detail(id, {
                offset: url.searchParams.has("offset")
                  ? Number(url.searchParams.get("offset"))
                  : undefined,
                limit: url.searchParams.has("limit")
                  ? Number(url.searchParams.get("limit"))
                  : undefined,
                maxBytes: url.searchParams.has("maxBytes")
                  ? Number(url.searchParams.get("maxBytes"))
                  : undefined,
              }),
            );
            return true;
          }
          if (method === "GET" && action === "overlay" && parts.length === 3) {
            if (!proposals.overlay)
              throw new AgentError(
                "PROPOSAL_OVERLAY_UNAVAILABLE",
                "This host cannot inspect a proposal overlay.",
                503,
              );
            json(response, 200, await proposals.overlay(id));
            return true;
          }
          if (method === "POST" && action === "apply" && parts.length === 3) {
            json(
              response,
              200,
              await proposals.apply(
                id,
                (await body(request)) as Parameters<AgentProposalController["apply"]>[1],
              ),
            );
            return true;
          }
          if (method === "POST" && action === "reject" && parts.length === 3) {
            json(
              response,
              200,
              await proposals.reject(
                id,
                (await body(request)) as Parameters<AgentProposalController["reject"]>[1],
              ),
            );
            return true;
          }
          if (method === "POST" && action === "reconcile" && parts.length === 3) {
            recordInput(await body(request), []);
            json(response, 200, await proposals.reconcile(id));
            return true;
          }
        }
        if (method === "GET" && area === "tools" && parts.length === 1) {
          json(
            response,
            200,
            service.dependencies.tools
              ? await service.dependencies.tools.list()
              : { tools: [], complete: false, errors: ["No MCP provider is configured."] },
          );
          return true;
        }
        if (method === "POST" && area === "tool-invocations" && parts.length === 1) {
          json(
            response,
            202,
            await service.invokeTool((await body(request)) as AgentToolCallInput),
          );
          return true;
        }
        if (method === "GET" && area === "tool-invocations") {
          if (parts.length === 1) {
            const snapshot = service.snapshot();
            json(response, 200, {
              toolInvocations: snapshot.toolInvocations,
              sequence: snapshot.sequence,
              truncated: snapshot.truncated,
            });
            return true;
          }
          if (parts.length === 2) {
            const call = service.journal.get("tool", id);
            if (!call)
              throw new AgentError("TOOL_CALL_NOT_FOUND", "That direct call was not found.", 404);
            json(response, 200, call);
            return true;
          }
        }
        if (method === "GET" && area === "profiles" && parts.length === 1) {
          const profiles = service.dependencies.catalogs?.profiles
            ? await service.dependencies.catalogs.profiles()
            : service.dependencies.profiles;
          json(response, 200, { profiles });
          return true;
        }
        if (method === "GET" && area === "skill-sets" && parts.length === 1) {
          json(response, 200, { skillSets: service.dependencies.skillSets ?? [] });
          return true;
        }
        if (method === "POST" && area === "profiles" && action === "probe" && parts.length === 3) {
          recordInput(await body(request), []);
          if (!service.dependencies.catalogs?.probe)
            throw new AgentError("PROBE_UNAVAILABLE", "Runtime probing is unavailable.", 503);
          json(response, 200, await service.dependencies.catalogs.probe(id));
          return true;
        }
        if (method === "GET" && area === "skills") {
          const profileId = url.searchParams.get("profileId") ?? undefined;
          if (parts.length === 1) {
            json(response, 200, {
              skills: (await service.dependencies.catalogs?.skills?.(profileId)) ?? [],
            });
            return true;
          }
          if (parts.length === 2) {
            if (!service.dependencies.catalogs?.skill)
              throw new AgentError("SKILL_UNAVAILABLE", "Skill content is unavailable.", 404);
            json(response, 200, await service.dependencies.catalogs.skill(id, profileId));
            return true;
          }
        }
        if (
          method === "POST" &&
          area === "definitions" &&
          action === undefined &&
          id === "validate" &&
          parts.length === 2
        ) {
          if (!service.dependencies.catalogs?.definitions)
            throw new AgentError(
              "DEFINITIONS_UNAVAILABLE",
              "ADP definition inspection is unavailable.",
              503,
            );
          // JSON escaping can enlarge the UI's bounded 128 KiB source text severalfold.
          // The importer independently bounds the decoded definition, including file bindings.
          json(
            response,
            200,
            await service.dependencies.catalogs.definitions(await body(request, 1024 * 1024)),
          );
          return true;
        }
        if (method === "GET" && area === "messages" && parts.length === 2) {
          const message = service.journal.get("message", id);
          if (!message)
            throw new AgentError("MESSAGE_NOT_FOUND", "That message was not found.", 404);
          json(response, 200, message);
          return true;
        }
        throw new AgentError(
          "AGENT_ROUTE_NOT_FOUND",
          "That editor agent API route was not found.",
          404,
        );
      } catch (error) {
        if (!response.headersSent) {
          if (error instanceof AgentError) {
            json(response, error.status, { error: { code: error.code, message: error.message } });
          } else if (error instanceof AcpError) {
            // Peer-supplied provider text is diagnostic, not public copy:
            // keep the controlled code, replace the message (DIA-07).
            json(response, 500, {
              error: { code: error.code, message: "The agent provider reported an error." },
            });
          } else {
            // Unexpected failures get the same generic public shape as the
            // main API; internal messages and paths stay server-side (DIA-07).
            const failure = publicError(error);
            json(response, failure.status, {
              error: { code: failure.error.code, message: failure.error.message },
            });
          }
        } else response.end();
      }
      return true;
    },
    get bootstrapCode() {
      return code;
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      if (regeneration) clearInterval(regeneration);
      for (const response of streams) response.end();
      streams.clear();
      await service.close();
    },
  };
}
