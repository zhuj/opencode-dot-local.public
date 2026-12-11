import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Entity, ModelDocument, ModelSnapshot, NodeType } from "../contracts.js";
import { createDocument } from "../domain.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { nativeId } from "../dot-local/source-identities.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import {
  EMBEDDED_CONTENT_BATCHES,
  embeddedContentDescriptor,
  embeddedContentRevision,
  NATIVE_EMBEDDED_TYPES,
} from "../embedded-content/catalog.js";
import type { EmbeddedContent } from "../embedded-content/contracts.js";
import { ProfileRegistry } from "../profiles.js";
import { relationObjectId } from "../relation-object-identity.js";
import { startServer } from "../server/api.js";

const stamp = "2026-01-01T00:00:00.000Z";
const base = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  title: id,
  description: "",
  createdAt: stamp,
  updatedAt: stamp,
  retiredAt: null,
  tags: {},
  metadata: {},
  ...extra,
});
type App = Awaited<ReturnType<typeof startServer>>;
interface Fixture {
  app: App;
  repository: DotLocalRepository;
  storage: string;
  id: string;
  snapshot: ModelSnapshot;
  sources: SourceObject[];
}

async function fixture(run: (value: Fixture) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "embedded-content-http-")),
    storage = join(directory, "storage");
  // Native SAFe records remain readable compatibility sources; creation uses the modeled subsystem now.
  const portfolioDirectory = join(storage, ".structree", "safe-portfolios");
  await mkdir(portfolioDirectory, { recursive: true });
  await writeFile(
    join(portfolioDirectory, "portfolio.md"),
    `---\n${JSON.stringify(base("portfolio", { relations: { projects: ["project"] } }), null, 2)}\n---\n# Portfolio source\n\nA native portfolio narrative.\n`,
  );
  const app = await startServer({ storagePaths: [storage], port: 0, indexIdleMs: 60_000 });
  try {
    const repository = app.service.repository;
    assert(repository instanceof DotLocalRepository);
    const [model] = await app.service.listModels();
    assert(model);
    const id = model.id;
    await repository.createSource(id, {
      type: "project",
      object: base("project", { relations: { partOf: null } }),
    });
    await repository.createSource(id, {
      type: "memory",
      object: base("memory", {
        category: "lessons",
        status: "active",
        confidence: "high",
        scope: ["preview"],
        labels: ["source"],
        relations: {
          buildsOn: [],
          supersedes: [],
          contradicts: [],
          relatedTo: [],
          implements: [],
          constrains: [],
          motivatedBy: [],
          validatedBy: [],
        },
      }),
      body: "# Memory source\n\nPreserve **Markdown** and Ω.",
    });
    await repository.createSource(id, {
      type: "work_item",
      object: base("work", {
        outcome: "A readable work card",
        acceptance: ["Keep canonical source ownership"],
        status: "planned",
        nextAction: "Preview the current source",
        blockers: [],
        verification: { state: "not-run" },
        checkpoints: [],
        relations: { parent: null, dependencies: [] },
      }),
      body: "# Work source\n\nKeep the task narrative.",
    });
    let snapshot = await app.service.getModel(id);
    const profile = app.service.getModelProfile(snapshot.document);
    const nodeType = (kind: string) => {
      const type = profile.nodeTypes.find(
        (type) => type.systemId === "universal" && type.localTypeId === kind,
      );
      assert(type);
      return type.id;
    };
    const edgeType = profile.edgeTypes.find((type) => type.universalKind === "custom");
    assert(edgeType);
    snapshot = await app.service.apply(id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: {
            id: "note",
            type: nodeType("annotation"),
            label: "Shared note",
            properties: { text: "## Annotation\n\nA **shared** note." },
          },
        },
        {
          kind: "createEntity",
          entity: {
            id: "target",
            type: nodeType("concept"),
            label: "Target object",
            properties: {},
          },
        },
        {
          kind: "createRelationship",
          relationship: {
            id: "proof-link",
            type: edgeType.id,
            sourceId: "note",
            targetId: "target",
            label: "Recorded link",
            properties: { verb: "supports" },
          },
        },
        { kind: "createView", viewId: "preview-view", name: "Preview view" },
      ],
    });
    snapshot = await app.service.apply(id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        {
          kind: "includeObjects",
          viewId: "preview-view",
          entityIds: ["note", "target", relationObjectId("proof-link")],
          includeRelations: true,
        },
      ],
    });
    const sources: SourceObject[] = [];
    for (const [type, sourceId] of [
      ["memory", "memory"],
      ["work_item", "work"],
      ["safe_portfolio", "portfolio"],
    ] as const)
      sources.push(await repository.getSource(id, type, sourceId));
    await run({ app, repository, storage, id, snapshot, sources });
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
}

