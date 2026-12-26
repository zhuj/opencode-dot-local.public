import assert from "node:assert/strict";
import test from "node:test";
import { type GEdge, GNode } from "@eclipse-glsp/graph";
import { composeModelProfile } from "../composition.js";
import type {
  EdgeType,
  Entity,
  ModelDocument,
  NodeType,
  Profile,
  Relationship,
} from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { dotLocalTypeOrigin, legacyDotLocalProfile } from "../dot-local/catalog.js";
import { reconcileViewSources } from "../dynamic-views.js";
import { edgeAppearance } from "../edge-appearance.js";
import { restoreOperations } from "../editing.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { edgeKey, portKey } from "../glsp/wire.js";
import { safeUnifiedProfile } from "../packs/safe-unified.js";
import { ProfileRegistry } from "../profiles.js";
import { allNodeLayout, projectView, viewRelationshipCaption } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";
import {
  edgeTypeForView,
  nodeTypeForView,
  presentationMode,
  viewRepresentation,
} from "../view-representation.js";

const presentation = { mode: "subsystem" } as const;
const structree = { mode: "structree" } as const;
const registry = new ProfileRegistry(),
  base = registry.get("universal");
const profile = composeModelProfile(
  { profile: { id: base.id, version: base.version } },
  registry.list(),
);
const nativeNode = (id: string): NodeType => ({
  ...legacyDotLocalProfile.nodeTypes.find((type) => type.id === id)!,
  ...dotLocalTypeOrigin(id),
});
const nativeEdge = (id: string): EdgeType => ({
  ...legacyDotLocalProfile.edgeTypes.find((type) => type.id === id)!,
  ...dotLocalTypeOrigin(id),
});
const propertiesFor = (type: NodeType) =>
  Object.fromEntries(
    Object.entries(type.properties ?? {})
      .filter(([, spec]) => spec.default !== undefined)
      .map(([key, spec]) => [key, spec.default!]),
  );

test("annotation edges only acquire captions when their label is filled", () => {
  const type = base.edgeTypes.find((type) => type.universalKind === "annotates")!;
  const edge: Relationship = {
    id: "note-link",
    type: type.id,
    sourceId: "note",
    targetId: "object",
    properties: {},
  };
  for (const label of [undefined, "", " \n "])
    for (const caption of [undefined, "label", "type", "both", "hidden"] as const)
      assert.equal(viewRelationshipCaption({ ...edge, label }, type, base.id, caption), "");
  assert.equal(
    viewRelationshipCaption({ ...edge, label: "Explains the boundary" }, type, base.id),
    "Explains the boundary",
  );
  assert.equal(
    viewRelationshipCaption({ ...edge, label: "Explains the boundary" }, type, base.id, "hidden"),
    "",
  );
  const ordinary = base.edgeTypes.find((type) => type.universalKind === "depends-on")!;
  assert.equal(
    viewRelationshipCaption({ ...edge, type: ordinary.id }, ordinary, base.id),
    ordinary.label,
  );
});

test("Presentation is the default and preserves ordinary SAFe and ArchiMate notation by identity", () => {
  assert.equal(viewRepresentation({}), "presentation");
  assert.equal(presentationMode(), "subsystem");
  assert.equal(viewRepresentation({ mode: "structree-with-slots" }), "structree");
  assert.equal(viewRepresentation(presentation), "presentation");
  assert.equal(viewRepresentation(structree), "structree");
  for (const system of ["safe", "archimate4"]) {
    const nodes = profile.nodeTypes.filter((type) => type.systemId === system);
    const edges = profile.edgeTypes.filter((type) => type.systemId === system);
    assert(nodes.length);
    assert(edges.length);
    for (const type of nodes) {
      assert.equal(nodeTypeForView(type, {}), type);
      assert.equal(
        nodeTypeForView(type, presentation, { properties: { safeModeledType: "art" } }),
        type,
      );
    }
    for (const type of edges) {
      assert.equal(edgeTypeForView(type, {}), type);
      assert.equal(
        edgeTypeForView(type, presentation, {
          properties: { safeModeledEdge: "organizes", safeModeledDirection: "reverse" },
        }),
        type,
      );
    }
  }
});

