import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createFramework } from "../../lib/framework.ts";
import { checksum } from "../../lib/vault/checksums.ts";
import { MarkdownCodec } from "../../lib/vault/codec.ts";
import { createCoreRegistry } from "../../registry.ts";
import { composeModelProfile } from "../composition.js";
import type { Profile } from "../contracts.js";
import {
  applyOperations,
  checkRelationshipCandidates,
  createDocument,
  relationshipOptions,
  validateDocument,
} from "../domain.js";
import {
  activeDotLocalDefinitions,
  dotLocalCatalog,
  dotLocalDefinition,
  dotLocalProfile,
  dotLocalRelationType,
  dotLocalSchema,
  isDotLocalSourceType,
  isRetiredDotLocalDefinition,
  isRetiredDotLocalType,
  legacyDotLocalProfile,
  nativeDotLocalProfiles,
  structreeProfile,
} from "../dot-local/catalog.js";
import {
  coreDefinitions,
  Database,
  decodeSourceObject,
  encodeSourceObject,
  Filter,
  FrameworkError,
  repairSourceObject,
  sourceSchema,
  Table,
} from "../dot-local/native.js";
import { ProfileRegistry, validateProfile } from "../profiles.js";

const instant = "2026-01-02T00:00:00.000Z";

function header(id: string, title: string) {
  return {
    id,
    name: id,
    title,
    description: "",
    createdAt: instant,
    updatedAt: instant,
    retiredAt: null,
    tags: {},
    metadata: { import: { source: "editor", reviewed: true } },
  };
}

function experiment() {
  return {
    ...header("observation-check", "Observation check"),
    relations: { project: "telescope", goals: ["readings-goal"] },
    procedure: {
      setup: "Calibrate the sensor.",
      protocol: ["Measure the reference signal."],
      acceptanceCriteria: [{ id: "signal", text: "Signal is within the expected range." }],
    },
  };
}