function endpoint(app: App, id: string, document: ModelDocument, entityId: string): string {
  const query = new URLSearchParams({ entityId, version: embeddedContentRevision(document) });
  return `${app.url}/api/models/${encodeURIComponent(id)}/embedded-content?${query}`;
}
async function content(response: Response): Promise<EmbeddedContent> {
  const raw = await response.text();
  assert.equal(response.status, 200, raw);
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(Number(response.headers.get("content-length")), Buffer.byteLength(raw));
  return JSON.parse(raw) as EmbeddedContent;
}
async function error(response: Response, status: number, code?: string): Promise<void> {
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(response.status, status, JSON.stringify(body));
  if (code) assert.equal(body.error.code, code);
}

test("embedded-content HTTP reads full native sources and universal references without changing source bytes or the model", async () => {
  await fixture(async ({ app, repository, storage, id, snapshot, sources }) => {
    const before = structuredClone(snapshot);
    const bytes = await Promise.all(
      sources.map((source) => readFile(join(storage, source.path), "utf8")),
    );
    for (const source of sources) {
      const preview = await content(
        await fetch(endpoint(app, id, snapshot.document, source.entityId)),
      );
      assert(
        preview.sections.some(
          (section) => section.kind === "markdown" && section.body === source.body.trim(),
        ),
      );
    }
    const note = await content(await fetch(endpoint(app, id, snapshot.document, "note")));
    assert.deepEqual(note.sections, [
      { kind: "markdown", title: "", body: "## Annotation\n\nA **shared** note." },
    ]);
    const relation = await content(
      await fetch(endpoint(app, id, snapshot.document, relationObjectId("proof-link"))),
    );
    const rows = relation.sections.flatMap((section) =>
      section.kind === "facts" ? section.rows : [],
    );
    assert(rows.some((row) => row.label === "From" && row.value === "Shared note"));
    assert(rows.some((row) => row.label === "To" && row.value === "Target object"));
    assert(rows.some((row) => row.label === "Verb" && row.value === "supports"));
    const after = await app.service.getModel(id);
    assert.deepEqual(after.document, before.document);
    assert.equal(after.checksum, before.checksum);
    assert.deepEqual(snapshot, before);
    for (let index = 0; index < sources.length; index++) {
      const source = sources[index]!;
      assert.deepEqual(await repository.getSource(id, source.type, source.id), source);
      assert.equal(await readFile(join(storage, source.path), "utf8"), bytes[index]);
    }
  });
});

test("embedded-content HTTP validates the method and query and leaves low-priority or missing nodes unavailable", async () => {
  await fixture(async ({ app, id, snapshot }) => {
    const url = endpoint(app, id, snapshot.document, "note");
    for (const method of ["POST", "PUT", "DELETE"]) {
      const response = await fetch(url, { method, headers: { "X-Diagram-Client": "1" } });
      assert.equal(response.headers.get("allow"), "GET");
      await error(response, 405, "METHOD_NOT_ALLOWED");
    }
    const version = embeddedContentRevision(snapshot.document);
    for (const query of [
      "entityId=note",
      `version=${version}`,
      `entityId=note&version=${version}&entityId=target`,
      `entityId=note&version=${version}&version=${version}`,
      `entityId=note&version=${version}&extra=yes`,
      `entityId=..%2Fnote&version=${version}`,
      `entityId=note&version=${"x".repeat(129)}`,
    ])
      await error(await fetch(`${app.url}/api/models/${id}/embedded-content?${query}`), 400);
    await error(
      await fetch(
        `${app.url}/api/models/%E0%A4%A/embedded-content?entityId=note&version=${version}`,
      ),
      400,
      "INVALID_ID",
    );
    await error(
      await fetch(endpoint(app, id, snapshot.document, "target")),
      404,
      "PREVIEW_UNAVAILABLE",
    );
    await error(
      await fetch(endpoint(app, id, snapshot.document, "missing")),
      404,
      "PREVIEW_UNAVAILABLE",
    );
    const after = await app.service.getModel(id);
    assert.deepEqual(after.document, snapshot.document);
    assert.equal(after.checksum, snapshot.checksum);
  });
});

