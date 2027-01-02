import { expect, test } from "bun:test";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../test/helpers/write-receipt-fixture.ts";
import {
  authoredCoordinatorPath,
  defaultConfig,
  defineConfig,
  LOCAL_LOCK_RELATIVE_PATH,
  loadConfig,
  loadDefaultConfig,
} from "../config.ts";

test("only authored lock paths survive as assertions through repeated config evaluation", async () => {
  await withTmpDir("owner-lock-provenance-", async (dir) => {
    const root = await realpath(dir);
    const generated = defineConfig(defaultConfig, root);
    const withAnotherCache = defineConfig(
      { ...generated, sqlite: { ...generated.sqlite, path: ":memory:" } },
      root,
    );
    expect(authoredCoordinatorPath(withAnotherCache)).toBeUndefined();
    const explicit = defineConfig(
      { root: "custom", sqlite: { path: ":memory:", lockPath: LOCAL_LOCK_RELATIVE_PATH } },
      root,
    );
    expect(authoredCoordinatorPath(defineConfig(explicit, root))).toBe(
      path.join(root, LOCAL_LOCK_RELATIVE_PATH),
    );
    expect(explicit.sqlite.lockPath).toBeUndefined(); // legacy fallback is intentionally unchanged
    const json = path.join(root, "object-mcp.json");
    const yaml = path.join(root, "override.yaml");
    await writeFile(json, JSON.stringify({ sqlite: { lockPath: "json.sqlite" } }));
    await writeFile(yaml, "sqlite:\n  path: ':memory:'\n");
    expect(
      authoredCoordinatorPath(
        await loadDefaultConfig({ projectRoot: root, localConfigFile: yaml }),
      ),
    ).toBeUndefined();
    expect(
      authoredCoordinatorPath(await loadConfig(json, { projectRoot: root, localConfigFile: yaml })),
    ).toBe(path.join(root, "json.sqlite"));
    await mkdir(path.join(root, ".local"));
    await writeFile(yaml, `sqlite:\n  lockPath: ${LOCAL_LOCK_RELATIVE_PATH}\n`);
    const override = await loadConfig(json, { projectRoot: root, localConfigFile: yaml });
    expect(authoredCoordinatorPath(defineConfig(override, root))).toBe(
      path.join(root, LOCAL_LOCK_RELATIVE_PATH),
    );
  });
});