test("the archived dot-local catalog retains upstream schemas apart from explicit live extensions", () => {
  assert.equal(dotLocalCatalog.upstream.commit, "d6bdc1b8e5ed3eceedf121ae584a60e4671bb28b");
  assert.deepEqual(validateProfile(legacyDotLocalProfile), legacyDotLocalProfile);
  assert.equal(legacyDotLocalProfile.id, "dot-local");
  assert.equal(legacyDotLocalProfile.nodeTypes.length, 29);
  assert.equal(legacyDotLocalProfile.edgeTypes.length, 98);
  assert.ok(!dotLocalDefinition("task"));
  assert.match(dotLocalDefinition("work_item")!.description, /optional task extension/);

  // Native flex is an optional live application field. Assert its complete schema
  // before normalization; the pinned archive and every other field remain exact.
  function withoutLiveFlex(schema: Readonly<Record<string, unknown>>): Record<string, unknown> {
    if (Array.isArray(schema.anyOf)) return { ...schema, anyOf: schema.anyOf.map(withoutLiveFlex) };
    const { flex, ...properties } = schema.properties as Record<string, unknown>;
    assert.deepEqual(flex, {
      type: "array",
      description:
        "Optional versioned JSON cards. Definitions are model-scoped; missing schemaVersion means version 1.",
      maxItems: 64,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "card"],
        properties: {
          type: { type: "string", minLength: 1, maxLength: 128 },
          schemaVersion: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
          card: {
            type: "object",
            description:
              "Arbitrary JSON object validated against the named model-scoped card schema.",
          },
          updatedAt: {
            type: "string",
            description: "RFC3339 timestamp with an explicit timezone and a valid calendar date.",
            format: "date-time",
            pattern:
              "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$",
          },
        },
      },
    });
    assert.ok(!(schema.required as string[]).includes("flex"));
    return { ...schema, properties };
  }

  function withoutLiveAssertions(
    schema: Readonly<Record<string, unknown>>,
  ): Record<string, unknown> {
    const { $defs, ...rest } = schema;
    assert.ok($defs && typeof $defs === "object" && !Array.isArray($defs));
    const {
      DotLocalAssertionValueV1,
      DotLocalAssertionAnnotationV1,
      DotLocalSemanticAssertionsV1,
      ...archivedDefinitions
    } = $defs as Record<string, unknown>;
    const text = (maxLength: number) => ({ type: "string", maxLength });
    const nonempty = (maxLength: number) => ({ ...text(maxLength), minLength: 1 });
    const valueRef = { $ref: "#/$defs/DotLocalAssertionValueV1" };
    assert.deepEqual(DotLocalAssertionValueV1, {
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          required: ["kind", "reference"],
          properties: {
            kind: { type: "string", enum: ["reference"] },
            reference: nonempty(4096),
          },
        },
        {
          type: "object",
          additionalProperties: false,
          required: ["kind", "value"],
          properties: {
            kind: { type: "string", enum: ["literal"] },
            value: {
              anyOf: [
                text(4096),
                { type: "number" },
                { type: "string", enum: ["Infinity", "-Infinity", "NaN"] },
                { type: "boolean" },
              ],
            },
            datatype: nonempty(2048),
            language: nonempty(64),
            unit: nonempty(64),
          },
        },
        ...["unknown", "none"].map((kind) => ({
          type: "object",
          additionalProperties: false,
          required: ["kind"],
          properties: { kind: { type: "string", enum: [kind] } },
        })),
      ],
    });
    assert.deepEqual(DotLocalAssertionAnnotationV1, {
      type: "object",
      additionalProperties: false,
      properties: {
        origin: { type: "string", enum: ["authored", "imported", "inferred"] },
        reviewState: {
          type: "string",
          enum: ["proposed", "accepted", "disputed", "superseded", "retracted"],
        },
        qualifiers: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["predicate", "value"],
            properties: { predicate: nonempty(2048), value: valueRef },
          },
        },
        evidence: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["reference"],
            properties: {
              reference: nonempty(4096),
              locator: text(1024),
              checksum: nonempty(256),
            },
          },
        },
        validFrom: nonempty(64),
        validUntil: nonempty(64),
        recordedAt: nonempty(64),
        attributedTo: nonempty(512),
        derivedFrom: { type: "array", maxItems: 32, items: nonempty(4096) },
        rule: {
          type: "object",
          additionalProperties: false,
          required: ["id", "version"],
          properties: { id: nonempty(2048), version: nonempty(96) },
        },
        reason: text(4096),
      },
    });
    assert.deepEqual(DotLocalSemanticAssertionsV1, {
      type: "array",
      maxItems: 32,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "subject", "predicate", "object"],
        properties: {
          id: nonempty(96),
          subject: nonempty(4096),
          predicate: nonempty(2048),
          object: valueRef,
          annotation: { $ref: "#/$defs/DotLocalAssertionAnnotationV1" },
        },
      },
    });
    assert.ok(Array.isArray(schema.anyOf));
    return {
      ...rest,
      ...(Object.keys(archivedDefinitions).length ? { $defs: archivedDefinitions } : {}),
      anyOf: schema.anyOf.map((branch: Record<string, unknown>) => {
        const { assertions, ...properties } = branch.properties as Record<string, unknown>;
        assert.deepEqual(assertions, { $ref: "#/$defs/DotLocalSemanticAssertionsV1" });
        assert.ok(!(branch.required as string[]).includes("assertions"));
        return { ...branch, properties };
      }),
    };
  }

  for (const entry of coreDefinitions) {
    const definition = dotLocalDefinition(entry.name);
    if (!definition) {
      // Native planning records postdate the frozen archive; their live
      // schemas are covered by the progress planning-schema tests.
      assert.ok(entry.name.startsWith("planning_"), entry.name);
      continue;
    }
    const node = legacyDotLocalProfile.nodeTypes.find((type) => type.id === entry.name)!;
    assert.equal(definition.directory, entry.directory);
    const withoutFlex = withoutLiveFlex(sourceSchema(entry.name));
    // Memory assertions are an optional live extension shared by every category.
    // Verify all three bounded definitions before removing only this extension.
    const liveSchema = entry.name === "memory" ? withoutLiveAssertions(withoutFlex) : withoutFlex;
    if (entry.name === "project") {
      // The pinned archive stays unchanged; only the current native schema gains viewLinks.
      const { viewLinks, ...properties } = liveSchema.properties as Record<string, unknown>;
      assert.deepEqual(viewLinks, {
        type: "array",
        maxItems: 100,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "modelId", "viewId"],
          properties: {
            id: {
              type: "string",
              minLength: 1,
              description: "Stable identifier for this project view reference.",
            },
            modelId: { type: "string", pattern: "^[A-Za-z][A-Za-z0-9_.:-]{0,95}$" },
            viewId: {
              anyOf: [
                { type: "string", enum: ["@all"] },
                { type: "string", pattern: "^[A-Za-z][A-Za-z0-9_.:-]{0,95}$" },
              ],
            },
            label: { type: "string", maxLength: 200 },
          },
        },
      });
      assert.ok(!(liveSchema.required as string[]).includes("viewLinks"));
      assert.deepEqual(dotLocalSchema(entry.name), { ...liveSchema, properties });
    } else if (entry.name === "work_item") {
      // The pinned archive retains native-only intent. The live owner adds qualified
      // model targets and typed view bindings, including intent embedded in contracts.
      const archived = dotLocalSchema(entry.name)!;
      const oldIntent = (archived.properties as Record<string, unknown>).intentRefs;
      const normalize = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(normalize);
        if (!value || typeof value !== "object") return value;
        return Object.fromEntries(
          Object.entries(value).map(([key, child]) => {
            if (key !== "intentRefs") return [key, normalize(child)];
            const schema = child as {
              items: {
                properties: {
                  target: { properties: Record<string, unknown> };
                  binding: { properties: Record<string, unknown> };
                };
              };
            };
            assert.ok(schema.items.properties.target.properties.modelId);
            assert.ok(schema.items.properties.binding.properties.expectedRenderer);
            assert.ok(schema.items.properties.binding.properties.membershipFingerprint);
            return [key, oldIntent];
          }),
        );
      };
      // Live extension: typed relations.dependencies replaces the archived
      // relations.dependsOn string list; normalize it back for the archive
      // comparison (the archive stays pinned).
      const liveRelations = (liveSchema.properties as Record<string, Record<string, unknown>>)
        .relations as { properties: Record<string, unknown>; required: string[] };
      const archivedRelations = (archived.properties as Record<string, Record<string, unknown>>)
        .relations as { properties: Record<string, unknown>; required: string[] };
      const { dependencies: _liveDependencies, ...liveRelationProperties } =
        liveRelations.properties;
      void _liveDependencies;
      const archivedComparable = {
        ...liveSchema,
        properties: {
          ...(liveSchema.properties as Record<string, unknown>),
          relations: {
            ...liveRelations,
            properties: {
              ...liveRelationProperties,
              dependsOn: archivedRelations.properties.dependsOn,
            },
            required: archivedRelations.required,
          },
        },
      };
      assert.deepEqual(archived, normalize(archivedComparable));
    } else assert.deepEqual(dotLocalSchema(entry.name), liveSchema);
    assert.ok(node.documentation?.[0].url.includes(dotLocalCatalog.upstream.commit));
    assert.equal(node.properties?.sourcePartial.type, "boolean");
    assert.equal(definition.relations.length, entry.relations?.length ?? 0);
    for (const descriptor of entry.relations ?? []) {
      // Live extension renamed the work_item path to typed `dependencies`;
      // the frozen archive lookup still resolves it as `dependsOn`.
      const archivedPath =
        entry.name === "work_item" && descriptor.path === "dependencies"
          ? "dependsOn"
          : descriptor.path;
      const relation = dotLocalRelationType(entry.name, archivedPath)!;
      assert.equal(relation.kind, descriptor.kind);
      assert.equal(relation.cardinality, descriptor.cardinality);
      assert.equal(relation.targetType, descriptor.targetType);
      const edge = legacyDotLocalProfile.edgeTypes.find((type) => type.id === relation.edgeId)!;
      assert.deepEqual(edge.connections, [{ source: entry.name, target: descriptor.targetType }]);
      const port = node.ports?.find((item) => item.id === relation.portId);
      assert.equal(port?.property, `relations.${archivedPath}`);
      assert.deepEqual(port?.edgeTypes, [edge.id]);
    }
  }
});

