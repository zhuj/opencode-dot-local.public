import { expect, test } from "bun:test";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { parseMemoryDocument } from "../memory/files/records.ts";
import { MemoryFilesService } from "../memory/files/service.ts";
import {
  formatObjectReference,
  type LocalObjectReference,
  maximumProjectedReferences,
  objectReference,
  parseObjectReference,
  projectObjectReferences,
  resolveObjectReference,
} from "../object-references.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { parseProgressDocument } from "../progress/files/records.ts";
import { ProgressFilesService } from "../progress/files/service.ts";

const memoryAddress = { kind: "memory", id: "PM-LESSONS-example" } as const;
const progressAddress = { kind: "progress", id: "PG-20261129-example" } as const;
const edgeAddress = {
  kind: "object",
  type: "edge:archimate4:association",
  id: "ownership",
} as const;
const memoryReference = formatObjectReference(memoryAddress);
const progressReference = formatObjectReference(progressAddress);
const edgeReference = formatObjectReference(edgeAddress);

test("canonical references round-trip native objects, subsystem nodes/edges and isolated records", () => {
  const addresses: LocalObjectReference[] = [
    { kind: "object", type: "project", id: "проект №1" },
    { kind: "object", type: "node:archimate4:applicationComponent", id: "Payments" },
    edgeAddress,
    memoryAddress,
    progressAddress,
  ];
  for (const address of addresses) {
    const formatted = formatObjectReference(address);
    expect(parseObjectReference(formatted)).toEqual(address);
    expect(formatObjectReference(parseObjectReference(formatted)!)).toBe(formatted);
  }
  expect(edgeReference).toBe("dot-local://object/edge%3Aarchimate4%3Aassociation/ownership");
  expect(objectReference({ type: "project", id: "example" })).toBe(
    "dot-local://object/project/example",
  );
  expect(parseObjectReference("dot-local://memory/%252F")).toEqual({ kind: "memory", id: "%2F" });
});

test("reference parser rejects path, URL normalization and ambiguous encoding forms", () => {
  for (const invalid of [
    "https://example.test/object/project/a",
    "file:///tmp/a",
    "../project/a",
    "dot-local://object/project",
    "dot-local://object/project/a/extra",
    "dot-local://memory/",
    "dot-local://memory/a?scope=other",
    "dot-local://memory/a#part",
    "dot-local://memory@other/a",
    "dot-local://memory:80/a",
    "dot-local://memory/%2Fetc",
    "dot-local://memory/%5Cetc",
    "dot-local://memory/..",
    "dot-local://memory/%2e%2e",
    "dot-local://memory/%00",
    "dot-local://memory/%20",
    "dot-local://memory/%20record",
    "dot-local://progress/record%20",
    "dot-local://memory/%",
    "dot-local://memory/%E0%A4%A",
    "dot-local://object/edge:archimate4:association/ownership",
    "dot-local://object/edge%3aarchimate4%3aassociation/ownership",
    "DOT-LOCAL://memory/a",
    "dot-local://unknown/a",
    `dot-local://memory/${"a".repeat(513)}`,
  ]) {
    expect(parseObjectReference(invalid)).toBeUndefined();
  }
  expect(() => formatObjectReference({ kind: "object", type: "../private", id: "a" })).toThrow();
  expect(() => formatObjectReference({ kind: "memory", id: "a/b" })).toThrow();
  expect(() => formatObjectReference({ kind: "memory", id: "\ud800" })).toThrow();
});

test("recognized reference projections preserve original strings and report bounded output", () => {
  const fields = {
    related: ["legacy-id", memoryReference, "unrecognized://data", memoryReference, edgeReference],
  };
  expect(projectObjectReferences(fields)).toEqual({
    references: [
      { field: "related", reference: memoryReference, target: memoryAddress },
      { field: "related", reference: edgeReference, target: edgeAddress },
    ],
    referencesTruncated: false,
  });
  expect(fields.related).toEqual([
    "legacy-id",
    memoryReference,
    "unrecognized://data",
    memoryReference,
    edgeReference,
  ]);
  const large = {
    related: Array.from({ length: maximumProjectedReferences + 1 }, (_, index) =>
      objectReference({ type: "project", id: `p-${index}` }),
    ),
  };
  const projected = projectObjectReferences(large);
  expect(projected.references).toHaveLength(maximumProjectedReferences);
  expect(projected.referencesTruncated).toBe(true);
  expect(large.related).toHaveLength(maximumProjectedReferences + 1);
});

function memoryContent() {
  return `---\nid: ${memoryAddress.id}\ntitle: Shared finding\ncategory: lessons\nstatus: active\nrelated_to: ${JSON.stringify([progressReference, edgeReference, "legacy-memory-id"])}\n---\nMemory body retained.\n`;
}

