import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type CreateFrameworkOptions, createFramework } from "../../src/framework.ts";

export async function workflowFixture(
  options: Pick<CreateFrameworkOptions, "mutationObserver"> = {},
) {
  const directory = await mkdtemp(path.join(tmpdir(), "structree-workflow-"));
  const open = () =>
    createFramework({
      baseDirectory: directory,
      config: {
        root: "objects",
        sqlite: { path: "cache/index.sqlite", driver: "bun" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
        writes: { checksumGuard: true },
      },
      ...options,
    });
  const framework = await open();
  return {
    directory,
    framework,
    open,
    async close() {
      await framework.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