test("the active catalog offers 22 distinct source types and leaves SAFe creation to the SAFe system", () => {
  assert.deepEqual(validateProfile(dotLocalProfile), dotLocalProfile);
  assert.equal(dotLocalProfile.id, legacyDotLocalProfile.id);
  assert.equal(dotLocalProfile.version, "1.1.0");
  assert.equal(dotLocalProfile.nodeTypes.length, 22);
  assert.equal(dotLocalProfile.edgeTypes.length, 63);
  assert.equal(dotLocalProfile.viewTypes?.length, 5);
  assert.deepEqual(
    dotLocalProfile.nodeTypes.map((type) => type.id),
    [
      ...activeDotLocalDefinitions.map((definition) => definition.name),
      "planning_scope",
      "planning_phase",
      "planning_milestone",
      "planning_sync_point",
    ],
  );
  assert.ok(activeDotLocalDefinitions.every((definition) => definition.group !== "safe"));
  assert.ok(
    dotLocalProfile.edgeTypes.every((edge) =>
      [...edge.sources, ...edge.targets].every((id) => !isRetiredDotLocalDefinition(id)),
    ),
  );
  assert.ok(!dotLocalProfile.viewTypes?.some((view) => view.id === "safe"));
  const registry = new ProfileRegistry();
  assert.ok(!registry.list().some((profile) => profile.id === "dot-local"));
  assert.deepEqual(registry.get("dot-local", "1.0.0"), legacyDotLocalProfile);
  assert.deepEqual(registry.get("dot-local", "1.1.0"), dotLocalProfile);
  assert.deepEqual(registry.get("structree"), structreeProfile);
  const memoryCategory = dotLocalProfile.nodeTypes.find((type) => type.id === "memory")?.properties
    ?.category;
  assert.equal(memoryCategory?.options?.length, 12);
  const taskView = dotLocalProfile.viewTypes?.find((view) => view.id === "tasks");
  assert.deepEqual(taskView?.nodeTypes, ["task_queue", "work_item", "project"]);
  const requirements = dotLocalRelationType("feature", "commitment.requirements")!;
  const profile = createDocument(
    { id: "catalog", name: "Catalog", profileId: dotLocalProfile.id },
    dotLocalProfile,
  );
  const endpoints = applyOperations(profile, dotLocalProfile, [
    {
      kind: "createEntity",
      entity: { id: "feature", type: "feature", label: "Feature", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "requirement", type: "prr", label: "Requirement", properties: {} },
    },
    {
      kind: "createEntity",
      entity: { id: "project", type: "project", label: "Project", properties: {} },
    },
  ]);
  const candidates = checkRelationshipCandidates(
    endpoints,
    dotLocalProfile,
    requirements.edgeId,
    "feature",
    ["requirement", "project"],
    { sourcePortId: requirements.portId },
  );
  assert.deepEqual(
    candidates.map((candidate) => candidate.allowed),
    [true, false],
  );
});

