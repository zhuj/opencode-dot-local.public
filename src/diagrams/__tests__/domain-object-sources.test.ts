import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  domainObjectJsonSchema,
  prepareDomainObject,
  validateDomainObject,
} from "../../subsystems/domain-objects/schema.ts";
import {
  canonicalObjectType,
  classifyObjectSourcePath,
  domainSourceDirectory,
  isDomainObjectSourcePath,
} from "../../subsystems/domain-objects/storage.ts";
import { composeModelProfile } from "../composition.js";
import { createDocument } from "../domain.js";
import { newStorageConfig, parseSourceData, sourceText } from "../dot-local/config.js";
import { runDiagramDoctor } from "../dot-local/doctor.js";
import { readDoctorSnapshot } from "../dot-local/doctor-plan.js";
import { bootstrapModelSources } from "../dot-local/model-bootstrap.js";
import { runDiagramRecovery } from "../dot-local/recover-cli.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { hashSource, SourceFiles } from "../dot-local/source-files.js";
import { ownsDiagramSource, ownsProjectModelSource } from "../dot-local/source-ownership.js";
import { type ParsedFile, planModelChanges } from "../dot-local/transaction-preparation.js";
import { ProfileRegistry } from "../profiles.js";

function fixture() {
  const profiles = new ProfileRegistry();
  const document = createDocument(
    { id: "canonical-sources", name: "Canonical sources" },
    profiles.get("universal"),
  );
  const profile = composeModelProfile(document, profiles.list());
  const config = newStorageConfig("/canonical-sources", document);
  const contents = sourceText(config, "model.yaml");
  const files: ParsedFile[] = [
    {
      kind: "config",
      key: document.id,
      path: "model.yaml",
      contents,
      checksum: hashSource(contents),
      data: config,
    },
  ];
  const base = {
    storageId: document.id,
    document,
    profile,
    files,
    format: "yaml" as const,
    issues: [],
    nativeNodes: new Set<string>(),
    nativeEdges: new Set<string>(),
    retainedNodes: new Set<string>(),
  };
  return { document, profile, config, files, base };
}

function stored(
  files: ParsedFile[],
  kind: "entity" | "relationship",
  path: string,
  object: { id: string },
): ParsedFile {
  const contents = sourceText(object, path);
  const file = {
    kind,
    key: object.id,
    path,
    contents,
    checksum: hashSource(contents),
    data: object,
  };
  files.push(file);
  return file;
}

