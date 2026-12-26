import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { startServer } from "#diagram/server/api.js";
import { withDeadline } from "../../test/helpers/timing.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { createMcpHttpEndpoint } from "../app/mcp-http.ts";
import { createMaterializationServer } from "../materialization-server.ts";
import { CORE_TOOL_NAMES } from "../subsystems/workflows/tool-catalog.ts";

test("editor HTTP MCP has the stdio tool catalog in both protocol eras and shares the model service", {
  timeout: 20_000,
}, async () => {
  const fixture = await workflowFixture();
  const facade = fixture.framework;
  const host = await prepareDiagramHost({
    projectRoot: fixture.directory,
    config: facade.config,
    facade,
  });
  const factory = (service: Awaited<ReturnType<typeof startServer>>["service"]) =>
    createMaterializationServer(facade, facade.config, undefined, async () => service, {
      projectRoot: fixture.directory,
    });
  const app = await startServer({
    ...host,
    port: 0,
    mcp: (service) => createMcpHttpEndpoint(() => factory(service)),
  });
  const stdio = new Client({ name: "stdio-parity", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const stdioServer = serveStdio(() => factory(app.service), { transport: serverTransport });
  try {
    await stdio.connect(clientTransport);
    // The in-memory stdio seam does not serialize away undefined DTO members.
    // Compare the JSON wire catalog, as the real stdio transport emits it.
    const expected = JSON.parse(JSON.stringify((await stdio.listTools()).tools));
    assert(expected.length > CORE_TOOL_NAMES.size);
    for (const modern of [false, true]) {
      const client = Bun.spawn(
        [
          process.execPath,
          path.resolve(import.meta.dir, "../../test/helpers/editor-mcp-client.ts"),
          app.url,
          modern ? "modern" : "legacy",
        ],
        { stdout: "pipe", stderr: "pipe", stdin: "ignore" },
      );
      const output = new Response(client.stdout).text();
      const errors = new Response(client.stderr).text();
      try {
        const code = await withDeadline(
          client.exited,
          15_000,
          "HTTP MCP client did not finish.",
          () => client.kill("SIGKILL"),
        );
        assert.equal(code, 0, await errors);
        const result = JSON.parse(await output);
        assert.deepEqual(result.tools, expected);
        assert.deepEqual(
          result.snapshot,
          await app.service.getModel(modern ? "modern-child" : "legacy-child"),
        );
      } finally {
        if (client.exitCode === null) client.kill("SIGKILL");
        await client.exited;
      }
    }
    assert.equal(
      (await facade.list("project", { limit: 1 })).objects.length,
      0,
      "closing individual protocol servers must leave the shared native runtime usable",
    );
    assert.equal((await fetch(`${app.url}/api/health`)).status, 200);
    for (const method of ["GET", "DELETE"])
      assert.equal((await fetch(`${app.url}/mcp`, { method })).status, 405);
    const foreign = await fetch(`${app.url}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://foreign.invalid" },
      body: "{}",
    });
    assert.equal(foreign.status, 403);
    const badHost = await new Promise<number>((resolve, reject) => {
      const request = httpRequest(
        `${app.url}/mcp`,
        { headers: { Host: "foreign.invalid" } },
        (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        },
      );
      request.on("error", reject);
      request.end();
    });
    assert.equal(badHost, 403);
    const large = await fetch(`${app.url}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ padding: "x".repeat(1024 * 1024) }),
    });
    assert.equal(large.status, 413);
  } finally {
    await Promise.allSettled([stdio.close(), stdioServer.close()]);
    await app.close();
    await fixture.close();
  }
});

