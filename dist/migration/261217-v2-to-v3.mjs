#!/usr/bin/env bun
// Frozen v2 paths: this offline tool must not depend on the application or its current registry.
import {
  closeSync,
  constants,
  copyFileSync,
  fstatSync,
  lstatSync,
  mkdtempDisposableSync,
  mkdirSync,
  opendirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  realpathSync,
  renameSync,
  statfsSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Database } from "bun:sqlite";
import { isMap, isSeq, parseDocument } from "yaml";

const usage = [
  "Usage: bun dist/migration/261217-v2-to-v3.mjs <path/to/.local> [--apply]",
  "Run from a checkout with dependencies installed. Stop all writers first.",
  "Preview by default. --apply stages .local.v3, moves .local to .local.old and activates v3 as .local.",
  "Apply refuses ambiguous coordinator or SQLite recovery data. Preview does not change it.",
  "Never overwrite a backup. If interrupted between renames, restore .local.old before restarting.",
].join("\n");
const domains = new Set([
  "archimate", "bpmn", "dfd", "estimation", "mindmap", "planning", "safe", "wbs",
  "dependencies", "use-case", "data-type", "class", "sequence", "er",
]);
const aliases = new Map([["archimate4", "archimate"], ["safe-core", "safe"], ["safe-ai", "safe"]]);
const graphPaths = new Map([
  [".objects/nodes", "shared/nodes"],
  [".relations/edges", "shared/edges"],
  [".annotations/nodes", "shared/annotations"],
  [".relations/annotations", "shared/edge-attributes"],
]);
for (const owner of domains) {
  for (const kind of ["nodes", "edges"]) graphPaths.set(`.${owner}/${kind}`, `${owner}/${kind}`);
}
/** @type {Map<string, string>} */
const recordPaths = new Map();
/** @param {string} owner @param {string} collections */
function records(owner, collections) {
  for (const name of collections.split(" ")) {
    recordPaths.set(owner + "/" + name, name);
    recordPaths.set(".structree/" + name, name);
  }
}
records(".structree", "projects project-goals prrs features scenarios scenario-acceptance-criteria " +
  "experiments experiment-runs adrs contracts interfaces entities unit-tests scenario-tests acceptance-tests");
records(".memory/.objects", "memories");
records(".tasks", "work-items task-queues planning-scopes planning-phases planning-milestones planning-sync-points");
records(".safe", "safe-portfolios safe-value-streams safe-arts safe-teams safe-pis safe-iterations " +
  "safe-objectives safe-observations safe-risks safe-assignments safe-capabilities");

const links = new Map();
for (const [path, name] of recordPaths) {
  if (!path.startsWith(".structree/")) links.set(".structree/" + name, "../" + path);
}
const legacyGraph = new Set(["diagram/entities", "diagram/relationships", "diagram/annotations"]);
const graphOwners = new Set([...graphPaths.keys(), ...legacyGraph].map((path) => dirname(path)));
const legacyDirectories = new Set([".diagram", ".diagram/.models", ".structree/.domains", ".memory/.objects"]);
for (const path of graphPaths.keys()) {
  const alias = ".structree/.domains/" + path.slice(1);
  links.set(alias, "../../../" + path);
  legacyDirectories.add(dirname(alias));
}
for (const path of recordPaths.keys()) legacyDirectories.add(dirname(path));
for (const owner of graphOwners) legacyDirectories.add(owner);

const stateAuxiliary = new Set([".cache", ".materialized", ".object-mcp-recovery", ".object-mcp-cache-recovery"]);
const vaultAuxiliary = new Set([".cache", ".locks", ".doctor-backups", ".object-mcp-recovery"]);
const modelAuxiliary = new Set([".cache", ".locks", ".doctor-backups"]);
const incompatiblePaths = new Set([
  "objects", "models", ".subsystem-layout-v1", ".local.yaml", "model.yaml", ".progress/.objects",
]);
const metadataPaths = [".config.yaml", ".migration.yaml"];
const migrationId = "261217-v2-to-v3";
const modelData = new Set([".yaml", ".yml", ".json"]);
const modelScanExclusions = new Set([".git", ".cache", ".locks", ".transactions"]);
const metadataLimit = 5_000_000;
// Match SOURCE_FILE_MAX_BYTES in the diagram SourceFiles reader.
const modelManifestLimit = 64 * 1024 * 1024;
const v2Marker = ".subsystem-layout-v2";
const modelManifest = /^(\.diagram(?:\/\.models\/([^/]+)\/\.local)?)\/\.local\.yaml$/;

// Frozen from v2's assertSafeId, which screened child directories before opening them.
/** @param {unknown} id */
function isLegacyModelId(id) {
  return typeof id === "string" && /^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/.test(id) &&
    !["__proto__", "constructor", "prototype"].includes(id);
}

/** @param {string} path */
function eligibleModelManifest(path) {
  const match = modelManifest.exec(path);
  return match && (match[2] === undefined || isLegacyModelId(match[2])) ? match : undefined;
}

