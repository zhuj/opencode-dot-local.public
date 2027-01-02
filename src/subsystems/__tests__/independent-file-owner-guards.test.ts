import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { withTmpDir } from "../../../test/helpers/write-receipt-fixture.ts";
import { runStorageMigrations } from "../../app/storage-migrations.ts";
import { defineConfig } from "../../lib/config.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { VAULT_OWNER_FILENAME } from "../../lib/vault/owner-binding.ts";
import { enrollFreshVault } from "../../lib/vault/owner-enrollment.ts";
import { ensureSubsystemLayout } from "../layout.ts";
import { MemoryFilesCache } from "../memory/files/cache.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { memoryStart } from "../memory/files/lifecycle.ts";
import { registerMemoryFilesTools } from "../memory/files/mcp.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { progressCreate } from "../progress/files/lifecycle.ts";
import { registerProgressFilesTools } from "../progress/files/mcp.ts";
import { registerWorkflowHostContext } from "../workflows/workflow-profiles.ts";

const refusal = { code: "VAULT_PUBLICATION_REFUSED" };
const search = { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 };

async function snapshot(directory: string) {
  const result: Record<string, Buffer | string> = {};
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    const filename = path.join(entry.parentPath, entry.name);
    result[path.relative(directory, filename)] = entry.isDirectory()
      ? "directory"
      : entry.isSymbolicLink()
        ? `link: ${await readlink(filename)}`
        : await readFile(filename);
  }
  return result;
}

test("aliased Progress creation does not scaffold or lock an enrolled vault", async () => {
  await withTmpDir("progress-owner-alias-", async (dir) => {
    const root = await realpath(dir);
    const vault = path.join(root, "vault");
    const coordinator = path.join(root, "canonical.sqlite");
    await enrollFreshVault({
      vaultPath: vault,
      assertedCoordinatorPath: coordinator,
      driver: "bun",
    });
    await symlink(vault, path.join(root, "alias"));
    const vaultBefore = await snapshot(vault);
    const coordinatorBefore = await readFile(coordinator);
    const before = await snapshot(root);
    const config = parseProgressFilesConfig({ root: "alias/progress" }, root);
    await expect(progressCreate(config, { title: "Blocked" })).rejects.toMatchObject(refusal);
    expect(await snapshot(root)).toEqual(before);

    const disjoint = parseProgressFilesConfig({ root: "independent/progress" }, root);
    const created = await progressCreate(disjoint, { title: "Disjoint" });
    expect(await readFile(path.join(disjoint.root, created.path), "utf8")).toContain("Disjoint");
    expect(await snapshot(vault)).toEqual(vaultBefore);
    expect(await readFile(coordinator)).toEqual(coordinatorBefore);
  });
});

test("an already-open PM cache refuses refresh after its missing source is enrolled", async () => {
  await withTmpDir("pm-cache-late-owner-", async (dir) => {
    const root = await realpath(dir);
    const config = parseMemoryFilesConfig({ root: "vault" }, root);
    const cache = new MemoryFilesCache(config, "bun", search);
    try {
      expect((await cache.refresh({})).generation).toBe(1);
      await enrollFreshVault({
        vaultPath: config.root,
        assertedCoordinatorPath: path.join(root, "canonical.sqlite"),
        driver: "bun",
      });
      const before = await snapshot(root);
      await expect(cache.refresh({})).rejects.toMatchObject(refusal);
      expect(await snapshot(root)).toEqual(before);
    } finally {
      cache.close();
    }
  });
});

test("a malformed nested marker refuses memory scaffold and the legacy startup layout", async () => {
  await withTmpDir("malformed-file-owner-", async (dir) => {
    const root = await realpath(dir);
    const config = defineConfig({}, root);
    await mkdir(config.root, { recursive: true });
    await writeFile(path.join(config.root, VAULT_OWNER_FILENAME), "invalid owner");
    await symlink(config.root, path.join(root, "alias"));
    const before = await snapshot(root);
    await expect(
      memoryStart(parseMemoryFilesConfig({ root: "alias/memory" }, root)),
    ).rejects.toMatchObject(refusal);
    await expect(ensureSubsystemLayout(root, config)).rejects.toMatchObject(refusal);
    expect(await snapshot(root)).toEqual(before);
  });
});

