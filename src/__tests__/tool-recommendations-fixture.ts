import "reflect-metadata";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { defineConfig } from "../lib/config.ts";
import { createSourceAccess } from "../lib/source-access/index.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { createMcpServer, type ObjectToolsOptions } from "../mcp.ts";
import { coreDefinitions } from "../registry.ts";
import { createWorkflowRuntime } from "../subsystems/workflows/workflow-profiles.ts";

const cleanup: (() => Promise<void>)[] = [];

export async function closeFixtures(): Promise<void> {
  for (const close of cleanup.splice(0).reverse()) await close();
}

export async function fixture({
  strict = false,
  files = false,
  starting = false,
  schemas = true,
} = {}) {
  const root = await mkdtemp(join(tmpdir(), "tool-recommendations-"));
  cleanup.push(() => rm(root, { recursive: true }));
  const config = {
    ...defineConfig(
      {
        root: "objects",
        sqlite: { driver: "bun", path: "cache/index.sqlite" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
      },
      root,
    ),
    ...(files ? { memoryFiles: { enabled: true }, progressFiles: { enabled: true } } : {}),
  };
  await mkdir(config.root);
  const definitions = schemas ? coreDefinitions : [];
  const passthroughSections = ["memoryFiles", "progressFiles"];
  const startup = Promise.withResolvers<ObjectFacade>();
  const runtime = starting
    ? await createSourceAccess({
        config,
        definitions,
        passthroughSections,
        factory: () => startup.promise,
      })
    : await createWorkflowRuntime({
        config,
        definitions,
        passthroughSections,
        profile: strict ? "strict-read-only" : "ordinary-capture",
      });
  cleanup.push(async () => {
    if (starting) startup.reject(new Error("Release test startup"));
    await runtime.close();
  });
  if (!strict && !starting) await runtime.whenReady();

  return async (options: ObjectToolsOptions = {}) => {
    const server = createMcpServer(runtime, undefined, { projectRoot: root, ...options });
    const client = new Client({ name: "discovery-contract", version: "1" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    cleanup.push(
      () => server.close(),
      () => client.close(),
    );
    await server.connect(serverSide);
    await client.connect(clientSide);
    return {
      client,
      discover: (args: Record<string, unknown> = {}, name = "dot_local_capabilities") =>
        client.callTool({ name, arguments: args }),
    };
  };
}