/** @param {string} path @param {ReadonlySet<string>} [modelMounts] */
function sourceRoute(path, modelMounts) {
  const match = /^(\.diagram(?:\/\.models\/([^/]+)\/\.local)?)(?:\/(.*))?$/s.exec(path);
  const mount = match?.[2] !== undefined && !isLegacyModelId(match[2]) ? undefined : match?.[1];
  const ownedModel = mount !== undefined && modelMounts?.has(mount) === true;
  const relative = mount ? match[3] ?? "" : path;
  const parts = relative.split("/");
  const graphDirectory = parts.slice(0, 2).join("/");
  const graph = !mount || ownedModel ? graphPaths.get(graphDirectory) : undefined;
  const legacy = (!mount || ownedModel) && legacyGraph.has(graphDirectory);
  const recordDepth = parts[0] === ".memory" ? 3 : 2;
  const record = !mount && recordPaths.get(parts.slice(0, recordDepth).join("/"));
  const ordinaryView = ownedModel && parts[0] === "views";
  const modelDirectory = ordinaryView || (ownedModel && parts[0] === ".model-evolution");
  const tree = graph || legacy ? graphDirectory : record ? parts.slice(0, recordDepth).join("/") :
    modelDirectory ? parts[0] : undefined;
  const directory = relative === tree || legacyDirectories.has(path) ||
    (mount && (!relative || (ownedModel && graphOwners.has(relative)))) ||
    isLegacyModelId(/^\.diagram\/\.models\/([^/]+)$/.exec(path)?.[1]);
  const file = metadataPaths.includes(path) || (mount && relative === ".local.yaml");
  // Native vault walks exclude all dot entries; graph/view scans exclude only named internals.
  const ignored = record ? parts.slice(recordDepth).some((part) => part.startsWith(".")) :
    (graph || legacy || ordinaryView) && parts.slice(ordinaryView ? 1 : 2)
      .some((part) => modelScanExclusions.has(part.toLowerCase()));
  const modelDocument = !ignored && modelData.has(extname(relative).toLowerCase());
  const graphRecord = (graph !== undefined || legacy) && modelDocument;
  const nativeRecord = !!record && !ignored && /\.md$/i.test(relative);
  const presentation = ownedModel && (
    (ordinaryView && modelDocument) ||
    /^\.model-evolution\/(snapshot|scenario)-[a-zA-Z0-9_-]{1,100}\.json$/.test(relative)
  );
  return { mount, relative, ownedModel, tree, directory, file, graph, legacy, record, recordDepth,
    graphRecord, nativeRecord, presentation, ignored };
}

/** Resolve only leading parent segments. A later '..' could depend on following another link.
 * @param {string} path @param {string} text
 */
function confinedLink(path, text) {
  if (isAbsolute(text) || /^[A-Za-z]:/.test(text) || text.includes("\\")) return false;
  const parts = path.split("/").slice(0, -1);
  let descending = false;
  for (const part of text.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (descending || !parts.length) return false;
      parts.pop();
    } else {
      descending = true;
      parts.push(part);
    }
  }
  return !/^(objects|models)(\/|$)/.test(parts.join("/"));
}

/** Find a concrete diagnostic in a conflicting tree without following an entry's link.
 * @param {string} root @param {string} path @param {import("node:fs").Dirent | undefined} entry
 */
function conflictingLayout(root, path, entry) {
  while (entry?.isDirectory()) {
    [entry] = readdirSync(join(root, path), { withFileTypes: true });
    if (entry) path += "/" + entry.name;
  }
  throw new Error("Conflicting storage layout: " + path);
}

/** @typedef {{ path: string, kind: "file", contents?: string } |
 * { path: string, kind: "directory" } | { path: string, kind: "link", bytes: Buffer }} Entry
 */
