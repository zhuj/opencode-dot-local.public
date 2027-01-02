import assert from "node:assert/strict";
import test from "node:test";
import {
  confirmLiveLayout,
  type LiveLayoutConfirmationOptions,
  type LiveLayoutConfirmationState,
} from "../client/live-layout-confirmation.js";
import type { OptimisticEdit } from "../client/optimistic-edits.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { ALL_VIEW_ID } from "../projections.js";

function fixture() {
  const profile: Profile = {
    id: "test",
    version: "1.0.0",
    label: "Test",
    description: "",
    constraints: [],
    nodeTypes: [],
    edgeTypes: [],
  };
  const confirmed: ModelSnapshot = {
    checksum: "old",
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 1,
      profile: { id: "test", version: "1.0.0" },
      entities: { one: { id: "one", type: "node", label: "One", properties: {} } },
      relationships: {},
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            occurrence: { id: "occurrence", entityId: "one", x: 0, y: 0, width: 100, height: 50 },
          },
          edges: {},
        },
      },
    },
  };
  const working = structuredClone(confirmed);
  working.document.views.main.nodes.occurrence.x = 12.35;
  working.document.views.main.nodes.occurrence.y = -45.68;
  const state: LiveLayoutConfirmationState = { confirmed, working, profile, pending: [] };
  const controller = new AbortController();
  const options: LiveLayoutConfirmationOptions = {
    modelId: "model",
    viewId: "main",
    positions: [{ occurrenceId: "occurrence", x: 12.3456, y: -45.6789 }],
    signal: controller.signal,
    idle: async () => {},
    current: () => true,
    read: () => state,
  };
  const acknowledge = () => {
    state.confirmed = structuredClone(working);
    state.confirmed.document.revision++;
    state.confirmed.checksum = "saved";
  };
  return { state, controller, options, acknowledge };
}

function pending(status: OptimisticEdit["status"], viewId = "main"): OptimisticEdit {
  return {
    id: "edit",
    status,
    operations: [],
    dependsOn: [],
    affected: {
      viewIds: [viewId],
      occurrences: [{ viewId, id: "occurrence" }],
      entityIds: [],
      relationshipIds: [],
    },
  };
}

test("closing requires confirmed rounded coordinates, not only matching optimistic positions", async () => {
  const f = fixture();
  assert.equal(await confirmLiveLayout(f.options), false);
  f.acknowledge();
  assert.equal(await confirmLiveLayout(f.options), true);
});

test("closing waits for the actual durable edit receipt before confirming", async () => {
  const f = fixture();
  let release!: () => void;
  f.options.idle = () =>
    new Promise<void>((resolve) => {
      release = () => {
        f.acknowledge();
        resolve();
      };
    });
  let completed = false;
  const closing = confirmLiveLayout(f.options).then((result) => {
    completed = true;
    return result;
  });
  await Promise.resolve();
  assert.equal(completed, false);
  release();
  assert.equal(await closing, true);
});

test("abandoning a deleted view releases confirmation without waiting for its old writer", async () => {
  const f = fixture();
  f.options.idle = () => new Promise(() => {});
  const closing = confirmLiveLayout(f.options);
  f.controller.abort();
  assert.equal(await closing, false);
});

test("unknown or conflicting layout edits cannot be reported as saved", async () => {
  const f = fixture();
  f.acknowledge();
  for (const status of ["queued", "sending", "uncertain", "conflict", "blocked"] as const) {
    f.state.pending = [pending(status)];
    assert.equal(await confirmLiveLayout(f.options), false, status);
  }
  f.state.pending = [pending("failed")];
  assert.equal(
    await confirmLiveLayout(f.options),
    true,
    "A known failed attempt may be superseded by a confirmed explicit retry.",
  );
  f.state.pending = [pending("uncertain", "another-view")];
  assert.equal(
    await confirmLiveLayout(f.options),
    true,
    "An unrelated view does not own this layout.",
  );
});

