import type { Dirent } from "node:fs";
import path from "node:path";
import { isMap, parseDocument } from "yaml";
import { FrameworkError } from "../lib/errors.ts";
import { errorCode } from "../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { projectStateFilesystem, storageFilesystemOptions } from "../storage-paths.ts";

// Frozen v2 collection names; new v3 collections must not claim old plugin paths.
const native =
  "projects project-goals prrs features scenarios scenario-acceptance-criteria experiments experiment-runs adrs contracts interfaces entities unit-tests scenario-tests acceptance-tests";
const tasks =
  "work-items task-queues planning-scopes planning-phases planning-milestones planning-sync-points";
const safe =
  "safe-portfolios safe-value-streams safe-arts safe-teams safe-pis safe-iterations safe-objectives safe-observations safe-risks safe-assignments safe-capabilities";
const domains =
  "archimate bpmn dfd estimation mindmap planning safe wbs dependencies use-case data-type class sequence er";
const recordRoutes = [
  ...native.split(" ").map((name) => `.structree/${name}`),
  ...tasks.split(" ").flatMap((name) => [`.structree/${name}`, `.tasks/${name}`]),
  ...safe.split(" ").flatMap((name) => [`.structree/${name}`, `.safe/${name}`]),
  ".structree/memories",
  ".memory/.objects/memories",
];

const canonicalGraphRoutes = [
  ".objects/nodes",
  ".relations/edges",
  ".annotations/nodes",
  ".relations/annotations",
  ...domains.split(" ").flatMap((owner) => [`.${owner}/nodes`, `.${owner}/edges`]),
];
const graphRoutes = [
  ...canonicalGraphRoutes,
  ...canonicalGraphRoutes.map((route) => `.structree/.domains/${route.slice(1)}`),
  "diagram/entities",
  "diagram/relationships",
  "diagram/annotations",
];

const graphInternal = new Set([".git", ".cache", ".locks", ".transactions"]);
const scaffoldDirectories = new Set([
  ".structree/.domains",
  ...recordRoutes.filter((route) => route.startsWith(".structree/")),
  ...graphRoutes
    .filter((route) => route.startsWith(".structree/"))
    .flatMap((route) => [route, path.posix.dirname(route)]),
]);

type Entries = Dirent[];

function mapping(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Frozen from v2's assertSafeId. Keep aligned with the independent offline converter.
function isLegacyModelId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    /^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/.test(id) &&
    !["__proto__", "constructor", "prototype"].includes(id)
  );
}

class LegacySourceScan {
  private readonly directories = new Map<string, Promise<Entries>>();

  constructor(private readonly files: ConfinedFilesystem) {}

  entries(directory: string): Promise<Entries> {
    const known = this.directories.get(directory);
    if (known) return known;
    const opened = this.files.readDirectory(directory).catch((error: unknown) => {
      if (errorCode(error) === "ENOENT") return [];
      throw error;
    });
    this.directories.set(directory, opened);
    return opened;
  }

  async containsSource(route: string, kind: "native" | "graph"): Promise<boolean> {
    let directory = "";
    for (const part of route.split("/")) {
      const entry = (await this.entries(directory)).find(({ name }) => name === part);
      if (!entry) return false;
      if (!entry.isDirectory()) return true; // A reserved route of the wrong kind is ambiguous.
      directory = path.posix.join(directory, part);
    }
    const pending = [directory];
    while (pending.length) {
      const current = pending.pop();
      if (!current) break;
      for (const entry of await this.entries(current)) {
        const name = entry.name.toLowerCase();
        if (kind === "native" ? name.startsWith(".") : graphInternal.has(name)) continue;
        if (entry.isDirectory()) pending.push(path.posix.join(current, entry.name));
        else {
          const extension = path.posix.extname(name);
          if (
            kind === "native" ? extension === ".md" : [".yaml", ".yml", ".json"].includes(extension)
          )
            return true;
        }
      }
    }
    return false;
  }

  async hasEmptyVaultScaffold(): Promise<boolean> {
    const pending = [".structree"];
    for (const directory of pending) {
      for (const entry of await this.entries(directory)) {
        const child = `${directory}/${entry.name}`;
        if (entry.isDirectory() && scaffoldDirectories.has(child)) pending.push(child);
        else if (!(await this.isEmptyPlaceholder(directory, entry))) return false;
      }
    }
    return true;
  }

  private async isEmptyPlaceholder(directory: string, entry: Dirent): Promise<boolean> {
    if (!entry.isFile() || entry.name !== ".placeholder") return false;
    return this.files.readBytes(path.posix.join(directory, entry.name)).then(
      (bytes) => bytes.byteLength === 0,
      (error: unknown) => {
        if (errorCode(error) === "FILE_TOO_LARGE") return false;
        throw error;
      },
    );
  }

