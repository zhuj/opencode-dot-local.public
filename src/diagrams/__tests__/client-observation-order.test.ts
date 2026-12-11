import assert from "node:assert/strict";
import test from "node:test";
import {
  ChangeBoundsOperation,
  ChangeRoutingPointsOperation,
  CompoundOperation,
} from "@eclipse-glsp/protocol";
import { type DisplayedVersion, guardedArgs } from "../client/bend-gesture.js";
import { type GeometryElement, OptimisticGeometry } from "../client/optimistic-geometry.js";

function graph(
  revision: number,
  checksum: string,
  x = 0,
  publication: Pick<DisplayedVersion, "projectionGeneration" | "projectionEpoch"> = {},
): GeometryElement {
  return {
    id: "view:main",
    type: "graph",
    args: { modelId: "model", viewId: "main", domainRevision: revision, checksum, ...publication },
    children: [
      {
        id: "node:a",
        type: "node:platform:topic",
        args: { entityId: "a" },
        position: { x, y: 0 },
        size: { width: 100, height: 40 },
      },
    ],
  };
}
const version = (
  revision: number,
  checksum: string,
  projectionGeneration: number,
  projectionEpoch = "database-a",
): DisplayedVersion => ({ revision, checksum, projectionGeneration, projectionEpoch });
const graphAt = (at: DisplayedVersion, x = 0): GeometryElement =>
  graph(at.revision, at.checksum, x, at);
const move = (at: DisplayedVersion, x: number) => ({
  ...ChangeBoundsOperation.create([
    { elementId: "node:a", newPosition: { x, y: 0 }, newSize: { width: 100, height: 40 } },
  ]),
  args: guardedArgs(at),
});

test("an unrelated graph delta cannot promote retained optimistic positions into authoritative geometry", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    before = version(1, "a", 1),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("local", move(before, 75), root);
  geometry.render(root);
  assert.equal(root.children![0].position!.x, 75);
  const added: GeometryElement = {
    id: "node:b",
    type: "node:platform:topic",
    args: { entityId: "b" },
    position: { x: 200, y: 0 },
    size: { width: 100, height: 40 },
  };
  root.children = [...root.children!, added];
  Object.assign(root.args!, { domainRevision: 2, checksum: "b", projectionGeneration: 2 });
  assert(geometry.receiveModel(root, {}, new Set([added.id])));
  assert.equal(root.children![0].position!.x, 75, "local overlay survives the unrelated insertion");
  geometry.failed("local");
  geometry.render(root);
  assert.equal(
    root.children![0].position!.x,
    0,
    "failed local write restores the actual backend position",
  );
  assert.equal(root.children![1].position!.x, 200, "new subtree remains authoritative");
});

test("unsent geometry tail batches latest node and edge positions while preserving independent caption metadata", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    before = version(1, "a", 1),
    root = graphAt(before);
  root.children = [
    ...root.children!,
    ...["ab", "ac"].map((id) => ({
      id: `edge:${id}`,
      type: "edge:flow",
      args: { relationshipId: id },
      routingPoints: [],
    })),
  ];
  geometry.receiveModel(root, {});
  assert.equal(geometry.enqueue("sent", move(before, 5), root), "sent");
  assert.equal(geometry.next()?.id, "sent");
  assert.equal(geometry.enqueue("tail", move(before, 10), root), "tail");
  assert.equal(geometry.enqueue("superseded", move(before, 20), root), "tail");
  for (const [id, ratio] of [
    ["ab", 0.25],
    ["ac", 0.75],
  ] as const) {
    const operation = {
      ...ChangeRoutingPointsOperation.create([
        { elementId: `edge:${id}`, newRoutingPoints: [{ x: 40, y: 50 }] },
      ]),
      args: { ...guardedArgs(before), labelRatio: ratio, labelOffset: 10 },
    };
    assert.equal(geometry.enqueue(`route-${id}`, operation, root), "tail");
  }
  assert.equal(geometry.count, 2, "one sent write and one compact queued batch");
  assert.equal(geometry.next(), undefined, "a sent request is never rewritten or bypassed");
  geometry.applied("sent", "a", version(2, "b", 2));
  const next = geometry.next()!;
  assert.equal(next.id, "tail");
  assert.deepEqual(next.operation.args, {
    expectedRevision: 2,
    expectedChecksum: "b",
    clientMutationId: "tail",
    labelRatio: 0.75,
    labelOffset: 10,
  });
  assert(CompoundOperation.is(next.operation));
  const bounds = next.operation.operationList.find(ChangeBoundsOperation.is)!;
  assert.equal(bounds.newBounds[0].newPosition!.x, 20);
  const routes = next.operation.operationList.filter(ChangeRoutingPointsOperation.is);
  assert.deepEqual(
    routes.map((route) => [route.newRoutingPoints[0].elementId, route.args?.labelRatio]),
    [
      ["edge:ab", 0.25],
      ["edge:ac", 0.75],
    ],
  );
});

