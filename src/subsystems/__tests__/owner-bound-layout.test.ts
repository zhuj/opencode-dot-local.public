import { expect, spyOn, test } from "bun:test";
import type { MakeDirectoryOptions, Mode, PathLike } from "node:fs";
import * as fs from "node:fs/promises";
import { lstat, mkdir, readdir, realpath, rename, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../test/helpers/write-receipt-fixture.ts";
import { defineConfig, LOCAL_LOCK_RELATIVE_PATH } from "../../lib/config.ts";
import { VAULT_OWNER_FILENAME, VaultOwnerBinding } from "../../lib/vault/owner-binding.ts";
import { enrollFreshVault } from "../../lib/vault/owner-enrollment.ts";
import { ensureOwnerBoundSubsystemLayout } from "../layout.ts";

test("staged scaffold enrolls the actual fresh default leaf before creating collections", async () => {
  await withTmpDir("owner-bound-layout-fresh-", async (dir) => {
    const root = await realpath(dir);
    const config = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
    await ensureOwnerBoundSubsystemLayout(root, config);
    const binding = await VaultOwnerBinding.admit({ vaultPath: config.root });
    try {
      expect(binding.coordinatorPath).toBe(path.join(root, LOCAL_LOCK_RELATIVE_PATH));
      expect(await readdir(config.root)).toContain(VAULT_OWNER_FILENAME);
      expect(await readdir(config.root)).toContain("graph");
    } finally {
      await binding.close();
    }
  });
});

test("staged scaffold refuses even an empty pre-existing vault with no owner", async () => {
  await withTmpDir("owner-bound-layout-existing-", async (dir) => {
    const root = await realpath(dir);
    const config = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
    await mkdir(config.root, { recursive: true });
    await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toMatchObject({
      code: "VAULT_OWNER_UNVERIFIABLE",
    });
    expect(await readdir(config.root)).toEqual([]);
    await expect(lstat(path.join(root, LOCAL_LOCK_RELATIVE_PATH))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

test("staged scaffold never follows a default proposal over an approved custom lock", async () => {
  await withTmpDir("owner-bound-layout-custom-", async (dir) => {
    const root = await realpath(dir);
    const custom = path.join(root, "pinned.sqlite");
    const config = defineConfig(
      { sqlite: { driver: "bun", path: ":memory:", lockPath: custom } },
      root,
    );
    await ensureOwnerBoundSubsystemLayout(root, config);
    const binding = await VaultOwnerBinding.admit({ vaultPath: config.root });
    try {
      expect(binding.coordinatorPath).toBe(custom);
      await expect(lstat(path.join(root, LOCAL_LOCK_RELATIVE_PATH))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await binding.close();
    }
  });
});

test("retired layout evidence blocks staging before any new vault is created", async () => {
  await withTmpDir("owner-bound-layout-legacy-", async (dir) => {
    const root = await realpath(dir);
    const config = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
    const state = path.dirname(config.root);
    await mkdir(state);
    await writeFile(path.join(state, ".subsystem-layout-v2"), "legacy marker");
    await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toThrow(
      "offline migration",
    );
    expect(await readdir(state)).toEqual([".subsystem-layout-v2"]);
  });
});

test.each([
  ["native child", ".local/objects/new"],
  ["vault ancestor", "."],
  ["coordinator sidecar", `${LOCAL_LOCK_RELATIVE_PATH}-wal`],
  ["reserved metadata", `adapter/${VAULT_OWNER_FILENAME}`],
])("staged fresh scaffold refuses %s before creating state or adapters", async (_, route) => {
  await withTmpDir("owner-layout-preflight-", async (dir) => {
    const root = await realpath(dir);
    const base = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
    const config = {
      ...base,
      memoryFiles: { enabled: true, root: "safe-other" },
      progressFiles: { enabled: true, root: route },
    };
    await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toMatchObject({
      code: "UNSAFE_PATH",
    });
    expect(await readdir(root)).toEqual([]);
  });
});

test.each(["aliased missing vault child", "recorded coordinator parent"] as const)(
  "existing staged scaffold refuses a %s before source effects",
  async (kind) => {
    await withTmpDir("owner-layout-relocated-", async (dir) => {
      const root = await realpath(dir);
      const state = path.join(root, ".local");
      const vault = path.join(root, "relocated");
      const lockParent = path.join(root, "coordinator");
      const lock = path.join(lockParent, "actual.sqlite");
      await mkdir(state, { mode: 0o700 });
      await mkdir(lockParent, { mode: 0o700 });
      await enrollFreshVault({ vaultPath: vault, assertedCoordinatorPath: lock, driver: "bun" });
      await symlink(vault, path.join(state, "objects"));
      await mkdir(path.join(vault, "prefix"), { mode: 0o700 });
      await symlink(path.join(vault, "prefix"), path.join(root, "adapter-alias"));
      const config = {
        ...defineConfig(
          { sqlite: { driver: "bun", path: ":memory:" }, sync: { allowedSymlinkRoots: [root] } },
          root,
        ),
        memoryFiles: {
          enabled: true,
          root: kind === "recorded coordinator parent" ? "coordinator" : "adapter-alias/missing",
        },
      };
      await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      expect((await readdir(vault)).sort()).toEqual([VAULT_OWNER_FILENAME, "prefix"]);
      expect(await readdir(path.join(vault, "prefix"))).toEqual([]);
      expect(await readdir(lockParent)).toEqual(["actual.sqlite"]);
    });
  },
);

test("disjoint staged adapters can be scaffolded through a trusted existing alias", async () => {
  await withTmpDir("owner-layout-disjoint-", async (dir) => {
    const root = await realpath(dir);
    const separate = path.join(root, "separate");
    await mkdir(separate, { mode: 0o700 });
    await symlink(separate, path.join(root, "alias"));
    const config = {
      ...defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root),
      memoryFiles: { enabled: true, root: "alias/shared/memory" },
      progressFiles: { enabled: true, root: "alias/shared/progress" },
    };
    await ensureOwnerBoundSubsystemLayout(root, config);
    await ensureOwnerBoundSubsystemLayout(root, config);
    expect((await lstat(path.join(separate, "shared", "memory"))).isDirectory()).toBe(true);
    expect((await lstat(path.join(separate, "shared", "progress"))).isDirectory()).toBe(true);
  });
});

function interceptMkdir(
  phase: "before" | "after",
  inspect: (filename: string, create: typeof fs.mkdir) => Promise<void>,
) {
  const create = fs.mkdir;
  function mkdirHook(
    filename: PathLike,
    options: MakeDirectoryOptions & { recursive: true },
  ): Promise<string | undefined>;
  function mkdirHook(
    filename: PathLike,
    options?: Mode | (MakeDirectoryOptions & { recursive?: false | undefined }) | null,
  ): Promise<void>;
  function mkdirHook(
    filename: PathLike,
    options?: Mode | MakeDirectoryOptions | null,
  ): Promise<string | undefined>;
  function mkdirHook(
    filename: PathLike,
    options?: Mode | MakeDirectoryOptions | null,
  ): Promise<string | undefined> | Promise<void> {
    return (async () => {
      if (phase === "before" && typeof filename === "string") await inspect(filename, create);
      const result = await create(filename, options);
      if (phase === "after" && typeof filename === "string") await inspect(filename, create);
      return result;
    })();
  }
  return spyOn(fs, "mkdir").mockImplementation(mkdirHook);
}

test("staged scaffold rechecks its pinned adapter route at mkdir", async () => {
  await withTmpDir("owner-layout-route-drift-", async (dir) => {
    const root = await realpath(dir);
    const safe = path.join(root, "safe");
    const alias = path.join(root, "adapter-alias");
    const base = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
    await ensureOwnerBoundSubsystemLayout(root, base);
    await mkdir(safe, { mode: 0o700 });
    await symlink(safe, alias);
    let changed = false;
    const hook = interceptMkdir("after", async (filename) => {
      if (
        !changed &&
        typeof filename === "string" &&
        path.basename(filename) === "owned-prefix" &&
        (await realpath(path.dirname(filename))) === safe
      ) {
        changed = true;
        await rename(alias, path.join(root, "former-alias"));
        await symlink(base.root, alias);
      }
    });
    try {
      const config = {
        ...base,
        memoryFiles: { enabled: true, root: "adapter-alias/owned-prefix/new-adapter" },
      };
      await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      expect(changed).toBe(true);
      expect(await readdir(path.join(safe, "owned-prefix"))).toEqual([]);
      await expect(lstat(path.join(base.root, "owned-prefix"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      hook.mockRestore();
    }
  });
});

test.each(["direct", "alias", "linked marker"] as const)(
  "staged setup refuses a same-mount foreign owner through a %s route",
  async (kind) => {
    await withTmpDir("owner-layout-foreign-marker-", async (dir) => {
      const root = await realpath(dir);
      const foreign = path.join(root, "foreign");
      const prefix = path.join(foreign, "prefix");
      if (kind === "linked marker") {
        await mkdir(foreign, { mode: 0o700 });
        await symlink("missing-owner", path.join(foreign, VAULT_OWNER_FILENAME));
      } else await enrollFreshVault({ vaultPath: foreign, driver: "bun" });
      await mkdir(prefix, { mode: 0o700 });
      if (kind === "alias") await symlink(prefix, path.join(root, "alias"));
      const base = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
      const config = {
        ...base,
        memoryFiles: { enabled: true, root: "safe-before" },
        progressFiles: {
          enabled: true,
          root: kind === "alias" ? "alias/missing" : "foreign/prefix/missing",
        },
      };
      await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      await expect(lstat(path.join(root, ".local"))).rejects.toMatchObject({ code: "ENOENT" });
      await expect(lstat(path.join(root, "safe-before"))).rejects.toMatchObject({ code: "ENOENT" });
      expect(await readdir(prefix)).toEqual([]);
    });
  },
);

test("staged scaffold never adopts a name created after the exclusive plan", async () => {
  await withTmpDir("owner-layout-exclusive-", async (dir) => {
    const root = await realpath(dir);
    const base = defineConfig({ sqlite: { driver: "bun", path: ":memory:" } }, root);
    await ensureOwnerBoundSubsystemLayout(root, base);
    let intervened = false;
    const spy = interceptMkdir("before", async (filename, create) => {
      if (!intervened && typeof filename === "string" && path.basename(filename) === "planned") {
        intervened = true;
        await create(filename, { mode: 0o700 });
        await writeFile(path.join(filename, "theirs"), "foreign");
      }
    });
    try {
      const config = { ...base, memoryFiles: { enabled: true, root: "planned/child" } };
      await expect(ensureOwnerBoundSubsystemLayout(root, config)).rejects.toMatchObject({
        code: "UNSAFE_PATH",
      });
      expect(intervened).toBe(true);
      expect(await readdir(path.join(root, "planned"))).toEqual(["theirs"]);
    } finally {
      spy.mockRestore();
    }
  });
});
