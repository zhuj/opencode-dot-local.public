import { expect, test } from "bun:test";
import {
  chmod,
  link,
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { fieldsObject } from "../../../../test/helpers/object-fields-fixture.ts";
import {
  createPrivateReceiptScope,
  withTmpDir,
} from "../../../../test/helpers/write-receipt-fixture.ts";
import { createFramework } from "../../../framework.ts";
import { MUTATION_JOURNAL_DIRECTORY, mutationFingerprint } from "../../../lib/mutations.ts";
import { createResilientRuntime } from "../../../lib/resilient-runtime.ts";
import { createSourceAccess } from "../../../lib/source-access/index.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { ConfinedFilesystem } from "../../../lib/vault/index.ts";
import { isRecord } from "../../../lib/vault/read-data.ts";
import { createMcpServer } from "../../../mcp.ts";
import { coreDefinitions } from "../../../registry.ts";
import { purgeDeletedObject } from "../mutations.ts";
import { writeObject } from "../operations-mcp.ts";
import type { ToolCatalog } from "../tool-catalog.ts";
import { createWorkflowRuntime, registerWorkflowHostContext } from "../workflow-profiles.ts";
import { workflowWorkspaceId } from "../workspace-identity.ts";

const toolName = "objects_get_write_receipt";
const serverInfo = { name: "write-receipt-test", version: "1" };
const address = { type: "project", id: "receipt-project" };
const createRequest = {
  ...address,
  requestId: "Create-Receipt-Project",
  operation: "create",
  object: { ...fieldsObject(address.type, { id: address.id }), metadata: {} },
  body: "Source body should not appear in a receipt.",
} as const;

function config(root = "objects") {
  return {
    root,
    sqlite: { path: `${root}-cache/index.sqlite`, driver: "bun" },
    embeddings: { provider: "disabled" },
    sync: { watch: false, rescanIntervalMs: 0 },
  } as const;
}

async function withClient<T>(
  facade: ObjectFacade,
  toolCatalog: ToolCatalog,
  use: (client: Client) => Promise<T>,
  strictReadOnly = false,
): Promise<T> {
  const client = new Client(serverInfo);
  const [transport, peer] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => createMcpServer(facade, serverInfo, { toolCatalog, strictReadOnly }),
    { transport: peer },
  );
  try {
    await client.connect(transport);
    return await use(client);
  } finally {
    await client.close();
    await server.close();
  }
}

function scope(facade: ObjectFacade) {
  const workspaceId = workflowWorkspaceId(facade);
  if (workspaceId === null) throw new Error("Missing fixture workspace.");
  return workspaceId;
}

async function lookup(client: Client, workspaceId: string, overrides = {}) {
  const result = await client.callTool({
    name: toolName,
    arguments: { ...address, requestId: createRequest.requestId, workspaceId, ...overrides },
  });
  expect(result.isError).not.toBe(true);
  return result.structuredContent;
}

