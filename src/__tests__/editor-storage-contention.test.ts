import "reflect-metadata";
import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import path from "node:path";
import test from "node:test";
import type { ModelSnapshot, Profile } from "#diagram/contracts.js";
import { sourceText, sourceWithModel } from "#diagram/dot-local/config.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { hashSource, SourceFiles } from "#diagram/dot-local/source-files.js";
import { startServer } from "#diagram/server/api.js";
import { withDeadline } from "../../test/helpers/timing.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

test("parallel editor reads remain available during a source write and reconcile its settled version", {
  timeout: 15_000,
}, async () => {
  const fixture = await workflowFixture();
  let app: Awaited<ReturnType<typeof startServer>> | undefined;
  let writing: Promise<void> | undefined;
  let reads: Promise<Response[]> | undefined;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let observeRequest: ((request: IncomingMessage) => void) | undefined;
  try {
    const host = await prepareDiagramHost({
      projectRoot: fixture.directory,
      config: fixture.framework.config,
      facade: fixture.framework,
    });
    app = await startServer({ ...host, port: 0 });
    assert(app.service.repository instanceof DotLocalRepository);
    const repository = app.service.repository;
    const before = await app.service.createModel({ id: "slow-writer", name: "Slow writer" });
    const storage = path.join(host.storageParent, before.document.id, ".local");
    const viewPath = "views/main.yaml";
    const manifestPath = ".local.yaml";
    const [oldView, oldManifest] = await Promise.all([
      readFile(path.join(storage, viewPath), "utf8"),
      readFile(path.join(storage, manifestPath), "utf8"),
    ]);
    const view = before.document.views.main;
    assert(view);
    const newName = "Saved once after slow local work";
    const newView = sourceText({ ...view, name: newName }, viewPath);
    const newManifest = sourceWithModel(oldManifest, {
      ...before.document,
      revision: before.document.revision + 1,
    });
    let writerCalls = 0;
    const published: Array<number | undefined> = [];
    const files = new SourceFiles(storage, {
      existing: true,
      async onPhase(phase, index) {
        if (phase === "published") published.push(index);
      },
    });
    let entered!: () => void;
    const acquired = new Promise<void>((resolve) => {
      entered = resolve;
    });
    writing = files.withLock(async () => {
      writerCalls++;
      entered();
      await held;
      await files.commit([
        { path: viewPath, expectedChecksum: hashSource(oldView), contents: newView },
        { path: manifestPath, expectedChecksum: hashSource(oldManifest), contents: newManifest },
      ]);
    });
    await withDeadline(
      Promise.race([acquired, writing]),
      2_000,
      "The source writer did not acquire its lease.",
    );

    const modelPath = `/api/models/${before.document.id}`;
    let arrived!: () => void;
    const received = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    let requests = 0;
    observeRequest = (request) => {
      if (request.url === modelPath || request.url === `${modelPath}/profile`) {
        requests++;
        if (requests === 2) arrived();
      }
    };
    app.server.on("request", observeRequest);
    reads = Promise.all([
      fetch(`${app.url}${modelPath}`, { signal: AbortSignal.timeout(10_000) }),
      fetch(`${app.url}${modelPath}/profile`, { signal: AbortSignal.timeout(10_000) }),
    ]);
    await withDeadline(received, 2_000, "The editor did not receive both parallel reads.");
    const [previousModelResponse, previousProfileResponse] = await withDeadline(
      reads,
      1_000,
      "SQLite editor reads waited for the source writer lease.",
    );
    assert(previousModelResponse && previousProfileResponse);
    assert.equal(previousModelResponse.status, 200);
    assert.equal(previousProfileResponse.status, 200);
    const previousModel = (await previousModelResponse.json()) as ModelSnapshot;
    const previousProfile = (await previousProfileResponse.json()) as {
      revision: number;
      checksum: string;
      profile: Profile;
    };
    assert.deepEqual(previousModel.document, before.document);
    assert.equal(previousModel.checksum, before.checksum);
    assert.equal(previousProfile.revision, before.document.revision);
    assert.equal(previousProfile.checksum, before.checksum);
    assert.deepEqual(previousProfile.profile, app.service.getModelProfile(before.document));
    assert.equal(requests, 2);
    assert.equal(writerCalls, 1);
    assert.deepEqual(published, [], "The source writer must still hold its unpublished lease.");
    assert.equal(await readFile(path.join(storage, viewPath), "utf8"), oldView);
    assert.equal(await readFile(path.join(storage, manifestPath), "utf8"), oldManifest);

    release();
    await writing;
    const reconciled = await repository.reconcile(before.document.id);
    reads = Promise.all([
      fetch(`${app.url}${modelPath}`, { signal: AbortSignal.timeout(10_000) }),
      fetch(`${app.url}${modelPath}/profile`, { signal: AbortSignal.timeout(10_000) }),
    ]);

    const [modelResponse, profileResponse] = await withDeadline(
      reads,
      3_000,
      "The editor reads did not finish after source reconciliation.",
    );
    assert(modelResponse && profileResponse);
    assert.equal(modelResponse.status, 200);
    assert.equal(profileResponse.status, 200);
    const model = (await modelResponse.json()) as ModelSnapshot;
    const profile = (await profileResponse.json()) as {
      revision: number;
      checksum: string;
      profile: Profile;
    };
    assert.equal(model.document.revision, before.document.revision + 1);
    assert.equal(model.document.views.main?.name, newName);
    assert.notEqual(model.checksum, before.checksum);
    assert.equal(model.checksum, reconciled.checksum);
    assert.equal(profile.revision, model.document.revision);
    assert.equal(profile.checksum, model.checksum);
    assert.deepEqual(profile.profile, app.service.getModelProfile(model.document));
    assert.equal(requests, 4);
    assert.equal(writerCalls, 1);
    assert.deepEqual(published, [0, 1], "Each source file must be published exactly once.");
    assert.equal(await readFile(path.join(storage, viewPath), "utf8"), newView);
    assert.equal(await readFile(path.join(storage, manifestPath), "utf8"), newManifest);
    assert.equal(await files.hasPendingTransaction(), false);
  } finally {
    release();
    await Promise.allSettled([writing, reads]);
    if (app && observeRequest) app.server.off("request", observeRequest);
    await app?.close();
    await fixture.close();
  }
});

