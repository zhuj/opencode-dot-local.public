import { expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, symlinkSync } from "node:fs";
import * as fs from "node:fs/promises";
import { previewPlacement } from "../app/placement-preview.ts";
import { createFramework } from "../lib/framework.ts";
import { validateObjects } from "../lib/materialization/index.ts";
import { createSourceAccess } from "../lib/source-access/index.ts";
import { coreDefinitions } from "../registry.ts";
import { traceObjects } from "../subsystems/structree/traceability.ts";
import { adr, legacyAdr, live, nested, project, sha256, v3, vault } from "./placement-fixture.ts";

test("previews a byte-preserving placement in a mixed v3 vault without changing it", async () => {
  using f = vault();
  const source = `\uFEFF${project("child", "parent").replaceAll("\n", "\r\n")}`;
  f.put(nested, source);
  f.put("objects/projects/parent.md", project("parent"));
  const paths = readdirSync(f.root, { recursive: true }).sort();

  const report = await f.preview();

  expect(report).toMatchObject({
    schema: "object-placement-preview/v1",
    storageRoot: ".local/objects",
    complete: true,
    diagnostics: [],
    safety: { exclusiveWriterVerified: false, executionSupported: false },
    candidates: [
      {
        source: "objects/projects/child.md",
        destination: "projects/child.md",
        type: "project",
        id: "child",
        checksum: sha256(source),
        status: "placement-only",
      },
    ],
  });
  expect(readdirSync(f.root, { recursive: true }).sort()).toEqual(paths);
  expect(f.read(nested)).toBe(source);
  expect(existsSync(f.at(live))).toBe(false);
});

test("blocks missing agreement fields, malformed headers and mismatching authored identities", async () => {
  using f = vault();
  f.put(nested, project("some-other-id"));
  f.put("objects/objects/projects/wrong-type.md", project("wrong-type", null, "adr"));
  f.put("objects/objects/projects/bad.md", "---\nid: [\n---\n");
  f.put(legacyAdr, adr(true));

  const report = await f.preview();

  expect(report.complete).toBe(false);
  expect(report.candidates.every((candidate) => candidate.status === "blocked")).toBe(true);
  expect(report.candidates).toHaveLength(4);
  expect(report.diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ path: "objects/adrs/legacy.md", code: "VALIDATION" }),
      expect.objectContaining({ path: "objects/projects/child.md", code: "AUTHORED_ID" }),
      expect.objectContaining({ path: "objects/projects/wrong-type.md", code: "AUTHORED_TYPE" }),
      expect.objectContaining({ path: "objects/projects/bad.md", code: "YAML" }),
    ]),
  );
});

test("does not infer agreement from tags when an ADR has no authored decision", async () => {
  using f = vault();
  f.put(legacyAdr, adr(false));
  const report = await f.preview();
  expect(report).toMatchObject({
    complete: true,
    candidates: [{ status: "placement-only", hasAuthoredDecisionStatus: false }],
  });
});

test("fails closed when an effective file byte limit prevents a complete review", async () => {
  using f = vault();
  f.put(nested, project("child"));
  const config = { ...f.config, sync: { ...f.config.sync, maxFileBytes: 32 } };
  expect(await previewPlacement({ projectRoot: f.root, config })).toMatchObject({
    complete: false,
    observedRevision: null,
    candidates: [],
    diagnostics: [{ code: "PREVIEW_LIMIT", path: "objects/projects/child.md" }],
  });
});

test("rejects existing destinations and collisions with normalized live identities", async () => {
  using f = vault();
  f.put(nested, project("child"));
  f.put(live, project("child"));
  f.put("objects/objects/projects/other.md", project("other"));
  f.put("objects/projects/unrelated.md", project("OTHER"));

  const report = await f.preview();

  expect(report.complete).toBe(false);
  expect(report.diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ path: "objects/projects/child.md", code: "DESTINATION_COLLISION" }),
      expect.objectContaining({ path: "objects/projects/other.md", code: "IDENTITY_COLLISION" }),
    ]),
  );
  expect(f.read(live)).toBe(project("child"));
});

test("withholds a placement-only result if resulting references are invalid", async () => {
  using f = vault();
  f.put(nested, project("child", "missing"));

  const report = await f.preview();

  expect(report.complete).toBe(false);
  expect(report.candidates).toMatchObject([{ status: "blocked" }]);
  expect(report.diagnostics).toEqual(
    expect.arrayContaining([expect.objectContaining({ field: "relations.partOf" })]),
  );
});

