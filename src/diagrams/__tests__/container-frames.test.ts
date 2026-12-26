import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GEdge, GGraph, GPort, type RenderingContext } from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
import { orderSceneContainers, updateMembershipGeometry } from "../client/container-layers.js";
import { WorkspaceEdgeRouter } from "../client/edge-router.js";
import { measureViewEdgeLengths } from "../client/layout-metrics.js";
import { WorkspaceNode, WorkspaceNodeView } from "../client/profile-views.js";
import { routePath, routeSegments } from "../client/routing.js";
import { composeModelProfile } from "../composition.js";
import { containerRelationOwner } from "../container-membership.js";
import { containerNodeAppearance } from "../container-node-appearance.js";
import {
  containerContentBounds,
  containerFacts,
  groupEndpointBounds,
  groupFrameAncestors,
  isContainerType,
  viewGroupFrames,
} from "../container-presentation.js";
import type {
  Bounds,
  DiagramView,
  EdgeType,
  ModelDocument,
  NodeOccurrence,
  NodeType,
  Profile,
  Relationship,
} from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { centerBodyAnchor } from "../edge-anchors.js";
import { compileSvgExport } from "../export/svg.js";
import { projectDiagram } from "../glsp/diagram-projection.js";
import { nodeAppearance } from "../node-appearance.js";
import { archimateProfile } from "../packs/archimate.js";
import { bpmnProfile } from "../packs/bpmn.js";
import { portOuterAnchor } from "../port-geometry.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { renderViewSvg } from "../svg-preview.js";

const occurrence = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
): NodeOccurrence => ({ id, entityId: id, x, y, width, height });
const relation = (type: string, properties: Relationship["properties"] = {}): Relationship => ({
  id: "relation",
  type,
  sourceId: "parent",
  targetId: "child",
  properties,
});
const edgeType = (
  systemId: string,
  localTypeId: string,
  extra: Partial<EdgeType> = {},
): EdgeType => ({
  id: `${systemId}:${localTypeId}`,
  systemId,
  localTypeId,
  label: localTypeId,
  sources: ["item"],
  targets: ["item"],
  ...extra,
});
const inside = (outer: Bounds, inner: Bounds) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

function processFixture() {
  const profile = archimateProfile;
  const document = applyOperations(
    createDocument({ id: "process-groups", name: "Process groups" }, profile),
    profile,
    [
      ...["owner", "first", "second", "external"].map((id) => ({
        kind: "createEntity" as const,
        entity: { id, type: "process", label: id, properties: {} },
      })),
      ...[
        occurrence("first", 70, 135, 110, 65),
        occurrence("second", 250, 210, 110, 65),
        occurrence("owner", 20, 20, 410, 320),
        occurrence("external", 570, 135, 110, 65),
      ].map((occurrence) => ({ kind: "addNodeOccurrence" as const, viewId: "main", occurrence })),
      ...[
        {
          id: "owns-first",
          type: "composition",
          sourceId: "owner",
          targetId: "first",
          properties: {},
        },
        {
          id: "owns-second",
          type: "aggregation",
          sourceId: "owner",
          targetId: "second",
          properties: {},
        },
        { id: "between", type: "flow", sourceId: "first", targetId: "second", properties: {} },
        { id: "within", type: "flow", sourceId: "owner", targetId: "first", properties: {} },
        { id: "outside", type: "flow", sourceId: "owner", targetId: "external", properties: {} },
      ].flatMap((relationship) => [
        { kind: "createRelationship" as const, relationship },
        {
          kind: "addEdgeOccurrence" as const,
          viewId: "main",
          occurrence: {
            id: relationship.id,
            relationshipId: relationship.id,
            sourceOccurrenceId: relationship.sourceId,
            targetOccurrenceId: relationship.targetId,
            routing: "polyline" as const,
            routeMode: "manual" as const,
            routingPoints: [],
          },
        },
      ]),
    ],
  );
  document.views.main.layout = { caption: "hidden" };
  return { document, profile, view: projectView(document, profile, "main") };
}