/** @param {string} root @param {string} prefix @param {Set<string>} modelMounts @returns {Generator<Entry, boolean>} */
function* inventory(root, prefix, modelMounts) {
  const children = readdirSync(join(root, prefix), { withFileTypes: true });
  // Inventory only visits real directories. A misplaced or linked manifest is not ownership evidence.
  const manifestPath = prefix + ".local.yaml";
  const candidate = eligibleModelManifest(manifestPath);
  if (candidate && children.some((entry) => entry.name === ".local.yaml" && entry.isFile())) {
    const child = candidate[2];
    // A readable child lookalike is plugin data unless historical discovery could own it.
    if (!child || ownedSecondary(root, manifestPath, child)) modelMounts.add(candidate[1]);
  }
  let hasEntries = false;
  for (const entry of children) {
    const name = entry.name;
    const path = prefix + name;
    if (incompatiblePaths.has(path)) conflictingLayout(root, path, entry);
    const route = sourceRoute(path, modelMounts);
    const { relative, ownedModel, tree, directory, file, graphRecord, nativeRecord, presentation } = route;
    const modelGitignore = ownedModel && relative === ".gitignore";
    const alias = path.startsWith(".structree/.domains/") && links.has(path);
    // Only actual state, vault and model roots own these journals; plugin lookalikes are ordinary data.
    const inVault = path.startsWith(".structree/");
    const scoped = ownedModel ? relative : inVault ? path.slice(".structree/".length) : path;
    const directJournal = /^(\.transactions|\.object-mcp-operations)(?:\/|$)/.test(scoped);
    const journalDirectory = /^(\.transactions|\.object-mcp-operations(?:\/(requests|pending))?)$/.test(scoped);
    const transactionMarker = /^\.transactions\/(prepared\.json|write\.lock|reap\.lock)$/.test(scoped);
    const evolutionJournal = ownedModel && /^\.model-evolution\/(\.leases|object-merges|view-updates)(?:\/|$)/.test(relative);
    const pendingFile = entry.isFile() && (scoped.startsWith(".object-mcp-operations/pending/") ||
      (evolutionJournal && relative.split("/").length > 2));
    const auxiliary = ownedModel ? modelAuxiliary : inVault ? vaultAuxiliary : stateAuxiliary;
    const scratch = /^\.vault-stage-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/i.test(name) &&
      (tree || scoped === name);
    const throwaway = auxiliary.has(scoped) || scratch || path === v2Marker ||
      /^\.object-mcp-lock\.sqlite(?:-wal|-shm|-journal)?$/.test(path);
    if (entry.isSymbolicLink()) {
      const bytes = readlinkSync(join(root, path), { encoding: "buffer" });
      const text = bytes.toString("utf8");
      const expected = links.get(path);
      if (expected !== undefined && bytes.equals(Buffer.from(expected))) continue;
      // Windows link creation needs the target kind; do not resolve it to find out.
      if (process.platform === "win32" || directory || file || graphRecord || nativeRecord ||
        presentation || modelGitignore || alias || directJournal || evolutionJournal || throwaway ||
        path === ".memory" || path === ".progress" || !confinedLink(path, text)) {
        throw new Error("Unexpected symlink: " + path);
      }
      yield { path, kind: "link", bytes };
      hasEntries = true;
      continue;
    }
    if (alias || ((directory || journalDirectory) && !entry.isDirectory()) ||
      ((file || modelGitignore) && !entry.isFile())) throw new Error("Invalid legacy route: " + path);
    if (throwaway || (entry.isFile() && isAdditiveOwnerMarker(root, path))) continue;
    if (name === ".placeholder" && entry.isFile() && lstatSync(join(root, path)).size === 0) continue;
    if (transactionMarker || pendingFile || (/^\.object-mcp-operations\/requests\/[^/]+$/.test(scoped) &&
      (!entry.isFile() || documentAt(root, path).get("state") !== "committed"))) {
      throw new Error("Resolve pending work in v2 first: " + path);
    }
    if (entry.isDirectory()) {
      const unexpected = !directory && !directJournal && !evolutionJournal;
      const unmanaged = unexpected && (!tree || route.ignored);
      if (unmanaged) yield { path, kind: "directory" };
      const hasChildren = yield* inventory(root, path + "/", modelMounts);
      // Only an empty unexpected directory needs an explicit entry; moved descendants do not.
      const emptyUnexpected = unexpected && !unmanaged && !hasChildren;
      if (emptyUnexpected) yield { path, kind: "directory" };
      hasEntries ||= unmanaged || hasChildren || emptyUnexpected;
      continue;
    }
    if (!entry.isFile()) throw new Error("Not a regular file: " + path);
    if (!directJournal) {
      yield { path, kind: "file" };
      hasEntries = true;
    }
  }
  return hasEntries;
}

/** @param {string} source @param {string} path @param {number} limit */
function readBounded(source, path, limit) {
  const fd = openSync(join(source, path), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) |
    (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw new Error("Not a regular file: " + path);
    if (info.size > limit) throw new Error(`File exceeds migration limit of ${limit} bytes: ${path}`);
    const bytes = Buffer.allocUnsafe(info.size);
    for (let offset = 0; offset < bytes.length;) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (count === 0) throw new Error("Source changed while reading: " + path);
      offset += count;
    }
    if (fstatSync(fd).size !== info.size) throw new Error("Source changed while reading: " + path);
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** @param {string} source @param {string} path */
function isAdditiveOwnerMarker(source, path) {
  const match = /^\.tasks\/(planning-(?:scopes|phases|milestones|sync-points))\/\.structree-layout-owner$/.exec(path);
  if (!match) return false;
  const expected = Buffer.from(`dot-local subsystem layout owner: ${match[1]}\n`);
  return lstatSync(join(source, path)).size === expected.length &&
    readBounded(source, path, expected.length).equals(expected);
}

/** @param {string} source @param {string} path */
function documentAt(source, path) {
  const doc = parseDocument(readFileSync(join(source, path), "utf8"));
  if (doc.errors.length || doc.warnings.length) throw new Error("Invalid YAML or JSON: " + path);
  return doc;
}

/** @param {string} source @param {string} path */
function readSecondaryManifest(source, path) {
  const bytes = readBounded(source, path, metadataLimit);
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const doc = parseDocument(text, { uniqueKeys: true, merge: false, logLevel: "silent" });
    if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) {
      throw new Error("Expected a YAML mapping");
    }
    return { doc, modeler: doc.toJS({ maxAliasCount: 30 }).modeler };
  } catch {
    throw new Error("Invalid legacy model manifest: " + path);
  }
}