test("Structree uses generic cards and references while preserving type identity and semantic contracts", () => {
  const node = profile.nodeTypes.find(
    (type) => type.systemId === "archimate4" && type.localTypeId === "applicationComponent",
  )!;
  const edge = profile.edgeTypes.find(
    (type) => type.systemId === "archimate4" && type.localTypeId === "access",
  )!;
  const supplied: NodeType = {
    ...node,
    ports: [
      { id: "records", label: "Records", direction: "out", side: "right", edgeTypes: [edge.id] },
    ],
  };
  const before = structuredClone({ node: supplied, edge });
  const card = nodeTypeForView(supplied, structree),
    link = edgeTypeForView(edge, structree);
  assert.notEqual(card, supplied);
  assert.notEqual(link, edge);
  assert.equal(card.shape, "rounded");
  assert.equal(card.systemId, "structree");
  assert.equal(card.localTypeId, "source-object");
  assert.equal(card.icon, "object");
  assert.equal(card.junction, undefined);
  assert.equal(card.id, supplied.id);
  assert.equal(card.properties, supplied.properties);
  assert.equal(card.ports, supplied.ports);
  assert.equal(card.description, supplied.description);
  assert.equal(card.documentation, supplied.documentation);
  assert.equal(link.id, edge.id);
  assert.equal(link.properties, edge.properties);
  assert.equal(link.sources, edge.sources);
  assert.equal(link.targets, edge.targets);
  assert.equal(link.connections, edge.connections);
  assert.equal(link.maxOutgoing, edge.maxOutgoing);
  assert.equal(link.maxIncoming, edge.maxIncoming);
  assert.equal(link.allowSelf, edge.allowSelf);
  assert.equal(link.systemId, "structree");
  assert.equal(link.localTypeId, "source-reference");
  assert.deepEqual(edgeAppearance(link, { accessMode: "readWrite" }), {
    sourceMarker: "none",
    targetMarker: "open-arrow",
    lineStyle: "solid",
    color: link.color,
    directedAssociation: false,
  });
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!;
  assert.equal(edgeTypeForView(relates, structree).targetMarker, "none");
  assert.equal(nodeTypeForView(supplied, structree), card);
  assert.equal(edgeTypeForView(edge, structree), link);
  assert.deepEqual({ node: supplied, edge }, before);
});

test("decoded native SAFe node hints map notation while retaining source ownership and slot contracts", () => {
  const type = nativeNode("safe_value_stream"),
    before = structuredClone(type);
  const development = safeUnifiedProfile.nodeTypes.find(
    (type) => type.id === "developmentValueStream",
  )!;
  const operational = safeUnifiedProfile.nodeTypes.find(
    (type) => type.id === "operationalValueStream",
  )!;
  const first = nodeTypeForView(type, presentation, {
    properties: { safeModeledType: development.id },
  });
  const second = nodeTypeForView(type, presentation, {
    properties: { safeModeledType: operational.id },
  });
  for (const [actual, expected] of [
    [first, development],
    [second, operational],
  ]) {
    assert.equal(actual.label, expected.label);
    assert.equal(actual.shape, expected.shape);
    assert.equal(actual.color, expected.color);
    assert.equal(actual.icon, expected.icon);
    assert.equal(actual.id, type.id);
    assert.equal(actual.sourceKind, "dot-local");
    assert.equal(actual.properties, type.properties);
    assert.equal(actual.ports, type.ports);
    assert.equal(actual.systemId, "safe");
    assert.equal(actual.localTypeId, expected.id);
  }
  assert.notEqual(first, second);
  assert.equal(nodeTypeForView(type, presentation), type);
  assert.equal(
    nodeTypeForView(type, presentation, { properties: { safeModeledType: "unknown" } }),
    type,
  );
  assert.equal(
    nodeTypeForView(type, presentation, { properties: { safeModeledType: false } }),
    type,
  );
  const generic = nodeTypeForView(type, structree, {
    properties: { safeModeledType: development.id },
  });
  assert.equal(generic.systemId, "structree");
  assert.equal(generic.shape, "rounded");
  assert.equal(generic.sourceKind, "dot-local");
  assert.equal(
    nodeTypeForView(type, structree, { properties: { safeModeledType: operational.id } }),
    generic,
  );
  assert.deepEqual(type, before);
});