test("app and direct v2 migration refuse a nested enrolled source before backup or staging", async () => {
  await withTmpDir("migration-owner-", async (dir) => {
    const root = await realpath(dir);
    const state = path.join(root, ".local");
    await mkdir(state, { mode: 0o700 });
    await writeFile(path.join(state, ".subsystem-layout-v2"), "legacy\n");
    await enrollFreshVault({
      vaultPath: path.join(state, "foreign-vault"),
      assertedCoordinatorPath: path.join(state, "canonical.sqlite"),
      driver: "bun",
    });
    const before = await snapshot(root);
    await expect(runStorageMigrations(root, "explicit")).rejects.toMatchObject(refusal);
    expect(await snapshot(root)).toEqual(before);
    const script = path.resolve("dist/migration/261217-v2-to-v3.mjs");
    const preview = Bun.spawnSync([process.execPath, "--no-install", script, state]);
    expect(preview.exitCode).toBe(0);
    expect(await snapshot(root)).toEqual(before);
    const apply = Bun.spawnSync([process.execPath, "--no-install", script, state, "--apply"]);
    expect(apply.exitCode).toBe(1);
    expect(apply.stderr.toString()).toContain("VAULT_PUBLICATION_REFUSED");
    expect(await snapshot(root)).toEqual(before);
  });
});

test("an independent PM cache cannot alias the selected vault's recorded coordinator", async () => {
  await withTmpDir("pm-coordinator-alias-", async (dir) => {
    const root = await realpath(dir);
    const vaultPath = path.join(root, "native-root");
    const lock = path.join(root, "recorded.sqlite");
    await enrollFreshVault({ vaultPath, assertedCoordinatorPath: lock, driver: "bun" });
    await symlink(lock, path.join(root, "cache-link.sqlite"));
    const before = await snapshot(root);
    const service = new MemoryFilesService(
      {
        ...parseMemoryFilesConfig({ cachePath: "cache-link.sqlite" }, root),
        vaultAdmission: { vaultPath, allowedSymlinkRoots: [root] },
      },
      {
        projectRoot: root,
        driver: "bun",
        embeddings: { provider: "disabled" },
        chunking: { size: 1000, overlap: 0.1 },
        search,
      },
    );
    try {
      await expect(service.refreshIndex({})).rejects.toMatchObject(refusal);
      expect(await snapshot(root)).toEqual(before);
      await rename(path.join(vaultPath, VAULT_OWNER_FILENAME), path.join(root, "saved-marker"));
      const missingAfterAdmission = await snapshot(root);
      await expect(service.refreshIndex({})).rejects.toMatchObject(refusal);
      expect(await snapshot(root)).toEqual(missingAfterAdmission);
    } finally {
      await service.close();
    }
  });
});

test("startup does not stamp metadata when the selected binding is required but missing", async () => {
  await withTmpDir("required-migration-owner-", async (dir) => {
    const root = await realpath(dir);
    await mkdir(path.join(root, ".local", "models"), { recursive: true });
    const config = defineConfig({}, root);
    const before = await snapshot(root);
    await expect(runStorageMigrations(root, "startup", config, true)).rejects.toMatchObject(
      refusal,
    );
    expect(await snapshot(root)).toEqual(before);
    await expect(runStorageMigrations(root, "startup", config)).resolves.toEqual({
      currentVersion: 3,
      applied: [],
    });
    expect((await readdir(path.join(root, ".local"))).sort()).toEqual([
      ".config.yaml",
      ".migration.yaml",
      "models",
    ]);
  });
});

const migrationScript = path.resolve("dist/migration/261217-v2-to-v3.mjs");