test("native subsystems own distinct types and resolve the Tasks project relation across systems", () => {
  const registry = new ProfileRegistry();
  assert.deepEqual(
    nativeDotLocalProfiles.map((profile) => [
      profile.id,
      profile.nodeTypes.length,
      profile.edgeTypes.length,
    ]),
    [
      ["structree", 15, 52],
      ["memory", 1, 8],
      ["progress", 5, 2],
      ["tasks", 1, 1],
    ],
  );
  for (const profile of nativeDotLocalProfiles)
    assert.deepEqual(registry.get(profile.id), validateProfile(profile));
  const tasks = registry.get("tasks");
  assert.deepEqual(
    tasks.nodeTypes.map((type) => type.id),
    ["task_queue"],
  );
  assert.deepEqual(tasks.edgeTypes[0].connections, [
    { source: "task_queue", target: "structree:project" },
  ]);
  assert.deepEqual(tasks.viewTypes?.[0].nodeTypes, [
    "task_queue",
    "progress:work_item",
    "structree:project",
  ]);

  const profile = composeModelProfile(
    { profile: { id: tasks.id, version: tasks.version } },
    registry.list(),
  );
  assert.deepEqual(
    profile.nodeTypes
      .filter(isDotLocalSourceType)
      .map((type) => type.systemId)
      .sort()
      .filter((id, i, ids) => ids.indexOf(id) === i),
    ["memory", "progress", "structree", "tasks"],
  );
  assert.ok(!profile.systems?.some((pin) => pin.id === "dot-local"));
  const relation = profile.edgeTypes.find((type) => type.id === "rel-task_queue-project")!;
  assert.equal(relation.systemId, "tasks");
  assert.deepEqual(relation.connections, [{ source: "task_queue", target: "structree:project" }]);
  const sourceTypes = profile.nodeTypes
    .filter(isDotLocalSourceType)
    .map((type) => type.localTypeId)
    .sort();
  assert.deepEqual(
    sourceTypes,
    [
      ...activeDotLocalDefinitions.map((definition) => definition.name),
      "planning_milestone",
      "planning_phase",
      "planning_scope",
      "planning_sync_point",
    ].sort(),
  );
});