test("HTTP previews reject old graph and native revisions and source-read identity races", async () => {
  await fixture(async ({ app, repository, id, snapshot }) => {
    const reference = relationObjectId("proof-link");
    const oldRelationUrl = endpoint(app, id, snapshot.document, reference);
    const renamed = await app.service.apply(id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [{ kind: "updateEntity", entityId: "target", label: "Changed related object" }],
    });
    assert.notEqual(
      embeddedContentRevision(renamed.document),
      embeddedContentRevision(snapshot.document),
    );
    await error(await fetch(oldRelationUrl), 409, "PREVIEW_CHANGED");
    assert.match(
      JSON.stringify(await content(await fetch(endpoint(app, id, renamed.document, reference)))),
      /Changed related object/,
    );
    const changed = await app.service.apply(id, {
      expectedRevision: renamed.document.revision,
      expectedChecksum: renamed.checksum,
      operations: [
        {
          kind: "updateRelationship",
          relationshipId: "proof-link",
          properties: { verb: "clarifies" },
        },
      ],
    });
    assert.notEqual(
      embeddedContentRevision(changed.document),
      embeddedContentRevision(renamed.document),
    );
    await error(
      await fetch(endpoint(app, id, renamed.document, reference)),
      409,
      "PREVIEW_CHANGED",
    );
    assert.match(
      JSON.stringify(await content(await fetch(endpoint(app, id, changed.document, reference)))),
      /clarifies/,
    );

    const oldNativeUrl = endpoint(app, id, changed.document, nativeId("memory", "memory"));
    const memory = await repository.getSource(id, "memory", "memory");
    await repository.updateSource(id, "memory", "memory", {
      expectedChecksum: memory.checksum,
      object: memory.object,
      body: "# Revised memory\n\nNew source body.",
    });
    const current = await app.service.getModel(id);
    assert.notEqual(
      embeddedContentRevision(current.document),
      embeddedContentRevision(changed.document),
    );
    await error(await fetch(oldNativeUrl), 409, "PREVIEW_CHANGED");
    const currentUrl = endpoint(app, id, current.document, nativeId("memory", "memory"));
    assert.match(JSON.stringify(await content(await fetch(currentUrl))), /Revised memory/);

    const original = repository.getSource.bind(repository);
    try {
      for (const patch of [
        { checksum: "f".repeat(64) },
        { entityId: nativeId("work_item", "work") },
      ]) {
        repository.getSource = async (...args) => ({ ...(await original(...args)), ...patch });
        await error(await fetch(currentUrl), 409, "PREVIEW_CHANGED");
      }
    } finally {
      repository.getSource = original;
    }
    const after = await app.service.getModel(id);
    assert.deepEqual(after.document, current.document);
    assert.equal(after.checksum, current.checksum);
    assert.match(JSON.stringify(await content(await fetch(currentUrl))), /Revised memory/);
  });
});

test("a native node with another source type is unavailable before the HTTP source reader is called", async () => {
  await fixture(async ({ app, repository, id, snapshot }) => {
    const spoof = structuredClone(snapshot);
    const entityId = nativeId("memory", "memory");
    spoof.document.entities[entityId]!.type =
      spoof.document.entities[nativeId("work_item", "work")]!.type;
    const originalModel = app.service.getModel.bind(app.service),
      originalSource = repository.getSource.bind(repository);
    let reads = 0;
    try {
      app.service.getModel = async () => spoof;
      repository.getSource = async (...args) => {
        reads++;
        return originalSource(...args);
      };
      await error(
        await fetch(endpoint(app, id, spoof.document, entityId)),
        404,
        "PREVIEW_UNAVAILABLE",
      );
      assert.equal(reads, 0);
    } finally {
      app.service.getModel = originalModel;
      repository.getSource = originalSource;
    }
    assert.deepEqual((await app.service.getModel(id)).document, snapshot.document);
  });
});

function type(system: string, kind: string, native = false): NodeType {
  return {
    id: `${system}:${kind}`,
    systemId: system,
    localTypeId: kind,
    label: kind,
    shape: "rect",
    color: "#334155",
    ...(native ? { sourceKind: "dot-local" } : {}),
  };
}
const nativeEntity = (kind: string): Entity => ({
  id: nativeId(kind, "record"),
  type: `native:${kind}`,
  label: "Record",
  properties: { sourceType: kind, sourceId: "record", sourceChecksum: "a".repeat(64) },
});

