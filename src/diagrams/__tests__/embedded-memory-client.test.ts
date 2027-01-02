import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { VNode } from "snabbdom";
import { EmbeddedMemoryPreviews, type MemoryMarkdownReader } from "../client/embedded-memory.js";

/** Only the DOM surface contract is faked; the real reader lifecycle/VDOM hooks run. */
class Surface {
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  textContent = "";
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  replaceChildren(...children: Surface[]) {
    this.textContent = children.map((child) => child.textContent).join("");
  }
  querySelectorAll() {
    return [];
  }
  cloneNode() {
    const copy = new Surface();
    copy.textContent = this.textContent;
    return copy;
  }
}
function render(body: string): HTMLElement {
  const content = new Surface();
  content.textContent = body;
  return content as unknown as HTMLElement;
}
function attach(previews: EmbeddedMemoryPreviews, id: string, checksum = "v1") {
  const frame = previews.render(
    id,
    checksum,
    id,
    { x: 8, y: 58, width: 344, height: 160 },
    "#172B4D",
  );
  const vnode = frame.children![0] as VNode,
    surface = new Surface();
  vnode.elm = surface as unknown as HTMLElement;
  vnode.data!.hook!.insert!(vnode);
  return {
    surface,
    update: () => vnode.data!.hook!.update!(vnode, vnode),
    destroy: () => vnode.data!.hook!.destroy!(vnode),
  };
}
function pendingReads() {
  const calls: {
    id: string;
    checksum: string;
    signal: AbortSignal;
    resolve(body: string | undefined): void;
    reject(error: Error): void;
  }[] = [];
  const read: MemoryMarkdownReader = (id, checksum, signal) =>
    new Promise((resolve, reject) => {
      calls.push({ id, checksum, signal, resolve, reject });
    });
  return { calls, read };
}

test("memory occurrences share one source read and keep their preview across canvas updates", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    const first = attach(previews, "memory"),
      second = attach(previews, "memory");
    assert.equal(first.surface.dataset.state, "loading");
    assert.equal(calls.length, 1);
    calls[0].resolve("# Shared body");
    await setImmediate();
    assert.equal(first.surface.textContent, "# Shared body");
    assert.equal(second.surface.textContent, "# Shared body");
    first.update();
    second.update();
    assert.equal(calls.length, 1);
    assert.equal(first.surface.dataset.state, "ready");
    assert.equal(first.surface.attributes.get("aria-busy"), "false");
    first.destroy();
    assert.equal(calls[0].signal.aborted, false, "The other occurrence still owns the source read");
    second.destroy();
    await setImmediate();
    assert.equal(calls[0].signal.aborted, true);
  } finally {
    previews.dispose();
  }
});

test("a canvas replacement patch retains shared loaded and in-flight previews until its new surfaces mount", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    const first = attach(previews, "memory");
    first.destroy();
    const replacement = attach(previews, "memory");
    await setImmediate();
    assert.equal(calls.length, 1, "Replacing a loading surface reuses its in-flight request");
    assert.equal(calls[0].signal.aborted, false);
    calls[0].resolve("Shared content");
    await setImmediate();
    replacement.destroy();
    const next = attach(previews, "memory"),
      duplicate = attach(previews, "memory");
    await setImmediate();
    assert.equal(calls.length, 1, "Replacing all loaded surfaces keeps the shared content");
    assert.equal(next.surface.textContent, "Shared content");
    assert.equal(duplicate.surface.textContent, "Shared content");
    next.destroy();
    duplicate.destroy();
    await setImmediate();
    assert.equal(calls[0].signal.aborted, true, "An actual removal still releases the cache");
  } finally {
    previews.dispose();
  }
});

test("replacing a memory source cancels its old read and ignores a late stale response", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    const old = attach(previews, "memory", "old");
    old.destroy();
    const current = attach(previews, "memory", "new");
    await setImmediate();
    assert.equal(calls[0].signal.aborted, true);
    assert.equal(calls[1].checksum, "new");
    calls[1].resolve("Current source");
    await setImmediate();
    calls[0].resolve("Obsolete source");
    await setImmediate();
    assert.equal(current.surface.textContent, "Current source");
    assert.equal(old.surface.dataset.state, "loading", "An unmounted surface is never repainted");
  } finally {
    previews.dispose();
  }
});