function liveGraph(document: ModelDocument, profile: Profile, view: DiagramView) {
  const projected = projectDiagram({ document, checksum: "a".repeat(64) }, view, profile);
  const graph = Object.assign(new GGraph(), { id: "live", type: "graph", zoom: 1 });
  for (const item of projected.children) {
    if (item.id.startsWith("node:")) {
      const source = item as typeof item & {
        position: { x: number; y: number };
        size: { width: number; height: number };
      };
      graph.add(
        Object.assign(new WorkspaceNode(), {
          id: item.id,
          type: item.type,
          position: { ...source.position },
          size: { ...source.size },
          args: { ...item.args },
        }),
      );
    } else {
      const source = item as typeof item & {
        sourceId: string;
        targetId: string;
        routingPoints: { x: number; y: number }[];
      };
      graph.add(
        Object.assign(new GEdge(), {
          id: item.id,
          type: item.type,
          sourceId: source.sourceId,
          targetId: source.targetId,
          args: { ...item.args },
          routingPoints: structuredClone(source.routingPoints),
        }),
      );
    }
  }
  return graph;
}
function find(node: VNode, predicate: (node: VNode) => boolean): VNode | undefined {
  if (predicate(node)) return node;
  for (const child of node.children ?? [])
    if (child && typeof child === "object") {
      const found = find(child, predicate);
      if (found) return found;
    }
}

test("ownership across modeled subsystems uses declared direction and excludes mere references", () => {
  const sourceRules: [string, string[]][] = [
    ["class", ["owns-property", "owns-operation", "has-parameter"]],
    ["data-type", ["has-field", "has-value", "has-variant"]],
    [
      "er",
      [
        "owns-attribute",
        "owns-key",
        "has-key-member",
        "owns-foreign-key",
        "has-foreign-key-member",
      ],
    ],
    ["sequence", ["has-lifeline", "contains", "has-operand"]],
    ["planning", ["contains"]],
    ["wbs", ["decomposes"]],
    ["mindmap", ["parent"]],
    ["estimation", ["parent-of"]],
    ["safe", ["organizes", "decomposesInto", "containsStage", "includes"]],
    ["archimate4", ["composition", "aggregation"]],
  ];
  for (const [system, kinds] of sourceRules)
    for (const kind of kinds)
      assert.equal(
        containerRelationOwner(edgeType(system, kind), relation(kind)),
        "source",
        `${system}:${kind}`,
      );
  for (const [system, kind] of [
    ["use-case", "in-scope"],
    ["integration", "queued-in"],
    ["universal", "member-of"],
    ["integration", "context-member-of"],
  ])
    assert.equal(
      containerRelationOwner(edgeType(system, kind), relation(kind)),
      "target",
      `${system}:${kind}`,
    );
  for (const [system, kind] of [
    ["class", "generalizes"],
    ["class", "property-type"],
    ["use-case", "includes"],
    ["use-case", "extends"],
    ["safe", "owns"],
    ["safe", "dependsOn"],
    ["dfd", "data-flow"],
    ["sequence", "on-lifeline"],
    ["custom", "contains"],
  ])
    assert.equal(
      containerRelationOwner(edgeType(system, kind), relation(kind)),
      undefined,
      `${system}:${kind} is not ownership`,
    );
  assert.equal(
    containerRelationOwner(
      edgeType("class", "association"),
      relation("association", { aggregation: "composite" }),
    ),
    "source",
  );
  assert.equal(
    containerRelationOwner(
      edgeType("class", "association"),
      relation("association", { aggregation: "shared", aggregateEnd: "target" }),
    ),
    "target",
  );
  assert.equal(
    containerRelationOwner(edgeType("class", "association"), relation("association")),
    undefined,
  );
  assert.equal(
    containerRelationOwner(edgeType("class", "association"), {
      ...relation("association", { aggregation: "composite" }),
      targetId: "parent",
    }),
    undefined,
  );
});