test("native SAFe relation hints reverse only displayed markers and mapped captions", () => {
  const type = nativeEdge("rel-safe_art-valueStream");
  const relationship: Relationship = {
    id: "reference",
    type: type.id,
    sourceId: "art",
    targetId: "stream",
    sourcePortId: "relations.valueStream",
    label: "relations.valueStream",
    properties: { safeModeledEdge: "organizes", safeModeledDirection: "reverse" },
  };
  const before = structuredClone({ type, relationship }),
    modeled = safeUnifiedProfile.edgeTypes.find((type) => type.id === "organizes")!;
  const reverse = edgeTypeForView(type, presentation, relationship);
  const forward = edgeTypeForView(type, presentation, {
    ...relationship,
    properties: { ...relationship.properties, safeModeledDirection: "forward" },
  });
  assert.equal(reverse.systemId, "safe");
  assert.equal(reverse.localTypeId, "organizes");
  assert.equal(reverse.label, modeled.label);
  assert.equal(reverse.sourceMarker, modeled.targetMarker ?? "open-arrow");
  assert.equal(reverse.targetMarker, modeled.sourceMarker ?? "none");
  assert.equal(forward.sourceMarker, reverse.targetMarker);
  assert.equal(forward.targetMarker, reverse.sourceMarker);
  assert.notEqual(reverse, forward);
  assert.equal(reverse.id, type.id);
  assert.equal(reverse.sourceKind, type.sourceKind);
  assert.equal(reverse.maxOutgoing, type.maxOutgoing);
  assert.equal(reverse.sources, type.sources);
  assert.equal(reverse.targets, type.targets);
  assert.equal(reverse.connections, type.connections);
  for (const caption of [undefined, "type", "label", "both"] as const)
    assert.equal(viewRelationshipCaption(relationship, reverse, undefined, caption), modeled.label);
  assert.equal(viewRelationshipCaption(relationship, reverse, undefined, "hidden"), "");
  const generic = edgeTypeForView(type, structree, relationship);
  assert.equal(generic.sourceMarker, "none");
  assert.equal(generic.targetMarker, "open-arrow");
  assert.equal(viewRelationshipCaption(relationship, generic), relationship.label);
  assert.equal(
    viewRelationshipCaption(relationship, generic, undefined, "label"),
    relationship.label,
  );
  assert.equal(viewRelationshipCaption(relationship, generic, undefined, "type"), type.label);
  assert.equal(edgeTypeForView(type, presentation), type);
  assert.equal(
    edgeTypeForView(type, presentation, {
      properties: { safeModeledEdge: "unknown", safeModeledDirection: "reverse" },
    }),
    type,
  );
  assert.deepEqual({ type, relationship }, before);
});

test("annotation and view-reference special notation survives both representation modes", () => {
  for (const special of ["annotation", "view"] as const) {
    const type = profile.nodeTypes.find((type) => type.special === special)!;
    assert(type);
    assert.equal(nodeTypeForView(type, presentation), type);
    assert.equal(nodeTypeForView(type, structree), type);
  }
});