/** @param {string} source @param {string} path @param {string} child */
function ownedSecondary(source, path, child) {
  const { modeler } = readSecondaryManifest(source, path);
  if (modeler?.managedBy !== "glsp-modeler") return false;
  if (!isLegacyModelId(modeler.id)) throw new Error("Invalid model ID: " + path);
  return modeler.id === child;
}

/** @param {unknown} value */
function isUtcTimestamp(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{3}))?Z$/.exec(value);
  const date = new Date(value);
  return !!match && Number.isFinite(date.getTime()) &&
    date.toISOString() === match[1] + "." + (match[2] ?? "000") + "Z";
}

/** @param {string} source @param {string} path @param {boolean} present */
function readMetadata(source, path, present) {
  const invalid = () => new Error("Invalid v2 migration metadata: " + path);
  let text = "";
  if (present) {
    const bytes = readBounded(source, path, metadataLimit);
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw invalid();
    }
  }
  const doc = parseDocument(text);
  if (doc.errors.length || doc.warnings.length || (doc.contents !== null && !isMap(doc.contents))) {
    throw invalid();
  }
  let resolved;
  try {
    resolved = doc.toJS();
  } catch {
    throw invalid();
  }
  for (const key of ["root", "migration"]) {
    if (!doc.has(key) && resolved && Object.hasOwn(resolved, key)) throw invalid();
  }
  const legacyRoot = path === ".config.yaml" && doc.has("root");
  if (legacyRoot) {
    if (![".local/.structree", "./.local/.structree"].includes(doc.get("root"))) {
      throw new Error("Custom root: " + path);
    }
    doc.set("root", ".local/objects");
  }
  if (!doc.has("migration")) return { path, doc, legacyRoot };
  const migration = doc.get("migration", true);
  if (!isMap(migration) || migration.items.length !== 2 || migration.get("currentVersion") !== 2)
    throw invalid();
  const sequence = migration.get("history", true);
  if (!isSeq(sequence)) throw invalid();
  const ids = new Set([migrationId]);
  let previous;
  const history = sequence.items.map((entry) => {
    if (!isMap(entry) || entry.items.length !== 4) throw invalid();
    const id = entry.get("id"), from = entry.get("from"), to = entry.get("to");
    const appliedAt = entry.get("appliedAt");
    if (typeof id !== "string" || !id.trim() || ids.has(id) ||
      typeof from !== "number" || typeof to !== "number" ||
      !Number.isSafeInteger(from) || from < 1 || !Number.isSafeInteger(to) ||
      to <= from || to > 2 || (previous !== undefined && from !== previous) ||
      !isUtcTimestamp(appliedAt)) throw invalid();
    ids.add(id);
    previous = to;
    return { id, from, to, appliedAt };
  });
  if (previous !== undefined && previous !== 2) throw invalid();
  return { path, doc, legacyRoot, migration, sequence, history };
}

/** @param {string} source @param {Set<string>} files */
function metadata(source, files) {
  const entries = metadataPaths.map((path) => readMetadata(source, path, files.has(path)));
  const [config, state] = entries;
  if (config.history && state.history && JSON.stringify(config.history) !== JSON.stringify(state.history)) {
    throw new Error("Conflicting migration history in .config.yaml and .migration.yaml");
  }
  const step = { id: migrationId, from: 2, to: 3, appliedAt: new Date().toISOString() };
  const history = [...(config.history ?? state.history ?? []), step];
  const output = entries.map(({ path, doc, migration, sequence }) => {
    if (migration && sequence && isMap(doc.contents)) {
      migration.set("currentVersion", 3);
      sequence.add(doc.createNode(step));
      const index = doc.contents.items.findIndex(({ value }) => value === migration);
      const [pair] = doc.contents.items.splice(index, 1);
      doc.contents.items.push(pair);
    } else {
      doc.set("migration", { currentVersion: 3, history });
    }
    const contents = doc.toString();
    if (Buffer.byteLength(contents) > metadataLimit) {
      throw new Error(`Staged metadata would exceed ${metadataLimit} bytes: ${path}`);
    }
    return { path, contents };
  });
  return { confirmedV2: config.legacyRoot || !!config.history || !!state.history, output };
}

/** @param {string} kind @param {unknown} type @param {unknown} profile */
function legacyRoute(kind, type, profile) {
  if (kind === "annotations") return "shared/edge-attributes";
  if (typeof type !== "string" || !type) throw new Error("Missing legacy graph type");
  const system = type.includes(":") ? type.split(":")[0] : profile;
  const owner = typeof system === "string" ? aliases.get(system) ?? system : "universal";
  if (kind === "entities" && owner === "universal" && type.split(":").at(-1) === "annotation") {
    return "shared/annotations";
  }
  return (domains.has(owner) ? owner : "shared") + (kind === "entities" ? "/nodes" : "/edges");
}