test("the editor can load its model and profile from one atomic observation without changing the default profile response", async () => {
  const fixture = await workflowFixture();
  let app: Awaited<ReturnType<typeof startServer>> | undefined;
  let restore: (() => void) | undefined;
  try {
    const host = await prepareDiagramHost({
      projectRoot: fixture.directory,
      config: fixture.framework.config,
      facade: fixture.framework,
    });
    app = await startServer({ ...host, port: 0 });
    const created = await app.service.createModel({
      id: "atomic-observation",
      name: "Atomic observation",
      profileId: "mindmap",
    });
    const readModel = app.service.getModel.bind(app.service);
    let observed: ModelSnapshot | undefined;
    const reads = spyOn(app.service, "getModel").mockImplementation(async (id) => {
      observed = await readModel(id);
      return observed;
    });
    restore = () => reads.mockRestore();
    const route = `${app.url}/api/models/${created.document.id}/profile`;
    const atomic = await fetch(`${route}?includeSnapshot=1`);
    assert.equal(atomic.status, 200);
    const observation = (await atomic.json()) as {
      revision: number;
      checksum: string;
      profile: Profile;
      snapshot: ModelSnapshot;
    };
    assert.deepEqual(reads.mock.calls, [[created.document.id]]);
    assert(observed);
    assert.deepEqual(observation.snapshot, JSON.parse(JSON.stringify(observed)));
    assert.equal(observation.revision, observation.snapshot.document.revision);
    assert.equal(observation.checksum, observation.snapshot.checksum);
    assert.deepEqual(
      observation.profile,
      app.service.getModelProfile(observation.snapshot.document),
    );

    reads.mockClear();
    const legacy = await fetch(route);
    assert.equal(legacy.status, 200);
    const profile = await legacy.json();
    assert.deepEqual(Object.keys(profile).sort(), ["checksum", "profile", "revision"]);
    assert.deepEqual(profile, {
      revision: observation.revision,
      checksum: observation.checksum,
      profile: observation.profile,
    });
    assert.deepEqual(reads.mock.calls, [[created.document.id]]);
  } finally {
    restore?.();
    await app?.close();
    await fixture.close();
  }
});
