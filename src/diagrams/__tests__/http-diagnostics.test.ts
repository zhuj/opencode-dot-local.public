import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DomainError } from "../contracts.js";
import { startServer } from "../server/api.js";

test("HTTP storage failures expose a trace ID matching stderr and keep internal stacks private", async () => {
  const directory = await mkdtemp(join(tmpdir(), "editor-http-diagnostics-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const output: string[] = [];
  const write = process.stderr.write;
  const getModel = app.service.getModel;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    output.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  try {
    app.service.getModel = async () => {
      throw new DomainError(
        "SOURCE_BUSY",
        "Storage retry deadline expired.",
        [
          {
            code: "SOURCE_LOCK_OWNER",
            message: "Recorded lock owner: process 42 on host local.",
            severity: "info",
            elementIds: [],
          },
        ],
        503,
      );
    };
    const started = Date.now();
    const busy = await fetch(`${app.url}/api/models/trace-model/profile`);
    assert.equal(busy.status, 503);
    const busyId = busy.headers.get("X-Request-ID");
    assert.match(busyId ?? "", /^[a-f0-9-]{36}$/);
    const publicBusy = (await busy.json()) as { error: { code: string; details: unknown[] } };
    assert.equal(publicBusy.error.code, "SOURCE_BUSY");
    assert.equal(publicBusy.error.details.length, 1);
    const busyLog = output
      .map((line) => JSON.parse(line))
      .find((line) => line.requestId === busyId);
    assert(busyLog);
    assert.equal(busyLog.code, "SOURCE_BUSY");
    assert.equal(busyLog.status, 503);
    assert.equal(busyLog.context, "GET /api/models/trace-model/profile");
    assert(
      Number.isSafeInteger(busyLog.timestamp) &&
        busyLog.timestamp >= started &&
        busyLog.timestamp <= Date.now(),
    );

    app.service.getModel = async () => {
      throw new Error("Private fixture stack detail");
    };
    const failed = await fetch(`${app.url}/api/models/trace-model`);
    assert.equal(failed.status, 500);
    const failureId = failed.headers.get("X-Request-ID");
    assert(failureId);
    assert.notEqual(failureId, busyId);
    assert.doesNotMatch(await failed.text(), /Private fixture stack detail|stack/);
    const failureLog = output
      .map((line) => JSON.parse(line))
      .find((line) => line.requestId === failureId);
    assert(failureLog);
    assert.equal(failureLog.code, "INTERNAL_ERROR");
    assert(
      Number.isSafeInteger(failureLog.timestamp) &&
        failureLog.timestamp >= started &&
        failureLog.timestamp <= Date.now(),
    );
    assert.match(failureLog.stack, /Private fixture stack detail/);
  } finally {
    process.stderr.write = write;
    app.service.getModel = getModel;
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
