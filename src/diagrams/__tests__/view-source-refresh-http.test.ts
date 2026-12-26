import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startServer } from "../server/api.js";

test("view-source refresh forwards its exact target and cancels work when the client disconnects", async () => {
  const directory = await mkdtemp(join(tmpdir(), "view-refresh-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const controller = new AbortController();
  let release = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const base = await app.service.createModel({
      id: "source-refresh",
      name: "Source refresh",
      profileId: "mindmap",
    });
    const viewId = Object.keys(base.document.views)[0];
    assert(viewId);
    const endpoint = `${app.url}/api/models/source-refresh/views/${encodeURIComponent(viewId)}/refresh`;
    const headers = { "Content-Type": "application/json", "X-Diagram-Client": "1" };
    let completedSignal: AbortSignal | undefined;
    app.service.refreshViewSources = async (modelId, targetViewId, options = {}) => {
      assert.equal(modelId, "source-refresh");
      assert.equal(targetViewId, viewId);
      completedSignal = options.signal;
      return base;
    };
    const completed = await fetch(endpoint, { method: "POST", headers, body: "{}" });
    assert.equal(completed.status, 200);
    assert.equal((await completed.json()).checksum, base.checksum);
    assert(completedSignal, "The HTTP refresh supplies a cancellation signal.");
    assert.equal(
      completedSignal.aborted,
      false,
      "A completed response does not cancel successful work.",
    );

    let started!: (signal: AbortSignal) => void;
    const entered = new Promise<AbortSignal>((resolve) => {
      started = resolve;
    });
    let cancelled!: () => void;
    const cancellation = new Promise<void>((resolve) => {
      cancelled = resolve;
    });
    app.service.refreshViewSources = async (modelId, targetViewId, options = {}) => {
      assert.equal(modelId, "source-refresh");
      assert.equal(targetViewId, viewId);
      const signal = options.signal;
      assert(signal);
      return new Promise((resolve, reject) => {
        release = () => resolve(base);
        signal.addEventListener(
          "abort",
          () => {
            cancelled();
            reject(signal.reason);
          },
          { once: true },
        );
        started(signal);
      });
    };
    const pending = fetch(endpoint, {
      method: "POST",
      headers,
      body: "{}",
      signal: controller.signal,
    });
    const rejected = assert.rejects(pending, { name: "AbortError" });
    const signal = await entered;
    assert.equal(signal.aborted, false);
    controller.abort();
    await rejected;
    await Promise.race([
      cancellation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("The disconnected refresh was not cancelled.")),
          2_000,
        );
      }),
    ]);
    assert.equal(signal.aborted, true);
    assert.equal(completedSignal.aborted, false);
  } finally {
    if (timer) clearTimeout(timer);
    controller.abort();
    release();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