test("a receipt stays unresolved until its matching pending pointer is settled", async () => {
  await withTmpDir("write-receipt-commit-", async (directory) => {
    await mkdir(join(directory, "objects"), { mode: 0o700 });
    const prepared = Promise.withResolvers<void>();
    const receipted = Promise.withResolvers<void>();
    const allowCommit = Promise.withResolvers<void>();
    const dropObservation = Promise.withResolvers<void>();
    const framework = await createFramework({
      baseDirectory: directory,
      config: config(),
      mutationObserver: async (phase) => {
        if (phase === "prepared") {
          prepared.resolve();
          await allowCommit.promise;
        } else if (phase === "receipted") {
          receipted.resolve();
          await dropObservation.promise;
          throw new Error("The write observation was lost.");
        }
      },
    });
    const workspaceId = scope(framework);
    const journal = join(framework.config.root, MUTATION_JOURNAL_DIRECTORY);
    const filename = `${mutationFingerprint(createRequest.requestId)}.json`;
    const receiptPath = join(journal, "requests", filename);
    try {
      await withClient(framework, "core", async (client) => {
        const tools = (await client.listTools()).tools;
        expect(tools.find(({ name }) => name === toolName)?.annotations?.readOnlyHint).toBe(true);
        expect(await lookup(client, workspaceId)).toEqual({ status: "unresolved" });
        await expect(readdir(journal)).rejects.toMatchObject({ code: "ENOENT" });
        await createPrivateReceiptScope(framework.config.root);
        const mutation = client.callTool({ name: "objects_write", arguments: createRequest });
        try {
          await Promise.race([
            prepared.promise,
            mutation.then(() => {
              throw new Error("The write ended before preparation.");
            }),
          ]);
          const preparedRecord = await readFile(receiptPath, "utf8");
          expect(await lookup(client, workspaceId)).toEqual({ status: "unresolved" });
          expect(await readFile(receiptPath, "utf8")).toBe(preparedRecord);
          allowCommit.resolve();
          await Promise.race([
            receipted.promise,
            mutation.then(() => {
              throw new Error("The write ended before its receipt.");
            }),
          ]);
          const pending = await readdir(join(journal, "pending"));
          expect(pending).toHaveLength(1);
          const committedRecord = await readFile(receiptPath, "utf8");
          const source = await framework.get(address.type, address.id);
          expect(await lookup(client, workspaceId)).toEqual({ status: "unresolved" });
          const recovered = {
            status: "committed",
            receipt: {
              ...address,
              requestId: createRequest.requestId,
              workspaceId,
              recordedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
              checksum: source.checksum,
            },
          };
          for (const mismatch of [
            { id: "some-other-project" },
            { type: "experiment" },
            { requestId: createRequest.requestId.toLowerCase() },
          ])
            expect(await lookup(client, workspaceId, mismatch)).toEqual({ status: "unresolved" });
          expect(await readFile(receiptPath, "utf8")).toBe(committedRecord);
          expect(await readdir(join(journal, "requests"))).toEqual([filename]);
          expect(await readdir(join(journal, "pending"))).toEqual(pending);
          expect((await framework.get(address.type, address.id)).checksum).toBe(source.checksum);
          dropObservation.resolve();
          expect((await mutation).isError).toBe(true);
          expect(await lookup(client, workspaceId)).toEqual({ status: "unresolved" });
          const retry = await client.callTool({ name: "objects_write", arguments: createRequest });
          expect(retry.isError).not.toBe(true);
          expect(await lookup(client, workspaceId)).toEqual(recovered);
          expect(await readdir(join(journal, "pending"))).toEqual([]);
          expect(await readFile(receiptPath, "utf8")).toBe(committedRecord);
          expect((await framework.get(address.type, address.id)).checksum).toBe(source.checksum);
        } finally {
          allowCommit.resolve();
          dropObservation.resolve();
          await Promise.allSettled([mutation]);
        }
      });
    } finally {
      await framework.close();
    }
  });
});

test("a historical checksum survives replacement and distinguishes a tombstone from an unlink", async () => {
  await withTmpDir("write-receipt-history-", async (directory) => {
    await createPrivateReceiptScope(join(directory, "objects"));
    const framework = await createFramework({ baseDirectory: directory, config: config() });
    try {
      const created = await writeObject(framework, createRequest);
      const replacement = await writeObject(framework, {
        ...createRequest,
        operation: "replace",
        requestId: "replace-receipt-project",
        expectedChecksum: created.receipt.checksum ?? "",
        body: "A later revision.",
      });
      const tombstone = await writeObject(framework, {
        ...address,
        operation: "delete",
        requestId: "delete-receipt-project",
        expectedChecksum: replacement.receipt.checksum ?? "",
      });
      const deletedChecksum = tombstone.receipt.checksum;
      if (deletedChecksum === null) throw new Error("Expected a tombstone source revision.");
      const requests = join(framework.config.root, MUTATION_JOURNAL_DIRECTORY, "requests");
      const before = await readdir(requests);
      await purgeDeletedObject(framework, {
        ...address,
        expectedChecksum: deletedChecksum,
        cutoff: Date.now() + 1000,
      });
      const added = (await readdir(requests)).filter((name) => !before.includes(name));
      expect(added).toHaveLength(1);
      const [purgeFilename] = added;
      if (purgeFilename === undefined) throw new Error("Missing purge record.");
      const purgeRecord: unknown = JSON.parse(
        await readFile(join(requests, purgeFilename), "utf8"),
      );
      const purgeReceipt = isRecord(purgeRecord) ? purgeRecord.receipt : undefined;
      if (
        !isRecord(purgeReceipt) ||
        typeof purgeReceipt.requestId !== "string" ||
        typeof purgeReceipt.recordedAt !== "string"
      )
        throw new Error("Missing purge receipt identity.");
      const unlinked = {
        receipt: {
          ...address,
          requestId: purgeReceipt.requestId,
          recordedAt: purgeReceipt.recordedAt,
          checksum: null,
        },
      };
      await withClient(framework, "full", async (client) => {
        const workspaceId = scope(framework);
        for (const { receipt } of [created, replacement, tombstone, unlinked])
          expect(
            await lookup(client, workspaceId, {
              type: receipt.type,
              id: receipt.id,
              requestId: receipt.requestId,
            }),
          ).toEqual({
            status: "committed",
            receipt: {
              workspaceId,
              type: receipt.type,
              id: receipt.id,
              requestId: receipt.requestId,
              checksum: receipt.checksum,
              recordedAt: receipt.recordedAt,
            },
          });
      });
    } finally {
      await framework.close();
    }
  });
});

