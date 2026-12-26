/**
 * Browser dictation smoke: fake microphone -> fixture transcribe endpoint ->
 * transcript staged in the agent composer (never auto-sent).
 * Build the editor first. Requires CHROMIUM_PATH; run with
 * TMPDIR set to a short path on very long checkout paths (Chrome socket limit).
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type Route } from "playwright-core";
import { estimationExampleOperations } from "#diagram/packs/estimation-example.js";
import { startServer } from "#diagram/server/api.js";

const repository = path.resolve(import.meta.dir, "..");
const executablePath = process.env.CHROMIUM_PATH;
assert(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
const artifacts = path.join(repository, ".tmp/agent-voice-smoke");
await mkdir(artifacts, { recursive: true });
const directory = await mkdtemp(path.join(tmpdir(), "agent-voice-smoke-"));
let app: Awaited<ReturnType<typeof startServer>> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let page: Page | undefined;
let phase = "startup";
const errors: string[] = [];
const observations: Record<string, unknown> = {};
const mutations: string[] = [];
let transcribeCalls = 0;
let exchanged = false;

const limits = { maxActiveRuns: 2, maxQueuedRuns: 20, maxQueuedPerSession: 10 };
const profiles = [{ id: "oc", label: "Fixture runtime", available: true, policy: "runtime" }];
const voiceToText = {
  available: true,
  actionsAvailable: true,
  providers: [
    {
      label: "Fixture",
      kind: "command",
      available: true,
      capabilities: ["transcribe", "interpret"],
      actions: true,
    },
  ],
};
const activitySnapshot = {
  workspaceId: "voice-smoke",
  sequence: 1,
  sessions: [],
  runs: [],
  messages: [],
  attention: [],
  toolInvocations: [],
  counts: { active: 0, queued: 0, attention: 0, directActive: 0 },
  limits,
};

async function agentFixture(route: Route): Promise<void> {
  const request = route.request();
  const pathname = new URL(request.url()).pathname.replace("/api/agent", "");
  const method = request.method();
  const token = "voice-smoke-token-0123456789abcdef";
  if (pathname === "/config") {
    const presented = request.headers()["x-agent-token"];
    return route.fulfill({
      json: {
        enabled: true,
        token: exchanged && presented === token ? token : null,
        tokenExpiresAt: Date.now() + 600_000,
        tokenLifetimeMs: 600_000,
        voiceToText,
        workspaceId: "voice-smoke",
        profiles,
        limits,
      },
    });
  }
  if (pathname === "/bootstrap") {
    const body = (request.postDataJSON() ?? {}) as { code?: string };
    assert.equal(body.code, "voice-smoke-code");
    exchanged = true;
    return route.fulfill({
      json: {
        enabled: true,
        token,
        tokenExpiresAt: Date.now() + 600_000,
        tokenLifetimeMs: 600_000,
        voiceToText,
        workspaceId: "voice-smoke",
        profiles,
        limits,
      },
    });
  }
  if (pathname === "/events") {
    assert.equal(request.headers()["x-agent-token"], token);
    return route.fulfill({ contentType: "text/event-stream", body: "retry: 100000\n\n" });
  }
  if (pathname === "/voice/transcribe") {
    transcribeCalls += 1;
    assert.equal(request.headers()["x-agent-token"], token);
    assert.match(request.headers()["content-type"] ?? "", /^audio\//);
    assert.ok((request.postDataBuffer()?.length ?? 0) > 0, "audio body must be non-empty");
    const text = transcribeCalls === 1 ? "Dictated smoke prompt" : "Clear find";
    return route.fulfill({ json: { text, provider: "Fixture" } });
  }
  if (pathname === "/voice/command") {
    assert.equal(request.headers()["x-agent-token"], token);
    const body = (request.postDataJSON() ?? {}) as { transcript?: string };
    const first = transcribeCalls === 1;
    assert.equal(body.transcript, first ? "Dictated smoke prompt" : "Clear find");
    return route.fulfill({
      json: {
        transcript: body.transcript,
        action: first
          ? { name: "search", args: { query: "release" } }
          : { name: "find_clear", args: {} },
        provider: "Fixture",
        attemptedProviders: [],
      },
    });
  }
  assert.equal(
    request.headers()["x-agent-token"],
    token,
    `${method} ${pathname} must be authenticated`,
  );
  if (method !== "GET") mutations.push(`${method} ${pathname}`);
  if (pathname === "/activity" || pathname.startsWith("/sessions"))
    return route.fulfill({ json: activitySnapshot });
  return route.fulfill({
    status: 404,
    json: { error: { code: "NOT_FOUND", message: "fixture: unhandled agent route" } },
  });
}

try {
  app = await startServer({
    dataDirectory: directory,
    port: 0,
    publicDirectory: path.join(repository, "dist/editor"),
  });
  const service = app.service;
  let snapshot = await service.createModel({
    id: "voice-smoke",
    name: "Voice smoke",
    profileId: "estimation",
  });
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations: estimationExampleOperations(service.getModelProfile(snapshot.document)),
  });
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-zygote",
      "--disable-gpu",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(20_000);
  ui.on("pageerror", (error) => errors.push(error.message));
  ui.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await ui.route("**/api/agent/**", agentFixture);

  phase = "bootstrap exchange";
  await ui.goto(`${app.url}/?model=voice-smoke&view=main`);
  await ui.locator('[data-estimation-id="release"]').waitFor();
  await ui.getByTestId("agent-bootstrap-code").fill("voice-smoke-code");
  await ui.getByTestId("agent-bootstrap-submit").click();

  phase = "open composer and dictate";
  await ui.locator("#agent-workspace-open").click();
  await ui.getByRole("button", { name: "New session", exact: true }).first().click();
  await ui.waitForFunction(() => {
    const prompt = document.getElementById("agent-prompt") as HTMLTextAreaElement | null;
    return !!prompt && !prompt.disabled;
  });
  const voiceToggle = ui.getByTestId("agent-voice-toggle");
  assert.equal(
    await voiceToggle.isEnabled(),
    true,
    "mic button must enable when a provider is available",
  );
  const recordCommand = async () => {
    await voiceToggle.click();
    await ui.locator(".agent-voice-bar").waitFor({ state: "visible" });
    await ui.waitForFunction(() =>
      document.querySelector(".agent-voice-status")?.textContent?.includes("Listening"),
    );
    const status = await ui.locator(".agent-voice-status").textContent();
    await ui.waitForTimeout(1_200);
    await ui.locator(".agent-voice-bar").getByRole("button", { name: "Stop", exact: true }).click();
    return status;
  };
  observations.listeningStatus = await recordCommand();

  phase = "command executed and transcript consumed from composer";
  await ui.waitForFunction(
    () => (document.getElementById("find-query") as HTMLInputElement | null)?.value === "release",
  );
  observations.transcribeCalls = transcribeCalls;
  observations.voiceNote = await ui.locator(".agent-voice-note").textContent();
  observations.findQuery = await ui.locator("#find-query").inputValue();
  observations.promptAfterCommand = await ui.locator("#agent-prompt").inputValue();
  assert.equal(transcribeCalls, 1);
  assert.match(observations.voiceNote as string, /Searching for "release"/);
  assert.ok(
    !(observations.promptAfterCommand as string).includes("Dictated smoke prompt"),
    "executed command text must be removed from the prompt draft",
  );

  phase = "voice command clears the active find query";
  await recordCommand();
  await ui.waitForFunction(() =>
    document.querySelector(".agent-voice-note")?.textContent?.includes("Cleared find query"),
  );
  observations.findQueryAfterClear = await ui.locator("#find-query").inputValue();
  assert.equal(observations.findQueryAfterClear, "");
  assert.equal(transcribeCalls, 2);
  assert.ok(!(await ui.locator("#agent-prompt").inputValue()).includes("Clear find"));
  assert.deepEqual(mutations, [], "dictation must never submit a session/prompt by itself");
  assert.deepEqual(errors, []);
  observations.status = "passed";
  await writeFile(path.join(artifacts, "result.json"), JSON.stringify(observations, null, 2));
  console.log(JSON.stringify({ status: "passed", artifacts, checks: Object.keys(observations) }));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(artifacts, "failure.png"), fullPage: true })
    .catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify({ phase, error: String(error), errors, observations, mutations }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await app?.close();
  await rm(directory, { recursive: true, force: true });
}