test("GLSP and SVG map native SAFe display without reversing actual endpoints or rewriting source data", () => {
  const art = nativeNode("safe_art"),
    stream = nativeNode("safe_value_stream"),
    edge = nativeEdge("rel-safe_art-valueStream");
  const nativeProfile: Profile = {
    ...legacyDotLocalProfile,
    nodeTypes: [art, stream],
    edgeTypes: [edge],
  };
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "native",
    name: "Native",
    revision: 0,
    profile: { id: nativeProfile.id, version: nativeProfile.version },
    entities: {
      art: {
        id: "art",
        type: art.id,
        label: "Train",
        properties: { safeModeledType: "art" },
        ports: structuredClone(art.ports),
      },
      stream: {
        id: "stream",
        type: stream.id,
        label: "Stream",
        properties: { safeModeledType: "developmentValueStream" },
      },
    },
    relationships: {
      reference: {
        id: "reference",
        type: edge.id,
        sourceId: "art",
        targetId: "stream",
        sourcePortId: "relations.valueStream",
        label: "relations.valueStream",
        properties: { safeModeledEdge: "organizes", safeModeledDirection: "reverse" },
      },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          art: { id: "art", entityId: "art", x: 0, y: 0, width: 184, height: 100 },
          stream: { id: "stream", entityId: "stream", x: 450, y: 60, width: 220, height: 110 },
        },
        edges: {
          reference: {
            id: "reference",
            relationshipId: "reference",
            sourceOccurrenceId: "art",
            targetOccurrenceId: "stream",
            routeMode: "manual",
            routingPoints: [
              { x: 300, y: 50 },
              { x: 300, y: 110 },
            ],
          },
        },
      },
    },
  };
  const before = structuredClone({ document, nativeProfile }),
    snapshot = { document, checksum: "native" },
    cache = new DiagramProjectionCache();
  const view = projectView(document, nativeProfile, "main");
  const expandedStructree = { mode: "structree-with-slots" } as const;
  const nativeGraph = projectDiagram(snapshot, view, nativeProfile, cache);
  const genericGraph = projectDiagram(snapshot, view, nativeProfile, cache, expandedStructree);
  const native = nativeGraph.children.find((child) => child.id === edgeKey("reference")) as GEdge;
  const generic = genericGraph.children.find((child) => child.id === edgeKey("reference")) as GEdge;
  for (const projected of [native, generic]) {
    assert.equal(projected.targetId, "node:stream");
    assert.equal(projected.args?.sourcePortId, "relations.valueStream");
    assert.deepEqual(projected.routingPoints, document.views.main.edges.reference.routingPoints);
    assert.equal(projected.args?.relationshipId, "reference");
  }
  assert.equal(native.sourceId, "node:art");
  assert.equal(generic.sourceId, portKey("art", "relations.valueStream"));
  assert.equal(nativeGraph.children.find((child) => child.id === "node:art")?.children.length, 0);
  assert.equal(native.args?.sourceMarker, "open-arrow");
  assert.equal(native.args?.targetMarker, "none");
  assert.equal(generic.args?.sourceMarker, "none");
  assert.equal(generic.args?.targetMarker, "open-arrow");
  const caption = safeUnifiedProfile.edgeTypes.find((type) => type.id === "organizes")!.label;
  assert.equal(native.args?.relationshipLabel, caption);
  assert.equal(generic.args?.relationshipLabel, "relations.valueStream");
  assert.equal(native.args?.label, caption);
  assert.equal(generic.args?.label, "relations.valueStream");
  assert.notEqual(native, generic);
  assert(renderViewSvg(snapshot, nativeProfile, view).svg.includes(caption));
  assert(
    renderViewSvg(snapshot, nativeProfile, view, undefined, expandedStructree).svg.includes(
      "relations.valueStream",
    ),
  );
  assert.deepEqual({ document, nativeProfile }, before);
});

