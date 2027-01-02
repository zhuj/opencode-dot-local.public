import { Database } from "bun:sqlite";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { NativeSourceDefinition } from "../../app/source-catalog.ts";
import { createDocument } from "../domain.js";
import { StructuredIndex } from "../dot-local/structured-index.js";
import { ProfileRegistry } from "../profiles.js";

function definition(name: string, field = "title"): NativeSourceDefinition {
  return {
    name,
    directory: name,
    description: name,
    group: "project",
    relations: [],
    schema: { type: "object", properties: { [field]: { type: "string" } } },
  };
}

test("Studio sync keeps reserved tables, native type tables and profile tables distinct", () => {
  const names = [
    "files",
    "relations",
    "objects",
    "files_object",
    "widget_nodes",
    "widget_nodes_2",
    "ordinary",
  ];
  const sourceDefinitions = names.map((name) => definition(name));
  const profile = { ...new ProfileRegistry().get("universal"), id: "source_widget" };
  const document = createDocument({ id: "sample", name: "Sample", profileId: profile.id }, profile);
  document.entities.concept = { id: "concept", type: "concept", label: "Concept", properties: {} };
  const index = new StructuredIndex({ path: ":memory:", sourceDefinitions });
  try {
    const sources = names.map((name) => ({
      path: `${name}/example.md`,
      checksum: name,
      kind: "dot-local" as const,
      objectType: name,
      objectId: "example",
      data: { title: name },
    }));
    const input = { document, profile, sources, sourceFingerprint: "sample" };
    index.sync(input);
    const tables = index.describe();
    const tableNames = tables.map(({ name }) => name);
    assert.equal(new Set(tableNames).size, tableNames.length);
    assert.equal(index.query({ table: "studio_source_files" }).rows.length, names.length);
    assert.deepEqual(index.query({ table: "studio_source_relations" }).rows, []);
    assert.equal(
      tables.find(({ kind, system }) => kind === "nodes" && system === profile.id)?.name,
      "studio_source_widget_nodes_3",
    );
    assert.deepEqual(index.query({ table: "studio_source_widget_nodes_3", columns: ["id"] }).rows, [
      { id: "concept" },
    ]);
    assert.ok(tableNames.includes("studio_source_widget_edges"));
    for (const name of names) {
      const schema = tables.find(({ objectType }) => objectType === name);
      assert.ok(schema, `missing projection for ${name}`);
      const reserved = ["files", "relations", "objects", "files_object"].includes(name);
      assert.equal(schema.name, `studio_source_${reserved ? "_" : ""}${name}`);
      assert.deepEqual(index.query({ table: schema.name }).rows, [
        { object_id: "example", title: name },
      ]);
    }
    index.sync({ ...input, sourceFingerprint: "rescan" });
    assert.deepEqual(index.describe(), tables);
  } finally {
    index.close();
  }
});

test("a new native table can take the name of a previous optional index", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-table-names-"));
  try {
    const path = join(directory, "studio.sqlite");
    const profile = new ProfileRegistry().get("universal");
    const document = createDocument(
      { id: "sample", name: "Sample", profileId: profile.id },
      profile,
    );
    const sources = [
      {
        path: "widget/example.md",
        checksum: "widget",
        kind: "dot-local" as const,
        objectType: "widget",
        objectId: "example",
        data: { status: "active" },
      },
    ];
    const input = { document, profile, sources, sourceFingerprint: "sample" };
    const widget = definition("widget", "status");
    const original = new StructuredIndex({ path, sourceDefinitions: [widget] });
    try {
      original.sync(input);
    } finally {
      original.close();
    }
    const raw = new Database(path, { readonly: true });
    try {
      assert.ok(
        raw
          .query("SELECT name FROM sqlite_schema WHERE type = 'index' AND name = ?")
          .get("studio_source_widget_by_status"),
      );
    } finally {
      raw.close();
    }

    const updated = new StructuredIndex({
      path,
      sourceDefinitions: [widget, definition("widget_by_status")],
    });
    try {
      updated.sync({
        ...input,
        sources: [
          ...sources,
          {
            path: "widget_by_status/example.md",
            checksum: "second",
            kind: "dot-local",
            objectType: "widget_by_status",
            objectId: "example",
            data: { title: "Second" },
          },
        ],
        sourceFingerprint: "expanded",
      });
      assert.deepEqual(
        updated.query({
          table: "studio_source_widget",
          where: [{ field: "status", op: "eq", value: "active" }],
        }).rows,
        [{ object_id: "example", status: "active" }],
      );
      assert.deepEqual(updated.query({ table: "studio_source_widget_by_status" }).rows, [
        { object_id: "example", title: "Second" },
      ]);
    } finally {
      updated.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
