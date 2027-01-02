import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { composeModelProfile } from "#diagram/composition.js";
import { domainSourceDefinitions } from "#diagram/dot-local/domain-sources.js";
import { viewSourceSchema } from "#diagram/dot-local/view-sources.js";
import { builtInProfiles } from "#diagram/profiles.js";
import { createNativeSourceCatalog } from "../src/app/source-catalog.ts";
import { coreDefinitions } from "../src/registry.ts";
import { domainObjectJsonSchema } from "../src/subsystems/domain-objects/schema.ts";

// Schema generation reads declarations only: it never opens a workspace,
// starts a provider, creates a model, or reads the user's source records.
const { values } = parseArgs({
  options: { check: { type: "boolean", default: false } },
});
const destination = path.resolve(import.meta.dir, "../docs/domain-objects/schemas");
const native = createNativeSourceCatalog(coreDefinitions);
const profile = composeModelProfile(
  { profile: { id: "universal", version: "1.0.0" } },
  builtInProfiles,
);
type Entry = {
  type: string;
  kind: "node" | "edge" | "view" | "native";
  directory: string;
  description: string;
  schema: Record<string, unknown>;
};
const groups = new Map<string, Entry[]>();
const add = (group: string, entry: Entry) => {
  const entries = groups.get(group) ?? [];
  entries.push(entry);
  groups.set(group, entries);
};
for (const definition of native.definitions) {
  if (!["safe", "tasks", "progress", "structree"].includes(definition.group)) continue;
  add(definition.group, {
    type: definition.name,
    kind: "native",
    directory: definition.directory,
    description: definition.description,
    schema: structuredClone(definition.schema),
  });
}
for (const definition of domainSourceDefinitions(profile)) {
  if (
    ![
      "safe",
      "archimate",
      "estimation",
      "planning",
      "annotations",
      "objects",
      "relations",
      "use-case",
      "data-type",
      "class",
      "sequence",
      "er",
    ].includes(definition.group)
  )
    continue;
  add(definition.group, {
    type: definition.name,
    kind: definition.kind === "entity" ? "node" : "edge",
    directory: definition.directory,
    description: definition.description,
    schema: domainObjectJsonSchema(definition.kind, definition.canonicalType, profile),
  });
}
const view = viewSourceSchema("schema-catalog");
delete view["x-studio"];
// References are intentionally hidden from the creation palette: users create
// a view source, and inclusion/relationships materialize its canonical pointer.
add("objects", {
  type: "node:universal:view",
  kind: "node",
  directory: "objects/graph/shared/nodes",
  description:
    "A typed reference to a view object, with an explicit model/view address and no copied layout.",
  schema: domainObjectJsonSchema("entity", "universal:view", profile),
});
add("views", {
  type: "view",
  kind: "view",
  directory: "views",
  description: "A strictly structured view addressed by its owning model and view ID.",
  schema: view,
});
const index: Record<string, { file: string; types: string[] }> = {};
for (const [group, entries] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  entries.sort((a, b) => a.type.localeCompare(b.type));
  const filename = `${group}.json`;
  index[group] = { file: filename, types: entries.map((entry) => entry.type) };
  const content = `${JSON.stringify({
    schema: "dot-local-source-schema-catalog/v1",
    group,
    note: "Each entry.schema is an independent JSON Schema document; resolve its local references within that schema. Runtime domain rules also validate relationship endpoints, topology and cross-field constraints.",
    entries,
  })}\n`;
  const target = path.join(destination, filename);
  if (values.check) {
    if ((await readFile(target, "utf8")) !== content)
      throw new Error(`Schema catalog is stale: ${filename}`);
  } else {
    await mkdir(destination, { recursive: true });
    await writeFile(target, content);
  }
}
const content = `${JSON.stringify(
  {
    schema: "dot-local-source-schema-index/v1",
    groups: index,
  },
  null,
  2,
)}\n`;
const filename = path.join(destination, "index.json");
if (values.check) {
  if ((await readFile(filename, "utf8")) !== content)
    throw new Error("Schema catalog index is stale");
} else {
  await writeFile(filename, content);
}
process.stdout.write(
  values.check ? "Source schemas are current.\n" : "Exported strict subsystem source schemas.\n",
);