/** @param {string} source @param {string} path @param {string | undefined} child */
function readModel(source, path, child) {
  const secondary = child ? readSecondaryManifest(source, path) : undefined;
  const doc = secondary?.doc ?? parseDocument(new TextDecoder("utf-8", { fatal: true }).decode(
    readBounded(source, path, modelManifestLimit),
  ));
  if (doc.errors.length || doc.warnings.length) throw new Error("Invalid legacy model manifest: " + path);
  const id = secondary ? secondary.modeler?.id : doc.getIn(["modeler", "id"]);
  const scope = secondary ? secondary.modeler?.sourceScope : doc.toJS()?.modeler?.sourceScope;
  if (
    !isLegacyModelId(id) || Object.hasOwn(Object.prototype, id) || (child && child !== id)
  ) {
    throw new Error("Invalid model ID: " + path);
  }
  if (!child && scope !== undefined) throw new Error("Primary model must be unbound: " + path);
  if (child && (secondary?.modeler?.managedBy !== "glsp-modeler" || scope?.kind !== "project" ||
    scope.version !== 1 || !isLegacyModelId(scope.primaryModelId) || Object.keys(scope).length !== 3)) {
    throw new Error("Invalid legacy project model binding: " + path);
  }
  if (doc.has("root") && doc.get("root") !== ".structree") throw new Error("Custom root: " + path);
  doc.delete("root");
  const contents = doc.toString();
  if (Buffer.byteLength(contents) > modelManifestLimit) {
    throw new Error(`Staged model manifest exceeds ${modelManifestLimit} bytes: ${path}`);
  }
  return {
    id, contents,
    profile: secondary ? secondary.modeler?.profile?.id : doc.getIn(["modeler", "profile", "id"]),
    primary: scope?.primaryModelId,
  };
}

/** @param {string} source */
function plan(source) {
  /** @type {Set<string>} */
  const modelMounts = new Set();
  const entries = [...inventory(source, "", modelMounts)];
  const files = new Set(entries.filter(({ kind }) => kind === "file").map(({ path }) => path));
  const { confirmedV2, output: migrationMetadata } = metadata(source, files);
  const vault = lstatSync(join(source, ".structree"), { throwIfNoEntry: false });
  const emptyVault = vault?.isDirectory() && !entries.some(({ path }) => path.startsWith(".structree/"));
  const marker = lstatSync(join(source, v2Marker), { throwIfNoEntry: false });
  // V2 reserved .memory/.objects before publishing the native .structree layout.
  const memory = lstatSync(join(source, ".memory"), { throwIfNoEntry: false });
  const reservation = join(source, ".memory/.objects");
  const emptyMemory = memory?.isDirectory() &&
    lstatSync(reservation, { throwIfNoEntry: false })?.isDirectory() &&
    readdirSync(reservation, { withFileTypes: true }).every((entry) =>
      entry.name === ".placeholder" && entry.isFile() &&
      lstatSync(join(reservation, entry.name)).size === 0);
  const managedContent = [...files].some((path) => {
    const route = sourceRoute(path);
    return route.nativeRecord || (!route.mount && route.graphRecord);
  });
  if (!(confirmedV2 || emptyVault || emptyMemory || marker?.isDirectory() || marker?.isFile() ||
    modelMounts.size || managedContent)) {
    throw new Error("No v2 project found: " + source);
  }
  /** @type {Map<string, Entry>} */
  const output = new Map();
  /** @type {Map<string, string>} */
  const identities = new Map();
  /** @type {Map<string, ReturnType<typeof readModel>>} */
  const models = new Map();
  /** @param {string} key @param {string} path */
  function reserve(key, path) {
    const previous = identities.get(key);
    if (previous) throw new Error(`Conflict: ${previous} and ${path}`);
    identities.set(key, path);
  }
  /** @param {string} target @param {Entry} entry */
  function add(target, entry) {
    reserve("file:" + target, entry.path);
    output.set(target, entry);
  }

  for (const path of files) {
    const match = eligibleModelManifest(path);
    if (!match || !modelMounts.has(match[1])) continue;
    const model = readModel(source, path, match[2]);
    add(`models/${model.id}/model.yaml`, { path, kind: "file", contents: model.contents });
    models.set(match[1], model);
  }
  const main = models.get(".diagram");
  for (const [directory, model] of models) {
    if (model !== main && (!main || model.primary !== main.id)) {
      throw new Error("Missing or mismatched primary model: " + directory);
    }
  }

  for (const { path, contents } of migrationMetadata) {
    add(path, { path, kind: "file", contents });
  }
  for (const entry of entries) {
    const { path, kind } = entry;
    if (kind !== "file") {
      add(path, entry);
      continue;
    }
    if (metadataPaths.includes(path)) continue;
    const route = sourceRoute(path, modelMounts);
    const { mount, relative, graph, legacy, record, recordDepth, graphRecord, nativeRecord, presentation } = route;
    const model = mount ? models.get(mount) : main;
    if (model && mount && relative === ".local.yaml") continue;
    if (presentation || (mount && model && relative === ".gitignore")) {
      if (!model) throw new Error("No manifest for " + path);
      add(`models/${model.id}/${relative}`, entry);
    } else if (graphRecord) {
      if (mount && !model) throw new Error("No manifest for " + path);
      const [, collection, ...rest] = relative.split("/");
      if (!collection || !rest.length) throw new Error("Invalid graph path: " + path);
      const doc = documentAt(source, path);
      const id = doc.get("id");
      if (typeof id !== "string" || !id) throw new Error("Missing graph ID: " + path);
      const type = doc.get("type");
      const target = graph ?? legacyRoute(collection, type, model?.profile);
      let contents;
      if (legacy && collection !== "annotations" && typeof type === "string" && !type.includes(":")) {
        const system = typeof model?.profile === "string" ? model.profile : "universal";
        doc.set("type", `${system}:${type}`);
        contents = /\.json$/i.test(path) ? JSON.stringify(doc, null, 2) + "\n" : doc.toString();
      }
      const identityKind = target === "shared/annotations" ? "nodes" : basename(target);
      reserve(`${identityKind}:${id}`, path);
      add(`objects/graph/${target}/${rest.join("/")}`, { ...entry, contents });
    } else if (nativeRecord) {
      add(`objects/${record}/${relative.split("/").slice(recordDepth).join("/")}`, entry);
    } else {
      add(path, entry);
    }
  }
  for (const [target, entry] of output) {
    for (let parent = dirname(target); parent !== "."; parent = dirname(parent)) {
      const other = output.get(parent);
      if (other && other.kind !== "directory") throw new Error(`Conflict: ${other.path} and ${entry.path}`);
    }
  }
  return output;
}

