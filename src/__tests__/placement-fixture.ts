import { createHash } from "node:crypto";
import { mkdirSync, realpathSync } from "node:fs";
import { previewPlacement } from "../app/placement-preview.ts";
import { defineConfig } from "../lib/config.ts";
import { coreDefinitions } from "../registry.ts";
import { fixture } from "./storage-maintenance-fixture.ts";

export const v3 = "migration:\n  currentVersion: 3\n  history: []\n";
export const nested = "objects/objects/projects/child.md";
export const live = "objects/projects/child.md";
export const legacyAdr = "objects/objects/adrs/legacy.md";

function baseHeader(id: string) {
  const timestamp = "2026-10-15T12:00:00.000Z";
  return {
    id,
    name: id,
    title: id,
    description: "Fixture project",
    createdAt: timestamp,
    updatedAt: timestamp,
    retiredAt: null,
    tags: {},
    metadata: {},
  };
}

function markdown(header: Readonly<Record<string, unknown>>) {
  return `---\n${JSON.stringify(header)}\n---\nPlacementorchard bound synthetic fixture.\n`;
}

export function project(id: string, parent: string | null = null, type?: string) {
  return markdown({ ...baseHeader(id), ...(type ? { type } : {}), relations: { partOf: parent } });
}

export function adr(incompleteDecision: boolean) {
  return markdown({
    ...baseHeader("legacy"),
    tags: { status: "accepted" },
    ...(incompleteDecision ? { decision: {} } : {}),
    relations: { partOf: null, commitment: { scenarios: [] }, dependsOn: [] },
  });
}

export function vault() {
  const f = fixture();
  const root = realpathSync(f.root);
  f.put(".config.yaml", v3);
  f.put(".migration.yaml", v3);
  for (const { directory } of coreDefinitions)
    mkdirSync(f.at(`objects/${directory}`), { recursive: true });
  const config = defineConfig(
    { embeddings: { provider: "disabled" }, sqlite: { driver: "bun" }, sync: { watch: false } },
    root,
  );
  return { ...f, root, config, preview: () => previewPlacement({ projectRoot: root, config }) };
}

export function sha256(contents: string) {
  return createHash("sha256").update(contents).digest("hex");
}