for (const selector of ["primary", "child", "owner"] as const) {
  test(`explicit ${selector} recovery completes a shared owner journal without mounting sources`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "object-recovery-"));
    const ownerPath = join(directory, ".local");
    const primaryPath = join(ownerPath, "models", "canonical-sources");
    const childPath = join(ownerPath, "models", "recovery-child");
    try {
      await mkdir(primaryPath, { recursive: true });
      await mkdir(childPath, { recursive: true });
      const { document } = fixture();
      const child = { ...document, id: "recovery-child" };
      await writeFile(
        join(primaryPath, "model.yaml"),
        sourceText(newStorageConfig(primaryPath, document), "model.yaml"),
      );
      await writeFile(
        join(childPath, "model.yaml"),
        sourceText(
          newStorageConfig(childPath, child, {
            version: 1,
            kind: "project",
            primaryModelId: document.id,
          }),
          "model.yaml",
        ),
      );
      const objectPath = "objects/graph/shared/annotations/recovered.yaml";
      const viewPath = "models/recovery-child/views/main.yaml";
      const node = {
        id: "recovered",
        type: "universal:annotation",
        label: "Recovered",
        properties: { text: "Shared source" },
      };
      const files = new SourceFiles(ownerPath, {
        existing: true,
        ownsSource: ownsProjectModelSource,
        onPhase: async (phase, index) => {
          if (phase === "published" && index === 0) throw new Error("interrupted owner write");
        },
      });
      await expect(
        files.withLock(() =>
          files.commit([
            { path: objectPath, expectedChecksum: null, contents: sourceText(node, objectPath) },
            {
              path: viewPath,
              expectedChecksum: null,
              contents: sourceText(child.views.main, viewPath),
            },
          ]),
        ),
      ).rejects.toThrow("interrupted owner write");
      expect(await files.hasPendingTransaction()).toBe(true);
      await runDiagramRecovery([
        "--storage",
        selector === "primary" ? primaryPath : selector === "child" ? childPath : ownerPath,
      ]);
      expect(await files.hasPendingTransaction()).toBe(false);
      expect(
        parseSourceData(await readFile(join(ownerPath, objectPath), "utf8"), objectPath),
      ).toEqual(node);
      expect(parseSourceData(await readFile(join(ownerPath, viewPath), "utf8"), viewPath)).toEqual(
        child.views.main,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}

test("canonical ownership follows vocabulary identity and keeps notes and universal edges independent", () => {
  const { profile } = fixture();
  expect(domainSourceDirectory("entity", { type: "estimation:root" }, profile)).toBe(
    "objects/graph/estimation/nodes",
  );
  expect(domainSourceDirectory("relationship", { type: "estimation:parent-of" }, profile)).toBe(
    "objects/graph/estimation/edges",
  );
  expect(domainSourceDirectory("entity", { type: "archimate4:businessActor" }, profile)).toBe(
    "objects/graph/archimate/nodes",
  );
  expect(domainSourceDirectory("entity", { type: "planning:scope" }, profile)).toBe(
    "objects/graph/planning/nodes",
  );
  expect(domainSourceDirectory("entity", { type: "safe:team" }, profile)).toBe(
    "objects/graph/safe/nodes",
  );
  expect(domainSourceDirectory("entity", { type: "annotation" }, profile)).toBe(
    "objects/graph/shared/annotations",
  );
  expect(domainSourceDirectory("entity", { type: "concept" }, profile)).toBe(
    "objects/graph/shared/nodes",
  );
  expect(domainSourceDirectory("relationship", { type: "relates" }, profile)).toBe(
    "objects/graph/shared/edges",
  );
  expect(domainSourceDirectory("entity", { type: "view" }, profile)).toBe(
    "objects/graph/shared/nodes",
  );
  expect(domainSourceDirectory("entity", { type: "universal:view" }, profile)).toBe(
    "objects/graph/shared/nodes",
  );
  expect(canonicalObjectType("entity", { type: "concept" }, profile)).toBe("universal:concept");
  expect(
    canonicalObjectType("entity", { type: "root" }, new ProfileRegistry().get("estimation")),
  ).toBe("estimation:root");
  expect(classifyObjectSourcePath("objects/graph/estimation/nodes/root.yaml")).toBe("entity");
  expect(classifyObjectSourcePath("diagram/entities/root.yaml")).toBeUndefined();
  expect(isDomainObjectSourcePath("diagram/entities/root.yaml")).toBe(false);
  expect(classifyObjectSourcePath("objects/graph/estimation/nodes/../other.yaml")).toBeUndefined();
});

test("strict domain schemas reject presentation, unknown properties and invalid scalar values", () => {
  const { profile } = fixture();
  const estimate = {
    id: "estimate",
    type: "estimation:estimate",
    label: "Estimate",
    properties: { optimistic: 1, mostLikely: 2, pessimistic: 4 },
  };
  expect(validateDomainObject("entity", estimate, profile)).toEqual(estimate);
  expect(() => validateDomainObject("entity", { ...estimate, x: 10 }, profile)).toThrow();
  expect(() =>
    validateDomainObject(
      "entity",
      { ...estimate, properties: { ...estimate.properties, side: "left" } },
      profile,
    ),
  ).toThrow();
  expect(() =>
    validateDomainObject(
      "entity",
      { ...estimate, properties: { ...estimate.properties, unknown: true } },
      profile,
    ),
  ).toThrow();
  expect(() =>
    validateDomainObject("entity", { ...estimate, properties: { optimistic: "one" } }, profile),
  ).toThrow();
  expect(() =>
    validateDomainObject(
      "entity",
      { id: "note", type: "estimation:note", label: "Note", properties: { kind: "invalid" } },
      profile,
    ),
  ).toThrow();
  const edge = {
    id: "link",
    type: "custom",
    sourceId: "estimate",
    targetId: "task",
    properties: {},
  };
  expect(() => validateDomainObject("relationship", edge, profile)).toThrow();
  expect(
    validateDomainObject("relationship", { ...edge, properties: { verb: "implements" } }, profile)
      .type,
  ).toBe("universal:custom");
  const schema = domainObjectJsonSchema("entity", "estimation:estimate", profile);
  expect(schema.additionalProperties).toBe(false);
  expect(
    (schema.properties as Record<string, Record<string, unknown>>).properties.additionalProperties,
  ).toBe(false);
  expect((schema.properties as Record<string, Record<string, unknown>>).type.const).toBe(
    "estimation:estimate",
  );
  const reference = {
    id: "view-ref",
    type: "universal:view",
    label: "View",
    properties: { viewId: "main" },
  };
  expect(() => validateDomainObject("entity", reference, profile)).toThrow();
  expect(
    validateDomainObject("entity", reference, profile, { defaultModelId: "model" }),
  ).toMatchObject({ properties: { modelId: "model", viewId: "main" } });
  expect(() =>
    validateDomainObject(
      "entity",
      { ...reference, properties: { modelId: "model", viewId: "../view" } },
      profile,
    ),
  ).toThrow();
  expect(
    validateDomainObject(
      "entity",
      { ...reference, properties: { modelId: "model", viewId: "@all" } },
      profile,
    ),
  ).toMatchObject({ properties: { viewId: "@all" } });
  const viewSchema = domainObjectJsonSchema("entity", "universal:view", profile);
  expect(
    (viewSchema.properties as Record<string, Record<string, unknown>>).properties.required,
  ).toEqual(expect.arrayContaining(["modelId", "viewId"]));
});

test("strict validation preserves opaque JSON metadata keys and opt-in legacy side without writing defaults", () => {
  const { profile } = fixture();
  const metadata = JSON.parse('{"__proto__":{"kept":true},"nested":[null,true,3]}');
  const node = {
    id: "root",
    type: "estimation:root",
    label: "Root",
    properties: { side: "left" },
    metadata,
  };
  expect(() => validateDomainObject("entity", node, profile)).toThrow();
  const parsed = validateDomainObject("entity", node, profile, { allowLegacyPresentation: true });
  expect(Object.hasOwn(parsed.metadata, "__proto__")).toBe(true);
  expect(parsed).toEqual(node);
  expect(parsed).not.toBe(node);
});

test("canonical port sources exclude presentation while legacy defaults remain readable", () => {
  const { profile } = fixture();
  const port = {
    id: "related",
    label: "Related",
    direction: "both" as const,
    edgeTypes: ["universal:relates"],
  };
  const semantic = {
    id: "port-node",
    type: "universal:concept",
    label: "Node",
    properties: {},
    ports: [port],
  };
  expect(validateDomainObject("entity", semantic, profile)).toEqual(semantic);
  const legacy = { ...semantic, ports: [{ ...port, side: "left", offset: 0.25 }] };
  expect(() => validateDomainObject("entity", legacy, profile)).toThrow();
  expect(
    validateDomainObject("entity", legacy, profile, { allowLegacyPortPresentation: true }),
  ).toEqual(legacy);
  expect(prepareDomainObject("entity", legacy, profile) as unknown).toEqual(semantic);
  expect(
    prepareDomainObject("entity", { ...legacy, label: "Renamed" }, profile, {}, legacy),
  ).toEqual({ ...legacy, label: "Renamed" });
  const schema = domainObjectJsonSchema("entity", "universal:concept", profile);
  const portSchema = (
    schema.properties as Record<string, { items?: { properties?: Record<string, unknown> } }>
  ).ports.items!;
  expect(portSchema.properties).not.toHaveProperty("side");
  expect(portSchema.properties).not.toHaveProperty("offset");
});

test("new model sources are qualified semantic records and views retain only their references", () => {
  const { document, profile, config } = fixture();
  document.entities.root = { id: "root", type: "estimation:root", label: "Root", properties: {} };
  document.entities.note = {
    id: "note",
    type: "annotation",
    label: "Decision",
    properties: { text: "Keep the source" },
  };
  document.relationships.context = {
    id: "context",
    type: "annotates",
    sourceId: "note",
    targetId: "root",
    properties: {},
  };
  document.views.main.nodes.occurrence = {
    id: "occurrence",
    entityId: "root",
    x: 10,
    y: 20,
    width: 140,
    height: 60,
  };
  const initial = bootstrapModelSources(config, document, profile);
  const sources = new Map(
    initial.sources.map((source) => [source.path, parseSourceData(source.contents, source.path)]),
  );
  expect(sources.get("objects/graph/estimation/nodes/root.yaml")).toMatchObject({
    id: "root",
    type: "estimation:root",
  });
  expect(sources.get("objects/graph/shared/annotations/note.yaml")).toMatchObject({
    id: "note",
    type: "universal:annotation",
  });
  expect(sources.get("objects/graph/shared/edges/context.yaml")).toMatchObject({
    type: "universal:annotates",
    sourceId: "note",
    targetId: "root",
  });
  expect(sources.get("views/main.yaml")).toMatchObject({
    nodes: { occurrence: { entityId: "root", x: 10 } },
  });
  expect(initial.sources.every((source) => !source.path.startsWith("diagram/"))).toBe(true);
  expect(
    Object.hasOwn(sources.get("objects/graph/estimation/nodes/root.yaml") as object, "x"),
  ).toBe(false);
});

test("editing one legacy record atomically moves only that record and retains its stable identity", () => {
  const { base, document, files } = fixture();
  const first = { id: "root", type: "estimation:root", label: "Root", properties: {} };
  const second = { id: "other", type: "concept", label: "Other", properties: {} };
  document.entities.root = first;
  document.entities.other = second;
  const original = stored(files, "entity", "diagram/entities/root.yaml", first);
  stored(files, "entity", "diagram/entities/other.yaml", second);
  const changes = planModelChanges(base, (draft) => {
    draft.revision++;
    draft.entities.root.label = "Renamed";
    return draft;
  });
  expect(changes).toContainEqual({
    path: original.path,
    expectedChecksum: original.checksum,
    contents: null,
  });
  const promoted = changes.find(
    (change) => change.path === "objects/graph/estimation/nodes/root.yaml",
  );
  if (!promoted?.contents) throw new Error("Missing estimation node");
  expect(promoted.expectedChecksum).toBeNull();
  expect(parseSourceData(promoted.contents, promoted.path)).toMatchObject({
    id: "root",
    type: "estimation:root",
    label: "Renamed",
  });
  expect(changes.some((change) => change.path.includes("other"))).toBe(false);
  expect(document.entities.root.label).toBe("Root");
});

test("migration collision rejects the whole journal and preserves original and destination bytes", async () => {
  const { base, document, files } = fixture();
  const node = { id: "root", type: "estimation:root", label: "Root", properties: {} };
  document.entities.root = node;
  const original = stored(files, "entity", "diagram/entities/root.yaml", node);
  const directory = await mkdtemp(join(tmpdir(), "object-migration-"));
  try {
    for (const file of files) {
      await mkdir(dirname(join(directory, file.path)), { recursive: true });
      await writeFile(join(directory, file.path), file.contents);
    }
    const destination = "objects/graph/estimation/nodes/root.yaml";
    await mkdir(dirname(join(directory, destination)), { recursive: true });
    const occupied = "id: unrelated\nlabel: Retain\n";
    await writeFile(join(directory, destination), occupied);
    const changes = planModelChanges(base, (draft) => {
      draft.revision++;
      draft.entities.root.label = "Renamed";
      return draft;
    });
    const source = new SourceFiles(directory, { ownsSource: ownsDiagramSource });
    await expect(source.withLock(() => source.commit(changes))).rejects.toThrow();
    expect(await readFile(join(directory, original.path), "utf8")).toBe(original.contents);
    expect(await readFile(join(directory, destination), "utf8")).toBe(occupied);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a canonical object in the wrong subsystem blocks reconciliation without moving or rewriting it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "object-owner-"));
  const { document, profile } = fixture();
  const initial = bootstrapModelSources(newStorageConfig(directory, document), document, profile);
  let repository: DotLocalRepository | undefined;
  try {
    for (const file of [initial.manifest, initial.layout, ...initial.sources]) {
      await mkdir(dirname(join(directory, file.path)), { recursive: true });
      await writeFile(join(directory, file.path), file.contents);
    }
    repository = new DotLocalRepository([directory]);
    const before = await repository.get(document.id);
    const filename = join(directory, "objects/graph/shared/nodes/note.yaml");
    const contents = sourceText(
      {
        id: "note",
        type: "universal:annotation",
        label: "Misplaced",
        properties: { text: "Preserve bytes" },
      },
      filename,
    );
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(filename, contents);
    await expect(repository.reconcile(document.id)).rejects.toMatchObject({
      code: "DOMAIN_SOURCE_OWNER_MISMATCH",
    });
    expect((await repository.get(document.id)).checksum).toBe(before.checksum);
    expect(await readFile(filename, "utf8")).toBe(contents);
    await expect(
      readFile(join(directory, "objects/graph/shared/annotations/note.yaml"), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await repository?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("duplicate legacy and canonical IDs are never silently deduplicated", () => {
  const { base, document, files } = fixture();
  const node = { id: "root", type: "estimation:root", label: "Root", properties: {} };
  document.entities.root = node;
  stored(files, "entity", "diagram/entities/root.yaml", node);
  stored(files, "entity", "objects/graph/estimation/nodes/root.yaml", node);
  expect(() =>
    planModelChanges(base, (draft) => {
      draft.revision++;
      return draft;
    }),
  ).toThrow("Multiple source files");
});

test("project journal ownership permits scoped view writes but never claims child native or domain sources", () => {
  expect(ownsProjectModelSource("objects/graph/estimation/nodes/root.yaml")).toBe(true);
  expect(ownsProjectModelSource("models/primary/views/main.yaml")).toBe(true);
  expect(ownsProjectModelSource("models/primary/model.yaml")).toBe(true);
  expect(ownsProjectModelSource("models/team-plan/views/main.yaml")).toBe(true);
  expect(ownsProjectModelSource("models/team-plan/diagram/entities/legacy.yaml")).toBe(false);
  expect(ownsProjectModelSource("models/team-plan/objects/graph/estimation/nodes/root.yaml")).toBe(
    false,
  );
  expect(ownsProjectModelSource("models/team-plan/objects/projects/p.md")).toBe(false);
  expect(ownsProjectModelSource("models/primary/views/../../private.yaml")).toBe(false);
});

test("doctor recognizes canonical object sources and retains their valid view references", async () => {
  const { document, config, profile } = fixture();
  document.entities.note = {
    id: "note",
    type: "annotation",
    label: "Note",
    properties: { text: "Persist" },
  };
  document.views.main.nodes.note = {
    id: "note",
    entityId: "note",
    x: 0,
    y: 0,
    width: 140,
    height: 60,
  };
  const directory = await mkdtemp(join(tmpdir(), "object-doctor-"));
  try {
    const initial = bootstrapModelSources(config, document, profile);
    const files = new SourceFiles(directory, { ownsSource: ownsDiagramSource });
    await files.withLock(() =>
      files.commit([initial.manifest, initial.layout, ...initial.sources]),
    );
    const snapshot = await readDoctorSnapshot(files, false);
    expect(snapshot.document.entities.note).toMatchObject({
      type: "universal:annotation",
      label: "Note",
    });
    expect(snapshot.document.views.main.nodes.note.entityId).toBe("note");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("doctor protects top-level project objects referenced by primary and shared child views", async () => {
  const { document, profile } = fixture();
  document.entities.note = {
    id: "note",
    type: "annotation",
    label: "Shared note",
    properties: { text: "Canonical text" },
  };
  document.views.main.nodes.note = {
    id: "note",
    entityId: "note",
    x: 0,
    y: 0,
    width: 140,
    height: 60,
  };
  document.views.main.nodes.gone = {
    id: "gone",
    entityId: "missing",
    x: 200,
    y: 0,
    width: 140,
    height: 60,
  };
  const projectRoot = await mkdtemp(join(tmpdir(), "object-project-doctor-"));
  const ownerRoot = join(projectRoot, ".local"),
    modelRoot = join(ownerRoot, "models", document.id);
  try {
    await mkdir(modelRoot, { recursive: true });
    const owner = new SourceFiles(ownerRoot, { ownsSource: ownsProjectModelSource });
    const model = new SourceFiles(modelRoot, { ownsSource: ownsDiagramSource });
    const initial = bootstrapModelSources(newStorageConfig(modelRoot, document), document, profile);
    await model.withLock(() =>
      model.commit([
        initial.manifest,
        initial.layout,
        ...initial.sources.filter((source) => !isDomainObjectSourcePath(source.path)),
      ]),
    );
    await owner.withLock(() =>
      owner.commit(initial.sources.filter((source) => isDomainObjectSourcePath(source.path))),
    );
    const childDocument = createDocument(
      { id: "shared-child", name: "Shared child" },
      new ProfileRegistry().get("universal"),
    );
    childDocument.views.main.nodes.note = {
      id: "note",
      entityId: "note",
      x: 40,
      y: 60,
      width: 140,
      height: 60,
    };
    const childRoot = join(ownerRoot, "models", childDocument.id);
    await mkdir(childRoot, { recursive: true });
    const child = new SourceFiles(childRoot, { ownsSource: ownsDiagramSource });
    const childInitial = bootstrapModelSources(
      newStorageConfig(childRoot, childDocument, {
        version: 1,
        kind: "project",
        primaryModelId: document.id,
      }),
      childDocument,
      profile,
    );
    await child.withLock(() =>
      child.commit([childInitial.manifest, childInitial.layout, ...childInitial.sources]),
    );
    const original = await readFile(
      join(ownerRoot, "objects/graph/shared/annotations/note.yaml"),
      "utf8",
    );
    const check = await runDiagramDoctor({ projectRoot, repair: false });
    expect(check.storageCount).toBe(2);
    expect(check.findings.flatMap((finding) => finding.elementIds ?? [])).not.toContain("note");
    const repair = await runDiagramDoctor({ projectRoot, repair: true });
    expect(repair.status).toBe("repaired");
    expect(repair.repairs.flatMap((entry) => entry.removedNodeIds)).toEqual(["gone"]);
    expect(
      await readFile(join(ownerRoot, "objects/graph/shared/annotations/note.yaml"), "utf8"),
    ).toBe(original);
    expect(
      parseSourceData((await child.read("views/main.yaml"))!, "views/main.yaml"),
    ).toMatchObject({ nodes: { note: { entityId: "note", x: 40 } } });
  } finally {
    await rm(projectRoot, { recursive: true, force: true });
  }
});

test("view reference promotion and bootstrap bind the original owning model before sharing", () => {
  const { base, document, profile, files, config } = fixture();
  const ref = { id: "view-link", type: "view", label: "Main view", properties: { viewId: "main" } };
  document.entities[ref.id] = ref;
  stored(files, "entity", "diagram/entities/view-link.yaml", ref);
  const changes = planModelChanges(base, (draft) => {
    draft.revision++;
    draft.entities[ref.id].label = "Renamed reference";
    return draft;
  });
  const promoted = changes.find(
    (change) => change.path === "objects/graph/shared/nodes/view-link.yaml",
  );
  if (!promoted?.contents) throw new Error("Missing view reference change");
  expect(parseSourceData(promoted.contents, promoted.path)).toMatchObject({
    id: "view-link",
    type: "universal:view",
    properties: { viewId: "main", modelId: document.id },
  });
  const initial = bootstrapModelSources(config, document, profile);
  const source = initial.sources.find(
    (source) => source.path === "objects/graph/shared/nodes/view-link.yaml",
  );
  if (!source) throw new Error("Missing view reference source");
  expect(parseSourceData(source.contents, source.path)).toMatchObject({
    properties: { viewId: "main", modelId: document.id },
  });
  expect(ref.properties).toEqual({ viewId: "main" });
});