// The standalone tool has no catalog of external vaults. Absence of the
// coordinator schema is evidence only in a clean, verified copy of the database.
const ownerMarker = ".object-mcp-vault-owner.json";
const sqliteMagic = Buffer.from("SQLite format 3\0");
const rollbackMagic = Buffer.from("d9d505f920a163d7", "hex");
const sqliteSidecars = ["-wal", "-shm", "-journal"];
const maxSQLiteImageBytes = 16 * 1024 * 1024;
const maxSQLiteScanBytes = 64 * 1024 * 1024;
const maxTreeEntries = 100_000;
const maxAffectedPaths = 8;

/** @param {string[]} paths */
function ownerRefusal(paths = []) {
  return new Error("VAULT_PUBLICATION_REFUSED: " + JSON.stringify({
    message: "Offline migration cannot copy or move owned or unverifiable storage. Inspect affected paths before retrying.",
    affectedPaths: paths,
  }));
}

/** @param {string} parent @param {string} filename */
function affectedPath(parent, filename) {
  return relative(parent, filename).split(sep).join("/")
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, "?").slice(0, 240);
}

/** @param {number} fd @param {number} length */
function readSnapshot(fd, length) {
  const bytes = Buffer.alloc(length);
  for (let offset = 0; offset < length;) {
    const read = readSync(fd, bytes, offset, length - offset, offset);
    if (read === 0) throw ownerRefusal();
    offset += read;
  }
  return bytes;
}

/** @param {string} filename */
function possibleSidecars(filename) {
  return sqliteSidecars.map((suffix) => filename + suffix)
    .filter((sidecar) => lstatSync(sidecar, { throwIfNoEntry: false }));
}

/** @param {string} filename @param {number} fd @param {import("node:fs").BigIntStats} stat
 * @param {{ remaining: number }} budget @returns {string[]} */
function ambiguousSQLite(filename, fd, stat, budget) {
  const header = readSnapshot(fd, Number(stat.size < 100n ? stat.size : 100n));
  if (header.subarray(0, rollbackMagic.length).equals(rollbackMagic) ||
      (header.length >= 4 && (header.readUInt32BE(0) >>> 1) === (0x377f0682 >>> 1)))
    return [filename];
  if (!header.subarray(0, 14).equals(sqliteMagic.subarray(0, 14))) return [];
  const sidecars = possibleSidecars(filename);
  if (sidecars.length) return [filename, ...sidecars];
  if (header.length < 100 || !header.subarray(0, sqliteMagic.length).equals(sqliteMagic) ||
      stat.size > BigInt(Math.min(maxSQLiteImageBytes, budget.remaining))) return [filename];
  const encodedPageSize = header.readUInt16BE(16);
  const pageSize = encodedPageSize === 1 ? 65536 : encodedPageSize;
  // A WAL-mode header may be stale even without a visible WAL. Never replay or repair it.
  if (header[18] !== 1 || header[19] !== 1 || pageSize < 512 || (pageSize & (pageSize - 1)) ||
      stat.size !== BigInt(pageSize) * BigInt(header.readUInt32BE(28)) ||
      header.readUInt32BE(24) !== header.readUInt32BE(92)) return [filename];

  const size = Number(stat.size);
  budget.remaining -= size;
  const snapshot = readSnapshot(fd, size);
  if (!snapshot.subarray(0, header.length).equals(header)) return [filename];
  // No filesystem filename, writable connection, extension loading, or journal recovery.
  const db = Database.deserialize(snapshot, { readonly: true });
  try {
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;");
    const coordinator = db.query("SELECT 1 FROM main.sqlite_schema WHERE name = ? COLLATE NOCASE LIMIT 1")
      .get("object_mcp_coordination");
    if (coordinator !== null) return [filename];
    const check = db.query("PRAGMA integrity_check(1)").values();
    if (check.length !== 1 || check[0]?.[0] !== "ok") return [filename];
  } finally {
    db.close();
  }
  const finalSidecars = possibleSidecars(filename);
  return finalSidecars.length ? [filename, ...finalSidecars] : [];
}