function eventDocument(): { document: ModelDocument; event: Entity } {
  const type = profile.nodeTypes.find(
    (type) => type.systemId === "bpmn" && type.localTypeId === "start-event",
  )!;
  const event: Entity = {
    id: "event",
    type: type.id,
    label: "Event",
    properties: propertiesFor(type),
  };
  const document = createDocument({ id: "sizes", name: "Sizes" }, profile);
  document.entities = { event };
  return { document, event };
}

test("includeObjects and dynamic membership use stable subsystem geometry despite legacy display preferences", () => {
  const { document, event } = eventDocument();
  const included = applyOperations(document, profile, [
    { kind: "updateViewLayout", viewId: "main", settings: { representation: "structree" } },
    { kind: "includeObjects", viewId: "main", entityIds: [event.id] },
    { kind: "createView", viewId: "native", name: "Native" },
    { kind: "includeObjects", viewId: "native", entityIds: [event.id] },
  ]);
  const legacy = included.views.main.nodes.event,
    symbol = included.views.native.nodes.event;
  assert.equal(legacy.width, 48);
  assert.equal(legacy.height, 48);
  assert.equal(symbol.width, 48);
  assert.equal(symbol.height, 48);
  const switched = applyOperations(included, profile, [
    { kind: "updateViewLayout", viewId: "main", settings: { representation: "presentation" } },
  ]);
  assert.deepEqual(switched.views.main.nodes, included.views.main.nodes);
  const sourceDocument: ModelDocument = {
    ...included,
    entities: { ...included.entities, second: { ...event, id: "second" } },
    views: { ...included.views, main: { ...included.views.main, sources: [{ id: "selected" }] } },
  };
  const refreshed = reconcileViewSources(sourceDocument, profile, "main", {
    entityIds: ["event", "second"],
    relationshipIds: [],
  }).view;
  assert.deepEqual(refreshed.nodes.event, legacy);
  assert.equal(refreshed.nodes.second.width, 48);
  assert.equal(refreshed.nodes.second.height, 48);
  assert.deepEqual(included.entities, document.entities);
});

test("@all implicit bounds remain stable across every global mode and ignore legacy representation changes", () => {
  const { document, event } = eventDocument();
  const original = allNodeLayout(document, profile);
  assert.equal(original.event.width, 48);
  const changed = applyOperations(document, profile, [
    { kind: "updateViewLayout", viewId: "@all", settings: { representation: "structree" } },
  ]);
  assert.deepEqual(
    changed.allLayout?.nodes,
    {},
    "a legacy display-field edit does not materialize implicit bounds",
  );
  assert.deepEqual(allNodeLayout(changed, profile), original);
  const created = applyOperations(changed, profile, [
    { kind: "createEntity", entity: { ...event, id: "second" } },
  ]);
  assert.deepEqual(created.allLayout?.nodes.event, original.event);
  assert.equal(created.allLayout?.nodes.second.width, 48);
  const reset = applyOperations(created, profile, [
    { kind: "updateViewLayout", viewId: "@all", settings: null },
  ]);
  assert.deepEqual(reset.allLayout?.nodes, created.allLayout?.nodes);
  const restored = applyOperations(created, profile, restoreOperations(created, document, profile));
  assert.deepEqual(allNodeLayout(restored, profile), original);
  const unsaved: ModelDocument = {
    ...document,
    allLayout: {
      nodes: {},
      edges: {},
      layout: { representation: "structree", slotDisplay: "expanded" },
    },
  };
  const before = structuredClone(unsaved),
    view = projectView(unsaved, profile, "@all");
  for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
    const graph = projectDiagram(
      { document: unsaved, checksum: "stable" },
      view,
      profile,
      undefined,
      { mode },
    );
    const node = graph.children.find((child) => child.id === "node:event")!;
    assert(node instanceof GNode);
    assert.deepEqual(node.size, { width: 48, height: 48 });
  }
  assert.deepEqual(unsaved, before);
  assert.deepEqual(allNodeLayout(unsaved, profile), original);
});
