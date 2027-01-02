import { createHash, randomBytes } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import { createOpenCodeRuntime, probeOpenCodeProfile } from "#diagram/agent/adapters/opencode.js";
import { importAdpDefinition, loadProfileDefinition } from "#diagram/agent/adp-import.js";
import { editorContextAccess } from "#diagram/agent/context.js";
import { editorAttachmentAccess } from "#diagram/agent/context-attachments.js";
import {
  type AgentConfig,
  AgentError,
  type AgentProfile,
  type AgentProfileSummary,
  type AgentToolInput,
} from "#diagram/agent/contracts.js";
import {
  configuredMcpSource,
  EditorMcpBroker,
  type EditorMcpSource,
  type McpToolDefinition,
} from "#diagram/agent/mcp-connections.js";
import { EditorMcpGateway, type EditorToolOrigin } from "#diagram/agent/mcp-gateway.js";
import { discoverOpenCodeMcp } from "#diagram/agent/native-mcp.js";
import { AgentProposalCoordinator } from "#diagram/agent/proposals.js";
import { createAgentService } from "#diagram/agent/service.js";
import { discoverProjectSkills, loadProjectSkill } from "#diagram/agent/skills.js";
import { createVoiceTranscriber, voiceLogLine } from "#diagram/agent/voice-to-text.js";
import { createAgentApi } from "#diagram/server/agent-api.js";
import type { ModelService } from "#diagram/service.js";
import { formatLogMessage } from "../logging.ts";
import { bundledSkills } from "../mcp-skills.ts";

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function canonicalPath(value: string): Promise<string> {
  try {
    return await realpath(value);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const parent = path.dirname(value);
    if (parent === value) throw error;
    return path.join(await canonicalPath(parent), path.basename(value));
  }
}

function contains(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))
  );
}