test("only an admitted supported facade exposes recovery, independently of optional projection", async () => {
  await withTmpDir("write-receipt-admission-", async (directory) => {
    await createPrivateReceiptScope(join(directory, "objects"));
    const writer = await createFramework({ baseDirectory: directory, config: config() });
    const originalConfig = writer.config;
    try {
      await writeObject(writer, createRequest);
    } finally {
      await writer.close();
    }
    const brokenProjection = {
      ...originalConfig,
      sqlite: { ...originalConfig.sqlite, path: join(originalConfig.root, "projects") },
    };
    const runtime = await createResilientRuntime({
      config: brokenProjection,
      definitions: coreDefinitions,
    });
    const sourceOnly = await createSourceAccess({
      config: originalConfig,
      definitions: coreDefinitions,
    });
    const strict = await createWorkflowRuntime({
      config: originalConfig,
      definitions: coreDefinitions,
      profile: "strict-read-only",
    });
    try {
      await expect(runtime.whenReady()).rejects.toMatchObject({ code: "CAPABILITY_START_FAILED" });
      await withClient(runtime, "core", async (client) => {
        expect((await client.listTools()).tools.map(({ name }) => name)).not.toContain(toolName);
      });
      registerWorkflowHostContext(runtime, {
        config: brokenProjection,
        reconciliation: "projection",
      });
      registerWorkflowHostContext(sourceOnly, { config: originalConfig, reconciliation: "none" });
      for (const facade of [sourceOnly, strict])
        await withClient(facade, "full", async (client) => {
          expect((await client.listTools()).tools.map(({ name }) => name)).not.toContain(toolName);
          await expect(client.callTool({ name: toolName, arguments: {} })).rejects.toThrow(
            "not found",
          );
        });
      const { mutate: _mutate, getWriteReceipt, ...readMethods } = runtime;
      if (!getWriteReceipt) throw new Error("Missing the native recovery capability.");
      let reads = 0;
      const withoutWriter: ObjectFacade = {
        ...readMethods,
        getWriteReceipt(request, signal) {
          reads++;
          return getWriteReceipt(request, signal);
        },
      };
      registerWorkflowHostContext(withoutWriter, {
        config: brokenProjection,
        reconciliation: "none",
      });
      await withClient(withoutWriter, "minimal", async (client) => {
        expect((await client.listTools()).tools.map(({ name }) => name)).not.toContain(toolName);
        await expect(
          client.callTool({
            name: toolName,
            arguments: {
              ...address,
              requestId: createRequest.requestId,
              workspaceId: scope(runtime),
            },
          }),
        ).rejects.toThrow(/disabled|not found/);
        expect(reads).toBe(0);
      });
      await withClient(withoutWriter, "core", async (client) => {
        const workspaceId = scope(runtime);
        const capabilities = await client.callTool({
          name: "dot_local_capabilities",
          arguments: {},
        });
        expect(capabilities.structuredContent).toMatchObject({
          optionalRuntime: "failed",
          entryPoints: { available: expect.arrayContaining([toolName]) },
        });
        expect(await lookup(client, workspaceId)).toMatchObject({ status: "committed" });
        for (const invalid of [
          { workspaceID: workspaceId },
          { workspaceId, path: "fixture.json" },
        ]) {
          const accepted = await client
            .callTool({
              name: toolName,
              arguments: { ...address, requestId: createRequest.requestId, ...invalid },
            })
            .then(
              (result) => result.isError !== true,
              () => false,
            );
          expect(accepted).toBe(false);
        }
        const wrongWorkspace = `sha256:${"0".repeat(64)}`;
        const foreign = (requestId: string) =>
          client.callTool({
            name: toolName,
            arguments: { ...address, requestId, workspaceId: wrongWorkspace },
          });
        const denied = await foreign(createRequest.requestId);
        expect(denied.isError).toBe(true);
        expect(denied.structuredContent).toMatchObject({ error: { code: "WORKSPACE_MISMATCH" } });
        expect((await foreign("missing-request")).structuredContent).toEqual(
          denied.structuredContent,
        );
        expect(reads).toBe(1);
        registerWorkflowHostContext(withoutWriter, {
          config: originalConfig,
          profile: "strict-read-only",
          reconciliation: "none",
        });
        const blocked = await client.callTool({
          name: toolName,
          arguments: { ...address, requestId: createRequest.requestId, workspaceId },
        });
        expect(blocked.isError).toBe(true);
        expect(reads).toBe(1);
      });
      await withClient(
        runtime,
        "full",
        async (client) => {
          expect((await client.listTools()).tools.map(({ name }) => name)).not.toContain(toolName);
        },
        true,
      );
    } finally {
      await Promise.all([strict.close(), sourceOnly.close(), runtime.close()]);
    }
  });
});