test.each(["direct", "config-less", "selected"] as const)(
  "%s v2 apply refuses a coordinator recorded by a vault outside the migration tree",
  async (route) => {
    await withTmpDir("migration-external-coordinator-", async (dir) => {
      const root = await realpath(dir);
      const state = path.join(root, ".local");
      const vaultPath = path.join(root, "external-vault");
      const coordinator = path.join(state, "plugin", "route-record");
      await mkdir(path.dirname(coordinator), { recursive: true, mode: 0o700 });
      await writeFile(path.join(state, ".subsystem-layout-v2"), "legacy\n");
      await enrollFreshVault({ vaultPath, assertedCoordinatorPath: coordinator, driver: "bun" });
      const config = defineConfig(
        { root: vaultPath, sqlite: { driver: "bun", path: ":memory:", lockPath: coordinator } },
        root,
      );
      const before = await snapshot(root);
      const preview = Bun.spawnSync([process.execPath, "--no-install", migrationScript, state]);
      expect(preview.exitCode).toBe(0);
      expect(await snapshot(root)).toEqual(before);

      if (route === "direct") {
        const apply = Bun.spawnSync([
          process.execPath,
          "--no-install",
          migrationScript,
          state,
          "--apply",
        ]);
        expect(apply.exitCode).toBe(1);
        expect(apply.stderr.toString()).toContain("VAULT_PUBLICATION_REFUSED");
        expect(apply.stderr.toString()).toContain(".local/plugin/route-record");
        expect(apply.stderr.toString()).not.toContain(root);
      } else {
        await expect(
          runStorageMigrations(root, "explicit", route === "selected" ? config : undefined),
        ).rejects.toMatchObject({
          ...refusal,
          details: { affectedPaths: [".local/plugin/route-record"] },
        });
      }
      expect(await snapshot(root)).toEqual(before);
    });
  },
);

test("unambiguous V2 plugin bytes are not refused just for the database extension", async () => {
  await withTmpDir("migration-unambiguous-plugin-", async (dir) => {
    const root = await realpath(dir);
    const state = path.join(root, ".local");
    await mkdir(state);
    await writeFile(path.join(state, ".subsystem-layout-v2"), "legacy\n");
    await writeFile(path.join(state, "plugin.sqlite"), "not a SQLite database");
    const database = pluginSQLiteImage();
    await writeFile(path.join(state, "plugin-data"), database);
    const before = await snapshot(root);
    const preview = Bun.spawnSync([process.execPath, "--no-install", migrationScript, state]);
    expect(preview.exitCode).toBe(0);
    expect(await snapshot(root)).toEqual(before);
    await expect(runStorageMigrations(root, "explicit")).resolves.toEqual({
      currentVersion: 3,
      applied: ["261217-v2-to-v3"],
    });
    expect(await readFile(path.join(state, "plugin.sqlite"), "utf8")).toBe("not a SQLite database");
    expect(await readFile(path.join(root, ".local.old", "plugin.sqlite"), "utf8")).toBe(
      "not a SQLite database",
    );
    expect(await readFile(path.join(state, "plugin-data"))).toEqual(database);
    expect(await readFile(path.join(root, ".local.old", "plugin-data"))).toEqual(database);
  });
});