test("coalesced caption moves retain curve basis, but a later legacy placement removes it", () => {
  const before = version(1, "a", 1);
  const root = graphAt(before);
  const edge: GeometryElement = {
    id: "edge:ab",
    type: "edge:flow",
    routingPoints: [],
    args: { relationshipId: "ab", labelAlignment: "tangent", labelBackground: "box" },
  };
  root.children = [...(root.children ?? []), edge];
  const geometry = new OptimisticGeometry("model", "main");
  geometry.receiveModel(root, {});
  geometry.enqueue("sent", move(before, 5), root);
  assert.equal(geometry.next()?.id, "sent");
  const route = ChangeRoutingPointsOperation.create([{ elementId: edge.id, newRoutingPoints: [] }]);
  const args = { ...guardedArgs(before), labelSegment: 0, labelRatio: 0.4, labelOffset: 4 };
  geometry.enqueue("curve", { ...route, args: { ...args, labelBasis: "curve" } }, root);
  geometry.enqueue("bend", { ...route, args: guardedArgs(before) }, root);
  geometry.render(root);
  assert.equal(edge.args?.labelBasis, "curve");
  geometry.enqueue("plain", { ...route, args }, root);
  geometry.render(root);
  assert.equal(edge.args?.labelBasis, undefined);
  assert.equal(edge.args?.labelAlignment, "tangent");
  assert.equal(edge.args?.labelBackground, "box");
  geometry.applied("sent", before.checksum, version(2, "b", 2));
  const next = geometry.next();
  assert(next && ChangeRoutingPointsOperation.is(next.operation));
  assert.equal(next.operation.args?.labelBasis, undefined);
});

test("graph projections reject older revisions and queued older observations at the same revision", () => {
  const geometry = new OptimisticGeometry("model", "main");
  const older = {},
    newer = {};
  geometry.received(older);
  geometry.received(newer);
  assert(geometry.receiveModel(graph(4, "newer", 20), newer));
  assert.equal(geometry.receiveModel(graph(4, "older", 10), older), false);
  assert.equal(geometry.receiveModel(graph(3, "previous", 0), {}), false);
});

test("a committed graph received before its acknowledgement still settles the optimistic overlay", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    base = graph(1, "base");
  geometry.receiveModel(base, {});
  const move = {
    ...ChangeBoundsOperation.create([
      { elementId: "node:a", newPosition: { x: 10, y: 0 }, newSize: { width: 100, height: 40 } },
    ]),
    args: { expectedRevision: 1, expectedChecksum: "base" },
  };
  geometry.enqueue("local", move, base);
  geometry.next();
  geometry.receiveModel(graph(2, "committed", 10), {});
  assert.equal(geometry.count, 1);
  geometry.applied("local", "base", { revision: 2, checksum: "committed" });
  assert.equal(geometry.count, 0);
});

