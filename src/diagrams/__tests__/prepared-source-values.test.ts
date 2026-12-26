import { expect, test } from "bun:test";
import { createDocument } from "../domain.js";
import { newStorageConfig, parseSourceData, sourceText } from "../dot-local/config.js";
import { hashSource } from "../dot-local/source-files.js";
import {
  type ParsedFile,
  planModelChanges,
  preparedSourceData,
} from "../dot-local/transaction-preparation.js";
import { ProfileRegistry } from "../profiles.js";

function fixture(format: "json" | "yaml") {
  const profile = new ProfileRegistry().get("universal");
  const document = createDocument({ id: "prepared", name: "Prepared values" }, profile);
  const config = newStorageConfig("/prepared-values", document);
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
    format,
    issues: [],
    nativeNodes: new Set<string>(),
    nativeEdges: new Set<string>(),
    retainedNodes: new Set<string>(),
  };
  return { base, document, files };
}

test.each(["json", "yaml"] as const)(
  "prepared %s values match source parsing and remain isolated from consumers",
  (format) => {
    const { base } = fixture(format);
    const changes = planModelChanges(base, (document) => {
      document.revision++;
      document.entities.local = {
        id: "local",
        type: "concept",
        label: "2026-11-28",
        properties: {},
        metadata: JSON.parse(
          '{"__proto__":{"owned":"safe"},"when":"2026-11-28T00:00:00Z","number":"001","nested":[null,true,3]}',
        ),
      };
      document.allLayout = {
        nodes: { local: { x: 1, y: 2, width: 160, height: 80 } },
        edges: {},
        layout: undefined,
      };
      return document;
    });
    const generated = changes.filter(
      (change) => change.contents !== null && change.path !== "model.yaml",
    );
    expect(generated.length).toBeGreaterThan(1);
    for (const change of generated) {
      const handoff = preparedSourceData(change)!;
      expect(handoff).toBeDefined();
      expect(handoff.data).toEqual(parseSourceData(change.contents!, change.path));
      if (handoff.kind === "entity") {
        Reflect.set(handoff.data as object, "label", "Caller mutation");
        expect(preparedSourceData(change)!.data).toEqual(
          parseSourceData(change.contents!, change.path),
        );
      }
    }
    const manifest = changes.find((change) => change.path === "model.yaml");
    if (!manifest) throw new Error("Missing model manifest change");
    expect(preparedSourceData(manifest)).toBeUndefined();
  },
);

test("prepared handoff includes retained hidden source placements after preservation", () => {
  const { base, document, files } = fixture("yaml");
  const hidden = {
    id: "retained",
    entityId: "missing-source",
    x: 40,
    y: 50,
    width: 160,
    height: 80,
  };
  const raw = {
    ...document.views.main!,
    nodes: { retained: hidden },
    nodeHints: { retained: { kind: "future-retained-hint", value: [1, 2] } },
    sourceMembership: { nodeIds: ["retained"], edgeIds: [] },
  };
  const path = "views/main.yaml",
    contents = sourceText(raw, path);
  files.push({
    path,
    contents,
    checksum: hashSource(contents),
    kind: "view",
    key: "main",
    data: raw,
  });
  const rename = (draft: typeof document) => {
    draft.revision++;
    draft.views.main!.name = "Updated visible view";
    return draft;
  };
  expect(() => planModelChanges(base, rename)).toThrow("retains unavailable source placements");
  const changes = planModelChanges(base, rename, { preserveHiddenViewIds: ["main"] });
  const view = changes.find((change) => change.path === path)!;
  const handoff = preparedSourceData(view)!;
  expect(handoff.data).toEqual(parseSourceData(view.contents!, path));
  expect(handoff.data).toMatchObject({
    name: "Updated visible view",
    nodes: { retained: hidden },
    nodeHints: raw.nodeHints,
    sourceMembership: raw.sourceMembership,
  });
});

test("serialized, copied or mutated source changes cannot claim the private generated-value handoff", () => {
  const { base } = fixture("json");
  const changes = planModelChanges(base, (document) => {
    document.revision++;
    document.entities.local = {
      id: "local",
      type: "concept",
      label: "Owned value",
      properties: {},
    };
    return document;
  });
  const change = changes.find((value) => value.path.startsWith("objects/graph/shared/nodes/"));
  if (!change) throw new Error("Missing shared node change");
  expect(preparedSourceData(change)).toBeDefined();
  expect(preparedSourceData({ ...change })).toBeUndefined();
  expect(preparedSourceData(JSON.parse(JSON.stringify(change)))).toBeUndefined();
  const path = change.path,
    contents = change.contents,
    checksum = change.expectedChecksum;
  change.path = "objects/graph/shared/nodes/elsewhere.json";
  expect(preparedSourceData(change)).toBeUndefined();
  change.path = path;
  change.contents += " ";
  expect(preparedSourceData(change)).toBeUndefined();
  change.contents = contents;
  change.expectedChecksum = "changed";
  expect(preparedSourceData(change)).toBeUndefined();
  change.expectedChecksum = checksum;
  expect(preparedSourceData(change)).toBeDefined();
});

test("unusual retained YAML values fall back to exact-byte parsing instead of JSON normalization", () => {
  const { base, document, files } = fixture("yaml");
  const raw = {
    ...document.views.main!,
    nodes: {
      retained: {
        id: "retained",
        entityId: "missing-source",
        x: Number.NaN,
        y: 0,
        width: 100,
        height: 40,
      },
    },
  };
  const path = "views/main.yaml",
    contents = sourceText(raw, path);
  files.push({
    path,
    contents,
    checksum: hashSource(contents),
    kind: "view",
    key: "main",
    data: raw,
  });
  const change = planModelChanges(
    base,
    (draft) => {
      draft.revision++;
      draft.views.main!.name = "Visible edit";
      return draft;
    },
    { preserveHiddenViewIds: ["main"] },
  ).find((value) => value.path === path)!;
  expect(preparedSourceData(change)).toBeUndefined();
  expect(parseSourceData(change.contents!, path)).toMatchObject({
    nodes: { retained: { x: Number.NaN } },
  });
});

test("the generated-value shortcut never substitutes a map key for the authored source identity", () => {
  const { base } = fixture("json");
  const change = planModelChanges(base, (document) => {
    document.revision++;
    document.entities.mapKey = {
      id: "authored-id",
      type: "concept",
      label: "Authored identity",
      properties: {},
    };
    return document;
  }).find((value) => value.path.startsWith("objects/graph/shared/nodes/"))!;
  expect(preparedSourceData(change)).toBeUndefined();
  expect(parseSourceData(change.contents!, change.path)).toMatchObject({ id: "authored-id" });
});