/** @param {number} fd @param {import("node:fs").BigIntStats} info */
function mountKey(fd, info) {
  if (process.platform !== "linux") return String(info.dev);
  if (statfsSync("/proc/self/fd").type !== 0x9fa0) throw ownerRefusal();
  const mount = /^mnt_id:\s*(\d+)$/m.exec(readFileSync(`/proc/self/fdinfo/${fd}`, "utf8"))?.[1];
  if (!mount) throw ownerRefusal();
  return mount;
}

/** @param {string} path @param {boolean} directory @param {(fd: number, stat: import("node:fs").BigIntStats) => void} work */
function inspectEntry(path, directory, work) {
  const original = lstatSync(path, { bigint: true });
  if ((directory ? !original.isDirectory() : !original.isFile() || original.nlink !== 1n) ||
      realpathSync(path) !== path)
    throw ownerRefusal();
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) |
    (directory ? (constants.O_DIRECTORY ?? 0) : (constants.O_NONBLOCK ?? 0)));
  try {
    const stat = fstatSync(fd, { bigint: true });
    if (original.dev !== stat.dev || original.ino !== stat.ino ||
        (!directory && (!stat.isFile() || stat.nlink !== 1n))) throw ownerRefusal();
    work(fd, stat);
    const after = lstatSync(path, { bigint: true });
    if (stat.dev !== after.dev || stat.ino !== after.ino ||
        (!directory && (stat.size !== after.size || stat.mtimeNs !== after.mtimeNs ||
          stat.ctimeNs !== after.ctimeNs || after.nlink !== 1n)) ||
        (directory && lstatSync(join(path, ownerMarker), { throwIfNoEntry: false })))
      throw ownerRefusal();
  } finally {
    closeSync(fd);
  }
}

/** @param {string} parent @param {string} source */
function migrationGuard(parent, source) {
  let mount = "";
  let identity = "";
  inspectEntry(parent, true, (fd, stat) => {
    mount = mountKey(fd, stat);
    identity = stat.dev + ":" + stat.ino;
  });
  const original = lstatSync(source, { bigint: true });
  const ancestors = () => {
    inspectEntry(parent, true, (fd, stat) => {
      if (identity !== stat.dev + ":" + stat.ino || mount !== mountKey(fd, stat)) throw ownerRefusal();
    });
    for (let at = dirname(parent); at !== parent; at = dirname(at)) {
      inspectEntry(at, true, () => {});
      if (at === dirname(at)) break;
    }
  };
  /** @param {string} root @param {boolean} [sameSource] */
  const tree = (root, sameSource = false) => {
    /** @type {Set<string>} */
    const blocked = new Set();
    /** @param {string} route */
    const note = (route) => {
      if (blocked.size < maxAffectedPaths) blocked.add(affectedPath(parent, route));
    };
    let entries = 0;
    const budget = { remaining: maxSQLiteScanBytes };
    try {
      ancestors();
      if (sameSource) {
        const named = lstatSync(root, { bigint: true });
        if (named.dev !== original.dev || named.ino !== original.ino) throw ownerRefusal();
      }
      const pending = [root];
      while (pending.length && blocked.size < maxAffectedPaths) {
        const directory = pending.pop();
        if (directory === undefined) break;
        try {
          inspectEntry(directory, true, (fd, stat) => {
            if (mountKey(fd, stat) !== mount) throw ownerRefusal();
            const anchor = process.platform === "linux" ? "/proc/self/fd/" + fd + "/" : directory;
            const listing = opendirSync(anchor);
            try {
              for (let entry = listing.readSync(); entry; entry = listing.readSync()) {
                if (++entries > maxTreeEntries) throw ownerRefusal();
                const child = join(directory, entry.name);
                if (entry.name === ownerMarker || sqliteSidecars.some((suffix) => entry.name.endsWith(suffix))) {
                  note(child);
                } else if (entry.isDirectory()) {
                  pending.push(child);
                } else if (entry.isFile()) {
                  try {
                    inspectEntry(child, false, (file, info) => {
                      if (mountKey(file, info) !== mount) throw ownerRefusal();
                      for (const route of ambiguousSQLite(child, file, info, budget)) note(route);
                    });
                  } catch {
                    note(child);
                  }
                } else if (!entry.isSymbolicLink()) {
                  note(child);
                }
                if (blocked.size === maxAffectedPaths) break;
              }
            } finally {
              listing.closeSync();
            }
          });
        } catch {
          note(directory);
          if (entries > maxTreeEntries) break;
        }
      }
    } catch {
      note(root);
    }
    if (blocked.size) throw ownerRefusal([...blocked].sort());
  };
  /** @param {string} originalFile @param {string} destination */
  const copy = (originalFile, destination) => {
    for (let at = dirname(originalFile); at !== parent; at = dirname(at)) {
      inspectEntry(at, true, (fd, info) => {
        if (mountKey(fd, info) !== mount) throw ownerRefusal();
      });
    }
    inspectEntry(originalFile, false, (fd, info) => {
      if (mountKey(fd, info) !== mount) throw ownerRefusal();
      let affected;
      try {
        affected = ambiguousSQLite(originalFile, fd, info, { remaining: maxSQLiteImageBytes });
      } catch {
        affected = [originalFile];
      }
      if (affected.length) throw ownerRefusal(affected.map((route) => affectedPath(parent, route)));
      copyFileSync(process.platform === "linux" ? "/proc/self/fd/" + fd : originalFile, destination);
    });
  };
  return { tree, copy };
}

