import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { createMcpRuntime, createOwnerBoundMcpRuntime } from "../app/mcp-runtime.ts";
import { defineConfig } from "../lib/config.ts";
import { createFramework } from "../lib/framework.ts";
import { ownerCoordinatorOptions } from "../lib/storage-initialization.ts";
import { probeVaultAdmission } from "../lib/vault/owner-admission.ts";
import { SIDECAR_SUFFIXES, VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { enrollFreshVault } from "../lib/vault/owner-enrollment.ts";
import { registerAdmittedMaterializationRepair } from "../materialization-server.ts";
import { coreDefinitions } from "../registry.ts";
import { runRepairCli } from "../repair-cli.ts";

const absent = (filename: string) =>
  expect(fs.lstat(filename)).rejects.toMatchObject({ code: "ENOENT" });
const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));

async function fixture(dir: string) {
  const projectRoot = await fs.realpath(dir);
  const state = path.join(projectRoot, ".local");
  const root = path.join(state, "objects");
  const lock = path.join(state, "recorded.sqlite");
  await fs.mkdir(state, { mode: 0o700 });
  await enrollFreshVault({ vaultPath: root, assertedCoordinatorPath: lock, driver: "bun" });
  return { projectRoot, state, root, lock };
}

async function runtimeCommand(dir: string, ...args: string[]) {
  const child = Bun.spawn([process.execPath, cli, ...args], {
    cwd: dir,
    env: { ...process.env, HOME: dir, TMPDIR: dir },
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
    signal: AbortSignal.timeout(20_000),
  });
  const [exit, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { exit, stdout, stderr };
}

async function assertNoLegacyLocks(state: string, root: string) {
  for (const base of [state, root]) {
    for (const suffix of ["", ...SIDECAR_SUFFIXES])
      await absent(path.join(base, `.object-mcp-lock.sqlite${suffix}`));
  }
}

test("marked stdio refuses before startup setup while status, sync and strict reads use their admitted paths", async () => {
  await withTmpDir("public-stdio-owner-", async (dir) => {
    const f = await fixture(dir);
    const config = path.join(f.projectRoot, "project.yaml");
    await fs.writeFile(
      config,
      JSON.stringify({
        root: f.root,
        sqlite: { driver: "bun", path: ":memory:" },
        embeddings: { provider: "disabled" },
      }),
    );
    const before = (await fs.readdir(f.state)).sort();
    const recorded = await fs.lstat(f.lock, { bigint: true });
    const refused = await runtimeCommand(f.projectRoot, "serve", "--config", config);
    expect(refused.exit).not.toBe(0);
    expect(refused.stderr).toContain("Writable stdio startup");
    expect((await fs.readdir(f.state)).sort()).toEqual(before);
    for (const command of ["status", "sync"]) {
      const result = await runtimeCommand(f.projectRoot, command, "--config", config);
      expect(result.stderr).toBe("");
      expect(result.exit).toBe(0);
      expect(JSON.parse(result.stdout)).toBeObject();
    }
    await assertNoLegacyLocks(f.state, f.root);
    expect((await fs.lstat(f.lock, { bigint: true })).ino).toBe(recorded.ino);
    const marker = path.join(f.root, VAULT_OWNER_FILENAME);
    await fs.writeFile(marker, "invalid owner");
    const diagnostic = await runtimeCommand(
      f.projectRoot,
      "status",
      "--config",
      config,
      "--profile",
      "strict-read-only",
    );
    expect(diagnostic.exit).toBe(0);
    const denied = await runtimeCommand(f.projectRoot, "status", "--config", config);
    expect(denied.exit).not.toBe(0);
    await assertNoLegacyLocks(f.state, f.root);
  });
});

const note = {
  id: "record",
  name: "record",
  title: "Initial",
  description: "Routing fixture",
  tags: {},
  metadata: {},
  relations: { partOf: null },
  retiredAt: null,
  createdAt: "2026-10-19T00:00:00.000Z",
  updatedAt: "2026-10-19T00:00:00.000Z",
};

test("trusted runtime and repair MCP plus public repair CLI contend on the same recorded owner", async () => {
  await withTmpDir("public-native-repair-contention-", async (dir) => {
    const f = await fixture(dir);
    const configured = (cache?: string) =>
      defineConfig(
        {
          sqlite: { driver: "bun", ...(cache === undefined ? {} : { path: cache }) },
          embeddings: { provider: "disabled" },
          sync: { watch: false, rescanIntervalMs: 0, lockTimeoutMs: 5 },
        },
        f.projectRoot,
      );
    const aConfig = configured(path.join(f.projectRoot, "first.sqlite"));
    const bConfig = configured();
    expect(aConfig.sqlite.path).not.toBe(bConfig.sqlite.path);
    await expect(
      createMcpRuntime({ projectRoot: f.projectRoot, config: bConfig }),
    ).rejects.toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
    await absent(bConfig.sqlite.path);
    const admission = await probeVaultAdmission(ownerCoordinatorOptions(bConfig));
    try {
      if (admission.kind !== "owner-bound") throw new Error("missing owner fixture");
      const a = await createFramework({ definitions: coreDefinitions, config: aConfig });
      try {
        const created = await a.create("project", note, "before");
        const host = await createOwnerBoundMcpRuntime(
          { projectRoot: f.projectRoot, config: bConfig },
          admission,
        );
        try {
          await host.facade.whenReady();
          expect((await host.facade.get("project", created.object.id)).checksum).toBe(
            created.checksum,
          );
          const server = new McpServer({ name: "admitted-repair", version: "1" });
          registerAdmittedMaterializationRepair(server, host.facade, bConfig, admission);
          const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
          const client = new Client({ name: "local-repair", version: "1" });
          try {
            await server.connect(serverTransport);
            await client.connect(clientTransport);
            const planned = await client.callTool({
              name: "objects_repair_plan",
              arguments: {
                operation: "replace",
                sourcePath: created.path,
                payloadBase64: Buffer.from("repair edit").toString("base64"),
              },
            });
            expect(planned.isError).not.toBe(true);
            const plan = planned.structuredContent;
            const source = path.join(f.root, created.path);
            const preimage = await fs.readFile(source);
            const owner = await fs.readFile(path.join(f.root, VAULT_OWNER_FILENAME));
            const inode = (await fs.lstat(f.lock, { bigint: true })).ino;
            const entered = Promise.withResolvers<void>();
            const release = Promise.withResolvers<void>();
            const winner = a.mutate({
              type: "project",
              id: note.id,
              requestId: "native-winner",
              expectedChecksum: created.checksum,
              payload: "native",
              async change(current) {
                if (!current) throw new Error("missing runtime preimage");
                entered.resolve();
                await release.promise;
                return { object: current.object, body: "native won" };
              },
            });
            const mcpApply = () =>
              client.callTool({
                name: "objects_repair_apply",
                arguments: { plan, approved: true },
              });
            const cliApply = async () => {
              const responses: unknown[] = [];
              const exit = await runRepairCli(
                ["apply", "--root", f.root, "--driver", "bun", "--approve"],
                {
                  projectRoot: f.projectRoot,
                  readInput: async () => Buffer.from(JSON.stringify(plan)),
                  writeOutput: (line) => responses.push(JSON.parse(line)),
                },
              );
              return { exit, responses };
            };
            try {
              await Promise.race([entered.promise, winner]);
              const [mcp, cli] = await Promise.all([mcpApply(), cliApply()]);
              expect(mcp.isError).toBe(true);
              expect(mcp.content).toEqual([
                expect.objectContaining({ text: expect.stringContaining("LOCK_TIMEOUT") }),
              ]);
              expect(cli).toMatchObject({ exit: 2, responses: [{ code: "LOCK_TIMEOUT" }] });
              expect(await fs.readFile(source)).toEqual(preimage);
              await absent(path.join(f.state, ".object-mcp-recovery"));
              await absent(path.join(f.root, ".object-mcp-operations"));
            } finally {
              release.resolve();
              await winner;
            }
            expect((await mcpApply()).content).toEqual([
              expect.objectContaining({ text: expect.stringContaining("SOURCE_CONFLICT") }),
            ]);
            expect(await cliApply()).toMatchObject({
              exit: 2,
              responses: [{ code: "SOURCE_CONFLICT" }],
            });
            expect((await a.get("project", note.id)).body).toBe("native won");
            expect((await fs.lstat(f.lock, { bigint: true })).ino).toBe(inode);
            expect(await fs.readFile(path.join(f.root, VAULT_OWNER_FILENAME))).toEqual(owner);
            await assertNoLegacyLocks(f.state, f.root);
            await host.close();
            expect((await mcpApply()).content).toEqual([
              expect.objectContaining({
                text: expect.stringContaining("VAULT_WRITER_UNVERIFIABLE"),
              }),
            ]);
            expect((await a.get("project", note.id)).body).toBe("native won");
          } finally {
            await client.close();
            await server.close();
          }
        } finally {
          await host.close();
        }
      } finally {
        await a.close();
      }
    } finally {
      await admission.close();
    }
  });
});

test("ordinary missing project startup preserves guarded legacy bootstrap without enrollment", async () => {
  await withTmpDir("public-unmarked-startup-", async (dir) => {
    const projectRoot = await fs.realpath(dir);
    const config = defineConfig(
      {
        sqlite: { driver: "bun", path: ":memory:" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
      },
      projectRoot,
    );
    await absent(config.root);
    const host = await createMcpRuntime({ projectRoot, config });
    try {
      await host.facade.whenReady();
      const lock = config.sqlite.lockPath ?? path.join(config.root, ".object-mcp-lock.sqlite");
      expect((await fs.lstat(lock)).isFile()).toBe(true);
      await absent(path.join(config.root, VAULT_OWNER_FILENAME));
    } finally {
      await host.close();
    }
  });
});