test.each(["memory", "progress"] as const)(
  "%s registered first effects refuse a missing required owner while source reads still work",
  async (kind) => {
    await withTmpDir("file-tool-required-owner-", async (dir) => {
      const root = await realpath(dir);
      const vaultPath = path.join(root, "native-vault");
      const coordinator = path.join(root, "native-coordinator.sqlite");
      await enrollFreshVault({ vaultPath, assertedCoordinatorPath: coordinator, driver: "bun" });
      const marker = path.join(vaultPath, VAULT_OWNER_FILENAME);
      const savedMarker = path.join(root, "stopped-owner");
      await rename(marker, savedMarker);
      await mkdir(path.join(root, "records"));
      await writeFile(
        path.join(root, "records", "entry.md"),
        "---\ntitle: Fixture\n---\nreadable\n",
      );
      const config = {
        ...defineConfig(
          { root: vaultPath, sqlite: { driver: "bun", lockPath: coordinator } },
          root,
        ),
        [kind === "memory" ? "memoryFiles" : "progressFiles"]: { root: "records", enabled: true },
      };
      const unsupported = (): never => {
        throw new Error("Unexpected native operation");
      };
      const facade: ObjectFacade = {
        definitions: [],
        config,
        create: unsupported,
        update: unsupported,
        delete: unsupported,
        get: unsupported,
        list: unsupported,
        relations: unsupported,
        search: unsupported,
        resync: unsupported,
        status: unsupported,
        close: unsupported,
      };
      const host = {
        config,
        projectRoot: root,
        reconciliation: "none",
        bindingRequired: true,
      } as const;
      registerWorkflowHostContext(facade, host);
      const server = new McpServer({ name: "file-owner-guard", version: "1" });
      const client = new Client({ name: "file-owner-guard", version: "1" });
      const register = kind === "memory" ? registerMemoryFilesTools : registerProgressFilesTools;
      register(server, facade, { projectRoot: root });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const before = await snapshot(root);
      try {
        await server.connect(serverTransport);
        await client.connect(clientTransport);
        const read = await client.callTool({
          name: `${kind}_files_read`,
          arguments: { path: "entry.md" },
        });
        expect(read.isError).not.toBe(true);
        for (const operation of ["start", "index_status"]) {
          const result = await client.callTool({
            name: `${kind}_files_${operation}`,
            arguments: {},
          });
          expect(result.isError).toBe(true);
          expect(result.structuredContent).toMatchObject({ error: refusal });
        }
        expect(await snapshot(root)).toEqual(before);
        const coordinatorBefore = await readFile(coordinator);
        await rename(savedMarker, marker);
        const start = await client.callTool({ name: `${kind}_files_start`, arguments: {} });
        expect(start.isError).not.toBe(true);
        expect(await readFile(coordinator)).toEqual(coordinatorBefore);
      } finally {
        await client.close();
        await server.close();
      }
    });
  },
);

function pluginSQLiteImage(extraBytes = 0) {
  const database = new Database(":memory:");
  try {
    database.exec("CREATE TABLE plugin_data (value TEXT); INSERT INTO plugin_data VALUES ('v2');");
    if (extraBytes) database.query("INSERT INTO plugin_data VALUES (zeroblob(?))").run(extraBytes);
    return Buffer.from(database.serialize());
  } finally {
    database.close();
  }
}

test.each([
  "linked sidecar",
  "orphan WAL",
  "malformed image",
  "WAL-mode image",
  "over-budget image",
] as const)("v2 apply refuses %s without recovery or migration effects", async (kind) => {
  await withTmpDir("migration-sqlite-unverifiable-", async (dir) => {
    const root = await realpath(dir);
    const state = path.join(root, ".local");
    await mkdir(state);
    await writeFile(path.join(state, ".subsystem-layout-v2"), "legacy\n");
    const bytes = pluginSQLiteImage(kind === "over-budget image" ? 16 * 1024 * 1024 : 0);
    const artifact = path.join(state, kind === "orphan WAL" ? "plugin\u001b" : "plugin");
    const affectedPaths = [kind === "orphan WAL" ? ".local/plugin?" : ".local/plugin"];
    if (kind === "linked sidecar") {
      await writeFile(artifact, bytes);
      await writeFile(path.join(state, "sentinel"), "unchanged");
      await symlink("sentinel", `${artifact}-shm`);
      affectedPaths.push(".local/plugin-shm");
    } else if (kind === "orphan WAL") {
      await writeFile(artifact, Buffer.from("377f0682", "hex"));
    } else if (kind === "malformed image") {
      await writeFile(artifact, bytes.subarray(0, 500));
    } else {
      if (kind === "WAL-mode image") {
        bytes[18] = 2;
        bytes[19] = 2;
      }
      await writeFile(artifact, bytes);
    }
    const before = await snapshot(root);
    const preview = Bun.spawnSync([process.execPath, "--no-install", migrationScript, state]);
    expect(preview.exitCode).toBe(0);
    expect(await snapshot(root)).toEqual(before);
    await expect(runStorageMigrations(root, "explicit")).rejects.toMatchObject({
      ...refusal,
      details: { affectedPaths },
    });
    expect(await snapshot(root)).toEqual(before);
  });
});
