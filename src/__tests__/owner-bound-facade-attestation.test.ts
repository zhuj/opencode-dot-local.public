import { expect, spyOn, test } from "bun:test";
import { lstat, mkdir, readFile, realpath, rename, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { stringify } from "yaml";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { createDiagramSource } from "../app/diagram-source.ts";
import { createOwnerBoundMcpRuntime } from "../app/mcp-runtime.ts";
import { defineConfig } from "../lib/config.ts";
import { FileStore } from "../lib/filesystem.ts";
import { createFramework, createOwnerBoundFramework } from "../lib/framework.ts";
import { createResilientRuntime } from "../lib/resilient-runtime.ts";
import { SqliteProcessLock } from "../lib/sqlite/process-lock.ts";
import { VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { enrollFreshVault } from "../lib/vault/owner-enrollment.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { coreDefinitions, createCoreRegistry } from "../registry.ts";

const preparedModel = "primary";
const source = {
  id: "attestation",
  name: "Attestation",
  title: "Attestation",
  description: "",
  tags: {},
  metadata: {},
  retiredAt: null,
  relations: { partOf: null },
};

async function fixture(dir: string) {
  const projectRoot = await realpath(dir);
  const state = path.join(projectRoot, ".local");
  const model = path.join(state, "models", preparedModel);
  const vault = path.join(state, "objects");
  const coordinator = path.join(projectRoot, "physical-owner.sqlite");
  await mkdir(model, { recursive: true, mode: 0o700 });
  await writeFile(
    path.join(model, "model.yaml"),
    stringify({
      modeler: {
        id: preparedModel,
        name: preparedModel,
        profile: { id: "universal", version: "1.0.0" },
      },
    }),
    { mode: 0o600 },
  );
  await enrollFreshVault({ vaultPath: vault, assertedCoordinatorPath: coordinator, driver: "bun" });
  const config = defineConfig(
    {
      root: vault,
      sqlite: { driver: "bun", path: ":memory:" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0, lockTimeoutMs: 1 },
    },
    projectRoot,
  );
  return { projectRoot, vault, model, coordinator, config, [OWNER_BOUND_STORAGE]: true as const };
}

const unavailable = { code: "VAULT_WRITER_UNVERIFIABLE" };

async function absentEffects(model: string) {
  await expect(lstat(path.join(model, ".cache"))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(lstat(path.join(model, ".transactions"))).rejects.toMatchObject({ code: "ENOENT" });
}

test("a genuine staged app runtime is reused by diagram and borrows no disposal ownership", async () => {
  await withTmpDir("owner-facade-staged-app-", async (dir) => {
    const f = await fixture(dir);
    const runtime = await createOwnerBoundMcpRuntime(f);
    const peer = new FileStore(
      createCoreRegistry(),
      defineConfig({
        ...f.config,
        sqlite: { ...f.config.sqlite, path: path.join(f.projectRoot, "different-cache.sqlite") },
      }),
      { [OWNER_BOUND_STORAGE]: true },
    );
    const release = Promise.withResolvers<void>();
    try {
      await runtime.facade.whenReady();
      await peer.initialize();
      await expect(
        prepareDiagramHost({ ...f, facade: { ...runtime.facade } }),
      ).rejects.toMatchObject(unavailable);
      const open = spyOn(SqliteProcessLock, "open");
      const diagram = await (async () => {
        try {
          const host = await prepareDiagramHost({ ...f, facade: runtime.facade });
          expect(host.primarySource.facade).toBe(runtime.facade);
          const diagram = await createDiagramSource({
            ...host.primarySource,
            definitions: coreDefinitions,
          });
          expect(open).not.toHaveBeenCalled();
          return diagram;
        } finally {
          open.mockRestore();
        }
      })();
      try {
        const original = await diagram.create("project", source, "original");
        const entered = Promise.withResolvers<void>();
        const held = peer.withProcessLock(async () => {
          entered.resolve();
          await release.promise;
        });
        const replacement = {
          type: "project",
          id: source.id,
          object: { ...source, title: "Reused" },
          body: "changed",
          expectedChecksum: original.checksum,
        };
        try {
          await Promise.race([entered.promise, held]);
          await expect(diagram.replace(replacement)).rejects.toMatchObject({
            code: "LOCK_TIMEOUT",
          });
          expect((await runtime.facade.get("project", source.id)).checksum).toBe(original.checksum);
        } finally {
          release.resolve();
          await held;
        }
        expect((await diagram.replace(replacement)).object.title).toBe("Reused");
        await expect(diagram.replace(replacement)).rejects.toMatchObject({
          code: "CHECKSUM_CONFLICT",
        });
      } finally {
        await diagram.close();
      }
      expect((await runtime.facade.get("project", source.id)).object.title).toBe("Reused");
      await expect(lstat(path.join(f.vault, ".object-mcp-lock.sqlite"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      release.resolve();
      await peer.close();
      await runtime.close();
    }
  });
});

test("the staged repository reuses the planning runtime through mount and source writes", async () => {
  await withTmpDir("owner-facade-repository-", async (dir) => {
    const f = await fixture(dir);
    const runtime = await createOwnerBoundMcpRuntime({ ...f, profile: "planning" });
    try {
      await runtime.facade.whenReady();
      const open = spyOn(SqliteProcessLock, "open");
      try {
        const host = await prepareDiagramHost({ ...f, facade: runtime.facade });
        const repository = new DotLocalRepository(host.storagePaths, undefined, host);
        try {
          await repository.createSource(preparedModel, {
            type: "project",
            object: source,
            body: "from repository",
          });
          expect((await runtime.facade.get("project", source.id)).body).toBe("from repository");
          expect(open).not.toHaveBeenCalled();
        } finally {
          await repository.close();
        }
        expect(runtime.facade.readiness().state).toBe("ready");
        const now = new Date("2026-01-01T00:00:00Z");
        const afterClose = await runtime.facade.create("project", {
          ...source,
          id: "after-close",
          createdAt: now,
          updatedAt: now,
        });
        expect(afterClose.object.id).toBe("after-close");
      } finally {
        open.mockRestore();
      }
    } finally {
      await runtime.close();
    }
  });
});

test("identical config, a generic resilience wrapper, and cloned or proxied facade do not attest", async () => {
  await withTmpDir("owner-facade-lookalike-", async (dir) => {
    const f = await fixture(dir);
    const config = defineConfig({
      ...f.config,
      sqlite: { ...f.config.sqlite, lockPath: f.coordinator },
    });
    const bound = await createOwnerBoundFramework({ definitions: coreDefinitions, config });
    const autoBound = await createFramework({ definitions: coreDefinitions, config });
    const custom = await createResilientRuntime({
      definitions: coreDefinitions,
      config,
      factory: async () => bound,
    });
    try {
      await custom.whenReady();
      expect((await prepareDiagramHost({ ...f, config, facade: autoBound })).primarySource.facade).toBe(autoBound);
      for (const facade of [{ ...custom }, custom, new Proxy(bound, {})]) {
        await expect(prepareDiagramHost({ ...f, config, facade })).rejects.toMatchObject(
          unavailable,
        );
      }
      await absentEffects(f.model);
      expect(Reflect.set(bound, "mutate", autoBound.mutate.bind(autoBound))).toBe(false);
      expect(Reflect.set(bound, "store", {})).toBe(false);
    } finally {
      await custom.close();
      await autoBound.close();
      await bound.close();
    }
  });
});

test("different physical owner and contradicted authored route are refused before effects", async () => {
  await withTmpDir("owner-facade-foreign-", async (dir) => {
    const f = await fixture(dir);
    const other = path.join(f.projectRoot, "foreign-vault");
    await enrollFreshVault({ vaultPath: other, driver: "bun" });
    const foreign = defineConfig({ ...f.config, root: other });
    const bound = await createOwnerBoundFramework({
      definitions: coreDefinitions,
      config: f.config,
    });
    try {
      await expect(
        prepareDiagramHost({ ...f, config: foreign, facade: bound }),
      ).rejects.toMatchObject({ code: "VAULT_OWNER_UNVERIFIABLE" });
      const alternate = path.join(f.projectRoot, "not-the-owner.sqlite");
      await writeFile(alternate, "unrelated bytes", { mode: 0o600 });
      const conflict = defineConfig({
        ...f.config,
        sqlite: { ...f.config.sqlite, lockPath: alternate },
      });
      await expect(
        prepareDiagramHost({ ...f, config: conflict, facade: bound }),
      ).rejects.toMatchObject({ code: "VAULT_COORDINATOR_CONFLICT" });
      expect(await readFile(alternate, "utf8")).toBe("unrelated bytes");
      await expect(lstat(`${alternate}-journal`)).rejects.toMatchObject({ code: "ENOENT" });
      await absentEffects(f.model);
    } finally {
      await bound.close();
    }
  });
});

test.each(["closed", "replaced-record"] as const)(
  "repository preflight rejects a %s witnessed writer",
  async (failure) => {
    await withTmpDir("owner-facade-late-dispute-", async (dir) => {
      const f = await fixture(dir);
      const facade = await createOwnerBoundFramework({
        definitions: coreDefinitions,
        config: f.config,
      });
      try {
        const host = await prepareDiagramHost({ ...f, facade });
        if (failure === "closed") await facade.close();
        else {
          const file = path.join(f.vault, VAULT_OWNER_FILENAME);
          const bytes = await readFile(file);
          await rename(file, path.join(f.projectRoot, "former-owner"));
          await writeFile(file, bytes, { mode: 0o600 });
        }
        const attempt = await Promise.resolve()
          .then(() => new DotLocalRepository(host.storagePaths, undefined, host))
          .then(
            async (repository) => {
              await repository.close();
              return "unexpectedly admitted";
            },
            (error: unknown) => error,
          );
        expect(attempt).toMatchObject({
          code: failure === "closed" ? "VAULT_WRITER_UNVERIFIABLE" : "VAULT_OWNER_UNVERIFIABLE",
        });
        await absentEffects(f.model);
      } finally {
        await facade.close();
      }
    });
  },
);

test("direct diagram reuse accepts a proved source alias without trusting facade config", async () => {
  await withTmpDir("owner-facade-allowed-alias-", async (dir) => {
    const f = await fixture(dir);
    const alias = path.join(f.projectRoot, "authorized-source");
    await symlink(f.vault, alias);
    const config = defineConfig({
      ...f.config,
      root: alias,
      sync: { ...f.config.sync, allowedSymlinkRoots: [f.projectRoot] },
    });
    const facade = await createOwnerBoundFramework({
      definitions: coreDefinitions,
      config: f.config,
    });
    try {
      const diagram = await createDiagramSource({
        ...f,
        config,
        facade,
        definitions: coreDefinitions,
      });
      try {
        expect((await diagram.create("project", source, "through alias")).object.id).toBe(
          source.id,
        );
        await rename(alias, path.join(f.projectRoot, "former-alias"));
        await symlink(f.projectRoot, alias);
        await expect(diagram.resync()).rejects.toMatchObject({ code: "VAULT_OWNER_UNVERIFIABLE" });
      } finally {
        await diagram.close();
      }
      expect((await facade.get("project", source.id)).body).toBe("through alias");
    } finally {
      await facade.close();
    }
  });
});

test("strict read-only runtime never opens an owner writer or enrolls its source", async () => {
  await withTmpDir("owner-facade-strict-", async (dir) => {
    const projectRoot = await realpath(dir);
    const vault = path.join(projectRoot, "unowned");
    await mkdir(vault, { mode: 0o700 });
    const config = defineConfig({
      root: vault,
      sqlite: { driver: "bun", path: ":memory:" },
      embeddings: { provider: "disabled" },
    });
    const open = spyOn(SqliteProcessLock, "open");
    const runtime = await createOwnerBoundMcpRuntime({
      projectRoot,
      config,
      profile: "strict-read-only",
    });
    try {
      expect(runtime.facade.readiness().state).toBe("idle");
      await expect(runtime.facade.create("project", source)).rejects.toMatchObject({
        code: "READ_ONLY",
      });
      expect(open).not.toHaveBeenCalled();
      await expect(lstat(path.join(vault, VAULT_OWNER_FILENAME))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      open.mockRestore();
      await runtime.close();
    }
  });
});

test("a staged runtime degraded to source-only reads cannot attest a writer", async () => {
  await withTmpDir("owner-facade-degraded-", async (dir) => {
    const projectRoot = await realpath(dir);
    const vault = path.join(projectRoot, "unowned");
    await mkdir(vault, { mode: 0o700 });
    const config = defineConfig({
      root: vault,
      sqlite: { driver: "bun", path: ":memory:" },
      embeddings: { provider: "disabled" },
    });
    const runtime = await createOwnerBoundMcpRuntime({ projectRoot, config });
    try {
      await expect(runtime.facade.whenReady()).rejects.toMatchObject({
        code: "CAPABILITY_START_FAILED",
      });
      await expect(
        prepareDiagramHost({
          [OWNER_BOUND_STORAGE]: true,
          projectRoot,
          config,
          facade: runtime.facade,
        }),
      ).rejects.toMatchObject(unavailable);
      await expect(lstat(path.join(projectRoot, ".local"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await runtime.close();
    }
  });
});