test("memory reads are bounded and removed occurrences or closed canvases cannot start queued reads", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  const mounts = Array.from({ length: 7 }, (_, index) => attach(previews, `memory-${index}`));
  assert.equal(calls.length, 4);
  mounts[4].destroy();
  calls[0].resolve("First content");
  await setImmediate();
  assert.equal(calls.length, 5);
  assert.equal(calls[4].id, "memory-5", "The removed queued memory is skipped");
  previews.dispose();
  for (const call of calls) {
    assert.equal(call.signal.aborted, true);
    call.resolve("Late content");
  }
  await setImmediate();
  assert.equal(calls.length, 5, "The remaining queued memory is not loaded after disposal");
  assert.equal(
    mounts[1].surface.dataset.state,
    "loading",
    "Late results cannot repaint a closed canvas",
  );
});

test("empty bodies and unavailable sources have distinct nonthrowing preview states", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    const empty = attach(previews, "empty"),
      missing = attach(previews, "missing"),
      failed = attach(previews, "failed");
    calls[0].resolve(" \n");
    calls[1].resolve(undefined);
    calls[2].reject(new Error("Source changed"));
    await setImmediate();
    assert.equal(empty.surface.dataset.state, "empty");
    assert.match(empty.surface.textContent, /No embedded content/);
    for (const mount of [missing, failed]) {
      assert.equal(mount.surface.dataset.state, "unavailable");
      assert.equal(mount.surface.attributes.get("aria-busy"), "false");
      assert.match(mount.surface.textContent, /reopen this preview/);
    }
  } finally {
    previews.dispose();
  }
});

test("export settlement waits for queued reads and painted terminal content without raising concurrency", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    await previews.whenSettled();
    const mounts = Array.from({ length: 6 }, (_, index) => attach(previews, `memory-${index}`));
    let settled = false;
    const completion = previews.whenSettled().then(() => {
      settled = true;
    });
    assert.equal(calls.length, 4);
    calls.slice(0, 4).forEach((call) => call.resolve("Ready content"));
    await setImmediate();
    assert.equal(calls.length, 6);
    assert.equal(settled, false, "Queued source reads must finish before capture");
    calls[4].resolve("");
    calls[5].resolve(undefined);
    await completion;
    assert.equal(settled, true);
    assert.deepEqual(
      mounts.map((mount) => mount.surface.dataset.state),
      ["ready", "ready", "ready", "ready", "empty", "unavailable"],
    );
    await previews.whenSettled();
  } finally {
    previews.dispose();
  }
});

test("a timed-out export leaves shared preview reads running for another waiter and the canvas", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    const mount = attach(previews, "memory");
    const surviving = previews.whenSettled();
    await assert.rejects(previews.whenSettled(0), /still loading/);
    assert.equal(
      calls[0].signal.aborted,
      false,
      "An export deadline does not cancel a canvas-owned read",
    );
    calls[0].resolve("Finished content");
    await surviving;
    assert.equal(mount.surface.textContent, "Finished content");
  } finally {
    previews.dispose();
  }
});

test("removed queued previews do not block export settlement and disposed canvases reject waiting exports", async () => {
  const { calls, read } = pendingReads(),
    previews = new EmbeddedMemoryPreviews(read, render);
  try {
    const mounts = Array.from({ length: 5 }, (_, index) => attach(previews, `memory-${index}`));
    const settled = previews.whenSettled();
    mounts[4].destroy();
    calls.forEach((call) => call.resolve("Ready"));
    await settled;
    assert.equal(calls.length, 4, "The removed queued source was never read");
    attach(previews, "later");
    const disposed = assert.rejects(previews.whenSettled(), /disposed/);
    previews.dispose();
    await disposed;
    assert.equal(calls[4].signal.aborted, true);
    await assert.rejects(previews.whenSettled(), /disposed/);
  } finally {
    previews.dispose();
  }
});
