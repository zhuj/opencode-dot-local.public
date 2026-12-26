/**
 * Production cleanup controls in two pages sharing one browser context.
 * CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-agent-attachment-cleanup.ts
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";

interface CleanupFixtureWindow extends Window {
  refs: Set<string>;
  deletes: Array<{ path: string; body: unknown; method: string }>;
  errors: string[];
  cleanup: {
    remember(record: { id: string; digest: string }): boolean;
    render(): void;
  };
  releaseClaims?: () => void;
}

const root = path.resolve(import.meta.dir, "..");
const temporary = path.join(root, ".tmp/agent-attachment-cleanup");
await mkdir(temporary, { recursive: true });
const draftKey = "model-studio.agent-drafts.v1:cleanup-browser-fixture";
const identityKey = `${draftKey}:attachment-tab-id`;
const entry = path.join(temporary, "entry.ts");
await Bun.write(
  entry,
  `
import {createAgentAttachmentCleanup} from ${JSON.stringify(path.join(root, "src/diagrams/client/agent-attachment-cleanup.ts"))};
window.refs = new Set(JSON.parse(sessionStorage.getItem('fixture-refs') || '[]'));
window.deletes = []; window.errors = [];
window.cleanup = createAgentAttachmentCleanup({
  storageKey: () => ${JSON.stringify(draftKey)}, referencedIds: () => window.refs,
  request: async (path, body, method) => {
    window.deletes.push({path, body, method});
    return {id: path.split('/').at(-1), requestId: body.requestId, removed: true, deletedAt: new Date().toISOString()};
  },
  report: error => window.errors.push(String(error)),
  announce: value => {window.notice = value;},
});
document.body.append(window.cleanup.element);
`,
);
const build = await Bun.build({ entrypoints: [entry], outdir: temporary, target: "browser" });
assert.equal(build.success, true, build.logs.map(String).join("\n"));
const artifact = build.outputs.find((value) => value.path.endsWith(".js"));
assert.ok(artifact, "The production cleanup fixture must produce a browser bundle.");
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    return new URL(request.url).pathname === "/entry.js"
      ? new Response(artifact, { headers: { "content-type": "text/javascript" } })
      : new Response(
          '<!doctype html><html lang="en"><head><title>Excerpt cleanup fixture</title></head><body><script type="module" src="/entry.js"></script></body></html>',
          { headers: { "content-type": "text/html" } },
        );
  },
});

async function waitForReservations(page: Page, count: number) {
  await page.waitForFunction(
    ({ key, expected }) => {
      const keys = Object.keys(localStorage).filter((value) =>
        value.startsWith(`${key}:attachment-references:`),
      );
      return (
        keys.length === expected &&
        !keys.some((value) => value.startsWith(`${key}:attachment-references:publishing-`))
      );
    },
    { key: draftKey, expected: count },
  );
}

let browser: Browser | undefined;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || Bun.which("chromium") || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext();
  const first = await context.newPage();
  const browserErrors: string[] = [];
  first.on("pageerror", (error) => browserErrors.push(`First tab: ${error.message}`));
  await first.addInitScript(() =>
    sessionStorage.setItem("fixture-refs", JSON.stringify(["shared-excerpt"])),
  );
  await first.goto(server.url.href);
  await waitForReservations(first, 1);
  const firstId = await first.evaluate((key) => sessionStorage.getItem(key), identityKey);
  assert.ok(firstId);
  await first.evaluate(() =>
    (window as unknown as CleanupFixtureWindow).cleanup.remember({
      id: "shared-excerpt",
      digest: "a".repeat(64),
    }),
  );

  const second = await context.newPage();
  second.on("pageerror", (error) => browserErrors.push(`Second tab: ${error.message}`));
  await second.addInitScript(
    ({ key, id }) => {
      if (sessionStorage.getItem("fixture-cloned")) return;
      // Duplicate tabs may initially inherit the same sessionStorage identity.
      sessionStorage.setItem(key, id);
      sessionStorage.setItem("fixture-refs", JSON.stringify(["shared-excerpt"]));
      sessionStorage.setItem("fixture-cloned", "true");
      const original = navigator.locks.request.bind(navigator.locks);
      const delayed = new Promise<void>((resolve) => {
        (window as unknown as CleanupFixtureWindow).releaseClaims = resolve;
      });
      Object.defineProperty(navigator.locks, "request", {
        value: async (
          name: string,
          options: LockOptions,
          callback: LockGrantedCallback<unknown>,
        ) => {
          await delayed;
          return original(name, options, callback);
        },
      });
    },
    { key: identityKey, id: firstId },
  );
  await second.goto(server.url.href);
  await second.waitForFunction(
    (key) =>
      Object.keys(localStorage).some((value) =>
        value.startsWith(`${key}:attachment-references:publishing-`),
      ),
    draftKey,
  );
  await first.evaluate((key) => {
    const fixture = window as unknown as CleanupFixtureWindow;
    fixture.refs.clear();
    localStorage.setItem(key, JSON.stringify({ version: 1, drafts: [] }));
    fixture.cleanup.render();
  }, draftKey);
  assert.equal(
    await first
      .getByRole("button", { name: "Clean abandoned excerpts (0)", exact: true })
      .isDisabled(),
    true,
    "The pending lock claim must protect the second tab after the shared draft envelope is lost.",
  );
  assert.equal(
    await first.evaluate(() => (window as unknown as CleanupFixtureWindow).deletes.length),
    0,
  );

  await second.evaluate(() => {
    const release = (window as unknown as CleanupFixtureWindow).releaseClaims;
    if (!release) throw new Error("The fixture must retain the pending lock claim.");
    release();
  });
  await waitForReservations(second, 2);
  const secondId = await second.evaluate((key) => sessionStorage.getItem(key), identityKey);
  assert.ok(secondId);
  assert.notEqual(firstId, secondId, "Copied sessionStorage must not share a live reservation.");

  await second.reload();
  await waitForReservations(second, 2);
  assert.equal(
    await second.evaluate((key) => sessionStorage.getItem(key), identityKey),
    secondId,
    "Reload must reclaim the tab's stable identity.",
  );

  // Exercise BFCache lifecycle semantics without claiming an actual cached navigation.
  await second.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
  );
  await waitForReservations(second, 2);
  await second.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    (window as unknown as CleanupFixtureWindow).cleanup.render();
  });
  assert.equal(
    await first
      .getByRole("button", { name: "Clean abandoned excerpts (0)", exact: true })
      .isDisabled(),
    true,
  );

  await second.evaluate(async () => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
    // Workspace pagehide listeners may flush drafts after cleanup's listener.
    (window as unknown as CleanupFixtureWindow).cleanup.render();
    await Promise.resolve();
  });
  await waitForReservations(first, 1);
  assert.equal(
    await first.evaluate(() => (window as unknown as CleanupFixtureWindow).deletes.length),
    0,
  );
  await first.getByRole("button", { name: "Clean abandoned excerpts (1)", exact: true }).click();
  await first.waitForFunction(
    () => (window as unknown as CleanupFixtureWindow).deletes.length === 1,
  );
  assert.deepEqual(
    await first.evaluate(() => (window as unknown as CleanupFixtureWindow).errors),
    [],
  );
  assert.deepEqual(
    await second.evaluate(() => (window as unknown as CleanupFixtureWindow).errors),
    [],
  );
  assert.deepEqual(browserErrors, []);
  console.log(
    JSON.stringify({
      passed: true,
      sharedEnvelopeProtected: true,
      pendingLockClaimProtected: true,
      copiedSessionStorageProtected: true,
      reloadReclaimsIdentity: true,
      bfCacheLifecyclePreserved: true,
      departedPageCannotReacquire: true,
      explicitDeletions: 1,
      browserErrors: browserErrors.length,
    }),
  );
} finally {
  await browser?.close();
  await server.stop(true);
}
