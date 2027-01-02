import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import path from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { createMaterializationServer } from "../../../materialization-server.ts";
import { runOwnerBoundRepairCli } from "../../../repair-cli.ts";
import { defineConfig } from "../../config.ts";
import { createOwnerBoundFramework } from "../../framework.ts";
import { VAULT_OWNER_FILENAME } from "../../vault/owner-binding.ts";
import { enrollFreshVault } from "../../vault/owner-enrollment.ts";
import { createOwnerBoundSourceRepairSession } from "../session.ts";

function cliInput(projectRoot: string, request: unknown) {
  const responses: unknown[] = [];
  return {
    responses,
    io: {
      projectRoot,
      readInput: async () => Buffer.from(JSON.stringify(request)),
      writeOutput: (line: string) => responses.push(JSON.parse(line)),
    },
  };
}

const draft = { operation: "draft", sourcePath: "raw", payloadBase64: "YWZ0ZXI=" };
const replace = { ...draft, operation: "replace" };

function backupPath(plan: unknown): string {
  if (
    typeof plan === "object" &&
    plan &&
    "backupPath" in plan &&
    typeof plan.backupPath === "string"
  )
    return plan.backupPath;
  throw new Error("Missing repair plan backup destination");
}

test("staged nested CLI applies and rolls back bytes at its historical recovery placement", async () => {
  await withTmpDir("owner-repair-cli-", async (dir) => {
    const root = await fs.realpath(dir);
    const state = path.join(root, ".local");
    await fs.mkdir(state, { mode: 0o700 });
    const vault = path.join(state, "objects");
    await enrollFreshVault({
      vaultPath: vault,
      assertedCoordinatorPath: path.join(state, "chosen.sqlite"),
      driver: "bun",
    });
    await enrollFreshVault({ vaultPath: path.join(state, "another-vault"), driver: "bun" });
    const owner = path.join(vault, VAULT_OWNER_FILENAME);
    const originalOwner = await fs.readFile(owner);
    await fs.writeFile(path.join(vault, "raw"), "before");
    const planning = cliInput(root, replace);
    expect(
      await runOwnerBoundRepairCli(["plan", "--root", vault, "--driver", "bun"], planning.io),
    ).toBe(0);
    const backup = path.join(state, backupPath(planning.responses[0]));
    await expect(fs.lstat(path.dirname(backup))).rejects.toMatchObject({ code: "ENOENT" });
    const apply = cliInput(root, planning.responses[0]);
    expect(
      await runOwnerBoundRepairCli(
        ["apply", "--root", vault, "--driver", "bun", "--approve"],
        apply.io,
      ),
    ).toBe(0);
    expect(apply.responses[0]).toMatchObject({ state: "committed", sourceCommitted: true });
    expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("after");
    expect(await fs.readFile(backup)).toEqual(Buffer.from("before"));
    const rollback = cliInput(root, planning.responses[0]);
    expect(
      await runOwnerBoundRepairCli(
        ["rollback", "--root", vault, "--driver", "bun", "--approve"],
        rollback.io,
      ),
    ).toBe(0);
    expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("before");
    await expect(fs.lstat(path.join(vault, ".object-mcp-lock.sqlite"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(await fs.readFile(backup)).toEqual(Buffer.from("before"));
    expect(await fs.readFile(backup.replace(/\.bak$/, ".rollback.bak"))).toEqual(
      Buffer.from("after"),
    );
    expect(await fs.readFile(owner)).toEqual(originalOwner);
  });
});

test("staged app MCP repairs and rolls back under the persisted lock at its historical recovery placement", async () => {
  await withTmpDir("owner-repair-mcp-", async (dir) => {
    const root = await fs.realpath(dir);
    const state = path.join(root, ".local");
    await fs.mkdir(state, { mode: 0o700 });
    const vault = path.join(state, "objects");
    const actual = path.join(state, "custom.sqlite");
    await enrollFreshVault({ vaultPath: vault, assertedCoordinatorPath: actual, driver: "bun" });
    await fs.writeFile(path.join(vault, "raw"), "before");
    const owner = path.join(vault, VAULT_OWNER_FILENAME);
    const originalOwner = await fs.readFile(owner);
    const config = defineConfig(
      {
        sqlite: { driver: "bun" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
      },
      root,
    );
    expect(config.sqlite.lockPath).toBe(path.join(state, ".object-mcp-lock.sqlite"));
    const facade = await createOwnerBoundFramework({ definitions: [], config });
    const server = createMaterializationServer(
      facade,
      config,
      createOwnerBoundSourceRepairSession,
      undefined,
      { projectRoot: root },
    );
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "staged-bound-repair", version: "1.0.0" });
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const plan = await client.callTool({ name: "objects_repair_plan", arguments: replace });
      expect(plan.isError).not.toBe(true);
      const applied = await client.callTool({
        name: "objects_repair_apply",
        arguments: { plan: plan.structuredContent, approved: true },
      });
      expect(applied.isError).not.toBe(true);
      expect(applied.structuredContent).toMatchObject({
        state: "committed",
        sourceCommitted: true,
      });
      expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("after");
      await expect(fs.lstat(path.join(state, ".object-mcp-lock.sqlite"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      const backup = path.join(state, backupPath(plan.structuredContent));
      expect(await fs.readFile(backup)).toEqual(Buffer.from("before"));
      const rollback = await client.callTool({
        name: "objects_repair_rollback",
        arguments: { plan: plan.structuredContent, approved: true },
      });
      expect(rollback.structuredContent).toMatchObject({
        state: "committed",
        sourceCommitted: true,
      });
      expect(await fs.readFile(path.join(vault, "raw"), "utf8")).toBe("before");
      expect(await fs.readFile(backup.replace(/\.bak$/, ".rollback.bak"))).toEqual(
        Buffer.from("after"),
      );
      expect(await fs.readFile(owner)).toEqual(originalOwner);
    } finally {
      await client.close();
      await server.close();
      await facade.close();
    }
  });
});
