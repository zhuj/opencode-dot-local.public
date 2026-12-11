import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Bounds, ModelDocument, Operation, Profile } from "#diagram/contracts.js";
import { applyOperations, parseDocument, validateDocument } from "#diagram/domain.js";
import { nodePortLayoutBounds } from "#diagram/port-geometry.js";
import { portsForView } from "#diagram/port-placement.js";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const compare = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const clone = <T>(value: T): T => structuredClone(value);
const intersects = (a: Bounds, b: Bounds) =>
  a.x < b.x + b.width + 20 &&
  a.x + a.width > b.x - 20 &&
  a.y < b.y + b.height + 20 &&
  a.y + a.height > b.y - 20;
const usage = `Usage: bun scripts/prepare-schematic-incremental.ts --input model.json --profile profile.json
  --view VIEW --seed-plan plan.json --output-directory /private/incremental

Applies a previously measured complete layout in memory, then prepares deterministic local edits.
Run benchmark-schematic.ts on each generated model/profile pair with both engine checkouts.
The manifest contains only hashes, counts, and scenario descriptions. Model/profile/worker files
contain the complete private graph; choose a private output directory. Source inputs are never changed.`;

async function main(args: string[]) {
  const values = new Map<string, string>(),
    known = new Set(["input", "profile", "view", "seed-plan", "output-directory"]);
  for (let index = 0; index < args.length; index += 2) {
    const argument = args[index],
      value = args[index + 1];
    if (
      !argument?.startsWith("--") ||
      value === undefined ||
      !known.has(argument.slice(2)) ||
      values.has(argument.slice(2))
    )
      throw new Error(usage);
    values.set(argument.slice(2), value);
  }
  const required = (key: string) => {
    const value = values.get(key);
    if (!value) throw new Error(usage);
    return value;
  };
  const inputValue = JSON.parse(await readFile(required("input"), "utf8"));
  const profileValue = JSON.parse(await readFile(required("profile"), "utf8"));
  const original: ModelDocument = inputValue.document ?? inputValue,
    originalProfile: Profile = profileValue.profile ?? profileValue;
  const seedPlan = JSON.parse(await readFile(required("seed-plan"), "utf8")) as {
    operations: Operation[];
  };
  const base = seedPlan.operations.length
    ? applyOperations(original, originalProfile, seedPlan.operations)
    : clone(original);
  const viewId = required("view"),
    view = base.views[viewId],
    directory = path.resolve(required("output-directory"));
  if (!view) throw new Error("A saved view is required.");
  if (validateDocument(base, originalProfile).some((issue) => issue.severity === "error"))
    throw new Error("The seed layout must produce a valid document.");
  const edges = Object.values(view.edges).sort(compare),
    nodes = Object.values(view.nodes).sort(compare);
  if (!edges.length || !nodes.length)
    throw new Error("The saved view must contain nodes and edges.");
  const sourceCounts = new Map<string, number>(),
    incidentCounts = new Map<string, number>();
  for (const edge of edges) {
    sourceCounts.set(edge.sourceOccurrenceId, (sourceCounts.get(edge.sourceOccurrenceId) ?? 0) + 1);
    for (const id of [edge.sourceOccurrenceId, edge.targetOccurrenceId])
      incidentCounts.set(id, (incidentCounts.get(id) ?? 0) + 1);
  }
  const groupMap = new Map<string, typeof edges>();
  for (const edge of edges) {
    const relationship = base.relationships[edge.relationshipId];
    if (!relationship) continue;
    const key = JSON.stringify([
      edge.sourceOccurrenceId,
      relationship.type,
      relationship.label ?? "",
      relationship.sourcePortId,
    ]);
    const group = groupMap.get(key) ?? [];
    group.push(edge);
    groupMap.set(key, group);
  }
  const family = [...groupMap.values()].find((group) => group.length >= 2),
    selectedEdge = family?.at(-1) ?? edges[0];
  if (!selectedEdge) throw new Error("A visible relationship is required.");
  const relationship = base.relationships[selectedEdge.relationshipId],
    source = view.nodes[selectedEdge.sourceOccurrenceId];
  if (!relationship || !source) throw new Error("A visible source and relationship are required.");
  const sourceEntity = base.entities[source.entityId];
  if (!sourceEntity) throw new Error("A visible source entity is required.");
  type Scenario = {
    document: ModelDocument;
    profile: Profile;
    description: string;
    changedNodes: number;
    changedEdges: number;
  };
  const scenarios = new Map<string, Scenario>(),
    skipped: Record<string, string> = {};
  const add = (
    name: string,
    document: ModelDocument,
    profile: Profile,
    description: string,
    changedNodes = 0,
    changedEdges = 0,
  ) => {
    try {
      parseDocument(document);
    } catch {
      skipped[name] = "Fixture rejected by structural schema validation.";
      return;
    }
    const errors = validateDocument(document, profile).filter(
      (issue) => issue.severity === "error",
    );
    if (errors.length) {
      skipped[name] =
        `Fixture rejected by document validation (${[...new Set(errors.map((issue) => issue.code))].join(", ")}).`;
      return;
    }
    scenarios.set(name, { document, profile, description, changedNodes, changedEdges });
  };
  add(
    "unchanged",
    clone(base),
    clone(originalProfile),
    "Previously applied complete layout; no edit.",
  );
  const moved =
    nodes.find((node) => sourceCounts.get(node.id) === 1 && incidentCounts.get(node.id) === 3) ??
    nodes.find((node) => sourceCounts.get(node.id) === 1) ??
    nodes.find((node) => incidentCounts.has(node.id));
  if (moved) {
    const document = clone(base),
      occurrence = document.views[viewId]?.nodes[moved.id];
    if (occurrence) {
      occurrence[view.layout?.direction === "down" ? "x" : "y"] += 24;
      add(
        "move-node",
        document,
        clone(originalProfile),
        "One connected node moved 24 units across the hierarchy axis.",
        1,
      );
    }
  }
  const titled = clone(base),
    titledEdge = titled.relationships[selectedEdge.relationshipId];
  if (titledEdge) {
    titledEdge.label = `${titledEdge.label ?? ""} [benchmark]`;
    add(
      "edge-title",
      titled,
      clone(originalProfile),
      "One edge receives a different authored title; a shared endpoint family is preferred.",
      0,
      1,
    );
  }
  const typed = clone(base),
    typedProfile = clone(originalProfile),
    typedEdge = typed.relationships[selectedEdge.relationshipId];
  const previousType = originalProfile.edgeTypes.find((type) => type.id === relationship.type);
  if (typedEdge && previousType) {
    let id = "benchmark-edge-type",
      suffix = 1;
    while (typedProfile.edgeTypes.some((type) => type.id === id))
      id = `benchmark-edge-type-${suffix++}`;
    typedProfile.edgeTypes.push({ ...clone(previousType), id, label: "Benchmark edge" });
    typedEdge.type = id;
    for (const [entityId, portId] of [
      [typedEdge.sourceId, typedEdge.sourcePortId],
      [typedEdge.targetId, typedEdge.targetPortId],
    ]) {
      if (!entityId || !portId) continue;
      const entity = typed.entities[entityId];
      const port = entity?.ports?.find((value) => value.id === portId);
      if (port?.edgeTypes && !port.edgeTypes.includes(id)) port.edgeTypes.push(id);
      const definition = typedProfile.nodeTypes
        .find((type) => type.id === entity?.type)
        ?.ports?.find((value) => value.id === portId);
      if (definition?.edgeTypes && !definition.edgeTypes.includes(id))
        definition.edgeTypes.push(id);
    }
    add(
      "edge-type",
      typed,
      typedProfile,
      "One edge changes to a compatible cloned type; its endpoint schema allowlists admit that type.",
      0,
      1,
    );
  }
  const renamed = clone(base),
    renamedPort = renamed.entities[source.entityId]?.ports?.find(
      (port) => port.id === relationship.sourcePortId,
    );
  if (renamedPort) {
    renamedPort.label += " extended benchmark name";
    add(
      "port-label",
      renamed,
      clone(originalProfile),
      "One source slot name and envelope change; still valid routes may be reused.",
      1,
    );
  } else skipped["port-label"] = "The selected source has no named port.";

  const placed = portsForView(base, originalProfile, view);
  const envelopes = nodes.map((node) => nodePortLayoutBounds(node, placed.get(node.id)));
  let obstacleBounds: Bounds | undefined;
  for (const edge of edges) {
    const bends = edge.routingPoints ?? [];
    for (let index = 1; index < bends.length; index++) {
      const a = bends[index - 1],
        b = bends[index];
      if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 200) continue;
      for (const ratio of [0.5, 0.25, 0.75]) {
        const bounds = {
          x: a.x + (b.x - a.x) * ratio - 48,
          y: a.y + (b.y - a.y) * ratio - 32,
          width: 96,
          height: 64,
        };
        if (envelopes.some((envelope) => intersects(bounds, envelope))) continue;
        obstacleBounds = bounds;
        break;
      }
      if (obstacleBounds) break;
    }
    if (obstacleBounds) break;
  }
  if (obstacleBounds) {
    const document = clone(base),
      targetView = document.views[viewId];
    let id = "benchmark-obstacle",
      suffix = 1;
    while (document.entities[id] || targetView?.nodes[id]) id = `benchmark-obstacle-${suffix++}`;
    document.entities[id] = { ...clone(sourceEntity), id, label: "Benchmark obstacle", ports: [] };
    if (targetView) targetView.nodes[id] = { id, entityId: id, ...obstacleBounds };
    add(
      "new-obstacle",
      document,
      clone(originalProfile),
      "One isolated node occupies an existing route corridor without overlapping any prior node envelope.",
      1,
    );
  } else skipped["new-obstacle"] = "No existing route has a suitable clear segment.";

  await mkdir(directory, { recursive: true });
  const manifest = {
    originalModelSha256: hash(original),
    originalProfileSha256: hash(originalProfile),
    seedPlanSha256: hash(seedPlan),
    baseModelSha256: hash(base),
    selectedNodeIncidentEdges: moved ? (incidentCounts.get(moved.id) ?? 0) : 0,
    sharedFamilySize: family?.length ?? 1,
    skipped,
    scenarios: {} as Record<string, unknown>,
  };
  for (const [name, value] of scenarios) {
    await writeFile(path.join(directory, `${name}.model.json`), JSON.stringify(value.document));
    await writeFile(path.join(directory, `${name}.profile.json`), JSON.stringify(value.profile));
    await writeFile(
      path.join(directory, `${name}.worker.json`),
      JSON.stringify({ document: value.document, profile: value.profile, viewId }),
    );
    const selected = value.document.views[viewId];
    manifest.scenarios[name] = {
      description: value.description,
      modelSha256: hash(value.document),
      profileSha256: hash(value.profile),
      nodes: Object.keys(selected?.nodes ?? {}).length,
      edges: Object.keys(selected?.edges ?? {}).length,
      changedNodes: value.changedNodes,
      changedEdges: value.changedEdges,
    };
  }
  await writeFile(path.join(directory, "fixture-manifest.json"), JSON.stringify(manifest, null, 2));
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
}

if (import.meta.main) {
  await main(process.argv.slice(2));
}