test("native source slots keep member-to-owner direction with historical and runtime metadata", () => {
  for (const type of [
    edgeType("structree", "rel-project-partOf"),
    edgeType("structree", "rel-feature-project"),
    edgeType("progress", "rel-work_item-parent"),
    edgeType("dot-local", "rel-work_item-parent"),
  ])
    assert.equal(containerRelationOwner(type, relation(type.id)), "target", type.id);
  const extension = edgeType("project-sources", "rel-local_item-context", {
    sourceKind: "dot-local",
    containment: "target",
  });
  assert.equal(containerRelationOwner(extension, relation(extension.id)), "target");
  assert.equal(
    containerRelationOwner({ ...extension, containment: undefined }, relation(extension.id)),
    undefined,
  );
  assert.equal(
    containerRelationOwner(edgeType("custom", "rel-project-partOf"), relation("custom")),
    undefined,
    "A coincidentally named custom relationship cannot borrow native ownership",
  );
});

test("composed native task-queue bridges and BPMN subprocess context are recognized from real profile metadata", () => {
  const registry = new ProfileRegistry();
  const document = createDocument(
    { id: "composed-groups", name: "Composed groups" },
    registry.get("universal"),
  );
  const profile = composeModelProfile(document, registry.list());
  const queue = profile.edgeTypes.find((type) => type.id === "integration:queued-in")!;
  assert.equal(queue.sourceKind, "dot-local");
  const link = {
    id: "queue-member",
    type: queue.id,
    sourceId: "work",
    targetId: "queue",
    properties: {},
  };
  assert.equal(containerRelationOwner(queue, link, profile.id), "target");
  document.entities.work = { id: "work", type: queue.sources[0], label: "Work", properties: {} };
  document.entities.queue = { id: "queue", type: queue.targets[0], label: "Queue", properties: {} };
  document.relationships[link.id] = link;
  assert.deepEqual([...containerFacts(document, profile).members.get("queue")!], ["work"]);
  const subprocess = profile.nodeTypes.find(
    (type) => type.systemId === "bpmn" && type.localTypeId === "sub-process",
  )!;
  const context = profile.edgeTypes.find((type) => type.id === "integration:context-member-of")!;
  assert(
    context.targets.includes(subprocess.id),
    "A subprocess accepts explicit cross-subsystem context just like a process",
  );
});

test("composition and aggregation process owners become frames only when they enclose assigned members", () => {
  const { document, profile, view } = processFixture(),
    before = structuredClone(document);
  const facts = containerFacts(document, profile),
    frames = viewGroupFrames(document, profile, view),
    frame = frames.get("owner")!;
  assert(facts.containers.has("owner"));
  assert.deepEqual([...facts.members.get("owner")!], ["first", "second"]);
  assert.deepEqual(frame.members, ["first", "second"]);
  assert.deepEqual(frame.effectiveMembers, ["first", "second"]);
  assert.equal(frame.nativeContainer, false);
  assert.deepEqual(
    groupFrameAncestors(frames, "first").map((row) => row.occurrenceId),
    ["owner"],
  );
  assert(inside(frame.bounds, frame.content));
  assert(frame.content.y >= frame.header.y + frame.header.height);
  assert(
    frame.content.y <
      containerContentBounds(
        profile.nodeTypes.find((type) => type.id === "process")!,
        view.nodes.owner,
        profile.id,
      ).y,
  );
  assert.equal(groupEndpointBounds(frame, "external"), undefined);
  assert.deepEqual(groupEndpointBounds(frame, "first"), frame.header);
  const apart = structuredClone(view);
  apart.nodes.first.x += 1000;
  apart.nodes.second.x += 1000;
  assert.equal(
    viewGroupFrames(document, profile, apart).has("owner"),
    false,
    "An ordinary parent card is not an enormous invisible region",
  );
  assert.deepEqual(document, before);
});

