import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createOpenCodeRuntime } from "../adapters/opencode.ts";
import { ADP_SCHEMA_COMMIT, importAdpDefinition, loadProfileDefinition } from "../adp-import.ts";
import provenance from "../adp-schemas/provenance.json" with { type: "json" };
import type { AgentProfile } from "../contracts.ts";
import minimal from "./fixtures/adp-minimal.json" with { type: "json" };

const profile: AgentProfile = {
  id: "local",
  label: "Local",
  kind: "opencode",
  command: "/opt/opencode/bin/opencode",
  args: ["acp"],
};
const source = JSON.stringify(minimal);

test("pinned schemas validate the actual complete ADP fixture and require a trusted launcher-only binding", () => {
  const inspection = importAdpDefinition({ source }, [profile]);
  assert.equal(inspection.schema.valid, true);
  assert.equal(inspection.ready, false);
  assert.equal(inspection.schema.commit, ADP_SCHEMA_COMMIT);
  assert.equal(inspection.source, source);
  assert.equal(inspection.sourceDigest, createHash("sha256").update(source).digest("hex"));
  const bound = importAdpDefinition({ source, profileId: profile.id, launcherOnly: true }, [
    profile,
  ]);
  assert.equal(bound.ready, true);
  assert.equal(bound.binding!.runtimeId, "opencode");
  assert.ok(
    bound.compatibility.some((item) => item.field === "flow" && item.treatment === "preserved"),
  );
  assert.ok(
    bound.diagnostics.some((item) => item.includes("does not establish an ADP conformance")),
  );
  const mismatch = importAdpDefinition({ source, profileId: profile.id, launcherOnly: true }, [
    { ...profile, command: "another-command" },
  ]);
  assert.equal(mismatch.ready, false);
  assert.equal(mismatch.binding!.commandMatches, false);
});

test("schema and YAML failures are distinct from unsupported but valid execution semantics", () => {
  const invalid = importAdpDefinition(
    {
      source: JSON.stringify({ ...minimal, extensions: {} }),
      profileId: profile.id,
      launcherOnly: true,
    },
    [profile],
  );
  assert.equal(invalid.schema.valid, false);
  assert.equal(invalid.ready, false);
  const empty = importAdpDefinition(
    { source: JSON.stringify({ ...minimal, flow: {}, evaluation: {} }) },
    [],
  );
  assert.equal(empty.schema.valid, false);
  assert.throws(() => importAdpDefinition({ source: "id: one\nid: two\n" }, []), /duplicate keys/);
  assert.throws(() => importAdpDefinition({ source: "id: &a one\nname: *a\n" }, []), /aliases/);
  assert.throws(() => importAdpDefinition({ source: "x".repeat(256 * 1024 + 1) }, []), /256 KiB/);
  const docker = {
    ...minimal,
    runtime: { execution: [{ id: "container", backend: "docker", image: "example/agent:1" }] },
  };
  const unsupported = importAdpDefinition(
    { source: JSON.stringify(docker), profileId: profile.id, launcherOnly: true },
    [profile],
  );
  assert.equal(unsupported.schema.valid, true);
  assert.equal(unsupported.ready, false);
  assert.ok(unsupported.diagnostics.some((item) => item.includes("Only the binary")));
});

test("configured ADP governs runtime launch and records immutable source provenance", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "editor-adp-profile-"));
  const executable = fileURLToPath(new URL("./fixtures/acp-agent.mjs", import.meta.url));
  await chmod(executable, 0o755);
  const manifest = structuredClone(minimal);
  manifest.runtime.execution[0].path = executable;
  const manifestPath = path.join(directory, "definition.json");
  const bound: AgentProfile = {
    ...profile,
    command: executable,
    requestTimeoutMs: 1000,
    promptTimeoutMs: 1000,
    env: {
      HOME: directory,
      XDG_CONFIG_HOME: directory,
      FIXTURE_LOG: path.join(directory, "wire.jsonl"),
    },
    adp: { manifest: "definition.json", runtimeId: "opencode", launcherOnly: true },
  };
  try {
    await writeFile(manifestPath, JSON.stringify(manifest));
    const definition = await loadProfileDefinition(bound, directory);
    assert.equal(definition!.ready, true);
    const runtimeOptions = {
      profile: bound,
      cwd: directory,
      mcpServers: [],
      onUpdate: () => undefined,
      onRequest: async () => {
        throw new Error("Unexpected callback.");
      },
      onExit: () => undefined,
    };
    await assert.rejects(
      createOpenCodeRuntime({
        ...runtimeOptions,
        profile: { ...bound, env: { ...bound.env, FIXTURE_VERSION: "1.19.6" } },
      }),
      { code: "AGENT_VERSION_UNSUPPORTED" },
    );
    await assert.rejects(readFile(bound.env!.FIXTURE_LOG), { code: "ENOENT" });
    const runtime = await createOpenCodeRuntime(runtimeOptions);
    try {
      assert.deepEqual(runtime.capabilities!.adp, {
        id: minimal.id,
        sourceDigest: definition!.sourceDigest,
        schemaCommit: ADP_SCHEMA_COMMIT,
      });
    } finally {
      await runtime.close();
    }
    manifest.runtime.execution[0].args = ["run"];
    await writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(loadProfileDefinition(bound, directory), /exactly match/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("vendored schema bytes match their checked-in upstream provenance", async () => {
  assert.equal(provenance.commit, ADP_SCHEMA_COMMIT);
  for (const [name, digest] of Object.entries(provenance.files)) {
    const bytes = await readFile(new URL(`../adp-schemas/${name}`, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, name);
  }
});