/** @param {string} path */
function requireAbsent(path) {
  if (lstatSync(path, { throwIfNoEntry: false })) throw new Error("Already exists: " + path);
}

/** @param {string} path @param {() => void} create */
function claimDestination(path, create) {
  try {
    create();
  } catch (error) {
    if (error instanceof Error && ["EEXIST", "EISDIR"].includes(Reflect.get(error, "code"))) {
      throw new Error("Destination path conflict: " + path);
    }
    throw error;
  }
}

/** @param {string} source @param {string} stage @param {Map<string, Entry>} output @param {(source: string, destination: string) => void} copy */
function stageOutput(source, stage, output, copy) {
  // Reuse only the same spelling. Exclusive creation lets this filesystem
  // decide whether two spellings alias, including implicit ancestor directories.
  const directories = new Set(["."]);
  /** @param {string} path */
  function directory(path) {
    if (directories.has(path)) return;
    directory(dirname(path));
    claimDestination(path, () => mkdirSync(join(stage, path), { mode: 0o700 }));
    directories.add(path);
  }
  directory("objects");
  directory("models");
  for (const [to, file] of output) {
    if (file.kind === "directory") {
      directory(to);
      continue;
    }
    directory(dirname(to));
    const destination = join(stage, to);
    if (file.kind === "link") claimDestination(to, () => symlinkSync(file.bytes, destination, "file"));
    else claimDestination(to, () => closeSync(openSync(destination, "wx", 0o600)));
  }
  // The private stage now contains only independently claimed destinations.
  // Populate regular-file claims only after admitting the complete namespace.
  for (const [to, file] of output) {
    if (file.kind !== "file") continue;
    const destination = join(stage, to);
    if (file.contents === undefined) copy(join(source, file.path), destination);
    else writeFileSync(destination, file.contents, { flag: "r+" });
  }
}

/** @param {string[]} args */
function main(args) {
  if (args.length === 1 && args[0] === "--help") return console.log(usage);
  const [input, flag] = args;
  if (!input || basename(resolve(input)) !== ".local" || args.length > 2 ||
      (flag !== undefined && flag !== "--apply")) throw new Error(usage);
  const requested = resolve(input);
  let source = requested;
  if (flag) {
    try {
      source = join(realpathSync(dirname(requested)), basename(requested));
      if (!lstatSync(source).isDirectory()) throw ownerRefusal();
    } catch {
      throw ownerRefusal([".local"]);
    }
  } else if (!lstatSync(source).isDirectory()) {
    throw new Error("Expected a real directory: " + source);
  }
  const target = source + ".v3";
  const backup = source + ".old";
  requireAbsent(backup);
  requireAbsent(target);
  let guard;
  if (flag) {
    try {
      guard = migrationGuard(dirname(source), source);
    } catch {
      throw ownerRefusal([".local"]);
    }
  }
  guard?.tree(source, true);
  const output = plan(source);
  if (!guard) {
    for (const [to, file] of output) console.log(`${file.path} -> ${to}`);
    console.log("Dry run: %d files. --apply backs up to %s and replaces %s.", output.size, backup, source);
    return;
  }
  guard.tree(source, true);
  requireAbsent(backup);
  requireAbsent(target);
  const stage = mkdtempDisposableSync(source + ".stage-");
  let staged = false;
  try {
    stageOutput(source, stage.path, output, guard.copy);
    guard.tree(source, true);
    guard.tree(stage.path);
    requireAbsent(backup);
    requireAbsent(target);
    renameSync(stage.path, target);
    staged = true;
  } finally {
    if (!staged) {
      guard.tree(stage.path);
      stage.remove();
    }
  }
  // Portable rename checks assume exclusive offline access; they cannot exclude an outside writer
  // inserting an empty destination between lstat and rename.
  requireAbsent(backup);
  guard.tree(source, true);
  guard.tree(target);
  renameSync(source, backup);
  try {
    requireAbsent(source);
    guard.tree(target);
    renameSync(target, source);
  } catch (error) {
    try {
      requireAbsent(source);
      guard.tree(backup, true);
      renameSync(backup, source);
    } catch {
      throw new Error(`Activation and rollback failed. Keep writers stopped. Original: ${backup}; staged: ${target}`);
    }
    throw error;
  }
  console.log("Migrated %d files to %s. Original preserved at %s.", output.size, source, backup);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Migration failed");
  process.exitCode = 1;
}
