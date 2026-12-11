import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { OpenCodeVersion } from "../adapters/opencode.ts";
import { discoverAgentConfig } from "../auto-discovery.ts";
import { AgentError, type AgentProfile, type AgentProfileSummary } from "../contracts.ts";

const executableName = (name: string) => (process.platform === "win32" ? `${name}.exe` : name);
async function executable(directory: string, name: string) {
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, executableName(name));
  await writeFile(filename, "discovery fixture; probes are injected");
  await chmod(filename, 0o700);
  return realpath(filename);
}
const ready = (profile: AgentProfile, version = "2.4.4"): AgentProfileSummary => ({
  id: profile.id,
  label: profile.label,
  available: true,
  policy: "runtime",
  version,
  capabilities: { loadSession: true, mcpCapabilities: { http: true } },
});
const detectV2 = async (): Promise<OpenCodeVersion> => ({ version: "2.4.4", major: 2 });

test("auto discovery is finite, does not install or write configuration, and yields no config without supported commands", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-empty-"));
  try {
    await executable(directory, "unrelated-agent");
    const before = await readdir(directory);
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: detectV2,
      probe: async () => {
        throw new Error("No runtime should be launched.");
      },
    });
    assert.equal(result.config, undefined);
    assert.deepEqual(result.summaries, []);
    assert.deepEqual(
      result.diagnostics.map((item) => [item.candidate, item.status]),
      [
        ["opencode2", "missing"],
        ["opencode", "missing"],
      ],
    );
    assert.deepEqual(await readdir(directory), before);
    await executable(directory, "opencode");
    const emptyPath = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: "" },
      detectVersion: detectV2,
      probe: async () => {
        throw new Error("Empty PATH must not search the project.");
      },
    });
    assert.equal(emptyPath.config, undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("auto profiles use canonical commands, stable IDs and actual negotiated versions, with normal configuration defaults", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-both-"));
  try {
    const first = await executable(directory, "opencode2"),
      second = await executable(directory, "opencode");
    const calls: AgentProfile[] = [];
    const versions: string[] = [];
    const detectVersion = async (profile: AgentProfile): Promise<OpenCodeVersion> => {
      versions.push(profile.command);
      return profile.command === first
        ? { version: "1.19.6", major: 1 }
        : { version: "2.4.4", major: 2 };
    };
    const probe = async (
      profile: AgentProfile,
      _root: string,
      _signal?: AbortSignal,
      knownVersion?: OpenCodeVersion,
    ) => {
      assert.ok(knownVersion);
      calls.push(profile);
      return ready(profile, knownVersion.version);
    };
    const options = {
      projectRoot: directory,
      env: { PATH: directory, EXAMPLE_SECRET: "not-copied" },
      detectVersion,
      probe,
    };
    const result = await discoverAgentConfig(options);
    assert.ok(result.config);
    assert.equal(calls.length, 2);
    assert.deepEqual(versions, [first, second]);
    assert.deepEqual(
      calls.map((profile) => profile.command),
      [first, second],
      "actual version order wins when executable names are inverted",
    );
    assert.deepEqual(
      result.config.profiles.map((profile) => profile.command),
      [first, second],
    );
    assert.deepEqual(
      result.summaries.map((summary) => summary.version),
      ["1.19.6", "2.4.4"],
    );
    assert.deepEqual(
      result.config.profiles.map((profile) => profile.args),
      [["acp"], ["acp"]],
    );
    assert.ok(result.config.profiles.every((profile) => !profile.env && !profile.adp));
    assert.equal(result.config.defaultChangePolicy, "runtime");
    assert.deepEqual(result.config.mcpServers, []);
    assert.deepEqual(result.config.skillSets, []);
    assert.deepEqual(result.config.scheduler, {
      maxActiveRuns: 2,
      maxQueuedRuns: 100,
      maxQueuedPerSession: 20,
    });
    assert.equal(result.config.stateDirectory, undefined);
    const repeated = await discoverAgentConfig(options);
    assert.deepEqual(repeated.config?.profiles, result.config.profiles);
    assert.deepEqual(
      result.summaries.map((summary) => summary.id),
      result.config.profiles.map((profile) => profile.id),
    );
    assert.equal(JSON.stringify(result).includes("not-copied"), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("all versions are detected once before serial v1 then v2 initialization touches shared native state", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-shared-state-"));
  try {
    const v2 = await executable(directory, "opencode2"),
      v1 = await executable(directory, "opencode");
    const versionCalls: string[] = [],
      events: string[] = [];
    let completedVersions = 0,
      active = 0,
      sessionTable = false;
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: async (profile) => {
        versionCalls.push(profile.command);
        await new Promise((resolve) => setTimeout(resolve, profile.command === v2 ? 10 : 1));
        completedVersions++;
        return profile.command === v1
          ? { version: "1.19.6", major: 1 }
          : { version: "2.4.4", major: 2 };
      },
      probe: async (profile, _root, _signal, knownVersion) => {
        assert.ok(knownVersion);
        assert.equal(completedVersions, 2);
        assert.equal(active, 0, "ACP processes must never overlap on the shared database");
        active++;
        events.push(`start-v${knownVersion.major}`);
        try {
          if (knownVersion.major === 2)
            assert.equal(
              sessionTable,
              true,
              "v1 must establish its native schema before cold v2 startup",
            );
          await new Promise((resolve) => setTimeout(resolve, 10));
          if (knownVersion.major === 1) sessionTable = true;
          return ready(profile, knownVersion.version);
        } finally {
          active--;
          events.push(`stop-v${knownVersion.major}`);
        }
      },
    });
    assert.deepEqual(versionCalls, [v2, v1]);
    assert.deepEqual(events, ["start-v1", "stop-v1", "start-v2", "stop-v2"]);
    assert.deepEqual(
      result.config?.profiles.map((profile) => profile.command),
      [v2, v1],
      "display order must remain stable",
    );
    assert.deepEqual(
      result.summaries.map((summary) => summary.version),
      ["2.4.4", "1.19.6"],
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("version failures exclude only the failed candidate and never initialize an unsupported executable", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-version-failure-"));
  try {
    const healthy = await executable(directory, "opencode2");
    await executable(directory, "opencode");
    const initialized: string[] = [];
    const probe = async (profile: AgentProfile) => {
      initialized.push(profile.command);
      return ready(profile);
    };
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      probe,
      detectVersion: async (profile) => {
        if (profile.command === healthy) return detectV2();
        throw new AgentError("AGENT_VERSION_UNAVAILABLE", "private version output");
      },
    });
    assert.deepEqual(initialized, [healthy]);
    assert.equal(result.config?.profiles.length, 1);
    assert.match(
      result.diagnostics.find((item) => item.candidate === "opencode")?.message ?? "",
      /Version probe failed \(AGENT_VERSION_UNAVAILABLE\)/,
    );
    assert.equal(JSON.stringify(result).includes("private version output"), false);
    initialized.length = 0;
    const unsupported = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      probe,
      detectVersion: async () => ({ version: "3.0.0", major: 2 }),
    });
    assert.deepEqual(initialized, []);
    assert.equal(unsupported.config, undefined);
    assert.ok(
      unsupported.diagnostics.every((item) => item.message.includes("AGENT_VERSION_UNSUPPORTED")),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("cancellation after version detection prevents the initialization stage", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-stage-abort-"));
  try {
    await executable(directory, "opencode2");
    await executable(directory, "opencode");
    const controller = new AbortController();
    let detected = 0,
      initialized = 0;
    await assert.rejects(
      discoverAgentConfig({
        projectRoot: directory,
        env: { PATH: directory },
        signal: controller.signal,
        detectVersion: async () => {
          detected++;
          if (detected === 2) controller.abort();
          return detectV2();
        },
        probe: async (profile) => {
          initialized++;
          return ready(profile);
        },
      }),
      { name: "AbortError" },
    );
    assert.equal(detected, 2);
    assert.equal(initialized, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("symlink aliases are probed once and share one generated profile", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-alias-"));
  try {
    const binary = await executable(directory, "opencode2");
    await symlink(binary, path.join(directory, executableName("opencode")));
    let count = 0;
    let versionCount = 0;
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: [directory, directory].join(path.delimiter) },
      detectVersion: async () => {
        versionCount++;
        return detectV2();
      },
      probe: async (profile) => {
        count++;
        return ready(profile);
      },
    });
    assert.equal(versionCount, 1);
    assert.equal(count, 1);
    assert.equal(result.config?.profiles.length, 1);
    assert.equal(result.config?.profiles[0].command, binary);
    assert.ok(
      result.diagnostics.some(
        (item) => item.candidate === "opencode" && item.status === "duplicate",
      ),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("PATH precedence is preserved and a broken first executable is not replaced by a shadowed installation", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-precedence-"));
  try {
    const first = await executable(path.join(directory, "first"), "opencode");
    await executable(path.join(directory, "second"), "opencode");
    const calls: string[] = [];
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: ["./first", "./second"].join(path.delimiter) },
      detectVersion: detectV2,
      probe: async (profile) => {
        calls.push(profile.command);
        return {
          ...ready(profile),
          available: false,
          error: "Runtime probe failed (ACP_INVALID_FRAME).",
        };
      },
    });
    assert.deepEqual(calls, [first]);
    assert.equal(result.config, undefined);
    assert.match(
      result.diagnostics.find((item) => item.status === "unavailable")?.message ?? "",
      /ACP_INVALID_FRAME/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("failed or unsupported probes are excluded without discarding another ready agent", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-failure-"));
  try {
    const healthy = await executable(directory, "opencode2");
    await executable(directory, "opencode");
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: detectV2,
      probe: async (profile) => {
        if (profile.command === healthy) return ready(profile);
        throw new AgentError("ACP_PROTOCOL_UNSUPPORTED", "private diagnostic payload");
      },
    });
    assert.equal(result.config?.profiles.length, 1);
    assert.equal(result.config?.profiles[0].command, healthy);
    assert.match(
      result.diagnostics.find((item) => item.status === "unavailable")?.message ?? "",
      /ACP_PROTOCOL_UNSUPPORTED/,
    );
    assert.equal(JSON.stringify(result).includes("private diagnostic payload"), false);
    const unsupported = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: detectV2,
      probe: async (profile) => ready(profile, "3.0.0"),
    });
    assert.equal(unsupported.config, undefined);
    assert.equal(unsupported.summaries.length, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("auto discovery bounds initialization time and aborts the owned probe", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-timeout-"));
  try {
    await executable(directory, "opencode");
    let aborted = false;
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: detectV2,
      probeTimeoutMs: 100,
      probe: (profile, _root, signal) =>
        new Promise((resolve) => {
          signal?.addEventListener(
            "abort",
            () => {
              aborted = true;
              resolve({ ...ready(profile), available: false });
            },
            { once: true },
          );
        }),
    });
    assert.equal(aborted, true);
    assert.equal(result.config, undefined);
    assert.ok(result.diagnostics.some((item) => item.status === "timeout"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("timed out discovery waits for the full owned process cleanup window", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-cleanup-"));
  let cleanup: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  try {
    await executable(directory, "opencode");
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: detectV2,
      probeTimeoutMs: 100,
      probe: (profile, _root, signal) =>
        new Promise((resolve) => {
          signal?.addEventListener(
            "abort",
            () => {
              // AcpConnection can need up to 2500 ms to close, escalate, and reap.
              cleanup = setTimeout(() => {
                stopped = true;
                resolve({ ...ready(profile), available: false });
              }, 2250);
            },
            { once: true },
          );
        }),
    });
    assert.equal(stopped, true, "discovery must await the owned probe cleanup before returning");
    assert.equal(result.config, undefined);
    assert.ok(result.diagnostics.some((item) => item.status === "timeout"));
  } finally {
    clearTimeout(cleanup);
    await rm(directory, { recursive: true, force: true });
  }
});

test("unconfirmed cleanup prevents another ACP process from starting on shared native state", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-cleanup-block-"));
  try {
    await executable(directory, "opencode2");
    await executable(directory, "opencode");
    let initialized = 0;
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: directory },
      detectVersion: detectV2,
      probeTimeoutMs: 100,
      probe: () => {
        initialized++;
        return new Promise<AgentProfileSummary>(() => undefined);
      },
    });
    assert.equal(initialized, 1);
    assert.equal(result.config, undefined);
    assert.ok(
      result.diagnostics.some(
        (item) =>
          item.status === "timeout" && item.message.includes("cleanup could not be confirmed"),
      ),
    );
    assert.ok(
      result.diagnostics.some(
        (item) =>
          item.status === "unavailable" && item.message.includes("previous probe did not stop"),
      ),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("cancellation is propagated and never mistaken for a successful empty discovery", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-abort-"));
  try {
    await executable(directory, "opencode");
    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    await assert.rejects(
      discoverAgentConfig({
        projectRoot: directory,
        env: { PATH: directory },
        detectVersion: detectV2,
        signal: alreadyAborted.signal,
      }),
      { name: "AbortError" },
    );
    const controller = new AbortController();
    let stopped = false;
    await assert.rejects(
      discoverAgentConfig({
        projectRoot: directory,
        env: { PATH: directory },
        detectVersion: detectV2,
        signal: controller.signal,
        probe: (profile, _root, signal) =>
          new Promise((resolve) => {
            signal?.addEventListener(
              "abort",
              () => {
                stopped = true;
                resolve({ ...ready(profile), available: false });
              },
              { once: true },
            );
            controller.abort();
          }),
      }),
      { name: "AbortError" },
    );
    assert.equal(stopped, true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("oversized discovery inputs are bounded without launching a candidate", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "agent-auto-budget-"));
  try {
    const result = await discoverAgentConfig({
      projectRoot: directory,
      env: { PATH: "x".repeat(65_537) },
      detectVersion: detectV2,
      probe: async () => {
        throw new Error("Must not launch");
      },
    });
    assert.equal(result.config, undefined);
    assert.equal(result.diagnostics[0].status, "limited");
    await assert.rejects(
      discoverAgentConfig({
        projectRoot: directory,
        detectVersion: detectV2,
        probeTimeoutMs: Number.POSITIVE_INFINITY,
      }),
      /timeout/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