test("a receipt lookup never follows a file or directory symlink to an alternate journal", async () => {
  await withTmpDir("write-receipt-confinement-", async (directory) => {
    await createPrivateReceiptScope(join(directory, "objects"));
    await createPrivateReceiptScope(join(directory, "other"));
    const workspace = (root: string) =>
      createFramework({
        baseDirectory: directory,
        config: { ...config(root), sync: { ...config().sync, allowedSymlinkRoots: [directory] } },
      });
    const current = await workspace("objects");
    const other = await workspace("other");
    try {
      const { receipt: localReceipt } = await writeObject(current, createRequest);
      const localChecksum = localReceipt.checksum;
      if (localChecksum === null) throw new Error("Missing local source checksum.");
      const foreignRequest = { ...createRequest, requestId: "other-workspace-request" };
      const foreign = await writeObject(other, foreignRequest);
      const localRequests = join(current.config.root, MUTATION_JOURNAL_DIRECTORY, "requests");
      const foreignRequests = join(other.config.root, MUTATION_JOURNAL_DIRECTORY, "requests");
      const filename = `${mutationFingerprint(foreignRequest.requestId)}.json`;
      const foreignPath = join(foreignRequests, filename);
      const baseline = await readFile(foreignPath, "utf8");
      await symlink(foreignPath, join(localRequests, filename));
      const hardlinkRequest = {
        ...createRequest,
        requestId: "linked-workspace-request",
        operation: "replace",
        expectedChecksum: foreign.receipt.checksum ?? "",
      } as const;
      await writeObject(other, hardlinkRequest);
      const hardlinkName = `${mutationFingerprint(hardlinkRequest.requestId)}.json`;
      await link(join(foreignRequests, hardlinkName), join(localRequests, hardlinkName));
      const corruptRequestId = "invalid-record-request";
      const corruptName = `${mutationFingerprint(corruptRequestId)}.json`;
      const record: unknown = JSON.parse(baseline);
      if (!isRecord(record) || !isRecord(record.receipt))
        throw new Error("Invalid fixture record.");
      const corrupt = JSON.stringify({
        ...record,
        receipt: { ...record.receipt, requestId: corruptRequestId, checksum: "0".repeat(64) },
      });
      await writeFile(join(localRequests, corruptName), corrupt);
      await withClient(current, "full", async (client) => {
        const workspaceId = scope(current);
        expect(await lookup(client, workspaceId)).toMatchObject({
          receipt: { checksum: localChecksum },
        });
        expect(await lookup(client, workspaceId, { requestId: foreignRequest.requestId })).toEqual({
          status: "unresolved",
        });
        expect(await lookup(client, workspaceId, { requestId: hardlinkRequest.requestId })).toEqual(
          {
            status: "unresolved",
          },
        );
        expect(await lookup(client, workspaceId, { requestId: corruptRequestId })).toEqual({
          status: "unresolved",
        });
        expect(await readFile(join(localRequests, corruptName), "utf8")).toBe(corrupt);
        await rename(localRequests, `${localRequests}-original`);
        await symlink(foreignRequests, localRequests);
        expect(await lookup(client, workspaceId, { requestId: foreignRequest.requestId })).toEqual({
          status: "unresolved",
        });
        expect(await readFile(foreignPath, "utf8")).toBe(baseline);
        expect((await current.get(address.type, address.id)).checksum).toBe(localChecksum);
      });
    } finally {
      await Promise.all([other.close(), current.close()]);
    }
  });
});