test("a higher publication accepts a lower-revision repair even when its GLSP command runs late", () => {
  const geometry = new OptimisticGeometry("model", "main");
  const repaired = {},
    optimistic = {};
  geometry.received(repaired);
  geometry.received(optimistic);
  assert(geometry.receiveModel(graphAt(version(4, "optimistic", 10), 40), optimistic));
  const restored = graphAt(version(3, "confirmed", 11), 30);
  assert(geometry.receiveModel(restored, repaired));
  assert.equal(restored.children?.[0].position?.x, 30);
  assert.equal(geometry.receiveModel(graphAt(version(4, "optimistic", 10), 40), {}), false);
  assert.deepEqual(geometry.versionForGuards(3, "confirmed"), version(3, "confirmed", 11));
});

test("own acknowledgements preserve publication metadata while emitting only domain write guards", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    before = version(1, "base", 10),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 1,
    expectedChecksum: "base",
    clientMutationId: "first",
  });
  geometry.enqueue("second", move(before, 20), root);
  assert(geometry.applied("first", "base", version(2, "first-write", 11)));
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 2,
    expectedChecksum: "first-write",
    clientMutationId: "second",
  });
  assert(geometry.applied("second", "first-write", version(3, "second-write", 12)));
  assert.deepEqual(geometry.rebaseVersion(before), version(3, "second-write", 12));
  geometry.receiveModel(graphAt(version(3, "second-write", 12), 20), {});
  assert.equal(geometry.count, 0);
});

test("repair invalidates applied geometry and dependent queued gestures without replaying old guards", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(1, "base", 1),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.applied("first", "base", version(2, "optimistic", 2));
  geometry.enqueue("dependent", move(before, 20), root);
  geometry.render(root);
  assert.equal(root.children?.[0].position?.x, 20);

  const restoredVersion = version(1, "base", 3),
    restored = graphAt(restoredVersion);
  assert(geometry.receiveModel(restored, {}));
  assert.equal(resets, 1);
  assert.equal(geometry.count, 0);
  assert.equal(geometry.next(), undefined);
  assert.equal(restored.children?.[0].position?.x, 0);
  assert.deepEqual(geometry.rebaseVersion(restoredVersion), restoredVersion);
  assert.deepEqual(geometry.rebaseVersion({ revision: 1, checksum: "base" }), restoredVersion);
  assert.equal(geometry.applied("first", "base", version(2, "optimistic", 2)), false);

  geometry.enqueue("fresh", move(restoredVersion, 30), restored);
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 1,
    expectedChecksum: "base",
    clientMutationId: "fresh",
  });
  assert(geometry.applied("fresh", "base", version(2, "fresh-write", 4)));
  assert.deepEqual(geometry.rebaseVersion(restoredVersion), version(2, "fresh-write", 4));
});

test("a late old-generation receipt cannot resurrect geometry after a repair received before that receipt", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(1, "base", 1),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.enqueue("dependent", move(before, 20), root);
  // The transient optimistic model was never rendered. Only its late receipt
  // establishes that this newer publication restored an earlier domain state.
  const restoredVersion = version(1, "base", 3),
    restored = graphAt(restoredVersion);
  geometry.receiveModel(restored, {});
  assert.equal(resets, 0);
  assert(geometry.applied("first", "base", version(2, "optimistic", 2)));
  geometry.render(restored);
  assert.equal(resets, 1);
  assert.equal(geometry.count, 0);
  assert.equal(geometry.next(), undefined);
  assert.equal(restored.children?.[0].position?.x, 0);
  assert.deepEqual(geometry.rebaseVersion(restoredVersion), restoredVersion);
});

test("same-revision native publications keep pending edits on their original checksum guards", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(1, "base", 1),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("queued", move(before, 10), root);
  assert(geometry.receiveModel(graphAt(version(1, "native-change", 2), 5), {}));
  assert.equal(resets, 0);
  assert.equal(geometry.count, 1);
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 1,
    expectedChecksum: "base",
    clientMutationId: "queued",
  });
  assert.deepEqual(geometry.rebaseVersion(before), before);
});