test("native-shell fallback refuses contrary semantic ownership even when the other owner is hidden", () => {
  const { document, profile, view } = processFixture();
  const type: NodeType = { id: "frame", label: "Frame", shape: "group", color: "#456" };
  const extended = { ...profile, nodeTypes: [...profile.nodeTypes, type] };
  document.entities.frame = { id: "frame", type: "frame", label: "Frame", properties: {} };
  document.entities.free = { id: "free", type: "process", label: "Free", properties: {} };
  view.nodes.frame = occurrence("frame", 0, 0, 400, 400);
  view.nodes.free = occurrence("free", 90, 290, 100, 60);
  const visible = new Set(["frame", "first", "second", "free"]);
  const frame = viewGroupFrames(document, extended, view, {}, visible).get("frame")!;
  assert.deepEqual(frame.geometricMembers, ["free"]);
  assert.deepEqual(frame.effectiveMembers, ["free"]);
  const graph = liveGraph(document, extended, view);
  const owner = graph.children.find((node) => node.id === "node:frame") as WorkspaceNode;
  const child = graph.children.find((node) => node.id === "node:free") as WorkspaceNode;
  const render = (node: WorkspaceNode) =>
    new WorkspaceNodeView().render(node, {
      renderChildren: () => [],
    } as unknown as RenderingContext);
  const annotation = Object.assign(new WorkspaceNode(), {
    id: "annotation",
    position: { x: 0, y: 0 },
    size: { width: 200, height: 100 },
    args: { special: "annotation", label: "Annotation title", annotationText: "Annotation note" },
  });
  graph.add(annotation);
  const note = render(annotation);
  const annotationBaseline = (text: string) =>
    Number(
      find(
        note,
        (vnode) =>
          vnode.children?.some(
            (child) =>
              typeof child === "object" &&
              child?.sel === "tspan" &&
              (child.text === text ||
                child.children?.some((line) => typeof line === "object" && line?.text === text)),
          ) === true,
      )?.data?.attrs?.y,
    );
  const noteBody = find(note, (vnode) => vnode.data?.attrs?.["data-annotation-markdown"] === "true")
    ?.data?.attrs;
  assert(noteBody, "Annotation bodies use a bounded Markdown surface");
  assert(
    Number(noteBody.y) > annotationBaseline("Annotation title"),
    "Markdown starts below the title",
  );
  assert(Number(noteBody.x) + Number(noteBody.width) <= annotation.size.width);
  assert(Number(noteBody.y) + Number(noteBody.height) <= annotation.size.height);
  const captionGap = () => {
    const canvas = render(owner);
    const lines = (part: string) =>
      find(canvas, (node) => node.data?.attrs?.["data-node-caption"] === part)?.children ?? [];
    const baseline = (line: VNode | string | undefined) =>
      Number(typeof line === "object" ? line?.data?.attrs?.y : undefined);
    return baseline(lines("type")[0]) - baseline(lines("title").at(-1));
  };
  const populatedGap = captionGap();
  assert.equal(populatedGap, 21);
  const populated = viewGroupFrames(document, extended, view).get("frame")!;
  assert.equal(JSON.parse(String(owner.args?.groupFrameHeader)).height, populated.header.height);
  child.position = { ...child.position, x: 800 };
  updateMembershipGeometry(graph.children);
  const emptyAppearance = containerNodeAppearance(
    type,
    400,
    400,
    {},
    { fallbackSystemId: extended.id },
  )!;
  assert.equal(owner.args?.groupFrame, true);
  assert.deepEqual(JSON.parse(String(owner.args?.groupFrameHeader)), emptyAppearance.header);
  const emptyGap = captionGap();
  assert.equal(emptyGap, emptyAppearance.graphic.typeCaption.y - emptyAppearance.graphic.caption.y);
  assert(populatedGap < emptyGap, "A populated frame has tighter title and type baselines");
  assert(populated.header.height < emptyAppearance.header.height);
  assert(populated.content.y < emptyAppearance.content.y);
  child.position = { ...child.position, x: view.nodes.free.x };
  updateMembershipGeometry(graph.children);
  assert.equal(JSON.parse(String(owner.args?.groupFrameHeader)).height, populated.header.height);
  assert.equal(captionGap(), populatedGap);
  assert.equal(frame.members.length, 0, "Geometry is never persisted as canonical membership");
  assert(
    !frame.effectiveMembers.includes("first"),
    "Hidden semantic owner still wins over incidental enclosure",
  );
  const paletteOnly: NodeType = { ...type, shape: "rect", group: "Containers" };
  assert.equal(
    isContainerType(paletteOnly, "custom"),
    false,
    "Palette categories have no containment meaning",
  );
});

