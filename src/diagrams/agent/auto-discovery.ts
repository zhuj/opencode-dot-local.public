import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { OpenCodeVersion } from "./adapters/opencode.ts";
import {
  type AgentConfig,
  AgentError,
  type AgentProfile,
  type AgentProfileSummary,
} from "./contracts.ts";
import { parseAgentConfig, parseAgentProfile } from "./profile-config.ts";

/** These are the installed commands supported by the current runtime adapter. */
export const AUTO_AGENT_COMMANDS = ["opencode2", "opencode"] as const;
export type AutoAgentCommand = (typeof AUTO_AGENT_COMMANDS)[number];
export interface AgentDiscoveryDiagnostic {
  candidate: AutoAgentCommand | "PATH";
  status: "ready" | "missing" | "duplicate" | "unavailable" | "timeout" | "limited";
  message: string;
  command?: string;
  profileId?: string;
  version?: string;
}
export interface AgentAutoDiscovery {
  /** No supported ACP peer was found when config is absent. */
  config?: AgentConfig;
  /** Completed initialization probes, for seeding the host without probing twice. */
  summaries: AgentProfileSummary[];
  diagnostics: AgentDiscoveryDiagnostic[];
}
type Probe = (
  profile: AgentProfile,
  projectRoot: string,
  signal?: AbortSignal,
  knownVersion?: OpenCodeVersion,
) => Promise<AgentProfileSummary>;
type VersionDetector = (
  profile: AgentProfile,
  projectRoot: string,
  signal?: AbortSignal,
) => Promise<OpenCodeVersion>;
export interface AgentAutoDiscoveryOptions {
  projectRoot: string;
  /** PATH lookup environment only; inherited runtime secrets are never copied into generated profiles. */
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  probeTimeoutMs?: number;
  detectVersion?: VersionDetector;
  probe?: Probe;
}

const MAX_PATH_ENTRIES = 128;
const MAX_PATH_BYTES = 64 * 1024;
// Cover AcpConnection's 1500 ms EOF grace + 500 ms TERM + 500 ms KILL wait.
const STOP_GRACE_MS = 3000;
const cleanMessage = (message: string) => message.replace(/\s+/g, " ").trim().slice(0, 320);

async function findExecutable(
  name: AutoAgentCommand,
  directories: string[],
  projectRoot: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  // Only native executables are admitted on Windows; .cmd/.bat would require a shell.
  const names = process.platform === "win32" ? [`${name}.exe`, name] : [name];
  for (const directory of directories)
    for (const filename of names) {
      signal?.throwIfAborted();
      try {
        const command = await realpath(path.resolve(projectRoot, directory, filename));
        if (!(await stat(command)).isFile()) continue;
        await access(command, process.platform === "win32" ? constants.F_OK : constants.X_OK);
        return command;
      } catch {
        /* Continue normal PATH lookup past missing or non-executable entries. */
      }
    }
  return undefined;
}