test("confirmation rejects navigation, deletion and occurrence identity replacement", async () => {
  for (const mutation of ["navigation", "deletion", "identity", "type"] as const) {
    const f = fixture();
    f.acknowledge();
    f.options.idle = async () => {
      if (mutation === "navigation") f.options.current = () => false;
      if (mutation === "deletion") delete f.state.confirmed.document.views.main;
      if (mutation === "identity")
        f.state.confirmed.document.views.main.nodes.occurrence.entityId = "replacement";
      if (mutation === "type") f.state.confirmed.document.entities.one.type = "replacement";
    };
    assert.equal(await confirmLiveLayout(f.options), false, mutation);
  }
});

test("confirmation uses the same coordinate bounds and precision as the submitted layout", async () => {
  const f = fixture();
  f.options.positions = [{ occurrenceId: "occurrence", x: 2_000_000, y: -2_000_000 }];
  f.state.working.document.views.main.nodes.occurrence.x = 1_000_000;
  f.state.working.document.views.main.nodes.occurrence.y = -1_000_000;
  f.acknowledge();
  assert.equal(await confirmLiveLayout(f.options), true);
  f.options.positions = [{ occurrenceId: "occurrence", x: Number.NaN, y: 0 }];
  assert.equal(await confirmLiveLayout(f.options), false);
});

test("the generated All model view confirms its own saved geometry without a manual view record", async () => {
  const f = fixture();
  f.options.viewId = ALL_VIEW_ID;
  f.options.positions = [{ occurrenceId: "one", x: 12.3456, y: -45.6789 }];
  f.state.working.document.allLayout = {
    nodes: { one: { x: 12.35, y: -45.68, width: 100, height: 50 } },
    edges: {},
  };
  f.acknowledge();
  assert.equal(await confirmLiveLayout(f.options), true);
  f.state.pending = [pending("uncertain", ALL_VIEW_ID)];
  assert.equal(await confirmLiveLayout(f.options), false);
});

function routedFixture() {
  const f = fixture();
  f.state.working.document.relationships.link = {
    id: "link",
    type: "link",
    sourceId: "one",
    targetId: "one",
    label: "",
    properties: {},
  };
  f.state.working.document.views.main.edges.route = {
    id: "route",
    relationshipId: "link",
    sourceOccurrenceId: "occurrence",
    targetOccurrenceId: "occurrence",
    routing: "orthogonal-rounded",
    routeMode: "auto",
    routingPoints: [
      { x: 160, y: 30 },
      { x: 160, y: -80 },
    ],
  };
  f.options.edgeIds = ["route"];
  return f;
}

test("hierarchical routing waits for confirmed routes as well as node positions", async () => {
  const f = routedFixture();
  f.acknowledge();
  f.state.working.document.views.main.edges.route.routingPoints = [
    { x: 180, y: 30 },
    { x: 180, y: -80 },
  ];
  assert.equal(
    await confirmLiveLayout(f.options),
    false,
    "Old saved bends cannot confirm the routed optimistic preview.",
  );
  f.acknowledge();
  assert.equal(await confirmLiveLayout(f.options), true);
});

test("route confirmation rejects removed or replaced occurrences after the save boundary", async () => {
  for (const mutation of ["remove", "identity", "style"] as const) {
    const f = routedFixture();
    f.acknowledge();
    f.options.idle = async () => {
      if (mutation === "remove") delete f.state.confirmed.document.views.main.edges.route;
      if (mutation === "identity")
        f.state.confirmed.document.views.main.edges.route.relationshipId = "replacement";
      if (mutation === "style")
        f.state.confirmed.document.views.main.edges.route.routeMode = "manual";
    };
    assert.equal(await confirmLiveLayout(f.options), false, mutation);
  }
});

test("an unknown requested route cannot be silently treated as confirmed", async () => {
  const f = routedFixture();
  f.acknowledge();
  f.options.edgeIds = ["missing"];
  assert.equal(await confirmLiveLayout(f.options), false);
});
