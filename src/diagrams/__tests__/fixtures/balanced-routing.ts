import type { ModelDocument, Profile } from "../../contracts.js";

/** Synthetic reconstruction of the described topology, not the user's measured drawing. */
export const balancedFixtureProfile: Profile = {
  id: "balanced-routing-fixture",
  version: "1.0.0",
  label: "Balanced routing fixture",
  description: "Two aligned card columns with shared-source links and source references.",
  constraints: [],
  nodeTypes: [{ id: "card", label: "Card", shape: "rect", color: "#596c9e" }],
  edgeTypes: [
    { id: "recall", label: "Recall", sources: ["card"], targets: ["card"], allowParallel: true },
    { id: "source", label: "Source", sources: ["card"], targets: ["card"], allowParallel: true },
  ],
};

export function alignedCardsFixture(): { document: ModelDocument; profile: Profile } {
  const document: ModelDocument = {
    id: "balanced-cards",
    name: "Aligned memory and source cards",
    schemaVersion: 1,
    revision: 0,
    profile: { id: balancedFixtureProfile.id, version: balancedFixtureProfile.version },
    entities: {},
    relationships: {},
    views: {
      main: {
        id: "main",
        name: "Memory links",
        nodes: {},
        edges: {},
        layout: {
          caption: "label",
          connectionRouting: "perpendicular",
          edgeOverlap: "none",
          minimumEdgeDistance: 18,
          minimumNodeEdgeDistance: 10,
          direction: "down",
          spacing: 72,
        },
      },
    },
  };
  const view = document.views.main;
  for (let row = 0; row < 11; row++)
    for (const column of ["memory", "source"] as const) {
      const id = `${column}-${row.toString().padStart(2, "0")}`;
      document.entities[id] = {
        id,
        type: "card",
        label: `${column === "memory" ? "Memory" : "Source"} ${row + 1}`,
        properties: {},
      };
      view.nodes[id] = {
        id,
        entityId: id,
        x: column === "memory" ? 100 : 820,
        y: 80 + row * 260,
        width: column === "memory" && row === 5 ? 340 : 220,
        height: row === 5 ? 160 : 110,
      };
      if (column === "source") {
        const sourceId = `memory-${row.toString().padStart(2, "0")}`,
          edgeId = `source-link-${row.toString().padStart(2, "0")}`;
        document.relationships[edgeId] = {
          id: edgeId,
          type: "source",
          sourceId,
          targetId: id,
          label: "source",
          properties: {},
        };
        view.edges[edgeId] = {
          id: edgeId,
          relationshipId: edgeId,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: id,
          routeMode: "auto",
        };
      } else if (row > 0) {
        const edgeId = `recall-${row.toString().padStart(2, "0")}`;
        document.relationships[edgeId] = {
          id: edgeId,
          type: "recall",
          sourceId: "memory-00",
          targetId: id,
          label: "recalls",
          properties: {},
        };
        view.edges[edgeId] = {
          id: edgeId,
          relationshipId: edgeId,
          sourceOccurrenceId: "memory-00",
          targetOccurrenceId: id,
          routeMode: "auto",
        };
      }
    }
  document.views.reference = {
    ...structuredClone(view),
    id: "reference",
    name: "Other view — unchanged",
  };
  return { document, profile: balancedFixtureProfile };
}

/** Smaller fixture for end-to-end guarded persistence; the middle card blocks the original link. */
export function guardedRoutingFixture(): { document: ModelDocument; profile: Profile } {
  const { document, profile } = alignedCardsFixture();
  const keep = new Set([
    "memory-00",
    "memory-01",
    "memory-02",
    "source-00",
    "source-01",
    "source-02",
  ]);
  const links = new Set([
    "recall-01",
    "recall-02",
    "source-link-00",
    "source-link-01",
    "source-link-02",
  ]);
  document.entities = Object.fromEntries(
    Object.entries(document.entities).filter(([id]) => keep.has(id)),
  );
  document.relationships = Object.fromEntries(
    Object.entries(document.relationships).filter(([id]) => links.has(id)),
  );
  for (const view of Object.values(document.views)) {
    view.nodes = Object.fromEntries(Object.entries(view.nodes).filter(([id]) => keep.has(id)));
    view.edges = Object.fromEntries(Object.entries(view.edges).filter(([id]) => links.has(id)));
  }
  // This route is in scope, but explicitly protected. It remains part of collision checking.
  document.views.main.edges["source-link-02"] = {
    ...document.views.main.edges["source-link-02"],
    routing: "polyline",
    routeMode: "manual",
    routingPoints: [{ x: 560, y: 655 }],
    labelPlacement: { segment: 0, ratio: 0.55, offset: -24 },
  };
  return { document, profile };
}