async function waitForProbeStop(pending: Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending.then(
        () => true,
        () => true,
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), STOP_GRACE_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function probeCandidate(
  profile: AgentProfile,
  projectRoot: string,
  knownVersion: OpenCodeVersion,
  probe: Probe,
  timeoutMs: number,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let aborted: (() => void) | undefined;
  const stopped = new Promise<{ stopped: true }>((resolve) => {
    aborted = () => resolve({ stopped: true });
    controller.signal.addEventListener("abort", aborted, { once: true });
  });
  const pending = Promise.resolve().then(() => {
    controller.signal.throwIfAborted();
    return probe(profile, projectRoot, controller.signal, knownVersion);
  });
  try {
    const result = await Promise.race([pending.then((summary) => ({ summary })), stopped]);
    if ("stopped" in result) {
      const cleanupComplete = await waitForProbeStop(pending);
      signal?.throwIfAborted();
      return { timedOut, summary: undefined, cleanupComplete };
    }
    signal?.throwIfAborted();
    return { timedOut, summary: result.summary, cleanupComplete: true };
  } catch (error) {
    signal?.throwIfAborted();
    const code = error instanceof AgentError ? error.code : "AGENT_PROBE_FAILED";
    return {
      timedOut,
      cleanupComplete: true,
      summary: {
        id: profile.id,
        label: profile.label,
        available: false,
        policy: "runtime",
        error: `Runtime probe failed (${code}).`,
      } satisfies AgentProfileSummary,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    if (aborted) controller.signal.removeEventListener("abort", aborted);
  }
}

/** Opt-in, bounded discovery. It never writes config, installs software, creates a session or sends a prompt. */
export async function discoverAgentConfig(
  options: AgentAutoDiscoveryOptions,
): Promise<AgentAutoDiscovery> {
  options.signal?.throwIfAborted();
  const timeoutMs = options.probeTimeoutMs ?? 15_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000)
    throw new AgentError(
      "AGENT_DISCOVERY_CONFIG",
      "Automatic discovery timeout must be between 100 and 60000 ms.",
    );
  const projectRoot = await realpath(options.projectRoot);
  options.signal?.throwIfAborted();
  const diagnostics: AgentDiscoveryDiagnostic[] = [];
  const environment = options.env ?? process.env;
  const pathValue =
    environment.PATH ?? (process.platform === "win32" ? environment.Path : undefined) ?? "";
  if (Buffer.byteLength(pathValue) > MAX_PATH_BYTES) {
    return {
      summaries: [],
      diagnostics: [
        {
          candidate: "PATH",
          status: "limited",
          message:
            "PATH exceeds the automatic discovery budget; use --agent-config with explicit executable paths.",
        },
      ],
    };
  }
  // Empty entries are deliberately not an implicit search of the project directory.
  const entries = [...new Set(pathValue.split(path.delimiter).filter(Boolean))];
  if (entries.length > MAX_PATH_ENTRIES)
    diagnostics.push({
      candidate: "PATH",
      status: "limited",
      message: `Automatic agent discovery searches only the first ${MAX_PATH_ENTRIES} PATH directories.`,
    });
  const directories = entries.slice(0, MAX_PATH_ENTRIES);
  const seen = new Map<string, AutoAgentCommand>();
  type Candidate = { name: AutoAgentCommand; profile: AgentProfile };
  const candidates: Candidate[] = [];
  for (const name of AUTO_AGENT_COMMANDS) {
    const command = await findExecutable(name, directories, projectRoot, options.signal);
    if (!command) {
      diagnostics.push({
        candidate: name,
        status: "missing",
        message: `${name} was not found on PATH.`,
      });
      continue;
    }
    const alias = seen.get(command);
    if (alias) {
      diagnostics.push({
        candidate: name,
        status: "duplicate",
        command,
        message: `${name} resolves to the same executable as ${alias}; using one profile.`,
      });
      continue;
    }
    seen.set(command, name);
    const identity = createHash("sha256").update(command).digest("hex").slice(0, 12);
    const profile = parseAgentProfile({
      id: `auto-opencode-${identity}`,
      label: `OpenCode (${name})`,
      kind: "opencode",
      command,
      args: ["acp"],
    });
    candidates.push({ name, profile });
  }
  options.signal?.throwIfAborted();
  // --version does not initialize the shared native database. Inspect each binary
  // once before starting ACP; the command name does not identify its major version.
  const detectVersion: VersionDetector =
    options.detectVersion ??
    (async (profile, root, signal) =>
      (await import("./adapters/opencode.ts")).detectOpenCodeVersion(
        profile.command,
        root,
        process.env,
        signal,
      ));
  type DetectedCandidate = Candidate & ({ version: OpenCodeVersion } | { error: string });
  const detected = await Promise.all(
    candidates.map(async (candidate): Promise<DetectedCandidate> => {
      options.signal?.throwIfAborted();
      try {
        // The production detector bounds its subprocess to five seconds.
        const version = await detectVersion(candidate.profile, projectRoot, options.signal);
        options.signal?.throwIfAborted();
        if (
          !version ||
          !/^[12]\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version.version) ||
          Number(version.version.split(".")[0]) !== version.major
        )
          throw new AgentError(
            "AGENT_VERSION_UNSUPPORTED",
            "Expected an OpenCode v1 or v2 version response.",
          );
        return { ...candidate, version };
      } catch (error) {
        options.signal?.throwIfAborted();
        const code = error instanceof AgentError ? error.code : "AGENT_VERSION_UNAVAILABLE";
        return { ...candidate, error: `Version probe failed (${code}).` };
      }
    }),
  );
  options.signal?.throwIfAborted();
  const probe: Probe =
    options.probe ??
    (async (profile, root, signal, knownVersion) =>
      (await import("./adapters/opencode.ts")).probeOpenCodeProfile(
        profile,
        root,
        signal,
        knownVersion,
      ));
  const checked = new Map<string, Awaited<ReturnType<typeof probeCandidate>>>();
  // v1 and v2 share native database state. A cold v2-first or overlapping ACP
  // startup can prevent v1 initialization; finish v1 before starting v2.
  const initializationOrder = detected
    .filter(
      (candidate): candidate is Candidate & { version: OpenCodeVersion } => "version" in candidate,
    )
    .sort((left, right) => left.version.major - right.version.major);
  for (const { profile, version } of initializationOrder) {
    options.signal?.throwIfAborted();
    const result = await probeCandidate(
      profile,
      projectRoot,
      version,
      probe,
      timeoutMs,
      options.signal,
    );
    checked.set(profile.id, result);
    // Never start another native database user beside an unconfirmed probe.
    if (!result.cleanupComplete) break;
  }
  const profiles: AgentProfile[] = [],
    summaries: AgentProfileSummary[] = [];
  // Preserve registry/display order, independent of the safe initialization order.
  for (const candidate of detected) {
    const { name, profile } = candidate;
    const common = { candidate: name, command: profile.command, profileId: profile.id };
    if ("error" in candidate) {
      diagnostics.push({
        ...common,
        status: "unavailable",
        message: `${name}: ${candidate.error}`,
      });
      continue;
    }
    const result = checked.get(profile.id);
    if (!result) {
      diagnostics.push({
        ...common,
        status: "unavailable",
        message: `${name}: ACP initialization was skipped because a previous probe did not stop within its cleanup deadline.`,
      });
      continue;
    }
    const { timedOut, summary, cleanupComplete } = result;
    if (timedOut) {
      diagnostics.push({
        ...common,
        status: "timeout",
        message: `${name}: ACP initialization timed out after ${timeoutMs} ms.${cleanupComplete ? "" : " Probe cleanup could not be confirmed."}`,
      });
      continue;
    }
    const version = candidate.version.version;
    if (!summary?.available || summary.version !== version) {
      diagnostics.push({
        ...common,
        status: "unavailable",
        message: `${name}: ${cleanMessage(summary?.error ?? "A supported OpenCode v1/v2 ACP connection was not established.")}`,
      });
      continue;
    }
    profiles.push(profile);
    const verified: AgentProfileSummary = {
      ...summary,
      id: profile.id,
      label: profile.label,
      policy: "runtime",
    };
    delete verified.error;
    delete verified.fingerprint;
    summaries.push(verified);
    diagnostics.push({
      ...common,
      status: "ready",
      version,
      message: `${name}: OpenCode ${version} is ready over ACP.`,
    });
  }
  options.signal?.throwIfAborted();
  return {
    ...(profiles.length
      ? { config: parseAgentConfig({ version: 1, enabled: true, profiles }) }
      : {}),
    summaries,
    diagnostics,
  };
}
