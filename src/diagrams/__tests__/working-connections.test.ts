import "reflect-metadata";
import { describe, expect, test } from "bun:test";
import { type ConnectionEndpoint, validateConnection } from "../client/connection-gesture.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import { checkWorkingConnection } from "../client/working-connections.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { nodeType } from "../glsp/wire.js";

const profile: Profile = {
  id: "test",
  version: "1",
  label: "Test",
  description: "Connections",
  constraints: [{ kind: "forest", edgeTypes: ["link"] }],
  nodeTypes: [{ id: "topic", label: "Topic", shape: "rect", color: "#000" }],
  edgeTypes: [
    { id: "link", label: "Link", sources: ["topic"], targets: ["topic"], maxOutgoing: 1 },
  ],
  viewTypes: [{ id: "nodes-only", label: "Nodes", nodeTypes: ["topic"], edgeTypes: [] }],
};
function source(): ModelSnapshot {
  const entities = Object.fromEntries(
    ["a", "b", "c"].map((id) => [
      id,
      {
        id,
        type: "topic",
        label: id,
        properties: {},
        ports: [
          { id: "out", label: "Output", direction: "out" as const, side: "right" as const },
          { id: "in", label: "Input", direction: "in" as const, side: "left" as const },
        ],
      },
    ]),
  );
  return {
    checksum: "source",
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 1,
      profile: { id: "test", version: "1" },
      entities,
      relationships: {
        ab: { id: "ab", type: "link", sourceId: "a", targetId: "b", properties: {} },
      },
      views: {
        v: {
          id: "v",
          name: "View",
          nodes: {
            a: { id: "a", entityId: "a", x: 0, y: 0, width: 172, height: 62 },
            b: { id: "b", entityId: "b", x: 200, y: 0, width: 172, height: 62 },
          },
          edges: {
            ab: {
              id: "ab",
              relationshipId: "ab",
              sourceOccurrenceId: "a",
              targetOccurrenceId: "b",
            },
          },
          sourceMembership: { nodeIds: [], edgeIds: ["ab"] },
        },
      },
      allLayout: { nodes: {}, edges: { ab: { routing: "smooth" } } },
    },
  };
}
const endpoint = (id: string): ConnectionEndpoint => ({
  id: `node:${id}`,
  entityId: id,
  occurrenceId: id,
  node: { type: nodeType("topic") } as ConnectionEndpoint["node"],
  element: {} as ConnectionEndpoint["element"],
  point: { x: 0, y: 0 },
  anchor: { x: 0, y: 0 },
});