test("does not treat another project's resolved configuration as a storage binding", async () => {
  using f = vault();
  using other = vault();
  f.put(nested, project("child"));

  const report = await previewPlacement({ projectRoot: f.root, config: other.config });

  expect(report).toMatchObject({
    complete: false,
    candidates: [],
    diagnostics: [{ code: "PROJECT_BINDING" }],
  });
});

test("blocks conflicting v3 markers or redirected paths instead of probing a custom vault", async () => {
  using f = vault();
  using outside = vault();
  f.put(".migration.yaml", v3.replace("3", "2"));
  expect((await f.preview()).diagnostics).toMatchObject([{ code: "STORAGE_VERSION" }]);

  f.put(".migration.yaml", v3);
  symlinkSync(outside.at("objects/projects"), f.at("objects/objects"));
  const report = await f.preview();
  expect(report.complete).toBe(false);
  expect(report.diagnostics).toMatchObject([{ code: "UNSAFE_PATH", path: "objects" }]);
});

test("blocks observed writer markers and interrupted publication leftovers without interpreting ownership", async () => {
  using f = vault();
  f.put(nested, project("child"));
  f.put("objects/.transactions/write.lock", "synthetic writer");
  expect(await f.preview()).toMatchObject({
    complete: false,
    diagnostics: [{ code: "WRITER_OR_PENDING" }],
  });

  mkdirSync(`${f.at("")}.v3`);
  expect(await f.preview()).toMatchObject({
    complete: false,
    diagnostics: [{ code: "INTERRUPTED_PUBLICATION" }],
  });
});

test("withholds placement when source bytes drift between observations", async () => {
  using f = vault();
  const initial = project("child");
  f.put(nested, initial);
  const originalOpen = fs.open;
  let reads = 0;
  const open = spyOn(fs, "open").mockImplementation(async (filename, ...args) => {
    if (String(filename).endsWith("/child.md") && ++reads === 2)
      f.put(nested, initial.replace("Placementorchard", "placementorchard"));
    return originalOpen(filename, ...args);
  });
  try {
    const report = await f.preview();
    expect(report.complete).toBe(false);
    expect(report.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "SOURCE_DRIFT" })]),
    );
  } finally {
    open.mockRestore();
  }
});

test("reports no candidates after simulated placement and source checks expose both projects", async () => {
  using f = vault();
  const source = project("child", "parent");
  f.put(nested, source);
  f.put("objects/projects/parent.md", project("parent"));
  expect((await f.preview()).candidates).toHaveLength(1);
  // Synthetic pre/post state only. Preview does not implement or invoke movement.
  await fs.rename(f.at(nested), f.at(live));
  expect(await f.preview()).toMatchObject({ complete: true, candidates: [], diagnostics: [] });
  expect(f.read(live)).toBe(source);

  const access = await createSourceAccess({ config: f.config, definitions: coreDefinitions });
  try {
    expect(await access.list("project")).toMatchObject({ total: 2, complete: true });
    expect(await access.get("project", "child")).toMatchObject({ checksum: sha256(source) });
    const trace = await traceObjects(access, { type: "project", id: "child" });
    expect(trace.nodes).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "project", id: "parent" })]),
    );
  } finally {
    await access.close();
  }
  const validated = await validateObjects({
    projectRoot: f.root,
    vaultRoot: f.config.root,
    definitions: coreDefinitions,
  });
  expect(validated).toMatchObject({ valid: true, counts: { complete: 2 }, diagnostics: [] });
  expect(existsSync(f.config.sqlite.path)).toBe(false);
});

test("a separately refreshed fixture index exposes recovered content and source relations", async () => {
  using f = vault();
  f.put("objects/projects/parent.md", project("parent"));
  const framework = await createFramework({ config: f.config, definitions: coreDefinitions });
  try {
    f.put(live, project("child", "parent"));
    expect(
      (await framework.search({ query: "Placementorchard", mode: "fulltext" })).hits,
    ).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "child" })]));
    const relations = await framework.relations({ type: "project", id: "child" });
    expect(relations.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          from: expect.objectContaining({ id: "child" }),
          to: expect.objectContaining({ id: "parent" }),
        }),
      ]),
    );

    await framework.resync();

    expect((await framework.search({ query: "Placementorchard", mode: "fulltext" })).hits).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "child" })]),
    );
  } finally {
    await framework.close();
  }
});
