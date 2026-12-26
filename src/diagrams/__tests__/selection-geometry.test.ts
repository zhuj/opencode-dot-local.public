import assert from "node:assert/strict";
import test from "node:test";
import type { DiagramView, ModelDocument, ViewLayoutSettings } from "../contracts.js";
import { archimateProfile } from "../packs/archimate.js";
import { selectionGeometry } from "../selection-geometry.js";
import { typedLayoutContext } from "../typed-layout/context.js";

type NodeInput = readonly [string, number, number, number, number, string?];
type Arc = readonly [string, string, string?];

function context(
  inputs: Record<string, NodeInput>,
  arcs: readonly Arc[] = [],
  layout?: ViewLayoutSettings,
) {
  const view: DiagramView = {
    id: "main",
    name: "Main",
    nodes: {},
    edges: {},
    ...(layout && { layout }),
  };
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "selection-test",
    name: "Selection test",
    revision: 0,
    profile: { id: archimateProfile.id, version: archimateProfile.version },
    entities: {},
    relationships: {},
    views: { [view.id]: view },
  };
  for (const [id, [type, x, y, width, height, entityId = `entity-${id}`]] of Object.entries(
    inputs,
  )) {
    document.entities[entityId] = { id: entityId, type, label: entityId, properties: {} };
    view.nodes[id] = { id, entityId, x, y, width, height };
  }
  for (const [index, [source, target, type = "triggering"]] of arcs.entries()) {
    const sourceId = view.nodes[source]?.entityId;
    const targetId = view.nodes[target]?.entityId;
    assert.ok(sourceId && targetId);
    const id = `relationship-${index}`;
    document.relationships[id] = { id, type, sourceId, targetId, properties: {} };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: source,
      targetOccurrenceId: target,
    };
  }
  return typedLayoutContext(document, archimateProfile, view.id);
}

test("sizes selected same-kind occurrences to independent width and height maxima", () => {
  const layout = context({
    wide: ["process", 5, 15, 140, 30, "reused-process"],
    tall: ["process", 200, 25, 60, 80, "reused-process"],
    other: ["function", 400, 35, 75, 45],
    unselected: ["process", 550, 100, 300, 150],
  });

  const result = selectionGeometry(layout, ["wide", "other", "tall"], "size-peers");

  assert.deepEqual(result, {
    wide: { x: 5, y: 15, width: 140, height: 80 },
    tall: { x: 200, y: 25, width: 140, height: 80 },
    other: { x: 400, y: 35, width: 75, height: 45 },
  });
});

test("aligns explicit domains and shared behavior in bands across aspect columns", () => {
  const layout = context(
    {
      actor: ["businessActor", 80, 140, 140, 50],
      object: ["businessObject", 220, 210, 80, 30],
      role: ["role", 230, 140, 40, 45],
      process: ["process", 350, 70, 100, 65],
      data: ["dataObject", 410, 230, 125, 50],
      app: ["applicationInterface", 440, 170, 60, 54],
      tech: ["technologyInterface", 20, 180, 50, 30],
      sharedService: ["service", 280, 140, 100, 40],
      freeEvent: ["event", 20, 225, 75, 30],
      unselected: ["businessObject", -900, -900, 400, 400],
    },
    [
      ["actor", "role", "assignment"],
      ["role", "process", "assignment"],
      ["process", "sharedService", "realization"],
      ["app", "sharedService", "assignment"],
    ],
  );
  const selected = [
    "actor",
    "object",
    "process",
    "data",
    "app",
    "tech",
    "sharedService",
    "freeEvent",
  ];

  const result = selectionGeometry(layout, selected, "align-domains");

  const { actor, object, process, data, app, tech, sharedService, freeEvent } = result;
  assert.ok(actor && object && process && data && app && tech && sharedService && freeEvent);
  assert.deepEqual(Object.keys(result).sort(), [...selected].sort());
  assert.deepEqual(object, { x: 20, y: 70, width: 80, height: 30 });
  assert.equal(process.y, object.y);
  assert.equal(actor.y, object.y);
  assert.equal(app.y, data.y);
  assert.ok(data.y >= process.y + process.height);
  assert.ok(tech.y >= app.y + app.height);
  assert.ok(Math.min(sharedService.y, freeEvent.y) >= tech.y + tech.height);
  assert.equal(data.x, object.x);
  assert.equal(process.x, sharedService.x);
  assert.equal(process.x, freeEvent.x);
  assert.equal(actor.x, app.x);
  assert.equal(actor.x, tech.x);
  assert.ok(process.x >= data.x + data.width);
  assert.ok(actor.x >= process.x + process.width);
  assert.ok(
    sharedService.y + sharedService.height <= freeEvent.y ||
      freeEvent.y + freeEvent.height <= sharedService.y,
  );
});

