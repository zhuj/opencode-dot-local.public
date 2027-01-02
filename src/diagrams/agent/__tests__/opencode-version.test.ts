import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createOpenCodeRuntime, probeOpenCodeProfile } from "../adapters/opencode.ts";
import { AgentError, type AgentProfile } from "../contracts.ts";

const executable = fileURLToPath(new URL("./fixtures/acp-agent.mjs", import.meta.url));

async function withTmpDir<T>(prefix: string, use: (dir: string) => Promise<T>): Promise<T> {
  const root = path.join(process.cwd(), ".tmp");
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(path.join(root, prefix));
  let failed = false;
  try {
    return await use(dir);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch((error: unknown) => {
      if (!failed) throw error;
      console.error("Could not clean the OpenCode version fixture directory.", error);
    });
  }
}

for (const [name, version] of [
  ["opencode2", "1.19.6"],
  ["opencode", "1.19.6"],
  ["opencode2", "2.6.99"],
  ["opencode", "2.7.0-rc.1"],
  ["opencode2", "2.10.1-next.1"],
  ["opencode", "3.0.0"],
  ["opencode2", "OpenCode 2.07.0"],
  ["opencode2", "other 2.7.0"],
] as const)
  test(`${name}: unsupported product report ${version} never opens an ACP transport`, async () => {
    await withTmpDir("opencode-version-", async (dir) => {
      const command = path.join(dir, name);
      const wire = path.join(dir, "wire.jsonl");
      const launches = path.join(dir, "launches.jsonl");
      await symlink(executable, command);
      const profile: AgentProfile = {
        id: "version-fixture",
        label: "Version fixture",
        kind: "opencode",
        command,
        args: ["acp"],
        env: {
          HOME: dir,
          XDG_CONFIG_HOME: dir,
          FIXTURE_VERSION: version,
          FIXTURE_LOG: wire,
          FIXTURE_LAUNCH_LOG: launches,
        },
      };
      const result = await probeOpenCodeProfile(profile, dir);
      assert.equal(result.available, false);
      assert.match(result.error ?? "", /OpenCode V2.*2\.7\.0.*AGENT_VERSION_UNSUPPORTED/i);
      await assert.rejects(
        createOpenCodeRuntime({
          profile,
          cwd: dir,
          mcpServers: [],
          onUpdate() {},
          async onRequest() {
            throw new Error("Unexpected callback.");
          },
          onExit() {},
        }),
        (error: unknown) =>
          error instanceof AgentError && error.code === "AGENT_VERSION_UNSUPPORTED",
      );
      await assert.rejects(readFile(wire), { code: "ENOENT" });
      assert.deepEqual(
        (await readFile(launches, "utf8"))
          .trim()
          .split("\n")
          .map((x) => JSON.parse(x)),
        [["--version"], ["--version"]],
      );
    });
  });