test("portable confinement fails closed for isolated file reads without changing ordinary reads", async () => {
  await withTmpDir("write-receipt-portable-", async (directory) => {
    await writeFile(join(directory, "fixture.txt"), "ordinary source read");
    const fs = new ConfinedFilesystem(directory, { readOnly: true, confinement: "portable" });
    try {
      expect(await fs.readText("fixture.txt")).toBe("ordinary source read");
      await expect(fs.readTextWithoutLinks("fixture.txt")).rejects.toMatchObject({
        code: "CAPABILITY_UNAVAILABLE",
      });
    } finally {
      await fs.close();
    }
  });
});

async function withSharedWrite(
  path: string,
  additionalMode: number,
  use: () => Promise<void>,
): Promise<void> {
  const mode = (await stat(path)).mode & 0o7777;
  await chmod(path, mode | additionalMode);
  try {
    await use();
  } finally {
    await chmod(path, mode);
  }
}

test("a valid receipt is unresolved while any part of its scope is shared writable", async () => {
  await withTmpDir("write-receipt-custody-", async (directory) => {
    const storage = join(directory, "physical-objects");
    await createPrivateReceiptScope(storage);
    await symlink(storage, join(directory, "objects"));
    const framework = await createFramework({
      baseDirectory: directory,
      config: { ...config(), sync: { ...config().sync, allowedSymlinkRoots: [directory] } },
    });
    try {
      const { receipt } = await writeObject(framework, createRequest);
      const root = framework.config.root;
      const journal = join(root, MUTATION_JOURNAL_DIRECTORY);
      const requests = join(journal, "requests");
      const entry = join(requests, `${mutationFingerprint(receipt.requestId)}.json`);
      const recorded = await readFile(entry, "utf8");
      await withClient(framework, "core", async (client) => {
        const workspaceId = scope(framework);
        expect(await lookup(client, workspaceId)).toMatchObject({ status: "committed" });
        for (const [path, bit] of [
          [root, 0o020],
          [journal, 0o002],
          [requests, 0o020],
          [entry, 0o002],
        ] as const) {
          await withSharedWrite(path, bit, async () => {
            expect(await lookup(client, workspaceId)).toEqual({ status: "unresolved" });
            expect(await lookup(client, workspaceId, { requestId: "no-such-request" })).toEqual({
              status: "unresolved",
            });
            expect(await readFile(entry, "utf8")).toBe(recorded);
          });
        }
        expect(await lookup(client, workspaceId)).toMatchObject({ status: "committed" });
      });
    } finally {
      await framework.close();
    }
  });
});