test("a populated native Structree project packs its captions and status above the member area", () => {
  const type: NodeType = {
    id: "project",
    systemId: "structree",
    sourceKind: "dot-local",
    label: "Project",
    shape: "group",
    color: "#52657c",
  };
  const properties = { status: "active" };
  const empty = containerNodeAppearance(type, 320, 220, properties)!;
  const filled = containerNodeAppearance(type, 320, 220, properties, { populated: true })!;
  assert.equal(filled.graphic.notation, "structree");
  const { caption, typeCaption, status } = filled.graphic;
  assert.equal(typeCaption.y - caption.y, 21);
  assert.equal(caption.rows, 1);
  assert.equal(caption.fontSize, empty.graphic.caption.fontSize);
  assert.equal(typeCaption.fontSize, empty.graphic.typeCaption.fontSize);
  assert(Number(status?.primitives[0]?.attrs.y) >= typeCaption.y + typeCaption.fontSize * 0.3);
  assert(filled.header.height < empty.header.height);
  assert(filled.content.y < empty.content.y);
  assert.deepEqual(filled.reserved, [filled.header]);
  assert.deepEqual(
    filled.graphic.primitives.filter((part) => part.outline),
    empty.graphic.primitives.filter((part) => part.outline),
  );
});

test("canvas and SVG keep process symbol and top title, and paint frame before edges and member cards", () => {
  const { document, profile, view } = processFixture(),
    snapshot = { document, checksum: "a".repeat(64) };
  document.entities.owner.label = "First title line\nSecond title line";
  const graph = liveGraph(document, profile, view),
    owner = graph.children.find((node) => node.id === "node:owner") as WorkspaceNode;
  const frame = viewGroupFrames(document, profile, view).get("owner")!;
  const type = profile.nodeTypes.find((type) => type.id === "process")!;
  const appearance = containerNodeAppearance(
    type,
    owner.size.width,
    owner.size.height,
    {},
    { fallbackSystemId: profile.id, populated: true, title: document.entities.owner.label },
  )!;
  const normal = nodeAppearance(
    type,
    owner.size.width,
    owner.size.height,
    {},
    { fallbackSystemId: profile.id },
  )!;
  assert.deepEqual(
    appearance.graphic.primitives.filter((part) => part.outline),
    normal.primitives.filter((part) => part.outline),
  );
  assert(appearance.graphic.caption.y < normal.caption.y);
  assert(appearance.graphic.primitives.some((part) => part.part === "group-header-divider"));
  const rendered = new WorkspaceNodeView().render(owner, {
    renderChildren: () => [],
  } as unknown as RenderingContext);
  assert.equal(rendered.data?.attrs?.["data-group-frame"], "true");
  const title = find(rendered, (node) => node.data?.attrs?.["data-archimate-caption"] === "title")!;
  assert.equal(title.data?.attrs?.y, appearance.graphic.caption.y);
  assert.equal(title.children?.length, 2);
  const lastTitle = title.children?.at(-1);
  const typeCaption = find(
    rendered,
    (node) => node.data?.attrs?.["data-archimate-caption"] === "type",
  )!;
  assert.equal(
    Number(typeCaption.data?.attrs?.y) -
      Number(typeof lastTitle === "object" && lastTitle?.data?.attrs?.y),
    21,
  );
  assert.equal(JSON.parse(String(owner.args?.groupFrameHeader)).height, frame.header.height);
  updateMembershipGeometry(graph.children);
  assert.equal(JSON.parse(String(owner.args?.groupFrameHeader)).height, frame.header.height);
  const ids = graph.children.map((node) => node.id);
  assert(ids.indexOf("node:owner") < ids.indexOf("edge:between"));
  assert(ids.indexOf("edge:between") < ids.indexOf("node:first"));
  const output = renderViewSvg(snapshot, profile, view).svg;
  assert.match(
    output,
    new RegExp(
      `<line\\b(?=[^>]*y1="${appearance.header.height}")[^>]*data-archimate-part="group-header-divider"`,
    ),
  );
  assert(output.indexOf('data-group-frame="true"') < output.indexOf('stroke-width="1.75"'));
  assert(output.indexOf('stroke-width="1.75"') < output.indexOf("translate(70 135)"));
});