const alignmentSpacing = [
  {
    name: "a minimum larger than saved band spacing",
    saved: { minimumNodeDistance: 96, spacing: 55 },
    gap: 96,
    bandGap: 96,
  },
  {
    name: "preferred saved band spacing",
    saved: { minimumNodeDistance: 48, spacing: 110 },
    gap: 48,
    bandGap: 110,
  },
  { name: "default spacing", saved: {}, gap: 40, bandGap: 72 },
] satisfies { name: string; saved: ViewLayoutSettings; gap: number; bandGap: number }[];

for (const { name, saved, gap, bandGap } of alignmentSpacing) {
  test(`align-domains respects ${name}`, () => {
    const layout = context(
      {
        object: ["businessObject", 20, 10, 60, 30],
        product: ["product", 20, 90, 50, 40],
        actor: ["businessActor", 200, 10, 80, 60],
        data: ["dataObject", 200, 210, 55, 45],
      },
      [],
      saved,
    );

    const { object, product, actor, data } = selectionGeometry(
      layout,
      ["object", "product", "actor", "data"],
      "align-domains",
    );

    assert.ok(object && product && actor && data);
    assert.equal(product.y - (object.y + object.height), gap, "sibling gap");
    assert.equal(actor.x - (object.x + object.width), gap, "aspect column gap");
    assert.equal(data.y - (product.y + product.height), bandGap, "domain band gap");
  });
}

const chainNodes = {
  a: ["process", 120, 150, 100, 25],
  b: ["process", 30, 75, 50, 75],
  c: ["event", 300, 20, 65, 45],
} satisfies Record<string, NodeInput>;
const chain = [
  ["a", "b"],
  ["b", "c"],
] as const;

test("straightens only selected Triggering occurrences rightward by default", () => {
  const layout = context({ ...chainNodes, outside: ["process", -900, -900, 100, 80] }, [
    ...chain,
    ["a", "c", "flow"],
    ["b", "outside"],
  ]);

  const result = selectionGeometry(layout, ["c", "a", "b"], "straighten-path");

  assert.deepEqual(result, {
    a: { x: 30, y: 45, width: 100, height: 25 },
    b: { x: 170, y: 20, width: 50, height: 75 },
    c: { x: 260, y: 35, width: 65, height: 45 },
  });
});

test("straightens upward with saved reverse order and gap for uneven rectangles", () => {
  const layout = context(chainNodes, chain, {
    direction: "down",
    relationDirection: "reverse",
    minimumNodeDistance: 13,
  });

  const result = selectionGeometry(layout, ["b", "a", "c"], "straighten-path");

  assert.deepEqual(result, {
    a: { x: 30, y: 166, width: 100, height: 25 },
    b: { x: 55, y: 78, width: 50, height: 75 },
    c: { x: 47.5, y: 20, width: 65, height: 45 },
  });
});

const invalidChains = [
  { name: "parallel", arcs: [["a", "b"], ...chain], message: /ambiguous/i },
  { name: "forked", arcs: [["a", "c"], ...chain], message: /fork/i },
  {
    name: "merged",
    arcs: [
      ["a", "b"],
      ["c", "b"],
    ],
    message: /merge/i,
  },
  {
    name: "disconnected",
    arcs: [
      ["a", "b"],
      ["b", "c", "flow"],
    ],
    message: /disconnect/i,
  },
  { name: "cyclic", arcs: [...chain, ["c", "a"]], message: /cycl/i },
  { name: "self-loop", arcs: [...chain, ["c", "c"]], message: /cycl/i },
  {
    name: "cycle beside a separate occurrence",
    arcs: [
      ["b", "c"],
      ["c", "b"],
    ],
    message: /cycl/i,
  },
] satisfies { name: string; arcs: Arc[]; message: RegExp }[];

for (const { name, arcs, message } of invalidChains) {
  test(`refuses a ${name} Triggering selection`, () => {
    const layout = context(chainNodes, arcs);

    assert.throws(() => selectionGeometry(layout, ["a", "b", "c"], "straighten-path"), message);
  });
}

test("refuses to straighten a single occurrence", () => {
  const layout = context(chainNodes, chain);

  assert.throws(() => selectionGeometry(layout, ["a"], "straighten-path"), /at least two/i);
});

for (const action of ["size-peers", "align-domains", "straighten-path"] as const) {
  test(`${action} leaves the layout context and selection untouched`, () => {
    const layout = context(chainNodes, chain);
    const selected = Object.freeze(["a", "b", "c"]);
    const before = structuredClone(layout);

    const result = selectionGeometry(layout, selected, action);
    assert.ok(result.a);
    result.a.x += 1;

    assert.deepEqual(layout, before);
    assert.deepEqual(selected, ["a", "b", "c"]);
  });
}