test("stored SAFe source views, type IDs and relations resolve under both dot-local versions", () => {
  const available = new ProfileRegistry().list();
  for (const version of [legacyDotLocalProfile.version, dotLocalProfile.version]) {
    const profile = { id: "dot-local", version };
    const empty = composeModelProfile({ profile }, available);
    assert.equal(empty.version, version);
    assert.ok(!empty.nodeTypes.some(isRetiredDotLocalType));
    assert.ok(!empty.edgeTypes.some(isRetiredDotLocalType));
    assert.ok(!empty.viewTypes?.some(isRetiredDotLocalType));
    assert.ok(
      empty.nodeTypes.some((type) => type.systemId === "safe" && type.localTypeId === "portfolio"),
    );
    assert.equal(empty.nodeTypes.find((type) => type.id === "project")?.systemId, "structree");
    assert.equal(empty.nodeTypes.find((type) => type.id === "memory")?.systemId, "memory");
    assert.equal(empty.nodeTypes.find((type) => type.id === "work_item")?.systemId, "progress");
    assert.equal(empty.nodeTypes.find((type) => type.id === "task_queue")?.systemId, "tasks");

    const observed = composeModelProfile(
      { profile, nativeSourceTypes: ["safe_portfolio", "project"] },
      available,
    );
    const portfolio = observed.nodeTypes.find((type) => type.id === "safe_portfolio")!;
    const projects = observed.edgeTypes.find((type) => type.id === "rel-safe_portfolio-projects")!;
    assert.equal(isRetiredDotLocalType(portfolio), true);
    assert.equal(isRetiredDotLocalType(projects), true);
    assert.deepEqual(projects.connections, [{ source: portfolio.id, target: "project" }]);
    assert.ok(
      portfolio.ports?.some(
        (port) => port.id === "relations.projects" && port.edgeTypes?.includes(projects.id),
      ),
    );

    const saved = applyOperations(
      createDocument({ id: "legacy-source", name: "SAFe source view" }, observed),
      observed,
      [
        {
          kind: "createEntity",
          entity: { id: "portfolio", type: portfolio.id, label: "Portfolio", properties: {} },
        },
        {
          kind: "createEntity",
          entity: { id: "project", type: "project", label: "Project", properties: {} },
        },
        {
          kind: "createRelationship",
          relationship: {
            id: "owns-project",
            type: projects.id,
            sourceId: "portfolio",
            targetId: "project",
            sourcePortId: "relations.projects",
            properties: {},
          },
        },
        { kind: "createView", viewId: "portfolio-view", name: "Portfolio", viewTypeId: "safe" },
        {
          kind: "includeObjects",
          viewId: "portfolio-view",
          entityIds: ["portfolio", "project"],
          includeRelations: true,
        },
      ],
    );
    const reopened = composeModelProfile(saved, available);
    assert.deepEqual(validateDocument(saved, reopened), []);
    assert.equal(
      Object.values(saved.views["portfolio-view"].edges)[0]?.relationshipId,
      "owns-project",
    );
    assert.equal(
      reopened.nodeTypes.find((type) => type.id === portfolio.id)?.systemId,
      "dot-local",
    );
    assert.ok(
      reopened.viewTypes?.find((view) => view.id === "safe")?.nodeTypes?.includes(portfolio.id),
    );
    const draft = applyOperations(saved, reopened, [
      { kind: "deleteRelationship", relationshipId: "owns-project" },
    ]);
    assert.equal(
      checkRelationshipCandidates(draft, reopened, projects.id, "portfolio", ["project"])[0]
        ?.allowed,
      true,
    );
    assert.ok(
      !relationshipOptions(draft, reopened, "portfolio", "project").some(
        (option) => option.typeId === projects.id,
      ),
    );
    const viewOnly = composeModelProfile({ profile, views: saved.views }, available);
    assert.deepEqual(
      viewOnly.viewTypes?.find((view) => view.id === "safe"),
      reopened.viewTypes?.find((view) => view.id === "safe"),
    );
  }
});