/** Opt-in application composition: the generic source library has no agent dependencies. */
export async function createEditorAgentHost(options: {
  projectRoot: string;
  storagePaths: string[];
  config: AgentConfig;
  /** Master voice switch override (CLI > config > provider presence). */
  voiceEnabled?: boolean;
  /** Keep non-speech modifiers in dictation (CLI > config > false). */
  voiceModifiersEnabled?: boolean;
  /** Successful startup probes from trusted local discovery, avoiding a second runtime launch. */
  initialProfiles?: readonly AgentProfileSummary[];
  /** Trusted-network opt-out (CLI --no-security-restrictions): keyless agents, no token expiry/rotation or bootstrap codes. */
  securityRestrictionsDisabled?: boolean;
  modelService: ModelService;
  mcpFactory: () => McpServer;
}) {
  const projectRoot = await realpath(options.projectRoot);
  const config = options.config;
  if (!config.enabled)
    throw new AgentError("AGENT_DISABLED", "Agent composition requires an enabled configuration.");
  if (config.defaultChangePolicy !== "runtime")
    throw new AgentError(
      "AGENT_POLICY_UNSUPPORTED",
      "Only native runtime permission policy is supported.",
      409,
    );
  const storagePaths = await Promise.all(
    options.storagePaths.map(async (value) => {
      try {
        return await realpath(value);
      } catch {
        return path.resolve(value);
      }
    }),
  );
  const workspaceId = digest({ projectRoot, storagePaths: storagePaths.sort() });
  const stateRoot =
    config.stateDirectory ??
    path.join(
      process.env.XDG_STATE_HOME ?? path.join(homedir(), ".local/state"),
      "dot-local/editor-agent",
    );
  const journalDirectory = await canonicalPath(
    path.join(path.resolve(projectRoot, stateRoot), workspaceId),
  );
  const protectedRoots = await Promise.all(
    [...storagePaths, path.join(projectRoot, ".local"), path.join(projectRoot, ".cache")].map(
      canonicalPath,
    ),
  );
  if (protectedRoots.some((root) => contains(root, journalDirectory)))
    throw new AgentError(
      "AGENT_STATE_LOCATION",
      "Agent stateDirectory must be outside authoritative storage and project .local/.cache trees.",
    );
  // DIA-06: canonicalization above resolves symlinks, so validate the
  // logical final directory entry before the journal constructor can
  // chmod its target. Intermediate segments are covered by the
  // canonical protected-root check; the final entry must not be a link.
  const logicalJournalDirectory = path.join(path.resolve(projectRoot, stateRoot), workspaceId);
  try {
    const info = await lstat(logicalJournalDirectory);
    if (info.isSymbolicLink())
      throw new AgentError("AGENT_STATE_LOCATION", "Agent state directory must not be a symlink.");
  } catch (error) {
    if (error instanceof AgentError) throw error;
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const journalPath = path.join(journalDirectory, "state.sqlite");
  const profiles = new Map(config.profiles.map((profile) => [profile.id, profile]));
  const native = new Map<string, Awaited<ReturnType<typeof discoverOpenCodeMcp>>>();
  const definitions = new Map<string, Awaited<ReturnType<typeof loadProfileDefinition>>>();
  const allowed = new Map<string, Set<string>>();
  const diagnostics: string[] = [];
  const sources: EditorMcpSource[] = [
    {
      id: "dot-local",
      label: "dot-local · editor source runtime",
      async connect() {
        const [{ Client }, { InMemoryTransport }] = await Promise.all([
          import("@modelcontextprotocol/client"),
          import("@modelcontextprotocol/server"),
        ]);
        const client = new Client({ name: "dot-local-editor-tools", version: "1" });
        const server = options.mcpFactory();
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        try {
          await server.connect(serverTransport);
          await client.connect(clientTransport, { timeout: 15_000 });
        } catch (error) {
          await Promise.allSettled([client.close(), server.close()]);
          throw error;
        }
        return {
          async listTools(cursor) {
            const result = await client.listTools(cursor ? { cursor } : undefined, {
              timeout: 15_000,
            });
            return result as { tools: McpToolDefinition[]; nextCursor?: string };
          },
          callTool(name, args, signal) {
            return client.callTool(
              { name, arguments: args },
              { timeout: 120_000, ...(signal ? { signal } : {}) },
            );
          },
          async close() {
            await Promise.allSettled([client.close(), server.close()]);
          },
        };
      },
    },
  ];
  const explicitIds = new Set(config.mcpServers.map((server) => server.id));
  if (explicitIds.has("dot-local"))
    throw new AgentError(
      "RESERVED_MCP_ID",
      "dot-local is the editor's built-in MCP server; choose another external server ID.",
    );
  for (const server of config.mcpServers) sources.push(configuredMcpSource(server, projectRoot));
  for (const profile of config.profiles) {
    const discovery = await discoverOpenCodeMcp(projectRoot, profile);
    native.set(profile.id, discovery);
    definitions.set(profile.id, await loadProfileDefinition(profile, projectRoot));
    const ids = new Set(["dot-local", ...explicitIds]);
    allowed.set(profile.id, ids);
    diagnostics.push(...discovery.diagnostics.map((message) => `${profile.label}: ${message}`));
    for (const server of discovery.servers) {
      if (server.id === "dot-local" || explicitIds.has(server.id)) continue;
      const entry = discovery.entries.find((candidate) => candidate.id === server.id);
      if (!entry?.delegated) continue;
      const id = `${profile.id}.${server.id}`;
      if (explicitIds.has(id) || sources.some((source) => source.id === id)) {
        throw new AgentError(
          "MCP_ID_CONFLICT",
          `Native MCP identity ${id} conflicts with another connection. Choose a different configured server or profile ID.`,
        );
      }
      sources.push(
        configuredMcpSource(
          { ...server, id, label: `${profile.label} · ${server.label ?? server.id}` },
          projectRoot,
        ),
      );
      ids.add(id);
    }
  }
  const profileFingerprint = (
    profile: AgentProfile,
    discovery: Awaited<ReturnType<typeof discoverOpenCodeMcp>>,
    definitionDigest?: string,
  ) =>
    digest({
      profile,
      native: discovery.entries,
      resolvedNative: discovery.servers,
      external: config.mcpServers,
      definitionDigest,
    });
  const summaries = new Map<string, AgentProfileSummary>();
  const initialProfiles = new Map(options.initialProfiles?.map((summary) => [summary.id, summary]));
  for (const profile of config.profiles) {
    const discovery = native.get(profile.id);
    if (!discovery)
      throw new AgentError("PROFILE_NOT_FOUND", "Runtime discovery was not initialized.");
    const initial = initialProfiles.get(profile.id);
    summaries.set(profile.id, {
      ...(initial?.available
        ? initial
        : { available: false, error: "Not probed. Probe this runtime before starting a session." }),
      id: profile.id,
      label: profile.label,
      policy: "runtime",
      fingerprint: profileFingerprint(
        profile,
        discovery,
        definitions.get(profile.id)?.sourceDigest,
      ),
    });
  }
  const profileSummary = (id: string): AgentProfileSummary => {
    const summary = summaries.get(id);
    if (!summary)
      throw new AgentError("PROFILE_NOT_FOUND", "Runtime summary was not initialized.", 404);
    return summary;
  };
  const selectedProfile = (id?: string): AgentProfile => {
    const profile = profiles.get(id ?? config.profiles[0]?.id ?? "");
    if (!profile)
      throw new AgentError("PROFILE_NOT_FOUND", "Choose a configured runtime profile.", 404);
    return profile;
  };
  const context = editorContextAccess(options.modelService);
  const attachments = editorAttachmentAccess(options.modelService);
  const broker = new EditorMcpBroker(sources, { diagnostics });
  let proposals: AgentProposalCoordinator | undefined;
  const invokeTool = async (
    input: AgentToolInput,
    signal?: AbortSignal,
    origin?: EditorToolOrigin,
  ): Promise<unknown> => {
    let result: unknown;
    try {
      result = await broker.invoke(input, signal);
    } catch (error) {
      try {
        await proposals?.observeFailure({ input, error, ...origin });
      } catch {
        /* Preserve the original uncertain transport outcome; never repeat its write. */
      }
      throw error;
    }
    try {
      await proposals?.observeTool({ input, result, ...origin });
    } catch {
      // The original call may have committed. A failed review registration must
      // never turn it into a retryable tool failure or trigger another write.
      if (result && typeof result === "object" && !Array.isArray(result)) {
        const value = result as Record<string, unknown>;
        return {
          ...value,
          _meta: {
            ...(value._meta && typeof value._meta === "object" ? value._meta : {}),
            "dot-local/editorReview": {
              status: "unavailable",
              message:
                "The original tool result remains authoritative. Its review card could not be recorded; do not repeat a write for this warning.",
            },
          },
        };
      }
    }
    return result;
  };
  const gateway = new EditorMcpGateway(broker, context.read, {
    dotLocalSkills: bundledSkills,
    invokeTool,
  });
  const lifetime = new AbortController();
  const probes = new Map<string, Promise<AgentProfileSummary>>();
  const probe = (id: string): Promise<AgentProfileSummary> => {
    const profile = selectedProfile(id);
    let pending = probes.get(id);
    if (!pending) {
      pending = probeOpenCodeProfile(profile, projectRoot, lifetime.signal)
        .then((result) => {
          const fingerprint = profileSummary(id).fingerprint;
          const summary = { ...result, ...(fingerprint ? { fingerprint } : {}) };
          summaries.set(id, summary);
          return summary;
        })
        .finally(() => probes.delete(id));
      probes.set(id, pending);
    }
    return pending;
  };
  try {
    const service = createAgentService({
      workspaceId,
      journalPath,
      profiles: [...summaries.values()],
      limits: config.scheduler,
      ...(config.skillSets ? { skillSets: config.skillSets } : {}),
      validateContext: context.validate,
      captureContext: attachments.captureContext,
      resolveAttachment: attachments.resolveAttachment,
      validateAttachment: attachments.validateAttachment,
      async createRuntime(session, callbacks, signal, origin, purpose) {
        signal?.throwIfAborted();
        const profile = selectedProfile(session.profileId);
        const discovery = await discoverOpenCodeMcp(projectRoot, profile);
        const definition = await loadProfileDefinition(profile, projectRoot);
        signal?.throwIfAborted();
        const fingerprint = profileFingerprint(profile, discovery, definition?.sourceDigest);
        if (
          !session.profileFingerprint ||
          session.profileFingerprint !== fingerprint ||
          summaries.get(profile.id)?.fingerprint !== fingerprint
        )
          throw new AgentError(
            "PROFILE_CHANGED",
            "This runtime, definition, or native MCP configuration changed. Restart the agent host and start a new session to adopt it.",
            409,
          );
        const grant =
          purpose === "model-discovery"
            ? undefined
            : await gateway.grant(
                session.context,
                allowed.get(profile.id),
                signal,
                origin ? { ...origin, sessionId: session.id } : undefined,
              );
        try {
          signal?.throwIfAborted();
          const runtime = await createOpenCodeRuntime({
            profile,
            cwd: projectRoot,
            mcpServers: grant ? [grant.descriptor] : [],
            ...(session.nativeSessionId ? { nativeSessionId: session.nativeSessionId } : {}),
            ...(signal ? { signal } : {}),
            nativeMcp: discovery,
            ...callbacks,
          });
          // Model discovery starts without a grant, so it does not establish prompt readiness.
          if (grant) {
            const summary = {
              ...profileSummary(profile.id),
              available: true,
              capabilities: runtime.capabilities ?? {},
            };
            delete summary.error;
            summaries.set(profile.id, summary);
          }
          return {
            ...runtime,
            get modelOptions() {
              return runtime.modelOptions ?? null;
            },
            async close() {
              try {
                await runtime.close();
              } finally {
                await grant?.revoke();
              }
            },
          };
        } catch (error) {
          await grant?.revoke();
          throw error;
        }
      },
      tools: { list: () => broker.list(), invoke: invokeTool },
      catalogs: {
        profiles: async () => [...summaries.values()],
        probe,
        skills: (profileId) =>
          discoverProjectSkills(projectRoot, { profile: selectedProfile(profileId) }),
        skill: (id, profileId) =>
          loadProjectSkill(projectRoot, id, { profile: selectedProfile(profileId) }),
        definitions: async (input) => importAdpDefinition(input, config.profiles),
      },
    });
    proposals = new AgentProposalCoordinator({
      source: options.modelService,
      store: service.proposalStore(),
    });
    const announceBootstrapCode = (code: string, expiresAt: number) => {
      const minutes = Math.max(0, Math.round(((expiresAt - Date.now()) / 60_000) * 10) / 10);
      process.stdout.write(
        `Agent workspace bootstrap code: ${code} (paste this into the editor agent panel; expires in ${minutes} minutes)\n`,
      );
    };
    const voice = config.voiceToText
      ? await createVoiceTranscriber(config.voiceToText.providers, {
          projectRoot,
          signal: lifetime.signal,
          onAttemptFailure: ({ operation, providerLabel, kind, failure, detail }) => {
            const label = JSON.stringify(voiceLogLine(providerLabel));
            const message = `[voice] ${operation} provider ${label} (${kind}) failed: ${failure}`;
            const line = formatLogMessage(detail ? `${message} - ${detail}` : message);
            process.stderr.write(`${line}\n`);
          },
          ...(options.voiceEnabled === undefined && config.voiceToText.enabled === undefined
            ? {}
            : { enabled: options.voiceEnabled ?? config.voiceToText.enabled }),
          modifiersEnabled: options.voiceModifiersEnabled ?? config.voiceToText.modifiers ?? false,
        })
      : undefined;
    const api = createAgentApi({
      service,
      proposals,
      token: randomBytes(32).toString("base64url"),
      ...(config.tokenLifetimeMs === undefined
        ? {}
        : { bootstrapLifetimeMs: config.tokenLifetimeMs }),
      onBootstrapCode: announceBootstrapCode,
      ...(options.securityRestrictionsDisabled ? { securityRestrictionsDisabled: true } : {}),
      ...(voice ? { voice } : {}),
    });
    let stopping = false;
    let closing: Promise<void> | undefined;
    let bootstrapPrinted = false;
    return {
      service,
      bootstrapCode: api.bootstrapCode,
      async handle(...args: Parameters<typeof api.handle>): Promise<boolean> {
        if (
          stopping &&
          (args[2].pathname === "/api/agent" || args[2].pathname.startsWith("/api/agent/"))
        ) {
          args[1].writeHead(503, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          });
          args[1].end(
            JSON.stringify({
              error: { code: "AGENT_CLOSING", message: "The agent host is stopping." },
            }),
          );
          return true;
        }
        return (await gateway.handle(...args)) || (await api.handle(...args));
      },
      listening(url: string): void {
        gateway.bind(url);
        service.start();
        if (!bootstrapPrinted && !options.securityRestrictionsDisabled) {
          bootstrapPrinted = true;
          announceBootstrapCode(
            api.bootstrapCode,
            Date.now() + (config.tokenLifetimeMs ?? 10 * 60_000),
          );
        }
      },
      close(): Promise<void> {
        stopping = true;
        closing ??= (async () => {
          lifetime.abort();
          try {
            // Stop admissions and owned runtime/tool work immediately, while
            // keeping the journal available for final source receipt recording.
            await service.quiesce();
            await proposals?.close();
            await api.close();
          } finally {
            await Promise.allSettled([...probes.values()]);
            await gateway.close();
            await broker.close();
          }
        })();
        return closing;
      },
    };
  } catch (error) {
    lifetime.abort();
    await gateway.close();
    await broker.close();
    throw error;
  }
}