test("republishing identical domain state before a queued write preserves its own acknowledgement chain", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    before = version(1, "base", 1),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  const republished = version(1, "base", 2),
    refreshed = graphAt(republished);
  geometry.receiveModel(refreshed, {});
  geometry.enqueue("second", move(republished, 20), refreshed);
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 1,
    expectedChecksum: "base",
    clientMutationId: "first",
  });
  geometry.applied("first", "base", version(2, "first-write", 3));
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 2,
    expectedChecksum: "first-write",
    clientMutationId: "second",
  });
  geometry.applied("second", "first-write", version(3, "second-write", 4));
  assert.deepEqual(geometry.rebaseVersion(before), version(3, "second-write", 4));
});

test("a repair without pending geometry still pairs invalidation with an empty-queue notification", () => {
  const events: (number | string)[] = [];
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    (count) => events.push(count),
    () => events.push("invalidated"),
  );
  geometry.receiveModel(graphAt(version(2, "optimistic", 2)), {});
  geometry.receiveModel(graphAt(version(1, "confirmed", 3)), {});
  assert.deepEqual(events, ["invalidated", 0]);
});

test("a newer foreign observation retires a late receipt without becoming an own-write rebase", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    before = version(1, "base", 1),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("local", move(before, 10), root);
  geometry.next();
  geometry.receiveModel(graphAt(version(3, "foreign", 3), 30), {});
  assert(geometry.applied("local", "base", version(2, "local", 2)));
  assert.equal(geometry.count, 0);
  assert.deepEqual(geometry.rebaseVersion(before), version(2, "local", 2));
});

test("database incarnation changes clear obsolete geometry and acknowledgement chains", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(4, "base", 20),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("old", move(before, 10), root);
  geometry.next();
  geometry.applied("old", "base", version(5, "old-write", 21));
  geometry.enqueue("old-dependent", move(before, 20), root);
  geometry.next();
  const replacement = version(4, "base", 1, "database-b"),
    restored = graphAt(replacement);
  assert(geometry.receiveModel(restored, {}));
  assert.equal(resets, 1);
  assert.equal(geometry.count, 0);
  assert.equal(restored.children?.[0].position?.x, 0);
  assert.equal(
    geometry.applied("old-dependent", "old-write", version(6, "late-old-write", 22)),
    false,
  );
  assert.deepEqual(geometry.rebaseVersion(replacement), replacement);
  geometry.enqueue("new", move(replacement, 30), restored);
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 4,
    expectedChecksum: "base",
    clientMutationId: "new",
  });
});

test("an unversioned successful receipt keeps its overlay and own-write chain against the pre-send DB model", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(7, "a", 19),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.enqueue("second", move(before, 20), root);
  assert(geometry.applied("first", "a", { revision: 8, checksum: "b" }));
  assert.equal(resets, 0);
  assert.equal(geometry.count, 2);
  geometry.render(root);
  assert.equal(root.children?.[0].position?.x, 20);
  assert.deepEqual(geometry.next()?.operation.args, {
    expectedRevision: 8,
    expectedChecksum: "b",
    clientMutationId: "second",
  });
  assert(geometry.applied("second", "b", { revision: 9, checksum: "c" }));
  assert.deepEqual(guardedArgs(geometry.rebaseVersion(before)), {
    expectedRevision: 9,
    expectedChecksum: "c",
  });
  assert(geometry.receiveModel(graphAt(version(9, "c", 20), 20), {}));
  assert.equal(resets, 0);
  assert.equal(geometry.count, 0);
});