describe("working graph connection guidance", () => {
  test("pending nodes can connect and pending edges participate in topology and cardinality", () => {
    const base = source(),
      created = projectOptimisticOperations(
        base.document,
        [
          {
            kind: "createEntity",
            entity: { id: "new", type: "topic", label: "New", properties: {} },
          },
        ],
        profile,
      ).document;
    expect(
      checkWorkingConnection(created, profile, {
        edgeTypeId: "link",
        sourceId: "b",
        targetId: "new",
      }).allowed,
    ).toBe(true);
    const linked = projectOptimisticOperations(
      created,
      [
        {
          kind: "createRelationship",
          relationship: {
            id: "bnew",
            type: "link",
            sourceId: "b",
            targetId: "new",
            properties: {},
          },
        },
      ],
      profile,
    ).document;
    expect(
      checkWorkingConnection(linked, profile, {
        edgeTypeId: "link",
        sourceId: "new",
        targetId: "a",
      }),
    ).toMatchObject({ allowed: false });
    expect(
      checkWorkingConnection(linked, profile, { edgeTypeId: "link", sourceId: "b", targetId: "c" }),
    ).toMatchObject({ allowed: false });
    expect(
      checkWorkingConnection(linked, profile, {
        edgeTypeId: "link",
        sourceId: "c",
        targetId: "new",
      }),
    ).toMatchObject({ allowed: false });
  });
  test("reconnection removes its current edge and occurrences from validation without mutating the source", () => {
    const base = source(),
      before = JSON.stringify(base);
    expect(
      checkWorkingConnection(base.document, profile, {
        viewId: "v",
        edgeTypeId: "link",
        sourceId: "a",
        targetId: "c",
      }).allowed,
    ).toBe(false);
    const result = checkWorkingConnection(base.document, profile, {
      viewId: "v",
      edgeTypeId: "link",
      sourceId: "a",
      targetId: "c",
      relationshipId: "ab",
    });
    expect(result).toEqual({ allowed: true });
    expect(JSON.stringify(base)).toBe(before);
    expect(
      checkWorkingConnection(base.document, profile, {
        edgeTypeId: "link",
        sourceId: "a",
        targetId: "b",
        relationshipId: "ab",
      }).allowed,
    ).toBe(true);
  });
  test("port restrictions, view types and missing objects still reject invalid connections", () => {
    const base = source();
    expect(
      checkWorkingConnection(base.document, profile, {
        edgeTypeId: "link",
        sourceId: "c",
        targetId: "a",
        sourcePortId: "in",
      }).allowed,
    ).toBe(false);
    expect(
      checkWorkingConnection(base.document, profile, {
        edgeTypeId: "link",
        sourceId: "c",
        targetId: "a",
        targetPortId: "out",
      }).allowed,
    ).toBe(false);
    expect(
      checkWorkingConnection(base.document, profile, {
        edgeTypeId: "link",
        sourceId: "c",
        targetId: "a",
        sourcePortId: "out",
        targetPortId: "in",
      }).allowed,
    ).toBe(true);
    const restricted = projectOptimisticOperations(
      base.document,
      [{ kind: "createView", viewId: "restricted", name: "Nodes", viewTypeId: "nodes-only" }],
      profile,
    ).document;
    expect(
      checkWorkingConnection(restricted, profile, {
        viewId: "restricted",
        edgeTypeId: "link",
        sourceId: "c",
        targetId: "a",
      }).allowed,
    ).toBe(false);
    expect(
      checkWorkingConnection(base.document, profile, {
        edgeTypeId: "link",
        sourceId: "missing",
        targetId: "a",
      }).allowed,
    ).toBe(false);
  });
  test("cached endpoint guidance is invalidated by a new optimistic document with unchanged source metadata", () => {
    const base = source(),
      input = { edgeTypeId: "link", sourceId: "b", targetId: "c" };
    expect(checkWorkingConnection(base.document, profile, input).allowed).toBe(true);
    const next = projectOptimisticOperations(
      base.document,
      [
        {
          kind: "createRelationship",
          relationship: { id: "bc", type: "link", sourceId: "b", targetId: "c", properties: {} },
        },
      ],
      profile,
    ).document;
    expect(checkWorkingConnection(next, profile, input).allowed).toBe(false);
  });
  test("gesture creation and reconnection with working state never call server preflight", async () => {
    const base = source(),
      fetch = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = (() => {
      requests++;
      throw new Error("Unexpected HTTP preflight");
    }) as unknown as typeof fetch;
    try {
      const version = { revision: base.document.revision, checksum: base.checksum },
        signal = new AbortController().signal;
      const created = await validateConnection(
        "model",
        "@all",
        { kind: "create", type: profile.edgeTypes[0], endpoint: endpoint("b") },
        endpoint("c"),
        version,
        signal,
        base,
        profile,
      );
      expect(created).toEqual({ allowed: true });
      const reconnected = await validateConnection(
        "model",
        "v",
        {
          kind: "reconnect",
          type: profile.edgeTypes[0],
          side: "target",
          source: endpoint("a"),
          target: endpoint("b"),
          edge: { args: { relationshipId: "ab", occurrenceId: "ab" } } as never,
        },
        endpoint("c"),
        version,
        signal,
        base,
        profile,
      );
      expect(reconnected).toEqual({ allowed: true });
      expect(requests).toBe(0);
    } finally {
      globalThis.fetch = fetch;
    }
  });
});
