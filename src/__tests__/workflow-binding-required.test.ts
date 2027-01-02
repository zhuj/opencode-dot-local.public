import { expect, test } from "bun:test";
import { mkdir, realpath, rename } from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { createMcpRuntime, createOwnerBoundMcpRuntime } from "../app/mcp-runtime.ts";
import { createFramework } from "../framework.ts";
import { defineConfig } from "../lib/config.ts";
import { ownerCoordinatorOptions } from "../lib/storage-initialization.ts";
import { probeVaultAdmission } from "../lib/vault/owner-admission.ts";
import { VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { enrollFreshVault } from "../lib/vault/owner-enrollment.ts";
import { coreDefinitions } from "../registry.ts";
import { withWorkflowGuards } from "../subsystems/workflows/mutations.ts";
import {
  createOwnerBoundWorkflowRuntime,
  createWorkflowRuntime,
  getWorkflowHostContext,
  registerWorkflowHostContext,
} from "../subsystems/workflows/workflow-profiles.ts";

function configFor(root: string) {
  return defineConfig({
    root,
    sqlite: { driver: "bun", path: ":memory:" },
    embeddings: { provider: "disabled" },
    sync: { watch: false, rescanIntervalMs: 0 },
  });
}

test("trusted workflow binding remains required even when writer startup fails", async () => {
  await withTmpDir("workflow-binding-failed-", async (dir) => {
    const config = configFor(await realpath(dir));
    const runtime = await createOwnerBoundWorkflowRuntime({
      profile: "planning",
      config,
      definitions: [],
    });
    try {
      expect(getWorkflowHostContext(runtime)).toHaveProperty("bindingRequired", true);
      await expect(runtime.whenReady()).rejects.toMatchObject({ code: "CAPABILITY_START_FAILED" });
      expect(getWorkflowHostContext(runtime)).toHaveProperty("bindingRequired", true);
    } finally {
      await runtime.close();
    }
  });
});

test("admitted app binding survives wrapper re-registration, shutdown, and loss of marker", async () => {
  await withTmpDir("workflow-binding-sticky-", async (dir) => {
    const projectRoot = await realpath(dir);
    const root = path.join(projectRoot, "objects");
    await enrollFreshVault({ vaultPath: root, driver: "bun" });
    const config = configFor(root);
    const admission = await probeVaultAdmission(ownerCoordinatorOptions(config));
    try {
      if (admission.kind !== "owner-bound") throw new Error("Expected the admitted owner fixture.");
      const host = await createOwnerBoundMcpRuntime({ projectRoot, config }, admission);
      let wrapped = host.facade;
      try {
        wrapped = withWorkflowGuards(host.facade);
        await host.facade.whenReady();
        expect(wrapped).not.toBe(host.facade);
        expect(getWorkflowHostContext(wrapped)).toHaveProperty("bindingRequired", true);
        registerWorkflowHostContext(wrapped, {
          config,
          reconciliation: "none",
          profile: "strict-read-only",
        });
        expect(getWorkflowHostContext(host.facade)).toMatchObject({
          profile: "strict-read-only",
          bindingRequired: true,
        });
      } finally {
        await host.close();
      }
      await rename(path.join(root, VAULT_OWNER_FILENAME), path.join(projectRoot, "former-owner"));
      expect(getWorkflowHostContext(wrapped)).toHaveProperty("bindingRequired", true);
    } finally {
      await admission.close();
    }
  });
});

test("ordinary and strict read-only builders omit an unestablished binding requirement", async () => {
  await withTmpDir("workflow-binding-unrequired-", async (dir) => {
    const projectRoot = await realpath(dir);
    const root = path.join(projectRoot, "legacy");
    await mkdir(root, { mode: 0o700 });
    const config = configFor(root);
    const strict = await createOwnerBoundMcpRuntime({
      projectRoot,
      config,
      profile: "strict-read-only",
    });
    try {
      expect(getWorkflowHostContext(strict.facade)).toHaveProperty("profile", "strict-read-only");
      expect(getWorkflowHostContext(strict.facade)).not.toHaveProperty("bindingRequired");
    } finally {
      await strict.close();
    }
    const workflow = await createWorkflowRuntime({ profile: "planning", config, definitions: [] });
    try {
      expect(getWorkflowHostContext(workflow)).toHaveProperty("profile", "planning");
      expect(getWorkflowHostContext(workflow)).not.toHaveProperty("bindingRequired");
    } finally {
      await workflow.close();
    }
    const app = await createMcpRuntime({ projectRoot, config });
    try {
      expect(getWorkflowHostContext(app.facade)).toHaveProperty("reconciliation", "projection");
      expect(getWorkflowHostContext(app.facade)).not.toHaveProperty("bindingRequired");
    } finally {
      await app.close();
    }
  });
});

test.each(["owner-bound", "legacy"] as const)(
  "public application framework retains the binding requirement only on its admitted %s route",
  async (route) => {
    await withTmpDir("public-framework-binding-", async (dir) => {
      const projectRoot = await realpath(dir);
      const root = path.join(projectRoot, "objects");
      if (route === "owner-bound") await enrollFreshVault({ vaultPath: root, driver: "bun" });
      else await mkdir(root, { mode: 0o700 });
      const framework = await createFramework({
        baseDirectory: projectRoot,
        config: configFor(root),
        definitions: coreDefinitions,
      });
      try {
        const context = getWorkflowHostContext(framework);
        expect(context).toHaveProperty("config.root", root);
        if (route === "owner-bound") expect(context).toHaveProperty("bindingRequired", true);
        else expect(context).not.toHaveProperty("bindingRequired");
      } finally {
        await framework.close();
      }
    });
  },
);