test("owner-child header anchors match SVG in both directions while external edges and ports stay on the body", () => {
  const { document, profile, view } = processFixture(),
    graph = liveGraph(document, profile, view),
    router = new WorkspaceEdgeRouter();
  const edge = graph.children.find((node) => node.id === "edge:within") as GEdge;
  const route = router.route(edge),
    frame = viewGroupFrames(document, profile, view).get("owner")!;
  assert.equal(route[0].y, frame.header.y + frame.header.height);
  assert.equal(
    route.at(-1)!.y,
    view.nodes.first.y,
    "Child aims at the header center, not the full group center",
  );
  const svg = renderViewSvg({ document, checksum: "x" }, profile, view).svg;
  assert(svg.includes(`d="${routePath(routeSegments(route, "polyline"))}"`));
  const outside = graph.children.find((node) => node.id === "edge:outside") as GEdge;
  const target = view.nodes.external,
    expected = centerBodyAnchor(view.nodes.owner, "rounded", {
      x: target.x + target.width / 2,
      y: target.y + target.height / 2,
    });
  assert.deepEqual({ x: router.route(outside)[0].x, y: router.route(outside)[0].y }, expected);
  const owner = graph.children.find((node) => node.id === "node:owner") as WorkspaceNode;
  const port = Object.assign(new GPort(), {
    id: "named-port",
    position: { x: owner.size.width, y: 160 },
    size: { width: 20, height: 16 },
    args: { side: "right" },
  });
  owner.add(port);
  edge.sourceId = port.id;
  const anchor = portOuterAnchor(port.bounds, "right");
  assert.deepEqual(
    { x: router.route(edge)[0].x, y: router.route(edge)[0].y },
    { x: owner.position.x + anchor.x, y: owner.position.y + anchor.y },
  );
  edge.sourceId = "node:first";
  edge.targetId = owner.id;
  const reverse = router.route(edge);
  assert.equal(reverse.at(-1)!.y, frame.header.y + frame.header.height);
});

test("live movement changes frame activation and ancestry without stale routing cache or layer order", () => {
  const { document, profile, view } = processFixture(),
    graph = liveGraph(document, profile, view),
    router = new WorkspaceEdgeRouter();
  const first = graph.children.find((node) => node.id === "node:first") as WorkspaceNode;
  const second = graph.children.find((node) => node.id === "node:second") as WorkspaceNode;
  const owner = graph.children.find((node) => node.id === "node:owner") as WorkspaceNode;
  const edge = graph.children.find((node) => node.id === "edge:owns-first") as GEdge;
  const before = router.route(edge);
  assert.equal(edge.args?.membershipHidden, true);
  first.position = { ...first.position, x: first.position.x + 800 };
  second.position = { ...second.position, x: second.position.x + 800 };
  updateMembershipGeometry(graph.children);
  orderSceneContainers(graph);
  assert.equal(owner.args?.groupFrame, false);
  assert.equal(edge.args?.membershipHidden, false);
  assert.notDeepEqual(router.route(edge)[0], before[0]);
  first.position = { ...first.position, x: first.position.x - 800 };
  second.position = { ...second.position, x: second.position.x - 800 };
  updateMembershipGeometry(graph.children);
  orderSceneContainers(graph);
  assert.equal(owner.args?.groupFrame, true);
  assert.equal(edge.args?.membershipHidden, true);
  assert.deepEqual(router.route(edge), before);
  assert.equal(graph.children[0], owner);
});

