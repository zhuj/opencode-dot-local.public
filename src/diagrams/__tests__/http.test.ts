import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import type { ModelSnapshot } from "../contracts.js";
import { startServer } from "../server/api.js";

test("local HTTP enforces origin/host/body controls and persistent command rules", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-http-"));
  const app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: resolve("dist/editor"),
  });
  const request = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(app.url + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  try {
    assert.equal((await request("/api/health")).status, 200);
    const badHostStatus = await new Promise<number>((resolveStatus, reject) => {
      const raw = httpRequest(
        `${app.url}/api/models`,
        { headers: { Host: "attacker.invalid" } },
        (response) => {
          response.resume();
          resolveStatus(response.statusCode!);
        },
      );
      raw.on("error", reject);
      raw.end();
    });
    assert.equal(badHostStatus, 403);
    assert.equal(
      (
        await request(
          "/api/models",
          { id: "blocked", name: "Blocked", profileId: "mindmap" },
          { Origin: "https://attacker.invalid" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${app.url}/api/models`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${app.url}/api/models`, {
          method: "POST",
          headers: { "Content-Type": "text/plain", "X-Diagram-Client": "1" },
          body: "{}",
        })
      ).status,
      415,
    );
    assert.equal(
      (
        await fetch(`${app.url}/api/models`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
          body: "{invalid",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(`${app.url}/api/models`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
          body: JSON.stringify({ payload: "x".repeat(1024 * 1024) }),
        })
      ).status,
      413,
    );
    const created = await request("/api/models", {
      id: "http-model",
      name: "HTTP model",
      profileId: "mindmap",
    });
    assert.equal(created.status, 201);
    let snapshot = (await created.json()) as ModelSnapshot;
    const accepted = await request("/api/models/http-model/changes", {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: { id: "a", type: "topic", label: "<img src=x onerror=alert(1)>", properties: {} },
        },
        { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
        {
          kind: "createRelationship",
          relationship: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
        },
      ],
    });
    assert.equal(accepted.status, 200);
    snapshot = (await accepted.json()) as ModelSnapshot;
    const rejected = await request("/api/models/http-model/changes", {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        { kind: "updateEntity", entityId: "a", label: "Should roll back" },
        {
          kind: "createRelationship",
          relationship: { id: "ba", type: "parent", sourceId: "b", targetId: "a", properties: {} },
        },
      ],
    });
    assert.equal(rejected.status, 422);
    const after = (await (await request("/api/models/http-model")).json()) as ModelSnapshot;
    assert.deepEqual(after, snapshot);
    const stale = await request("/api/models/http-model/changes", {
      expectedRevision: 0,
      expectedChecksum: snapshot.checksum,
      operations: [{ kind: "updateEntity", entityId: "a", label: "Stale" }],
    });
    assert.equal(stale.status, 409);
    assert.equal((await request("/api/models/http-model%2F..%2Fother")).status, 400);
    assert.equal((await request("/api/models/constructor")).status, 400);
    const page = await request("/");
    assert.ok(page.headers.get("content-security-policy")?.includes("script-src 'self'"));
    assert.ok(page.headers.get("content-security-policy")?.includes("'wasm-unsafe-eval'"));
    assert.ok(!page.headers.get("content-security-policy")?.includes("'unsafe-eval'"));
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("GLSP websocket rejects a foreign origin and an invalid path", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-ws-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    for (const [path, origin] of [
      ["/glsp", "https://attacker.invalid"],
      ["/other", app.url],
    ]) {
      const status = await new Promise<number>((resolveStatus, reject) => {
        const socket = new WebSocket(app.url.replace("http:", "ws:") + path, { origin });
        socket.on("open", () => {
          socket.close();
          reject(new Error("Unexpectedly accepted websocket"));
        });
        socket.on("unexpected-response", (_request, response) => {
          const code = response.statusCode!;
          response.resume();
          socket.terminate();
          resolveStatus(code);
        });
        socket.on("error", (error) => {
          if (!String(error).includes("closed before")) reject(error);
        });
      });
      assert.equal(status, 403);
    }
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("editor HTTP rejects stale writes without changing bytes and accepts an explicit fresh retry", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-http-commands-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    const empty = await app.service.createModel({
      id: "commands",
      name: "Commands",
      profileId: "mindmap",
    });
    const base = await app.service.apply("commands", {
      expectedRevision: empty.document.revision,
      expectedChecksum: empty.checksum,
      operations: ["a", "b"].map((id) => ({
        kind: "createEntity",
        entity: { id, type: "topic", label: id, properties: {} },
      })),
    });
    const send = (observed: ModelSnapshot, entityId: string, label: string) =>
      fetch(`${app.url}/api/models/commands/changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          expectedRevision: observed.document.revision,
          expectedChecksum: observed.checksum,
          operations: [{ kind: "updateEntity", entityId, label }],
        }),
      });
    const firstResponse = await send(base, "a", "First");
    assert.equal(firstResponse.status, 200);
    const first = (await firstResponse.json()) as ModelSnapshot;
    const bytes = await readFile(join(directory, "commands.json"));
    for (const [entityId, label] of [
      ["b", "Second"],
      ["a", "First"],
      ["a", "Competing"],
    ]) {
      const rejected = await send(base, entityId, label);
      assert.equal(rejected.status, 409);
      assert.equal(((await rejected.json()) as { error: { code: string } }).error.code, "CONFLICT");
      assert.deepEqual(await readFile(join(directory, "commands.json")), bytes);
      assert.deepEqual(await app.service.getModel("commands"), first);
    }
    const fresh = (await (await fetch(`${app.url}/api/models/commands`)).json()) as ModelSnapshot;
    assert.deepEqual(fresh, first);
    const secondResponse = await send(fresh, "b", "Second");
    assert.equal(secondResponse.status, 200);
    const second = (await secondResponse.json()) as ModelSnapshot;
    assert.equal(second.document.entities.a.label, "First");
    assert.equal(second.document.entities.b.label, "Second");
    assert.equal(second.document.revision, base.document.revision + 2);
    assert.deepEqual(await app.service.getModel("commands"), second);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