test("the capability catalog keeps native ownership exact and exposes only enabled batches and selected kinds", () => {
  for (const kind of NATIVE_EMBEDDED_TYPES) {
    const descriptor = embeddedContentDescriptor(nativeEntity(kind), type("native", kind, true));
    assert.equal(descriptor?.source?.type, kind);
    assert.equal(descriptor?.source?.id, "record");
  }
  assert.equal(
    embeddedContentDescriptor(nativeEntity("work_item"), type("memory", "memory", true)),
    undefined,
  );
  assert.equal(
    embeddedContentDescriptor(nativeEntity("unknown"), type("native", "unknown", true)),
    undefined,
  );
  assert.equal(
    embeddedContentDescriptor(
      { ...nativeEntity("memory"), properties: { sourceType: "memory", sourceId: " " } },
      type("memory", "memory", true),
    ),
    undefined,
  );
  assert.equal(
    embeddedContentDescriptor(nativeEntity("memory"), {
      ...type("memory", "memory", true),
      special: "view",
    }),
    undefined,
  );
  for (const kind of ["annotation", "relation"])
    assert.equal(
      embeddedContentDescriptor({ properties: {} }, type("universal", kind))?.kind,
      kind,
    );
  for (const [system, kind] of [
    ["universal", "concept"],
    ["class", "parameter"],
    ["bpmn", "start-event"],
    ["planning", "calendar"],
  ])
    assert.equal(embeddedContentDescriptor({ properties: {} }, type(system!, kind!)), undefined);
  for (const [system, kind, batch] of [
    ["class", "classifier", "modeling"],
    ["planning", "phase", "delivery"],
    ["safe-ai", "aiRisk", "delivery"],
  ]) {
    const descriptor = embeddedContentDescriptor(
      { properties: { sourceType: "memory", sourceId: "record" } },
      type(system!, kind!),
    );
    assert.equal(Boolean(descriptor), EMBEDDED_CONTENT_BATCHES.includes(batch!));
    assert.equal(
      descriptor?.source,
      undefined,
      "Modeled metadata cannot redirect a preview into a native source.",
    );
  }
});

test("content versions ignore occurrence geometry and presentation but track members, relationships, native sources and card schemas", () => {
  const document = createDocument(
    { id: "revision-test", name: "Revision test" },
    new ProfileRegistry().get("universal"),
  );
  document.entities.classifier = {
    id: "classifier",
    type: "class:classifier",
    label: "Account",
    properties: { description: "An account" },
  };
  document.entities.property = {
    id: "property",
    type: "class:property",
    label: "balance",
    properties: { type: "number" },
  };
  const memory = nativeEntity("memory");
  document.entities[memory.id] = memory;
  document.relationships.member = {
    id: "member",
    type: "class:has-property",
    sourceId: "classifier",
    targetId: "property",
    properties: { ordinal: 0 },
  };
  document.views.main!.nodes.classifier = {
    id: "classifier",
    entityId: "classifier",
    x: 0,
    y: 0,
    width: 140,
    height: 60,
  };
  const before = structuredClone(document),
    version = embeddedContentRevision(document);
  const geometry = {
    ...document,
    revision: document.revision + 1,
    views: structuredClone(document.views),
    allLayout: { nodes: {}, edges: {} },
  };
  geometry.views.main!.nodes.classifier = {
    id: "classifier",
    entityId: "classifier",
    x: 250,
    y: 320,
    width: 430,
    height: 280,
  };
  geometry.views.main!.nodeHints = { classifier: { viewReferenceDisplay: "embed", pinned: true } };
  assert.equal(embeddedContentRevision(geometry), version);
  assert.equal(embeddedContentRevision(structuredClone(geometry)), version);
  const edits: ((copy: ModelDocument) => void)[] = [
    (copy) => {
      copy.entities.property!.properties.type = "decimal";
    },
    (copy) => {
      copy.entities.property!.label = "available balance";
    },
    (copy) => {
      copy.relationships.member!.properties.ordinal = 1;
    },
    (copy) => {
      copy.relationships.member!.targetId = memory.id;
    },
    (copy) => {
      copy.entities[memory.id]!.properties.sourceChecksum = "b".repeat(64);
    },
    (copy) => {
      copy.flexCardTypes = { details: { name: "Details", schema: { type: "object" } } };
    },
  ];
  for (const edit of edits) {
    const changed = structuredClone(document);
    assert.equal(embeddedContentRevision(changed), version);
    edit(changed);
    assert.notEqual(embeddedContentRevision(changed), version);
  }
  assert.deepEqual(document, before);
});