test("native runtimes do not advertise a journal whose directory scope is shared writable at admission", async () => {
  await withTmpDir("write-receipt-custody-admission-", async (directory) => {
    await createPrivateReceiptScope(join(directory, "objects"));
    const options = { baseDirectory: directory, config: config() };
    const writer = await createFramework(options);
    const resolved = writer.config;
    try {
      await writeObject(writer, createRequest);
    } finally {
      await writer.close();
    }
    const requests = join(resolved.root, MUTATION_JOURNAL_DIRECTORY, "requests");
    await withSharedWrite(requests, 0o020, async () => {
      const native = await createFramework(options);
      try {
        expect(native.getWriteReceipt).toBeUndefined();
        expect((await native.get(address.type, address.id)).object.id).toBe(address.id);
      } finally {
        await native.close();
      }
      const brokenProjection = {
        ...resolved,
        sqlite: { ...resolved.sqlite, path: join(resolved.root, "projects") },
      };
      const runtime = await createResilientRuntime({
        config: brokenProjection,
        definitions: coreDefinitions,
      });
      try {
        await expect(runtime.whenReady()).rejects.toMatchObject({
          code: "CAPABILITY_START_FAILED",
        });
        registerWorkflowHostContext(runtime, {
          config: brokenProjection,
          reconciliation: "projection",
        });
        await withClient(runtime, "core", async (client) => {
          expect((await client.listTools()).tools.map(({ name }) => name)).not.toContain(toolName);
        });
      } finally {
        await runtime.close();
      }
    });
  });
});

test("receipt reads recheck custody of an ancestor and the file after taking bytes", async () => {
  await withTmpDir("write-receipt-custody-inflight-", async (directory) => {
    await createPrivateReceiptScope(join(directory, "objects"));
    const writer = await createFramework({ baseDirectory: directory, config: config() });
    const resolved = writer.config;
    try {
      await writeObject(writer, createRequest);
    } finally {
      await writer.close();
    }
    const journal = join(resolved.root, MUTATION_JOURNAL_DIRECTORY);
    const entry = join(journal, "requests", `${mutationFingerprint(createRequest.requestId)}.json`);
    let afterRead: (() => Promise<void>) | undefined;
    const source = await createSourceAccess({
      config: resolved,
      definitions: coreDefinitions,
      nativeWriteReceipts: true,
      async readBuffer(handle, buffer, offset, length, position) {
        const result = await handle.read(buffer, offset, length, position);
        if (result.bytesRead > 0) await afterRead?.();
        return result;
      },
    });
    try {
      const reader = source.getWriteReceipt;
      if (!reader) throw new Error("Expected trusted fixture receipt scope.");
      const request = { ...address, requestId: createRequest.requestId };
      expect(await reader(request)).toMatchObject(request);
      for (const path of [journal, entry]) {
        const mode = (await stat(path)).mode & 0o7777;
        afterRead = () => chmod(path, mode | 0o020);
        try {
          expect(await reader(request)).toBeNull();
          expect((await stat(path)).mode & 0o020).toBe(0o020);
        } finally {
          afterRead = undefined;
          await chmod(path, mode);
        }
      }
    } finally {
      await source.close();
    }
  });
});

test("an ordinary committed receipt becomes unresolved after writer retention prunes it", async () => {
  await withTmpDir("write-receipt-pruned-", async (directory) => {
    await createPrivateReceiptScope(join(directory, "objects"));
    const framework = await createFramework({
      baseDirectory: directory,
      config: { ...config(), journalRetention: { enabled: true, maxCount: 1, maxAgeDays: 30 } },
    });
    try {
      const { receipt } = await writeObject(framework, createRequest);
      const expectedChecksum = receipt.checksum;
      if (expectedChecksum === null) throw new Error("Expected a source revision.");
      const requests = join(framework.config.root, MUTATION_JOURNAL_DIRECTORY, "requests");
      const prunedFile = `${mutationFingerprint(receipt.requestId)}.json`;
      await withClient(framework, "core", async (client) => {
        const workspaceId = scope(framework);
        expect(await readdir(requests)).toEqual([prunedFile]);
        expect(await lookup(client, workspaceId)).toMatchObject({ status: "committed" });
        const latest = "newer-retained-request";
        await writeObject(framework, {
          ...createRequest,
          requestId: latest,
          operation: "replace",
          expectedChecksum,
          body: "Retained revision",
        });
        expect(await readdir(requests)).toEqual([`${mutationFingerprint(latest)}.json`]);
        expect(await lookup(client, workspaceId)).toEqual({ status: "unresolved" });
        expect(await lookup(client, workspaceId, { requestId: latest })).toMatchObject({
          status: "committed",
        });
      });
    } finally {
      await framework.close();
    }
  });
});
