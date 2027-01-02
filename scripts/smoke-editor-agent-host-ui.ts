/**
 * Full editor + CLI + SQLite + ACP integration, using an explicit local protocol peer.
 * Build editor assets first. No provider credentials or remote services are used.
 * CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-editor-agent-host-ui.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import type {
  AgentActivity,
  AgentAttachmentDeletion,
  AgentContext,
  AgentContextPreview,
  AgentDiagramAttachment,
  AgentRun,
  AgentSessionDeletion,
  AgentSessionExport,
} from "#diagram/agent/contracts.js";
import type { ModelSnapshot, Operation, Profile } from "#diagram/contracts.js";
import { observeContentSecurityPolicy } from "./browser-csp.ts";

const repository = path.resolve(import.meta.dir, "..");
const editorEntry = path.resolve(repository, process.env.EDITOR_AGENT_CLI ?? "dist/editor-cli.js");
const artifacts = path.join(repository, ".tmp/agent-host-ui");
const project = await mkdtemp(path.join(tmpdir(), "dot-local-agent-host-ui-"));
const executablePath = process.env.CHROMIUM_PATH;
assert.ok(executablePath, "Set CHROMIUM_PATH to a Chromium executable.");
await mkdir(artifacts, { recursive: true });
const fixture = path.join(project, "acp-fixture.mjs");
await copyFile(
  path.join(repository, "src/diagrams/agent/__tests__/fixtures/acp-agent.mjs"),
  fixture,
);
await chmod(fixture, 0o755);
const protocolLog = path.join(project, "fixture-messages.jsonl");
await writeFile(
  path.join(project, "smoke.json"),
  JSON.stringify({ embeddings: { provider: "disabled" }, sqlite: { driver: "bun" } }),
);
await writeFile(
  path.join(project, "agent.json"),
  JSON.stringify({
    version: 1,
    enabled: true,
    stateDirectory: path.join(project, "agent-state"),
    defaultChangePolicy: "runtime",
    mcpServers: [],
    scheduler: { maxActiveRuns: 2, maxQueuedRuns: 20, maxQueuedPerSession: 10 },
    profiles: [
      {
        id: "acp-fixture",
        label: "Local ACP fixture",
        kind: "opencode",
        command: fixture,
        args: ["acp"],
        env: {
          XDG_CONFIG_HOME: path.join(project, "isolated-config"),
          OPENCODE_DISABLE_PROJECT_CONFIG: "1",
          OPENCODE_CONFIG_PROJECT_DISABLE: "1",
          FIXTURE_BEHAVIOR: "permission",
          FIXTURE_THINKING: "1",
          FIXTURE_LOG: protocolLog,
        },
        requestTimeoutMs: 5000,
        promptTimeoutMs: 120000,
        cancelGraceMs: 200,
      },
    ],
  }),
);

let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined, page: Page | undefined;
let releaseWrite: (() => void) | undefined,
  heldWrite = false,
  holdWrites = false;
let origin = "",
  token = "",
  bootstrapCode = "",
  stdoutText = "",
  phase = "start editor CLI",
  stderr = "";
const errors: string[] = [],
  cspViolations: unknown[] = [],
  checks: string[] = [];
const sessionWrites: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
const agentResponses: Array<{ path: string; status: number; body: unknown }> = [];
let deletionReview: AgentActivity["sessions"][number] | undefined;
const modelId = "agent-host-integration";
const estimationId = "agent-estimation-integration";
const child = Bun.spawn(
  [
    process.execPath,
    editorEntry,
    "--project",
    project,
    "--config",
    "smoke.json",
    "--agent-config",
    "agent.json",
    "--port",
    "0",
    "--assets",
    path.join(repository, "dist/editor"),
  ],
  { cwd: editorEntry.endsWith(".ts") ? repository : project, stdout: "pipe", stderr: "pipe" },
);
const stderrTask = (async () => {
  const reader = child.stderr.getReader(),
    decoder = new TextDecoder();
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) return;
      stderr = (stderr + decoder.decode(next.value, { stream: true })).slice(-16000);
    }
  } finally {
    reader.releaseLock();
  }
})();
async function listening(): Promise<string> {
  const reader = child.stdout.getReader(),
    decoder = new TextDecoder();
  let buffered = "";
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) throw new Error(`The editor exited before listening: ${stderr}`);
      buffered += decoder.decode(next.value, { stream: true });
      stdoutText = buffered;
      const match = /dot-local GLSP editor: (http:\/\/127\.0\.0\.1:\d+)/.exec(buffered);
      if (match?.[1]) return match[1];
      if (buffered.length > 16000) throw new Error("The editor did not advertise a loopback URL.");
    }
  } finally {
    reader.releaseLock();
  }
}
async function api<T>(pathname: string, body?: unknown, method?: string): Promise<T> {
  const response = await fetch(origin + pathname, {
    signal: AbortSignal.timeout(15000),
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      Origin: origin,
      "X-Diagram-Client": "1",
      ...(token ? { "X-Agent-Token": token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${pathname}: ${response.status}: ${await response.text()}`);
  return response.json() as Promise<T>;
}
async function until(
  predicate: () => Promise<boolean> | boolean,
  message: string,
  timeout = 30000,
) {
  const deadline = Date.now() + timeout;
  while (!(await predicate())) {
    if (Date.now() > deadline) throw new Error(`${phase}: ${message}`);
    await Bun.sleep(80);
  }
}
const activity = () => api<AgentActivity>("/api/agent/activity");
const model = () => api<ModelSnapshot>(`/api/models/${modelId}`);
function releaseHeldWrite() {
  const release = releaseWrite;
  releaseWrite = undefined;
  release?.();
}
function check(label: string) {
  checks.push(label);
  process.stdout.write(`PASS ${label}\n`);
}
async function openSection(ui: Page, selector: string) {
  const section = ui.locator(selector);
  if ((await section.getAttribute("open")) === null)
    await section.locator(":scope > summary").click();
}

try {
  let startupTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    origin = await Promise.race([
      listening(),
      new Promise<never>((_resolve, reject) => {
        startupTimer = setTimeout(
          () => reject(new Error(`Editor startup timed out: ${stderr}`)),
          30000,
        );
      }),
    ]);
  } finally {
    clearTimeout(startupTimer);
  }
  phase = "seed source model";
  const base = await api<ModelSnapshot>("/api/models", {
    id: modelId,
    name: "Agent host fixture",
    profileId: "mindmap",
  });
  const operations: Operation[] = [
    { kind: "renameView", viewId: "main", name: "View A" },
    { kind: "createView", viewId: "b", name: "View B" },
    { kind: "createEntity", entity: { id: "a", type: "topic", label: "Topic A", properties: {} } },
    { kind: "createEntity", entity: { id: "b", type: "topic", label: "Topic B", properties: {} } },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "a", entityId: "a", x: 80, y: 80, width: 220, height: 80 },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "b",
      occurrence: { id: "b", entityId: "b", x: 80, y: 80, width: 220, height: 80 },
    },
  ];
  await api(`/api/models/${modelId}/changes`, {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  });
  const estimation = await api<ModelSnapshot>("/api/models", {
    id: estimationId,
    name: "Agent estimation save fixture",
    profileId: "estimation",
  });
  const { profile: estimationProfile } = await api<{ profile: Profile }>(
    `/api/models/${estimationId}/profile`,
  );
  const rootType = estimationProfile.nodeTypes.find(
    (value) => (value.localTypeId ?? value.id) === "root",
  );
  const treeType = estimationProfile.viewTypes?.find((value) => value.renderer === "estimation");
  assert.ok(rootType);
  assert.ok(treeType);
  await api(`/api/models/${estimationId}/changes`, {
    expectedRevision: estimation.document.revision,
    expectedChecksum: estimation.checksum,
    operations: [
      { kind: "setViewType", viewId: "main", viewTypeId: treeType.id },
      { kind: "createView", viewId: "graph", name: "Other estimation view" },
      {
        kind: "createEntity",
        entity: {
          id: "release",
          type: rootType.id,
          label: "Original estimate title",
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "release", entityId: "release", x: 80, y: 80, width: 220, height: 80 },
      },
    ],
  });
  await until(
    () => /Agent workspace bootstrap code: \S+/.test(stdoutText),
    "bootstrap code printed",
  );
  bootstrapCode = /Agent workspace bootstrap code: (\S+)/.exec(stdoutText)?.[1] ?? "";
  assert.ok(bootstrapCode, "bootstrap code printed by the editor host");
  const config = await api<{ token: string; profiles: Array<{ available: boolean }> }>(
    "/api/agent/bootstrap",
    { code: bootstrapCode },
  );
  token = config.token;
  assert.equal(
    config.profiles.every((profile) => !profile.available),
    true,
  );
  const definition = JSON.parse(
    await readFile(
      path.join(repository, "src/diagrams/agent/__tests__/fixtures/adp-minimal.json"),
      "utf8",
    ),
  ) as { runtime: { execution: Array<{ path: string }> } };
  const execution = definition.runtime.execution[0];
  assert.ok(execution);
  execution.path = fixture;
  const report = await api<{ schema: { valid: boolean }; ready: boolean }>(
    "/api/agent/definitions/validate",
    {
      source: JSON.stringify(definition),
      profileId: "acp-fixture",
      runtimeId: "opencode",
      launcherOnly: true,
    },
  );
  assert.equal(report.schema.valid, true);
  assert.equal(report.ready, true);
  assert.equal(
    await readFile(protocolLog, "utf8").catch(() => ""),
    "",
    "Bootstrap does not launch a runtime.",
  );
  check("bundled ADP schemas validate a trusted launcher binding without starting a runtime");
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const ui = page;
  ui.setDefaultTimeout(30000);
  async function submitBootstrapCode() {
    await ui.getByTestId("agent-bootstrap-code").fill(bootstrapCode);
    await ui.getByTestId("agent-bootstrap-submit").click();
  }
  ui.on("pageerror", (error) => errors.push(`${phase}: ${error.message}`));
  ui.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (
      /^\/api\/agent\/sessions\/[^/]+$/u.test(pathname) &&
      ["PATCH", "DELETE"].includes(request.method())
    )
      sessionWrites.push({
        path: pathname,
        method: request.method(),
        body: request.postDataJSON() as Record<string, unknown>,
      });
  });
  ui.on("response", async (response) => {
    const pathname = new URL(response.url()).pathname;
    if (
      response.request().method() !== "GET" ||
      !/^\/api\/agent\/(?:activity|sessions\/[^/]+)$/u.test(pathname)
    )
      return;
    try {
      agentResponses.push({
        path: pathname,
        status: response.status(),
        body: await response.json(),
      });
      if (agentResponses.length > 40) agentResponses.shift();
    } catch {
      // Diagnostic capture must not alter the browser/API behavior under test.
    }
  });
  await observeContentSecurityPolicy(ui, cspViolations);
  await ui.route("**/api/models/*/changes", async (route) => {
    if (holdWrites && route.request().method() === "POST") {
      heldWrite = true;
      await new Promise<void>((resolve) => {
        releaseWrite = resolve;
      });
    }
    await route.continue();
  });
  phase = "probe and create view A draft";
  await ui.goto(`${origin}/?model=${modelId}&view=main&select=node:a`, {
    waitUntil: "domcontentloaded",
  });
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  await submitBootstrapCode();
  await ui.locator("#agent-workspace-open").click();
  await ui
    .locator("#agent-panel-sessions")
    .getByRole("button", { name: "New session", exact: true })
    .click();
  await ui.getByRole("button", { name: "Probe runtime", exact: true }).click();
  await ui.getByRole("button", { name: "New session with this runtime", exact: true }).click();
  await ui.getByLabel("Agent dock placement", { exact: true }).selectOption("bottom");
  await ui.locator("#agent-prompt").fill("Inspect View A and ask the fixture permission.");
  if ((await ui.locator("#toggle-inspector").getAttribute("aria-expanded")) !== "true")
    await ui.locator("#toggle-inspector").click();
  await ui.locator("#entity-label").waitFor();
  phase = "inspect context and compose a template without admitting work";
  await openSection(ui, ".agent-prompt-options");
  await ui.getByRole("button", { name: "Templates", exact: true }).click();
  await ui.getByLabel("Prompt template", { exact: true }).selectOption("review-dependencies");
  await ui.getByRole("button", { name: "Insert template into draft", exact: true }).click();
  assert.match(await ui.locator("#agent-prompt").inputValue(), /^Inspect View A/);
  assert.match(await ui.locator("#agent-prompt").inputValue(), /Review the dependencies/);
  assert.equal((await activity()).runs.length, 0);
  await ui.locator("#agent-prompt").fill("Inspect View A and ask the fixture permission.");
  await ui.getByLabel("Prompt context scope", { exact: true }).selectOption("viewport");
  const beforeInspection = await activity();
  const inspectedResponse = ui.waitForResponse(
    (response) =>
      response.url().endsWith("/api/agent/context/preview") &&
      response.request().method() === "POST",
  );
  await ui.getByRole("button", { name: "Inspect context", exact: true }).click();
  const inspected = (await (await inspectedResponse).json()) as AgentContextPreview;
  assert.ok(inspected.context.scope);
  assert.equal(inspected.context.scope.kind, "viewport");
  assert.ok(inspected.context.scope.bounds.width > 0);
  assert.equal(
    inspected.budget.context.bytes,
    Buffer.byteLength(JSON.stringify(inspected.snapshot)),
  );
  assert.equal((await activity()).sequence, beforeInspection.sequence);
  assert.equal((await activity()).sessions.length, 0);
  await ui.getByRole("button", { name: "Close inspector", exact: true }).click();
  check(
    "real-host context inspection reports saved viewport budgets and templates remain unsent drafts",
  );
  phase = "flush inspector before admission";
  holdWrites = true;
  await ui.locator("#entity-label").fill("Saved before agent admission");
  await ui.locator("#agent-prompt").press("Control+Enter");
  await until(() => heldWrite, "Expected the real inspector write to enter its network gate.");
  assert.equal(
    (await activity()).runs.length,
    0,
    "Agent admission waits for the outstanding editor write.",
  );
  assert.equal(await ui.locator("#agent-prompt").isDisabled(), true);
  // Camera changes while the inspector save is held must not retarget this Send.
  await ui.locator("#zoom-in").click();
  holdWrites = false;
  releaseHeldWrite();
  let first: AgentRun | undefined;
  await until(async () => {
    first = (await activity()).runs.find((run) => run.context.viewId === "main");
    return first?.state === "waiting_permission";
  }, "View A should reach the real ACP permission callback.");
  assert.ok(first);
  let firstThought: AgentActivity["messages"][number] | undefined;
  await until(async () => {
    firstThought = (await activity()).messages.find(
      (message) => message.runId === first?.id && message.kind === "thinking",
    );
    return firstThought !== undefined;
  }, "ACP thinking should flush while the permission remains pending.");
  assert.equal(firstThought?.role, "assistant");
  assert.equal(firstThought?.text, "Checking the requested change. ");
  assert.equal(firstThought?.complete, false);
  assert.equal(
    await ui.getByRole("checkbox", { name: "Show thinking", exact: true }).isChecked(),
    false,
  );
  assert.equal(await ui.locator(".agent-message-thinking").count(), 0);
  const saved = await model();
  assert.equal(saved.document.entities.a?.label, "Saved before agent admission");
  const fullFirst = await api<AgentRun>(`/api/agent/runs/${first.id}`);
  assert.equal(fullFirst.context.revision, saved.document.revision);
  assert.equal(fullFirst.context.checksum, saved.checksum);
  assert.deepEqual(fullFirst.context.nodeIds, ["a"]);
  assert.deepEqual(fullFirst.context.scope, inspected.context.scope);
  assert.ok(fullFirst.editorSnapshot);
  assert.equal((fullFirst.editorSnapshot.graph as { scope?: string }).scope, "viewport");
  await ui.waitForFunction(() =>
    [...document.querySelectorAll(".agent-message-user .agent-submitted-context > summary")].some(
      (value) => value.textContent?.includes("View A · 1 selected"),
    ),
  );
  check(
    "saved editor revision, selection and pre-save viewport are pinned before real host admission",
  );
  const selectionDrag = await ui.evaluateHandle(() => new DataTransfer());
  await ui
    .locator("#agent-attach-selection")
    .dispatchEvent("dragstart", { dataTransfer: selectionDrag });
  const draggedReference = await selectionDrag.evaluate((value) =>
    JSON.parse(value.getData("application/x-dot-local-selection+json")),
  );
  assert.equal(draggedReference.viewId, "main");
  assert.deepEqual(draggedReference.nodeIds, ["a"]);
  phase = "run B while A waits";
  await ui.locator('#views .view-item[data-view-id="b"]').click();
  await ui.locator('#canvas-host [data-node-id="node:b"]').waitFor();
  await ui.locator("#zoom-fit").click();
  await ui.locator('#canvas-host [data-node-id="node:b"]').click();
  await ui
    .locator(".agent-conversation-heading")
    .getByRole("button", { name: "New session", exact: true })
    .click();
  await ui.locator("#agent-prompt").fill("Inspect View B independently.");
  await ui.locator("#agent-prompt").press("Control+Enter");
  let second: AgentRun | undefined;
  await until(async () => {
    second = (await activity()).runs.find((run) => run.context.viewId === "b");
    return second?.state === "waiting_permission";
  }, "View B should use the second runtime lane.");
  assert.ok(second);
  assert.equal((await activity()).counts.active, 2);
  await openSection(ui, ".agent-prompt-options");
  await ui.getByRole("checkbox", { name: "Show thinking", exact: true }).check();
  const streamedThinking = ui.locator(".agent-message-thinking .agent-thinking-details");
  await streamedThinking.locator("summary").click();
  assert.match((await streamedThinking.textContent()) ?? "", /Checking the requested change\./);
  await openSection(ui, ".agent-attention-section");
  await ui.getByRole("button", { name: "Allow once", exact: true }).click();
  await until(
    async () => (await activity()).runs.find((run) => run.id === second?.id)?.state === "completed",
    "View B should complete through ACP.",
  );
  await ui
    .locator(".agent-transcript")
    .getByText(/ask-once/)
    .waitFor();
  await streamedThinking
    .getByText("Checking the requested change. Ready to report the result.", { exact: true })
    .waitFor();
  assert.notEqual(
    await streamedThinking.getAttribute("open"),
    null,
    "Streaming preserves the open thinking disclosure",
  );
  const completedMessages = (await activity()).messages.filter(
    (message) => message.runId === second?.id,
  );
  assert.equal(completedMessages.filter((message) => message.kind === "thinking").length, 1);
  assert.equal(completedMessages.find((message) => message.kind === "thinking")?.complete, true);
  assert.match(
    completedMessages.find((message) => message.role === "assistant" && !message.kind)?.text ?? "",
    /ask-once/,
  );
  assert(
    !completedMessages
      .find((message) => message.role === "assistant" && !message.kind)
      ?.text.includes("Checking the requested change"),
    "Thinking must not be concatenated into the answer",
  );
  const exportedThinking = await api<AgentSessionExport>(
    `/api/agent/sessions/${second.sessionId}/export`,
  );
  assert.equal(
    exportedThinking.messages.find((message) => message.kind === "thinking")?.text,
    "Checking the requested change. Ready to report the result.",
  );
  assert.equal(new URL(ui.url()).searchParams.get("view"), "b");
  check(
    "a second view completes through ACP while streamed thinking stays separate, optional, and exportable",
  );
  phase = "attach A and queue current B context";
  await ui.locator("#agent-tab-sessions").click();
  await ui.locator(`[data-session-id="${first.sessionId}"]`).click();
  assert.equal(new URL(ui.url()).searchParams.get("view"), "b");
  await ui.waitForFunction(() =>
    document
      .querySelector(".agent-context-notice")
      ?.textContent?.includes("Next prompt uses View B"),
  );
  await ui.locator(".agent-composer").dispatchEvent("drop", { dataTransfer: selectionDrag });
  await openSection(ui, ".agent-prompt-options");
  await ui.locator(".agent-attachment-card").waitFor();
  const attachmentId = await ui
    .locator(".agent-attachment-card")
    .getAttribute("data-attachment-id");
  assert.ok(attachmentId);
  const excerpt = await api<AgentDiagramAttachment>(`/api/agent/attachments/${attachmentId}`);
  assert.equal(excerpt.context.viewId, "main");
  assert.deepEqual(excerpt.context.nodeIds, ["a"]);
  assert.equal((excerpt.snapshot.graph as { scope: string }).scope, "selection");
  assert.equal(
    (excerpt.snapshot.graph as { nodes: Array<{ label: string }> }).nodes[0]?.label,
    "Saved before agent admission",
  );
  await ui.getByRole("button", { name: "Expand preview", exact: true }).click();
  await ui.waitForFunction(
    () =>
      (document.querySelector(".agent-diagram-dialog img") as HTMLImageElement | null)
        ?.naturalWidth,
  );
  await ui.getByRole("button", { name: "Close preview", exact: true }).click();
  await ui.getByRole("button", { name: "Attach selection to agent", exact: true }).focus();
  await ui.keyboard.press("Enter");
  await ui.waitForFunction(() => document.querySelectorAll(".agent-attachment-card").length === 2);
  await ui
    .locator(".agent-attachment-card")
    .nth(1)
    .getByRole("button", { name: "Remove excerpt", exact: true })
    .click();
  await ui
    .locator("#agent-prompt")
    .fill("Follow up using the current View B and the saved View A excerpt.");
  await ui.setViewportSize({ width: 1600, height: 1200 });
  await ui.getByLabel("Agent dock placement", { exact: true }).selectOption("right");
  await ui.locator(".agent-composer").evaluate((element) => {
    element.scrollTop = 0;
  });
  await ui.locator("#zoom-fit").click();
  await ui.waitForFunction(() => {
    const node = document
      .querySelector('#canvas-host [data-node-id="node:b"]')
      ?.getBoundingClientRect();
    const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
    return (
      node &&
      canvas &&
      node.top >= canvas.top &&
      node.bottom <= canvas.bottom &&
      node.left >= canvas.left &&
      node.right <= canvas.right
    );
  });
  await ui.screenshot({ path: path.join(artifacts, "attachment-composer.png") });
  await ui.setViewportSize({ width: 1600, height: 1000 });
  await ui.getByLabel("Agent dock placement", { exact: true }).selectOption("bottom");
  await ui.locator("#agent-prompt").press("Control+Enter");
  let queued: AgentRun | undefined;
  await until(async () => {
    queued = (await activity()).runs.find(
      (run) => run.sessionId === first?.sessionId && run.state === "queued",
    );
    return !!queued;
  }, "A follow-up should remain queued behind the waiting turn.");
  assert.ok(queued);
  const fullQueued = await api<AgentRun>(`/api/agent/runs/${queued.id}`);
  assert.equal(fullQueued.context.viewId, "b");
  assert.deepEqual(fullQueued.context.nodeIds, ["b"]);
  assert.equal(fullQueued.attachments?.[0]?.id, attachmentId);
  assert.equal(fullQueued.attachments?.[0]?.context.viewId, "main");
  assert.deepEqual(fullQueued.attachments?.[0]?.context.nodeIds, ["a"]);
  assert.ok(fullQueued.editorSnapshot);
  assert.equal((fullQueued.editorSnapshot.source as { viewId: string }).viewId, "b");
  assert.equal(new URL(ui.url()).searchParams.get("view"), "b");
  await openSection(ui, ".agent-attention-section");
  const conversationBounds = await ui.locator(".agent-conversation-scroll").boundingBox();
  assert.ok(conversationBounds);
  await ui.mouse.move(conversationBounds.x + 50, conversationBounds.y + 20);
  await ui.mouse.wheel(0, 800);
  await ui.waitForFunction(() => {
    const pane = document.querySelector(".agent-conversation-scroll");
    const permission = [...document.querySelectorAll(".agent-attention-card button")].find(
      (button) => button.textContent === "Allow once",
    );
    if (!pane || !permission) return false;
    const visible = pane.getBoundingClientRect(),
      action = permission.getBoundingClientRect();
    const hit = document.elementFromPoint(
      action.x + action.width / 2,
      action.y + action.height / 2,
    );
    return (
      action.top >= visible.top &&
      action.bottom <= visible.bottom &&
      !!hit &&
      permission.contains(hit)
    );
  });
  check("manual scrolling reaches permission actions in the short bottom dock");
  await ui.locator(".agent-workspace-divider").focus();
  await ui.locator(".agent-workspace-divider").press("End");
  const enlarged = await ui.locator(".agent-conversation-scroll").boundingBox();
  assert.ok(enlarged);
  await ui.mouse.move(enlarged.x + 50, enlarged.y + 20);
  await ui.mouse.wheel(0, -800);
  await ui.locator("#zoom-fit").click();
  await ui.waitForFunction(() => {
    const node = document
      .querySelector('#canvas-host [data-node-id="node:b"]')
      ?.getBoundingClientRect();
    const canvas = document.querySelector("#canvas-host")?.getBoundingClientRect();
    return node && canvas && node.top >= canvas.top && node.bottom <= canvas.bottom;
  });
  await ui.screenshot({ path: path.join(artifacts, "workspace.png") });
  check(
    "each follow-up uses current B selection while dragged A excerpt and queued snapshots remain frozen",
  );
  phase = "navigate origin and reconnect";
  await ui.getByRole("button", { name: "Open session start", exact: true }).click();
  await ui.waitForURL((url) => url.searchParams.get("view") === "main");
  await ui.locator('#canvas-host [data-node-id="node:a"]').waitFor();
  assert.match((await ui.locator("#view-title").textContent()) ?? "", /View A/);
  // Canvas mounting precedes asynchronous selection restoration. Wait for the
  // same enabled drag handle a person needs, rather than dispatching into it early.
  await ui.locator('#agent-attach-selection[draggable="true"]:enabled').waitFor();
  const restoredSelection = await ui.evaluateHandle(() => new DataTransfer());
  await ui
    .locator("#agent-attach-selection")
    .dispatchEvent("dragstart", { dataTransfer: restoredSelection });
  assert.deepEqual(
    await restoredSelection.evaluate(
      (value) => JSON.parse(value.getData("application/x-dot-local-selection+json")).nodeIds,
    ),
    ["a"],
  );
  assert.deepEqual(
    (await api<AgentRun>(`/api/agent/runs/${queued.id}`)).context,
    fullQueued.context,
  );
  await ui.reload({ waitUntil: "domcontentloaded" });
  await ui.locator("#agent-workspace-open").click();
  await ui.locator(`[data-session-id="${first.sessionId}"]`).waitFor();
  await ui.locator(`[data-session-id="${second.sessionId}"]`).waitFor();
  assert.equal((await activity()).counts.queued, 1);
  const dispatched = (await readFile(protocolLog, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { method?: string })
    .filter((message) => message.method === "session/prompt");
  assert.equal(
    dispatched.length,
    2,
    "The queued follow-up must not dispatch or replay on browser reload.",
  );
  const journalFiles = await readdir(path.join(project, "agent-state"), { recursive: true });
  assert.ok(journalFiles.some((filename) => filename.endsWith("state.sqlite")));
  check("origin navigation, browser reconnect, and SQLite-backed queue survive without replay");
  phase = "thinking display persistence and safe session deletion";
  await ui.locator("#agent-tab-sessions").click();
  await ui.locator(`[data-session-id="${first.sessionId}"]`).click();
  await openSection(ui, ".agent-prompt-options");
  assert.equal(
    await ui.getByRole("checkbox", { name: "Show thinking", exact: true }).isChecked(),
    true,
  );
  await openSection(ui, ".agent-session-actions");
  assert.equal(
    await ui.getByRole("button", { name: "Delete session…", exact: true }).isDisabled(),
    true,
  );
  await ui.locator("#agent-tab-sessions").click();
  await ui.locator(`[data-session-id="${second.sessionId}"]`).click();
  await ui.locator(".agent-message-thinking").waitFor();
  await openSection(ui, ".agent-prompt-options");
  await ui.getByRole("checkbox", { name: "Show thinking", exact: true }).uncheck();
  await ui.reload({ waitUntil: "domcontentloaded" });
  await ui.locator("#agent-workspace-open").click();
  await ui.locator(`[data-session-id="${second.sessionId}"]`).click();
  await openSection(ui, ".agent-prompt-options");
  assert.equal(
    await ui.getByRole("checkbox", { name: "Show thinking", exact: true }).isChecked(),
    false,
  );
  assert.equal(await ui.locator(".agent-message-thinking").count(), 0);
  await ui
    .locator(".agent-message-assistant:not(.agent-message-thinking)")
    .getByText(/ask-once/)
    .waitFor();
  const deletionPath = `/api/agent/sessions/${second.sessionId}`;
  const reviewedSession = (await api<AgentActivity>(deletionPath)).sessions[0];
  assert.ok(reviewedSession);
  deletionReview = reviewedSession;
  const sourceBeforeDeletion = await model();
  const writesBeforeDeletion = sessionWrites.length;
  await openSection(ui, ".agent-session-actions");
  await ui.getByRole("button", { name: "Delete session…", exact: true }).click();
  const deletionDialog = ui.locator(".agent-history-dialog");
  await deletionDialog.getByRole("heading", { name: "Delete session?", exact: true }).waitFor();
  await deletionDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await deletionDialog.waitFor({ state: "detached" });
  assert.equal(sessionWrites.length, writesBeforeDeletion);
  assert.equal((await api<AgentActivity>(deletionPath)).sessions[0]?.archived, false);
  let loseDeletionAcknowledgment = true;
  let deletionReceipt: AgentSessionDeletion | undefined;
  await ui.route(`${origin}${deletionPath}`, async (route) => {
    if (route.request().method() === "DELETE" && loseDeletionAcknowledgment) {
      loseDeletionAcknowledgment = false;
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      deletionReceipt = (await response.json()) as AgentSessionDeletion;
      await route.abort("failed");
    } else await route.continue();
  });
  await ui.getByRole("button", { name: "Delete session…", exact: true }).click();
  await deletionDialog.getByRole("button", { name: "Delete session", exact: true }).click();
  await deletionDialog.getByRole("button", { name: "Retry deletion", exact: true }).waitFor();
  assert.equal(
    (await activity()).sessions.some((session) => session.id === second?.sessionId),
    false,
  );
  await deletionDialog.getByRole("button", { name: "Retry deletion", exact: true }).click();
  await deletionDialog.waitFor({ state: "detached" });
  const guardedDeletes = sessionWrites
    .slice(writesBeforeDeletion)
    .filter((request) => request.path === deletionPath);
  assert.deepEqual(
    guardedDeletes.map((request) => request.method),
    ["PATCH", "DELETE", "DELETE"],
  );
  assert.equal(guardedDeletes[0]?.body.expectedVersion, reviewedSession.version);
  assert.equal(guardedDeletes[0]?.body.archived, true);
  assert.equal(guardedDeletes[1]?.body.expectedVersion, reviewedSession.version + 1);
  assert.equal(guardedDeletes[1]?.body.confirmation, second.sessionId);
  assert.deepEqual(guardedDeletes[2]?.body, guardedDeletes[1]?.body);
  assert.ok(deletionReceipt);
  assert.deepEqual(await api(deletionPath, guardedDeletes[1]?.body, "DELETE"), deletionReceipt);
  assert.equal(await ui.locator("#agent-prompt").inputValue(), "");
  assert.equal(await ui.locator(".agent-transcript .agent-message").count(), 0);
  assert.equal(
    await ui.getByRole("button", { name: "Delete session…", exact: true }).isVisible(),
    false,
  );
  assert.deepEqual(
    await model(),
    sourceBeforeDeletion,
    "Session deletion preserves committed source changes",
  );
  assert.equal((await activity()).counts.queued, 1);
  await ui.unroute(`${origin}${deletionPath}`);
  check(
    "thinking preference survives reload; confirmed session deletion is guarded, recoverable, and preserves source and other queued work",
  );
  phase = "capture unfinished special-canvas edit during navigation";
  await ui.goto(`${origin}/?model=${estimationId}&view=main&select=node:release`, {
    waitUntil: "domcontentloaded",
  });
  await ui.locator('[data-estimation-id="release"]').waitFor();
  await submitBootstrapCode();
  await ui.locator("#agent-workspace-open").click();
  await ui
    .locator("#agent-panel-sessions")
    .getByRole("button", { name: "New session", exact: true })
    .click();
  await openSection(ui, ".agent-prompt-options");
  assert.equal(
    await ui.getByRole("button", { name: "+ Visible region", exact: true }).isDisabled(),
    true,
  );
  assert.equal(
    await ui
      .getByLabel("Prompt context scope", { exact: true })
      .locator('option[value="viewport"]')
      .evaluate((option) => (option as HTMLOptionElement).disabled),
    true,
  );
  check("derived estimation canvas explicitly disables unavailable viewport capture");
  await ui.locator('[data-estimation-id="release"]').focus();
  await ui.keyboard.press("F2");
  await ui
    .locator(".estimation-inline")
    .getByLabel("Node title", { exact: true })
    .fill("Saved inline before attachment");
  assert.equal(
    (await api<ModelSnapshot>(`/api/models/${estimationId}`)).document.entities.release?.label,
    "Original estimate title",
  );
  heldWrite = false;
  holdWrites = true;
  await ui.getByRole("button", { name: "Attach selection to agent", exact: true }).click();
  await until(() => heldWrite, "Attach should flush the open special-canvas title edit.");
  await ui.locator('#views .view-item[data-view-id="graph"]').click();
  holdWrites = false;
  releaseHeldWrite();
  await ui.waitForURL((url) => url.searchParams.get("view") === "graph");
  await ui.locator(".agent-attachment-card").waitFor();
  const specialAttachmentId = await ui
    .locator(".agent-attachment-card")
    .getAttribute("data-attachment-id");
  assert.ok(specialAttachmentId);
  const specialExcerpt = await api<AgentDiagramAttachment>(
    `/api/agent/attachments/${specialAttachmentId}`,
  );
  assert.equal(specialExcerpt.context.modelId, estimationId);
  assert.equal(specialExcerpt.context.viewId, "main");
  assert.deepEqual(specialExcerpt.context.nodeIds, ["release"]);
  assert.equal(
    (specialExcerpt.snapshot.graph as { nodes: Array<{ label: string }> }).nodes[0]?.label,
    "Saved inline before attachment",
  );
  assert.equal(
    (await api<ModelSnapshot>(`/api/models/${estimationId}`)).document.entities.release?.label,
    "Saved inline before attachment",
  );
  const sourceLink = new URL(
    (await ui
      .getByRole("link", { name: "Open original view", exact: true })
      .getAttribute("href")) ?? "",
  );
  assert.equal(sourceLink.searchParams.get("view"), "main");
  assert.deepEqual(sourceLink.searchParams.getAll("select"), ["node:release"]);
  check(
    "special-canvas inline title is saved before attachment and its original view survives navigation during save",
  );
  phase = "reject unavailable original-source link";
  const latestEstimate = await api<ModelSnapshot>(`/api/models/${estimationId}`);
  await api(`/api/models/${estimationId}/changes`, {
    expectedRevision: latestEstimate.document.revision,
    expectedChecksum: latestEstimate.checksum,
    operations: [{ kind: "removeOccurrence", viewId: "main", occurrenceId: "release" }],
  });
  const currentUrl = ui.url();
  await ui.getByRole("link", { name: "Open original view", exact: true }).click();
  await ui.waitForFunction(() =>
    document.querySelector(".agent-notice")?.textContent?.includes("no longer available"),
  );
  assert.equal(ui.url(), currentUrl);
  assert.equal(
    await ui.locator(".agent-attachment-card").getAttribute("data-attachment-id"),
    specialAttachmentId,
  );
  assert.equal(
    (await api<AgentDiagramAttachment>(`/api/agent/attachments/${specialAttachmentId}`)).digest,
    specialExcerpt.digest,
  );
  check("unavailable source selection leaves the current canvas and immutable attachment intact");
  phase = "admit historical evidence and clean abandoned captures through the real host";
  const currentSource = await api<ModelSnapshot>(`/api/models/${estimationId}`);
  const currentContext: AgentContext = {
    modelId: estimationId,
    viewId: "graph",
    revision: currentSource.document.revision,
    checksum: currentSource.checksum,
    capturedAt: new Date().toISOString(),
    freshness: "latest",
    nodeIds: [],
    edgeIds: [],
  };
  const staleRequest = {
    requestId: randomUUID(),
    prompt: "Compare the historical baseline with the current saved graph.",
    context: currentContext,
    attachments: [specialAttachmentId],
  };
  await assert.rejects(
    api(`/api/agent/sessions/${first.sessionId}/runs`, staleRequest),
    /409:.*ATTACHMENT_CHANGED/,
  );
  const historical = await api<AgentRun>(`/api/agent/sessions/${first.sessionId}/runs`, {
    ...staleRequest,
    requestId: randomUUID(),
    attachments: [
      { id: specialAttachmentId, policy: "historical", expectedDigest: specialExcerpt.digest },
    ],
  });
  assert.equal(historical.state, "queued");
  assert.equal(historical.attachments?.[0]?.use?.policy, "historical");
  assert.deepEqual(historical.attachments?.[0]?.snapshot, specialExcerpt.snapshot);
  assert.equal(
    (await api<AgentDiagramAttachment>(`/api/agent/attachments/${specialAttachmentId}`)).use,
    undefined,
  );
  await assert.rejects(
    api(
      `/api/agent/attachments/${specialAttachmentId}`,
      {
        requestId: randomUUID(),
        expectedDigest: specialExcerpt.digest,
      },
      "DELETE",
    ),
    /409:.*ATTACHMENT_IN_USE/,
  );
  const abandonedInput = { requestId: randomUUID(), context: currentContext };
  const abandoned = await api<AgentDiagramAttachment>("/api/agent/attachments", abandonedInput);
  const deletionInput = { requestId: randomUUID(), expectedDigest: abandoned.digest };
  const deletion = await api<AgentAttachmentDeletion>(
    `/api/agent/attachments/${abandoned.id}`,
    deletionInput,
    "DELETE",
  );
  assert.equal(deletion.removed, true);
  assert.deepEqual(
    await api(`/api/agent/attachments/${abandoned.id}`, deletionInput, "DELETE"),
    deletion,
  );
  await assert.rejects(api("/api/agent/attachments", abandonedInput), /410:.*ADMISSION_RETIRED/);
  check(
    "historical references admit explicitly after source deletion while current refs reject and cleanup retains accepted evidence",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(cspViolations, []);
  await writeFile(
    path.join(artifacts, "result.json"),
    JSON.stringify({ passed: true, checks, browserErrors: errors, cspViolations }, null, 2),
  );
  console.log(JSON.stringify({ passed: true, checks, artifacts }, null, 2));
} catch (error) {
  await page?.screenshot({ path: path.join(artifacts, "failure.png") }).catch(() => undefined);
  await writeFile(
    path.join(artifacts, "failure.json"),
    JSON.stringify(
      {
        phase,
        error: String(error),
        stderr,
        browserErrors: errors,
        cspViolations,
        deletionReview,
        sessionWrites,
        agentResponses,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  holdWrites = false;
  releaseHeldWrite();
  await browser?.close();
  child.kill();
  await Promise.race([
    child.exited,
    Bun.sleep(5000).then(() => {
      child.kill("SIGKILL");
    }),
  ]);
  await stderrTask;
  await rm(project, { recursive: true, force: true });
}
