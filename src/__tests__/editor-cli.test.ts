import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentConfig, VoiceProviderConfig } from "#diagram/agent/contracts.js";
import { runEditor, withCliVoiceProviders } from "../editor-cli.ts";

const provider = "kind=command;command=whisper";

test("--voice-provider requires an agent mode", async () => {
  await expect(runEditor(["--voice-provider", provider, "--port", "invalid"])).rejects.toThrow(
    "--voice-provider requires --agent auto or --agent-config <file>.",
  );
});

for (const flag of ["--voice-actions", "--no-voice-actions"]) {
  test(`${flag} is rejected as an unknown option`, async () => {
    await expect(runEditor([flag])).rejects.toMatchObject({
      code: "ERR_PARSE_ARGS_UNKNOWN_OPTION",
    });
  });
}

for (const flag of ["--voice", "--no-voice"]) {
  test(`${flag} requires an agent mode`, async () => {
    await expect(runEditor([flag])).rejects.toThrow(
      "--voice requires --agent auto or --agent-config <file>.",
    );
  });
}

test("--voice conflicts with --no-voice", async () => {
  await expect(runEditor(["--agent", "auto", "--voice", "--no-voice"])).rejects.toThrow(
    "Choose either --voice or --no-voice.",
  );
});

for (const flag of ["--voice-modifiers", "--no-voice-modifiers"]) {
  test(`${flag} requires an agent mode`, async () => {
    await expect(runEditor([flag, "--port", "invalid"])).rejects.toThrow(
      `${flag} requires --agent auto or --agent-config <file>.`,
    );
  });
}

test("voice modifier flags are mutually exclusive", async () => {
  await expect(
    runEditor([
      "--agent",
      "auto",
      "--voice-modifiers",
      "--no-voice-modifiers",
      "--port",
      "invalid",
    ]),
  ).rejects.toThrow("Choose either --voice-modifiers or --no-voice-modifiers.");
});

test("--voice-provider conflicts with --no-voice", async () => {
  await expect(
    runEditor(["--agent", "auto", "--no-voice", "--voice-provider", provider, "--port", "invalid"]),
  ).rejects.toThrow("Choose either --voice-provider or --no-voice.");
});

test("--agent auto rejects malformed voice provider specs before startup", async () => {
  await expect(
    runEditor([
      "--agent",
      "auto",
      "--voice",
      "--voice-provider",
      provider,
      "--voice-provider",
      "{",
      "--port",
      "invalid",
    ]),
  ).rejects.toMatchObject({
    code: "AGENT_CONFIG_INVALID",
    message: expect.stringContaining("Invalid JSON"),
  });
});

test("CLI voice providers replace configured providers without changing voice settings", () => {
  const voiceToText: NonNullable<AgentConfig["voiceToText"]> = {
    enabled: false,
    modifiers: true,
    providers: [{ kind: "command", command: "configured" }],
  };
  const config: AgentConfig = {
    version: 1,
    enabled: true,
    profiles: [],
    mcpServers: [],
    scheduler: { maxActiveRuns: 2, maxQueuedRuns: 100, maxQueuedPerSession: 20 },
    defaultChangePolicy: "runtime",
    voiceToText,
  };
  const providers: VoiceProviderConfig[] = [{ kind: "command", command: "whisper" }];

  expect(withCliVoiceProviders(config, providers)).toEqual({
    ...config,
    voiceToText: { enabled: false, modifiers: true, providers },
  });
  expect(config.voiceToText).toEqual({
    enabled: false,
    modifiers: true,
    providers: [{ kind: "command", command: "configured" }],
  });
});

test("--agent auto still requires a loopback host without the security opt-out", async () => {
  await expect(runEditor(["--agent", "auto", "--host", "0.0.0.0"])).rejects.toThrow(
    "--agent auto requires --host 127.0.0.1, localhost, or ::1.",
  );
});

test("--no-security-restrictions is accepted and reaches port validation", async () => {
  await expect(
    runEditor([
      "--agent",
      "auto",
      "--host",
      "0.0.0.0",
      "--no-security-restrictions",
      "--port",
      "invalid",
    ]),
  ).rejects.toThrow("--port must be an integer from 0 to 65535.");
});

test("--no-security-restrictions bypasses the loopback gate and warns before startup", async () => {
  const directory = mkdtempSync(join(tmpdir(), "dot-local-editor-cli-"));
  const projectFile = join(directory, "project-file");
  writeFileSync(projectFile, "not a directory");
  const written: string[] = [];
  const stderr = spyOn(process.stderr, "write").mockImplementation((chunk) => {
    written.push(String(chunk));
    return true;
  });
  let error: unknown;
  try {
    await runEditor([
      "--agent",
      "auto",
      "--host",
      "0.0.0.0",
      "--no-security-restrictions",
      "--project",
      projectFile,
    ]);
  } catch (caught) {
    error = caught;
  } finally {
    stderr.mockRestore();
    rmSync(directory, { recursive: true, force: true });
  }
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).not.toContain("--agent auto requires --host");
  expect(written.join("")).toContain("WARNING");
  expect(written.join("")).toContain("--no-security-restrictions");
});