test("stored collision-adjusted SAFe source IDs resolve without changing the custom type", () => {
  const custom: Profile = {
    id: "company",
    version: "1.0.0",
    label: "Company",
    description: "",
    constraints: [],
    edgeTypes: [],
    nodeTypes: [
      { id: "dot-local:safe_portfolio", label: "Portfolio note", shape: "document", color: "#456" },
    ],
  };
  const available = new ProfileRegistry([custom]).list();
  const profile = { id: custom.id, version: custom.version };
  const initial = composeModelProfile(
    { profile, nativeSourceTypes: ["safe_portfolio"] },
    available,
  );
  const archived = initial.nodeTypes.find(
    (type) => type.systemId === "dot-local" && type.localTypeId === "safe_portfolio",
  )!;
  assert.notEqual(archived.id, custom.nodeTypes[0].id);
  const entities = {
    portfolio: { id: "portfolio", type: archived.id, label: "Portfolio", properties: {} },
  };
  const reopened = composeModelProfile({ profile, entities }, available);
  assert.deepEqual(
    reopened.nodeTypes.find((type) => type.id === archived.id),
    archived,
  );
  assert.equal(
    reopened.nodeTypes.find((type) => type.id === custom.nodeTypes[0].id)?.systemId,
    "company",
  );
});