  async hasMemoryReservation(parent: string): Promise<boolean> {
    const reservation = (await this.entries(parent)).find(({ name }) => name === ".objects");
    if (!reservation?.isDirectory()) return false;
    const directory = path.posix.join(parent, ".objects");
    for (const entry of await this.entries(directory)) {
      if (!(await this.isEmptyPlaceholder(directory, entry))) return false;
    }
    return true;
  }

  private async ownsSecondary(manifest: string, child: string): Promise<boolean> {
    let value: unknown;
    try {
      const bytes = await this.files.readBytes(manifest);
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const doc = parseDocument(text, { uniqueKeys: true, merge: false, logLevel: "silent" });
      if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) {
        throw new Error("Expected a YAML mapping");
      }
      value = doc.toJS({ maxAliasCount: 30 });
    } catch {
      throw new FrameworkError("CONFIG", `Invalid legacy model manifest: ${manifest}`);
    }
    const modeler = mapping(value) ? value.modeler : undefined;
    if (!mapping(modeler) || modeler.managedBy !== "glsp-modeler") return false;
    if (!isLegacyModelId(modeler.id)) {
      throw new FrameworkError("CONFIG", `Invalid model ID: ${manifest}`);
    }
    return modeler.id === child;
  }

  async hasModelManifest(): Promise<boolean> {
    const diagram = (await this.entries("")).find(({ name }) => name === ".diagram");
    if (!diagram) return false;
    if (!diagram.isDirectory()) return true;
    const entries = await this.entries(".diagram");
    if (entries.some(({ name }) => name === ".local.yaml")) return true;
    const models = entries.find(({ name }) => name === ".models");
    if (!models) return false;
    if (!models.isDirectory()) return true;
    for (const model of await this.entries(".diagram/.models")) {
      if (!model.isDirectory() || !isLegacyModelId(model.name)) continue;
      const root = path.posix.join(".diagram/.models", model.name);
      const mount = (await this.entries(root)).find(({ name }) => name === ".local");
      if (!mount) continue;
      if (!mount.isDirectory()) return true;
      const location = `${root}/.local`;
      const manifest = (await this.entries(location)).find(({ name }) => name === ".local.yaml");
      if (!manifest) continue;
      if (!manifest.isFile()) {
        throw new FrameworkError(
          "CONFIG",
          `Invalid legacy model manifest: ${location}/.local.yaml`,
        );
      }
      if (await this.ownsSecondary(`${location}/.local.yaml`, model.name)) return true;
    }
    return false;
  }
}

/** Inspect retired routes; only the documented memory adapter may be relocated. */
export async function detectV2Sources(files: ConfinedFilesystem): Promise<boolean> {
  const scan = new LegacySourceScan(files);
  const root = await scan.entries("");
  if (root.some(({ name }) => name === ".subsystem-layout-v2")) return true;
  // V2 reserved the memory namespace before the .structree vault was published.
  const memory = root.find(({ name }) => name === ".memory");
  const relocated = memory?.isSymbolicLink();
  if (memory?.isDirectory() && (await scan.hasMemoryReservation(".memory"))) return true;
  if (relocated) {
    // Admit the adapter root with the same policy as file storage, but no nested links.
    const adapter = new ConfinedFilesystem(path.join(files.configuredRoot, ".memory"), {
      ...storageFilesystemOptions(path.dirname(files.configuredRoot)),
      createRoot: false,
      followSymlinks: false,
    });
    try {
      const linked = new LegacySourceScan(adapter);
      if (
        (await linked.hasMemoryReservation("")) ||
        (await linked.containsSource(".objects/memories", "native"))
      ) {
        return true;
      }
    } finally {
      await adapter.close();
    }
  }
  if (
    root.some((entry) => entry.name === ".structree" && entry.isDirectory()) &&
    (await scan.hasEmptyVaultScaffold())
  )
    return true;
  if (await scan.hasModelManifest()) return true;
  for (const route of recordRoutes) {
    if (relocated && route === ".memory/.objects/memories") continue;
    if (await scan.containsSource(route, "native")) return true;
  }
  for (const route of graphRoutes) if (await scan.containsSource(route, "graph")) return true;
  return false;
}

export async function hasV2Sources(projectRoot: string): Promise<boolean> {
  const files = projectStateFilesystem(projectRoot);
  try {
    return await detectV2Sources(files);
  } finally {
    await files.close();
  }
}