test("internal ownership is omitted from SVG and route metrics while external ownership keeps its stored bends", async () => {
  const { document, profile } = processFixture(),
    snapshot = { document, checksum: "group-membership" };
  const occurrence = document.views.main.edges["owns-first"];
  occurrence.routingPoints = [
    { x: 125, y: 15 },
    { x: 680, y: 15 },
  ];
  const before = structuredClone(document);
  const output = renderViewSvg(snapshot, profile, projectView(document, profile, "main"));
  assert.equal(output.edges, 3);
  assert.equal(output.omittedEdges, 0);
  assert.doesNotMatch(output.svg, /L 125,15/);
  const exported = compileSvgExport(snapshot, profile, { viewId: "main", limits: { edges: 3 } });
  assert.equal(exported.completeness, "complete");
  assert.equal(exported.manifest.counts.edges, 3);
  assert.equal(measureViewEdgeLengths(document, profile, "main").summary.edgeCount, 3);
  let audited: string[] | undefined;
  await planSchematicLayout(
    document,
    profile,
    "main",
    {
      operation: "route-only",
      arrangement: "banded",
      direction: "right",
      spacing: 72,
      caption: "hidden",
      nodeIds: [],
    },
    undefined,
    {
      routes: ({ routes }) => {
        audited = routes.map((route) => route.edge.occurrence.id);
      },
    },
  );
  assert.deepEqual(audited, ["between", "outside", "within"]);

  const { y, width, height } = document.views.main.nodes.first;
  const outside = applyOperations(document, profile, [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "first",
      bounds: { x: 755, y, width, height },
    },
  ]);
  const outsideView = projectView(outside, profile, "main");
  const graph = liveGraph(outside, profile, outsideView);
  const owner = graph.children.find((node) => node.id === "node:owner") as WorkspaceNode;
  const first = graph.children.find((edge) => edge.id === "edge:owns-first") as GEdge;
  const second = graph.children.find((edge) => edge.id === "edge:owns-second") as GEdge;
  assert.equal(owner.args?.groupFrame, true, "The owner still encloses its second child.");
  assert.equal(first.args?.membershipHidden, false);
  assert.equal(second.args?.membershipHidden, true);
  assert.deepEqual(outsideView.edges["owns-first"], occurrence);
  const external = renderViewSvg({ ...snapshot, document: outside }, profile, outsideView);
  assert.equal(external.edges, 4);
  assert.match(external.svg, /L 125,15/);
  assert.deepEqual(document, before);
});

test("BPMN subprocess ownership and native lane rails share safe member content bounds", () => {
  const profile = bpmnProfile;
  const document = applyOperations(
    createDocument({ id: "bpmn-groups", name: "Groups" }, profile),
    profile,
    [
      {
        kind: "createEntity",
        entity: { id: "parent", type: "sub-process", label: "Parent", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "child", type: "task", label: "Child", properties: { processId: "parent" } },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: occurrence("parent", 0, 0, 400, 300),
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: occurrence("child", 100, 100, 120, 80),
      },
    ],
  );
  const frames = viewGroupFrames(document, profile, document.views.main);
  assert.deepEqual(frames.get("parent")?.members, ["child"]);
  const lane = profile.nodeTypes.find((type) => type.id === "lane")!;
  const appearance = containerNodeAppearance(lane, 500, 300, {}, { fallbackSystemId: "bpmn" })!;
  assert.equal(appearance.graphic.caption.placement, "rail");
  assert(appearance.content.x > appearance.header.width);
  assert(inside({ x: 0, y: 0, width: 500, height: 300 }, appearance.content));
  const tiny = containerNodeAppearance(
    archimateProfile.nodeTypes.find((type) => type.id === "process")!,
    80,
    35,
    {},
    { fallbackSystemId: "archimate4" },
  )!;
  assert(tiny.content.y >= tiny.header.height);
  assert(inside({ x: 0, y: 0, width: 80, height: 35 }, tiny.content));
});