test("fresh DB state replaces an unversioned model and clears its dependent queue even at the original generation", () => {
  for (const generation of [19, 20]) {
    let resets = 0;
    const geometry = new OptimisticGeometry(
      "model",
      "main",
      () => undefined,
      () => {
        resets++;
      },
    );
    const before = version(7, "a", 19),
      root = graphAt(before),
      receipt = { revision: 8, checksum: "b" };
    geometry.receiveModel(root, {});
    geometry.enqueue("first", move(before, 10), root);
    geometry.next();
    geometry.enqueue("dependent", move(before, 20), root);
    geometry.applied("first", "a", receipt);
    geometry.receiveModel(graphAt(receipt, 10), {});
    const restoredVersion = version(7, "a", generation),
      restored = graphAt(restoredVersion);
    assert(geometry.receiveModel(restored, {}));
    assert.equal(resets, 1);
    assert.equal(geometry.count, 0);
    assert.equal(geometry.next(), undefined);
    assert.equal(restored.children?.[0].position?.x, 0);
    assert.deepEqual(geometry.rebaseVersion(restoredVersion), restoredVersion);
    geometry.enqueue("fresh", move(restoredVersion, 30), restored);
    assert.deepEqual(geometry.next()?.operation.args, {
      expectedRevision: 7,
      expectedChecksum: "a",
      clientMutationId: "fresh",
    });
  }
});

test("fresh DB state invalidates an acknowledged unversioned write even when its transient model was never rendered", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(7, "a", 19),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.applied("first", "a", { revision: 8, checksum: "b" });
  assert.equal(geometry.count, 1);
  const restored = graphAt(before);
  assert(geometry.receiveModel(restored, {}));
  assert.equal(resets, 1);
  assert.equal(geometry.count, 0);
  assert.equal(restored.children?.[0].position?.x, 0);
  assert.deepEqual(geometry.rebaseVersion(before), before);
});

test("a delayed unversioned acknowledgement cannot restore a chain after the model already rolled back", () => {
  const geometry = new OptimisticGeometry("model", "main"),
    before = version(7, "a", 19),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.enqueue("dependent", move(before, 20), root);
  geometry.receiveModel(graphAt({ revision: 8, checksum: "b" }, 10), {});
  const restored = graphAt(before);
  geometry.receiveModel(restored, {});
  assert.equal(geometry.applied("first", "a", { revision: 8, checksum: "b" }), false);
  assert.equal(geometry.count, 0);
  assert.equal(geometry.next(), undefined);
  assert.equal(restored.children?.[0].position?.x, 0);
  assert.deepEqual(geometry.rebaseVersion(before), before);
});

test("a post-send DB refresh prevents a delayed unversioned receipt from resurrecting dependent geometry", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(7, "a", 19),
    root = graphAt(before);
  geometry.receiveModel(root, {});
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.enqueue("dependent", move(before, 20), root);
  const restored = graphAt(before);
  geometry.receiveModel(restored, {});
  assert.equal(resets, 0);
  assert(geometry.applied("first", "a", { revision: 8, checksum: "b" }));
  geometry.render(restored);
  assert.equal(resets, 1);
  assert.equal(geometry.count, 0);
  assert.equal(geometry.next(), undefined);
  assert.equal(restored.children?.[0].position?.x, 0);
  assert.deepEqual(geometry.rebaseVersion(before), before);
});

test("a pre-send model executed late cannot retire or invalidate an unversioned successful overlay", () => {
  let resets = 0;
  const geometry = new OptimisticGeometry(
    "model",
    "main",
    () => undefined,
    () => {
      resets++;
    },
  );
  const before = version(7, "a", 19),
    root = graphAt(before),
    queuedModel = {};
  geometry.receiveModel(root, {});
  geometry.received(queuedModel);
  geometry.enqueue("first", move(before, 10), root);
  geometry.next();
  geometry.applied("first", "a", { revision: 8, checksum: "b" });
  const old = graphAt(before);
  assert(geometry.receiveModel(old, queuedModel));
  assert.equal(resets, 0);
  assert.equal(geometry.count, 1);
  assert.equal(old.children?.[0].position?.x, 10);
  assert.deepEqual(geometry.rebaseVersion(before), { revision: 8, checksum: "b" });
  geometry.receiveModel(graphAt(version(8, "b", 20), 10), {});
  assert.equal(resets, 0);
  assert.equal(geometry.count, 0);
});