test("the upstream JSON and Markdown codecs round-trip nested fields and reject unknown keys", async () => {
  const value = experiment();
  const decoded = decodeSourceObject("experiment", value);
  assert.equal(decoded.createdAt.toISOString(), instant);
  assert.deepEqual(encodeSourceObject("experiment", decoded), value);

  const codec = new MarkdownCodec({
    decode: (input) => decodeSourceObject("experiment", input),
    encode: (input) => encodeSourceObject("experiment", input),
  });
  const document = codec.serialize(value, "## Procedure\n\nRead the reference signal.\n");
  assert.equal(document.checksum, checksum(document.raw));
  assert.deepEqual(codec.parse(document.raw), document);

  assert.throws(
    () =>
      decodeSourceObject("experiment", {
        ...value,
        procedure: { ...value.procedure, unregisteredField: "unexpected" },
      }),
    (error: unknown) => error instanceof FrameworkError && error.code === "VALIDATION_ERROR",
  );
  assert.throws(
    () =>
      decodeSourceObject("experiment", {
        ...value,
        relations: { ...value.relations, project: ["telescope"] },
      }),
    FrameworkError,
  );

  const alias = JSON.stringify(value).replace('"acceptanceCriteria":', '"acceptance_criteria":');
  const repaired = await repairSourceObject("experiment", alias);
  assert.equal(repaired.success, true);
  assert.deepEqual(repaired.value, value);
  assert.ok(repaired.repairs.some((notice) => notice.path === "/procedure/acceptanceCriteria"));

  const strict = await repairSourceObject("experiment", alias, { enabled: false });
  assert.equal(strict.success, false);
  assert.equal(strict.repairs.length, 0);
});

class HostNodes extends Table<{ id: string; label: string }> {
  readonly tableName = "studio_test_nodes";
  constructor(database: Database) {
    super(database, [{ name: "label", sqlType: "TEXT", constraints: "NOT NULL" }]);
  }
}

class HostDatabase extends Database {
  readonly nodes = this.register((database) => new HostNodes(database));
}

test("the compiled framework reads authoritative YAML and shares its derived cache with upstream Table", async () => {
  const baseDirectory = await mkdtemp(path.join(tmpdir(), "modeler-dot-local-"));
  const options = {
    baseDirectory,
    registry: createCoreRegistry(),
    config: {
      sqlite: { driver: "bun" as const },
      embeddings: { provider: "disabled" as const },
      sync: { watch: false, rescanIntervalMs: 0 },
    },
  };
  try {
    const framework = await createFramework(options);
    try {
      await framework.create("project", {
        ...header("telescope", "Telescope project"),
        relations: { partOf: null },
      });
      const written = await framework.create(
        "experiment",
        experiment(),
        "Optical diffraction details.",
      );
      assert.match(written.path, /experiments[\\/]observation-check\.md$/);
      assert.match(
        await readFile(path.join(framework.config.root, written.path), "utf8"),
        /Optical diffraction details/,
      );
      const snapshot = await framework.sourceGraph();
      assert.equal(snapshot.complete, true);
      assert.deepEqual(snapshot.nodes.find((node) => node.type === "experiment")?.references, [
        { field: "project", kind: "owns", target: { type: "project", id: "telescope" } },
        { field: "goals", kind: "relates", target: { type: "project_goal", id: "readings-goal" } },
      ]);
      await framework.resync();
      assert.equal(
        (await framework.search({ query: "diffraction", mode: "fulltext" })).hits[0]?.id,
        "observation-check",
      );

      const host = new HostDatabase(framework.config.sqlite);
      try {
        host.initialize();
        host.nodes.create({ id: "observation-check", label: "Observation check" });
        assert.deepEqual(host.nodes.readAll(Filter.eq("id", "observation-check")), [
          { id: "observation-check", label: "Observation check" },
        ]);
      } finally {
        host.close();
      }
    } finally {
      await framework.close();
    }

    const reopened = await createFramework(options);
    try {
      assert.equal(
        (await reopened.get("experiment", "observation-check")).body,
        "Optical diffraction details.",
      );
      assert.equal(
        (await reopened.search({ query: "diffraction", mode: "fulltext" })).hits[0]?.id,
        "observation-check",
      );
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(baseDirectory, { recursive: true, force: true });
  }
});