test("the editor MCP endpoint is opt-in", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "editor-mcp-disabled-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    assert.equal(app.mcpUrl, undefined);
    assert.equal((await fetch(`${app.url}/mcp`)).status, 404);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

for (const mcp of [false, true]) {
  test(`bun run start forwards editor options with MCP ${mcp ? "enabled" : "disabled by default"}`, {
    timeout: 20_000,
  }, async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "editor-package-start-"));
    await mkdir(path.join(directory, "objects"));
    await mkdir(path.join(directory, ".local"));
    // No explicit --config: the package script must use the selected project's
    // normal local configuration instead of hardcoding the checkout's JSON file.
    await writeFile(
      path.join(directory, ".local", ".config.yaml"),
      JSON.stringify({
        root: "objects",
        sqlite: { path: "cache.sqlite", driver: "bun" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
      }),
    );
    const child = Bun.spawn(
      [
        process.execPath,
        "run",
        "start",
        "--project",
        directory,
        "--host",
        mcp ? "127.0.0.1" : "0.0.0.0",
        "--port",
        "0",
        ...(mcp ? ["--mcp", "--tool-catalog", "core"] : []),
      ],
      {
        cwd: path.resolve(import.meta.dir, "../.."),
        stdout: "pipe",
        stderr: "pipe",
        stdin: "ignore",
      },
    );
    const errors = new Response(child.stderr).text();
    const reader = child.stdout.getReader();
    let client: Client | undefined;
    try {
      const ready = mcp
        ? /dot-local MCP: (http:\/\/[^\s]+)\n/u
        : /dot-local GLSP editor: (http:\/\/[^\s]+)\n/u;
      const output = await withDeadline(
        (async () => {
          let text = "";
          const decoder = new TextDecoder();
          while (!ready.test(text)) {
            const part = await reader.read();
            if (part.done) throw new Error(`Editor exited before listening: ${await errors}`);
            text += decoder.decode(part.value, { stream: true });
          }
          return text;
        })(),
        15_000,
        "The package start script did not start the editor.",
        () => child.kill(),
      );
      const editor = /dot-local GLSP editor: (http:\/\/[^\s]+)/u.exec(output)?.[1];
      const endpoint = /dot-local MCP: (http:\/\/[^\s]+)/u.exec(output)?.[1];
      assert(editor);
      assert.equal(new URL(editor).hostname, "127.0.0.1");
      assert(Number(new URL(editor).port) > 0);
      assert.equal((await fetch(`${editor}/api/health`)).status, 200);
      const created = await fetch(`${editor}/api/models`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({ id: "package-start", name: "Package start", profileId: "mindmap" }),
      });
      assert.equal(created.status, 201);
      await created.arrayBuffer();
      const modelResponse = await fetch(`${editor}/api/models/package-start`);
      assert.equal(modelResponse.status, 200);
      const model = await modelResponse.json();
      assert(
        await Bun.file(
          path.join(directory, ".local", "models", "package-start", "model.yaml"),
        ).exists(),
      );
      if (mcp) {
        assert.equal(endpoint, `${editor}/mcp`);
        client = new Client(
          { name: "package-start-modern", version: "1" },
          { versionNegotiation: { mode: { pin: "2026-07-28" } } },
        );
        await client.connect(new StreamableHTTPClientTransport(new URL(endpoint!)));
        const tools = (await client.listTools()).tools;
        assert(tools.length > 0 && tools.every((tool) => CORE_TOOL_NAMES.has(tool.name)));
        assert.notEqual(
          (await client.callTool({ name: "objects_status", arguments: {} })).isError,
          true,
        );
        const read = await client.callTool({
          name: "diagram_get_model",
          arguments: { modelId: "package-start" },
        });
        assert.notEqual(read.isError, true);
        assert(read.structuredContent && typeof read.structuredContent === "object");
        assert.deepEqual(Reflect.get(read.structuredContent, "snapshot"), model);
      } else {
        assert.equal(endpoint, undefined);
        assert.equal((await fetch(`${editor}/mcp`)).status, 404);
      }
      await client?.close();
      child.kill("SIGTERM");
      assert.equal(
        await withDeadline(child.exited, 10_000, "The package start script did not close.", () =>
          child.kill("SIGKILL"),
        ),
        0,
        await errors,
      );
    } finally {
      await client?.close();
      reader.releaseLock();
      if (child.exitCode === null) child.kill("SIGKILL");
      await child.exited;
      await rm(directory, { recursive: true, force: true });
    }
  });
}