function progressContent() {
  return `---\nid: ${progressAddress.id}\ntitle: Work checkpoint\nstatus: active\nrelated: ${JSON.stringify([memoryReference, objectReference({ type: "project", id: "project-a" }), "legacy-progress-id"])}\n---\nProgress body retained.\n`;
}

test("memory and progress parse each other's references without changing stored links or lifecycle", () => {
  const memory = parseMemoryDocument(Buffer.from(memoryContent()));
  const progress = parseProgressDocument(Buffer.from(progressContent()));
  expect(memory.valid).toBe(true);
  expect(progress.valid).toBe(true);
  expect(memory.relations.relatedTo).toEqual([
    progressReference,
    edgeReference,
    "legacy-memory-id",
  ]);
  expect(memory.references).toEqual([
    { field: "relatedTo", reference: progressReference, target: progressAddress },
    { field: "relatedTo", reference: edgeReference, target: edgeAddress },
  ]);
  expect(progress.related).toContain("legacy-progress-id");
  expect(progress.references[0]).toEqual({
    field: "related",
    reference: memoryReference,
    target: memoryAddress,
  });
  expect(memory.raw).toBe(memoryContent());
  expect(progress.raw).toBe(progressContent());
  expect(memory.status).toBe("active");
  expect(progress.status).toBe("active");
});

test("reference resolution dispatches one explicit source read and never follows returned links", async () => {
  const calls: string[] = [];
  const readers = {
    memory: async (id: string) => {
      calls.push(id);
      return { references: [progressReference] };
    },
    progress: async (id: string) => {
      calls.push(id);
      return { references: [memoryReference] };
    },
    object: async (address: { type: string; id: string }) => {
      calls.push(`${address.type}/${address.id}`);
      return { source: address };
    },
  };
  expect(await resolveObjectReference(memoryReference, readers)).toEqual({
    reference: memoryReference,
    target: memoryAddress,
    value: { references: [progressReference] },
  });
  expect(calls).toEqual([memoryAddress.id]);
  expect((await resolveObjectReference(edgeReference, readers)).value).toEqual({
    source: { type: edgeAddress.type, id: edgeAddress.id },
  });
  await expect(resolveObjectReference(progressReference, {})).rejects.toMatchObject({
    code: "REFERENCE_BACKEND_UNAVAILABLE",
  });
  await expect(resolveObjectReference("https://untrusted.example", readers)).rejects.toMatchObject({
    code: "INVALID_REFERENCE",
  });
  expect(calls).toHaveLength(2);
});

test("isolated file reads expose typed references without caches, reciprocal copies or source writes", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "isolated-object-references-"));
  const memoryConfig = parseMemoryFilesConfig({ enabled: true }, directory);
  const progressConfig = parseProgressFilesConfig({ enabled: true }, directory);
  const options = {
    projectRoot: directory,
    embeddings: { provider: "disabled" as const },
    chunking: { size: 1200, overlap: 0.1 },
    search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
    strictReadOnly: true,
  };
  const memory = new MemoryFilesService(memoryConfig, options);
  const progress = new ProgressFilesService(progressConfig, options);
  const memoryPath = path.join(memoryConfig.root, "lessons/finding.md");
  const progressPath = path.join(progressConfig.root, "checkpoint.md");
  try {
    await mkdir(path.dirname(memoryPath), { recursive: true });
    await mkdir(progressConfig.root, { recursive: true });
    await writeFile(memoryPath, memoryContent());
    await writeFile(progressPath, progressContent());
    const readers = {
      memory: (id: string) => memory.read({ id }),
      progress: (id: string) => progress.read({ id }),
    };
    const remembered = await resolveObjectReference(memoryReference, readers);
    expect(remembered.value).toMatchObject({
      id: memoryAddress.id,
      references: [
        { field: "relatedTo", reference: progressReference, target: progressAddress },
        { field: "relatedTo", reference: edgeReference, target: edgeAddress },
      ],
      referencesTruncated: false,
    });
    const tracked = await resolveObjectReference(progressReference, readers);
    expect(tracked.value).toMatchObject({ id: progressAddress.id, referencesTruncated: false });
    const context = await memory.context({ id: memoryAddress.id });
    expect(context.records).toEqual([
      expect.objectContaining({
        references: (remembered.value as { references: unknown }).references,
      }),
    ]);
    expect(await readFile(memoryPath, "utf8")).toBe(memoryContent());
    expect(await readFile(progressPath, "utf8")).toBe(progressContent());
    await expect(access(path.join(directory, ".local/.cache"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    await expect(access(path.join(directory, ".local/.structree"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  } finally {
    await memory.close();
    await progress.close();
    await rm(directory, { recursive: true, force: true });
  }
});
