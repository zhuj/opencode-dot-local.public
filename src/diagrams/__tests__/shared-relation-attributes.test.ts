import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classifyObjectSourcePath,
  isRelationAnnotationSourcePath,
  isSharedSemanticSourcePath,
  relationAnnotationDirectory,
} from "../../subsystems/domain-objects/storage.ts";
import { newStorageConfig, sourceText } from "../dot-local/config.js";
import { readDoctorSnapshot } from "../dot-local/doctor-plan.js";
import {
  reconcileSourceAnnotations,
  sourceAnnotationSchema,
} from "../dot-local/source-annotations.js";
import { hashSource, SourceFiles } from "../dot-local/source-files.js";
import { ProjectionSourceInventory } from "../dot-local/source-inventory.js";
import { ownsDiagramSource, ownsProjectModelSource } from "../dot-local/source-ownership.js";
import { changedNativeFlexCardDiagnostics } from "../flex-cards.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});
const value = {
  id: "native-relation",
  kind: "edge" as const,
  metadata: { owner: "team", nested: { one: 1, two: 2 } },
  tags: { status: "review" },
};
const canonical = {
  path: "objects/graph/shared/edge-attributes/native-relation.yaml",
  data: value,
  checksum: "canonical",
};
const legacy = {
  path: "diagram/annotations/native-relation.yaml",
  data: value,
  checksum: "legacy",
};

test("native relationship attributes use a shared strict source without declaring another edge", () => {
  expect(relationAnnotationDirectory).toBe("objects/graph/shared/edge-attributes");
  expect(isRelationAnnotationSourcePath(canonical.path)).toBe(true);
  expect(isSharedSemanticSourcePath(canonical.path)).toBe(true);
  expect(classifyObjectSourcePath(canonical.path)).toBeUndefined();
  expect(ownsDiagramSource(canonical.path)).toBe(true);
  expect(ownsProjectModelSource(canonical.path)).toBe(true);
  expect(isSharedSemanticSourcePath(legacy.path)).toBe(false);
  for (const path of [
    "objects/graph/shared/edge-attributes/../edges/a.yaml",
    "objects/graph/shared/edge-attributes/a.md",
    ".memory/notes/a.yaml",
    ".progress/a.yaml",
  ])
    expect(isSharedSemanticSourcePath(path)).toBe(false);
  expect(() =>
    sourceAnnotationSchema.parse({ ...value, sourceId: "source", targetId: "target" }),
  ).toThrow();
  expect(() => sourceAnnotationSchema.parse({ ...value, type: "universal:relates" })).toThrow();
});

test("v3 resolves only canonical attributes and rejects historical paths", () => {
  const projected = reconcileSourceAnnotations([canonical]);
  expect(projected).toHaveLength(1);
  expect(projected[0]!.annotation).toEqual(value);
  expect(projected[0]!.primary).toBe(canonical);
  expect(() => reconcileSourceAnnotations([legacy])).toThrow(/canonical source path/);
});

test("conflicting historical attributes and duplicate canonical identities fail without selecting a winner", () => {
  expect(() =>
    reconcileSourceAnnotations([
      canonical,
      { ...legacy, data: { ...value, tags: { status: "changed" } } },
    ]),
  ).toThrow(/canonical source path/);
  expect(() =>
    reconcileSourceAnnotations([
      canonical,
      { ...canonical, path: "objects/graph/shared/edge-attributes/other.json" },
    ]),
  ).toThrow(/Multiple relationship attribute files/);
  expect(() =>
    reconcileSourceAnnotations([{ ...canonical, path: ".memory/native-relation.yaml" }]),
  ).toThrow(/canonical source path/);
  expect(canonical.data).toEqual(value);
});

test("retained native relationship cards remain readable while edited cards require edge-compatible schemas", () => {
  const before = {
    id: "native-relation",
    type: "native:relationship",
    flex: [{ type: "review", schemaVersion: 2, card: { score: 2 } }],
  };
  const after = { ...before, flex: [{ type: "review", schemaVersion: 2, card: { score: 3 } }] };
  const definition = {
    version: 2,
    edgeTypes: [before.type],
    schema: {
      type: "object",
      properties: { score: { type: "integer", minimum: 0 } },
      required: ["score"],
    },
  };
  expect(changedNativeFlexCardDiagnostics(before, before, {}, "edge")).toEqual([]);
  expect(changedNativeFlexCardDiagnostics(before, after, {}, "edge")).toMatchObject([
    { code: "unknown_flex_type", severity: "error" },
  ]);
  expect(changedNativeFlexCardDiagnostics(before, after, { review: definition }, "edge")).toEqual(
    [],
  );
  expect(
    changedNativeFlexCardDiagnostics(
      before,
      { ...after, flex: [{ ...after.flex[0]!, card: { score: -1 } }] },
      { review: definition },
      "edge",
    ),
  ).toContainEqual(expect.objectContaining({ code: "invalid_flex_card", severity: "error" }));
  expect(
    changedNativeFlexCardDiagnostics(
      before,
      after,
      { review: { ...definition, edgeTypes: [] } },
      "edge",
    ),
  ).toMatchObject([{ code: "flex_type_binding", severity: "error" }]);
});

test("doctor and source inventory read canonical relationship attributes from the shared owner", async () => {
  const root = await mkdtemp(join(tmpdir(), "shared-relation-attributes-"));
  directories.push(root);
  const diagramRoot = join(root, "model");
  const objectRoot = join(root, "shared");
  const nativeRoot = join(root, "native");
  await Promise.all([
    mkdir(diagramRoot),
    mkdir(join(objectRoot, relationAnnotationDirectory), { recursive: true }),
    mkdir(nativeRoot),
  ]);
  const config = newStorageConfig(diagramRoot);
  await writeFile(join(diagramRoot, "model.yaml"), sourceText(config, "model.yaml"));
  const contents = sourceText(value, canonical.path);
  await writeFile(join(objectRoot, canonical.path), contents);
  const local = new SourceFiles(diagramRoot, { existing: true });
  const objects = new SourceFiles(objectRoot, { existing: true });
  const inventory = new ProjectionSourceInventory({
    diagramRoot,
    objectRoot,
    native: { root: nativeRoot, directories: [] },
  });
  try {
    const snapshot = await readDoctorSnapshot(local, false, undefined, objects);
    expect(
      snapshot.files.filter((file) => file.kind === "annotation").map((file) => file.path),
    ).toEqual([canonical.path]);
    expect(snapshot.document.relationships).toEqual({});
    const sources = await inventory.inventory();
    expect(sources.complete).toBe(true);
    expect(sources.keys).toContain(`object:${canonical.path}`);
    expect(await inventory.fingerprint(`object:${canonical.path}`)).toBe(hashSource(contents));
    await mkdir(join(diagramRoot, "diagram/annotations"), { recursive: true });
    await writeFile(
      join(diagramRoot, legacy.path),
      sourceText({ ...value, metadata: { owner: "other-team" } }, legacy.path),
    );
    const reread = await readDoctorSnapshot(local, false, undefined, objects);
    expect(reread.files.filter((file) => file.kind === "annotation")).toEqual(
      snapshot.files.filter((file) => file.kind === "annotation"),
    );
    expect(await readFile(join(objectRoot, canonical.path), "utf8")).toBe(contents);
  } finally {
    await inventory.close();
  }
});
