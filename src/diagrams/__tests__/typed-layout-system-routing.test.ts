import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type {
  Bounds,
  DiagramDisplayOptions,
  Entity,
  LayoutDirection,
  ModelDocument,
  Operation,
  Point,
  Profile,
} from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { orthogonalBodyAnchor } from "../edge-anchors.js";
import { nodePortLayoutBounds, portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView, viewRelationshipCaption } from "../projections.js";
import { type SchematicLayoutPlan, schematicBand, schematicEdgeRole } from "../schematic-layout.js";
import { reusableSchematicPath } from "../schematic-route-validation.js";
import type { SchematicRoutedEdge } from "../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";
import { effectiveSlotDisplay } from "../slot-presentation.js";
import { renderViewSvg } from "../svg-preview.js";
import { typedViewLayouts } from "../typed-layout/catalog.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";
import { TYPED_LAYOUT_BUDGET_MS } from "../typed-layout/execution.js";
import {
  compareRouteQuality,
  createTypedRouteQualityContext,
  scoreTypedRoutes,
  validTypedRoute,
} from "../typed-layout/route-quality.js";
import { edgeTypeForView, nodeTypeForView } from "../view-representation.js";

type ObjectInput =
  | string
  | { type: string; entityId?: string; properties?: Entity["properties"]; ports?: Entity["ports"] };
type Arc = [
  id: string,
  type: string,
  source: string,
  target: string,
  sourcePort?: string,
  targetPort?: string,
];
interface FixtureSpec {
  layoutId: string;
  viewTypeId: string;
  objects: Record<string, ObjectInput>;
  arcs: Arc[];
  display?: DiagramDisplayOptions;
  /** A real semantic axis: chronological iterations or business/application allocation bands. */
  directionPair?: [string, string];
}
const registry = new ProfileRegistry();
const portPair: Entity["ports"] = [
  { id: "allocation", label: "Allocation", side: "right", direction: "out" },
  { id: "context", label: "Context", side: "right", direction: "both" },
];
const fixtures: FixtureSpec[] = [
  {
    layoutId: "safe.delivery-lanes",
    viewTypeId: "work",
    objects: {
      art: "art",
      team: "agileTeam",
      backlog: "teamBacklog",
      feature: "feature",
      story: "story",
    },
    arcs: [
      ["organizes", "organizes", "art", "team"],
      ["backlog", "managesBacklog", "team", "backlog"],
      ["tracked", "tracks", "backlog", "story"],
      ["delivered", "delivers", "team", "feature"],
      ["decomposed", "decomposesInto", "feature", "story"],
    ],
  },
  {
    layoutId: "safe.pi-board",
    viewTypeId: "planning",
    objects: {
      team: "agileTeam",
      pi: { type: "pi", properties: { startDate: "2026-01-01" } },
      first: { type: "iteration", properties: { startDate: "2026-01-01" } },
      second: { type: "iteration", properties: { startDate: "2026-01-15" } },
      early: "story",
      late: "story",
    },
    arcs: [
      ["first-timebox", "schedules", "pi", "first"],
      ["second-timebox", "schedules", "pi", "second"],
      ["first-plan", "plans", "first", "early"],
      ["second-plan", "plans", "second", "late"],
      ["owns-early", "delivers", "team", "early"],
      ["owns-late", "delivers", "team", "late"],
      ["dependency", "dependsOn", "late", "early"],
    ],
    directionPair: ["first", "second"],
  },
  {
    layoutId: "safe.work-breakdown",
    viewTypeId: "work",
    objects: {
      epic: "epic",
      featureA: "feature",
      featureB: "feature",
      storyA: "story",
      storyB: "story",
      repeatedStory: { type: "story", entityId: "storyA" },
    },
    arcs: [
      ["feature-a", "decomposesInto", "epic", "featureA"],
      ["feature-b", "decomposesInto", "epic", "featureB"],
      ["story-a", "decomposesInto", "featureA", "storyA"],
      ["story-b", "decomposesInto", "featureB", "storyB"],
    ],
  },
  {
    layoutId: "safe.outcome-evidence",
    viewTypeId: "ai-outcomes",
    objects: {
      hypothesis: "hypothesis",
      experiment: "experiment",
      evidence: "evidence",
      otherExperiment: "experiment",
      otherEvidence: "evidence",
      metric: "metric",
    },
    arcs: [
      ["tests", "testsHypothesis", "experiment", "hypothesis"],
      ["evidence", "produces", "experiment", "evidence"],
      ["other-evidence", "produces", "otherExperiment", "otherEvidence"],
    ],
  },
  {
    layoutId: "safe.governance",
    viewTypeId: "ai-governance",
    objects: {
      policy: "embeddedPolicy",
      workflow: "aiWorkflow",
      review: "humanReview",
      risk: "aiRisk",
    },
    arcs: [
      ["governs", "governs", "policy", "workflow"],
      ["validates", "validates", "review", "workflow"],
      ["mitigates", "mitigates", "review", "risk"],
    ],
  },
  {
    layoutId: "archimate.organization",
    viewTypeId: "organization",
    objects: {
      company: "businessActor",
      department: "businessActor",
      role: "role",
      peer: "businessActor",
    },
    arcs: [
      ["department", "composition", "company", "department"],
      ["allocation", "assignment", "department", "role"],
      ["peer-context", "association", "peer", "role"],
    ],
  },
  {
    layoutId: "archimate.process-spine",
    viewTypeId: "process",
    objects: {
      start: "event",
      work: "process",
      finish: "event",
      actor: "businessActor",
      role: "role",
      information: "businessObject",
    },
    arcs: [
      ["starts", "triggering", "start", "work"],
      ["finishes", "triggering", "work", "finish"],
      ["allocation", "assignment", "actor", "role"],
      ["performs", "assignment", "role", "work"],
      ["reads", "access", "work", "information"],
    ],
  },
  {
    layoutId: "archimate.realization-layers",
    viewTypeId: "service-realization",
    display: { mode: "structree-with-slots" },
    objects: {
      actor: "businessActor",
      humanRole: "role",
      process: "process",
      businessService: "service",
      app: { type: "applicationComponent", ports: portPair },
      appRole: "role",
      behavior: "function",
      applicationService: "service",
    },
    arcs: [
      ["human-allocation", "assignment", "actor", "humanRole"],
      ["human-work", "assignment", "humanRole", "process"],
      ["business-service", "realization", "process", "businessService"],
      ["app-allocation", "assignment", "app", "appRole", "allocation"],
      ["app-work", "assignment", "appRole", "behavior"],
      ["application-service", "realization", "behavior", "applicationService"],
    ],
    directionPair: ["actor", "app"],
  },
  {
    layoutId: "archimate.application-cooperation",
    viewTypeId: "application-cooperation",
    objects: {
      provider: "applicationComponent",
      role: "role",
      behavior: "function",
      service: "service",
      consumer: "applicationComponent",
      information: "dataObject",
    },
    arcs: [
      ["allocation", "assignment", "provider", "role"],
      ["performs", "assignment", "role", "behavior"],
      ["provides", "realization", "behavior", "service"],
      ["serves", "serving", "service", "consumer"],
      ["reads", "access", "behavior", "information"],
    ],
  },
  {
    layoutId: "archimate.deployment",
    viewTypeId: "deployment",
    objects: {
      app: "applicationComponent",
      artifact: "artifact",
      host: "systemSoftware",
      runtime: "node",
      otherApp: "applicationComponent",
      otherArtifact: "artifact",
      otherHost: "systemSoftware",
      otherRuntime: "node",
    },
    arcs: [
      ["implements", "realization", "artifact", "app"],
      ["deploys", "assignment", "host", "artifact"],
      ["hosts", "composition", "runtime", "host"],
      ["other-implements", "realization", "otherArtifact", "otherApp"],
      ["other-deploys", "assignment", "otherHost", "otherArtifact"],
      ["other-hosts", "composition", "otherRuntime", "otherHost"],
    ],
  },
  {
    layoutId: "archimate.capability-map",
    viewTypeId: "capability-realization",
    objects: {
      capability: "capability",
      child: "capability",
      resource: "resource",
      process: "process",
      disconnected: "valueStream",
    },
    arcs: [
      ["decomposes", "composition", "capability", "child"],
      ["resources", "assignment", "resource", "child"],
      ["realizes", "realization", "process", "child"],
    ],
  },
  {
    layoutId: "archimate.motivation",
    viewTypeId: "motivation",
    objects: {
      driver: "driver",
      assessment: "assessment",
      goal: "goal",
      requirement: "requirement",
      disconnected: "driver",
    },
    arcs: [
      ["assesses", "association", "driver", "assessment"],
      ["influences", "influence", "assessment", "goal"],
      ["affects", "influence", "requirement", "goal"],
    ],
  },
  {
    layoutId: "archimate.implementation",
    viewTypeId: "implementation",
    objects: {
      first: "workPackage",
      second: "workPackage",
      event: "event",
      deliverable: "deliverable",
      target: "plateau",
    },
    arcs: [
      ["continues", "triggering", "first", "second"],
      ["completes", "triggering", "second", "event"],
      ["delivers", "realization", "second", "deliverable"],
      ["target-state", "realization", "deliverable", "target"],
    ],
  },
  {
    layoutId: "archimate.information-hierarchy",
    viewTypeId: "application",
    objects: { root: "dataObject", part: "dataObject", subtype: "dataObject" },
    arcs: [
      ["owns", "composition", "root", "part"],
      ["refines", "specialization", "subtype", "part"],
    ],
    directionPair: ["root", "subtype"],
  },
  {
    layoutId: "archimate.traceability",
    viewTypeId: "service-realization",
    objects: { p: "process", s: "service", f: "function", t: "service" },
    arcs: [
      ["first", "realization", "p", "s"],
      ["second", "realization", "f", "t"],
    ],
    directionPair: ["p", "s"],
  },
  {
    layoutId: "archimate.consumer-stack",
    viewTypeId: "application-usage",
    objects: { consumer: "process", service: "service", provider: "function" },
    arcs: [
      ["supports", "serving", "service", "consumer"],
      ["provides", "realization", "provider", "service"],
    ],
    directionPair: ["consumer", "provider"],
  },
  {
    layoutId: "archimate.motivation-up",
    viewTypeId: "motivation",
    objects: { assessment: "assessment", goal: "goal", requirement: "requirement" },
    arcs: [
      ["influences", "influence", "assessment", "goal"],
      ["affects", "influence", "requirement", "goal"],
    ],
    directionPair: ["assessment", "goal"],
  },
];

function fixture(spec: FixtureSpec): { document: ModelDocument; profile: Profile } {
  const definition = typedViewLayouts.find((layout) => layout.id === spec.layoutId);
  assert(definition, `${spec.layoutId} exists`);
  const profile = registry.get(definition.systemId),
    viewType = profile.viewTypes!.find((view) => view.id === spec.viewTypeId);
  assert(
    viewType && definition.viewTypes.includes(viewType.id),
    `${spec.layoutId} supports ${spec.viewTypeId}`,
  );
  const operations: Operation[] = [
    { kind: "setViewType", viewId: "main", viewTypeId: spec.viewTypeId },
  ];
  const entities = new Map<string, Entity>(),
    entitiesByOccurrence = new Map<string, Entity>();
  for (const [index, [id, input]] of Object.entries(spec.objects).entries()) {
    const value = typeof input === "string" ? { type: input } : input;
    assert(profile.nodeTypes.some((type) => type.id === value.type));
    assert(
      !viewType.nodeTypes || viewType.nodeTypes.includes(value.type),
      `${value.type} is visible in ${spec.viewTypeId}`,
    );
    const entityId = value.entityId ?? id;
    const entity: Entity = entities.get(entityId) ?? {
      id: entityId,
      type: value.type,
      label: entityId,
      properties: value.properties ?? {},
      ...(value.ports ? { ports: structuredClone(value.ports) } : {}),
    };
    if (!entities.has(entityId)) {
      entities.set(entityId, entity);
      operations.push({ kind: "createEntity", entity });
    }
    entitiesByOccurrence.set(id, entity);
    operations.push({
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: {
        id,
        entityId,
        x: 100 + (index % 5) * 360,
        y: 80 + Math.floor(index / 5) * 240,
        width: 150 + (index % 3) * 14,
        height: 80 + (index % 2) * 12,
      },
    });
  }
  for (const [id, typeId, source, target, sourcePortId, targetPortId] of spec.arcs) {
    const type = profile.edgeTypes.find((type) => type.id === typeId),
      from = entitiesByOccurrence.get(source),
      to = entitiesByOccurrence.get(target);
    assert(type && from && to, `${id} resolves its declared type and endpoints`);
    assert(
      !viewType.edgeTypes || viewType.edgeTypes.includes(typeId),
      `${typeId} is visible in ${spec.viewTypeId}`,
    );
    assert(
      type.connections
        ? type.connections.some((pair) => pair.source === from.type && pair.target === to.type)
        : type.sources.includes(from.type) && type.targets.includes(to.type),
      `${id}: ${typeId} permits ${from.type} → ${to.type}`,
    );
    const relationshipId = `rel-${id}`;
    operations.push(
      {
        kind: "createRelationship",
        relationship: {
          id: relationshipId,
          type: typeId,
          sourceId: from.id,
          targetId: to.id,
          properties: {},
          ...(sourcePortId ? { sourcePortId } : {}),
          ...(targetPortId ? { targetPortId } : {}),
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: `edge-${id}`,
          relationshipId,
          sourceOccurrenceId: source,
          targetOccurrenceId: target,
          routing: "orthogonal-rounded",
        },
      },
    );
  }
  operations.push({
    kind: "cloneView",
    sourceViewId: "main",
    viewId: "other",
    name: "Independent saved view",
  });
  let document = createDocument(
    {
      id: spec.layoutId.replaceAll(".", "-"),
      name: "System routing regression",
      profileId: profile.id,
    },
    profile,
  );
  document = applyOperations(document, profile, operations.slice(0, 1));
  // Keep each semantic-create/explicit-occurrence pair in one bounded command,
  // so intermediate implicit relationship placement cannot add a second copy.
  for (let index = 1; index < operations.length; index += 200)
    document = applyOperations(document, profile, operations.slice(index, index + 200));
  const projected = projectView(document, profile, "main");
  assert.equal(projected.hiddenNodeCount, 0);
  assert.equal(projected.hiddenEdgeCount, 0);
  return { document, profile };
}

function intersects(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
function assertSemantics(before: ModelDocument, after: ModelDocument): void {
  assert.deepEqual(after.entities, before.entities);
  assert.deepEqual(after.relationships, before.relationships);
  assert.deepEqual(after.views.other, before.views.other);
  assert.deepEqual(
    Object.keys(after.views.main.nodes).sort(),
    Object.keys(before.views.main.nodes).sort(),
  );
  assert.deepEqual(
    Object.keys(after.views.main.edges).sort(),
    Object.keys(before.views.main.edges).sort(),
  );
  for (const [id, node] of Object.entries(before.views.main.nodes)) {
    const actual = after.views.main.nodes[id];
    assert.equal(actual.entityId, node.entityId);
    assert.equal(actual.width, node.width);
    assert.equal(actual.height, node.height);
  }
  for (const [id, edge] of Object.entries(before.views.main.edges)) {
    const actual = after.views.main.edges[id];
    assert.equal(actual.relationshipId, edge.relationshipId);
    assert.equal(actual.sourceOccurrenceId, edge.sourceOccurrenceId);
    assert.equal(actual.targetOccurrenceId, edge.targetOccurrenceId);
  }
}

/** Independently reconstruct saved geometry, including empty-bend straight routes. */
function geometry(
  document: ModelDocument,
  profile: Profile,
  display: DiagramDisplayOptions,
): { nodes: SchematicNode[]; routes: SchematicRoutedEdge[] } {
  const view = projectView(document, profile, "main"),
    ports = portsForView(document, profile, view, display);
  const nodes: SchematicNode[] = Object.values(view.nodes).map((occurrence) => {
    const entity = document.entities[occurrence.entityId],
      type = profile.nodeTypes.find((type) => type.id === entity.type)!;
    return {
      occurrence,
      type: nodeTypeForView(type, display, entity),
      ports: ports.get(occurrence.id),
      slotDisplay: effectiveSlotDisplay(display, entity.id),
      envelope: nodePortLayoutBounds(occurrence, ports.get(occurrence.id)),
      hint: view.nodeHints?.[occurrence.id],
      band: schematicBand(profile, type, view.nodeHints?.[occurrence.id]),
    };
  });
  nodes.forEach((node, index) => {
    assert(Object.values(node.envelope).every(Number.isFinite));
    for (const other of nodes.slice(index + 1))
      assert(
        !intersects(node.envelope, other.envelope),
        `${node.occurrence.id} overlaps ${other.occurrence.id}, including port tabs`,
      );
  });
  const context = createTypedRouteQualityContext(nodes);
  const center = (node: SchematicNode): Point => ({
    x: node.occurrence.x + node.occurrence.width / 2,
    y: node.occurrence.y + node.occurrence.height / 2,
  });
  const anchor = (node: SchematicNode, id: string | undefined, toward: Point): Point => {
    if (node.slotDisplay === "collapsed") id = undefined;
    const port = id
      ? portTabs(node.ports, node.occurrence).find((port) => port.id === id)
      : undefined;
    return port
      ? { x: node.occurrence.x + port.anchor.x, y: node.occurrence.y + port.anchor.y }
      : orthogonalBodyAnchor(node.occurrence, node.type.shape, toward);
  };
  const routes = Object.values(view.edges).map((occurrence) => {
    const relationship = document.relationships[occurrence.relationshipId],
      type = profile.edgeTypes.find((type) => type.id === relationship.type)!;
    const appearance = edgeTypeForView(type, display, relationship);
    const edge: SchematicEdge = {
      occurrence,
      relationship,
      type: appearance,
      role: schematicEdgeRole(profile, type),
      caption: viewRelationshipCaption(
        relationship,
        appearance,
        profile.id,
        view.layout?.caption ?? "type",
      ),
      groupingTitle: viewRelationshipCaption(relationship, appearance, profile.id, "label"),
    };
    assert.equal(occurrence.routeMode, "auto");
    assert.equal(occurrence.routing, "orthogonal-rounded");
    let points = reusableSchematicPath(edge, context.nodes, context.obstacles);
    if (!occurrence.routingPoints?.length) {
      const source = context.nodes.get(occurrence.sourceOccurrenceId)!,
        target = context.nodes.get(occurrence.targetOccurrenceId)!;
      const from = anchor(source, relationship.sourcePortId, center(target));
      const to = anchor(target, relationship.targetPortId, from);
      points = [from, to];
    }
    assert(points, `Saved route ${occurrence.id} still passes the endpoint and obstacle guard`);
    const route = { edge, points };
    assert(
      validTypedRoute(route, context),
      `Saved route ${occurrence.id} has valid exact terminals`,
    );
    return route;
  });
  return { nodes, routes };
}

function assertCompletePlan(
  document: ModelDocument,
  profile: Profile,
  plan: SchematicLayoutPlan,
  display: DiagramDisplayOptions = {},
): ModelDocument {
  const quality = plan.stats.typedRefinement?.qualityAfter;
  assert(quality?.complete, "The returned plan has a complete route assessment");
  assert.equal(quality.invalidRoutes, 0);
  assert.equal(quality.obstacleViolations, 0);
  assert.equal(quality.selfIntersections, 0);
  assert.equal(quality.routes, Object.keys(document.views.main.edges).length);
  assert.equal(plan.stats.failedEdges, 0);
  assert(plan.operations.every((operation) => operation.kind === "updateViewLayout"));
  assert(compareRouteQuality(quality, plan.stats.typedRefinement!.qualityBefore!) <= 0);
  const after = applyOperations(document, profile, plan.operations);
  assertSemantics(document, after);
  const reconstructed = scoreTypedRoutes(geometry(after, profile, display));
  assert(reconstructed.complete);
  assert.equal(reconstructed.invalidRoutes, 0);
  assert.equal(reconstructed.obstacleViolations, 0);
  assert.equal(reconstructed.selfIntersections, 0);
  assert.equal(reconstructed.routes, quality.routes);
  return after;
}

test("the real routing fixtures cover all seventeen published specialized algorithms", () => {
  assert.equal(fixtures.length, 17);
  assert.deepEqual(
    fixtures.map((value) => value.layoutId).sort(),
    typedViewLayouts.map((value) => value.id).sort(),
  );
});

for (const spec of fixtures) {
  const definition = typedViewLayouts.find((layout) => layout.id === spec.layoutId)!;
  const directions: LayoutDirection[] = spec.directionPair
    ? ["right", "down", "left", "up"]
    : [definition.defaultDirection];
  for (const direction of directions)
    test(`${spec.layoutId} routes valid typed objects in ${direction} direction without changing semantics or membership`, {
      timeout: 8_000,
    }, async () => {
      const { document, profile } = fixture(spec),
        before = structuredClone(document);
      const plan = await planTypedViewLayout(document, profile, "main", {
        algorithm: "typed",
        layoutId: spec.layoutId,
        direction,
        spacing: 72,
        routeEdges: true,
        relationDirection: "forward",
        connectionRouting: "perpendicular",
        respectPins: true,
        preserveManualRoutes: true,
        display: spec.display,
      });
      assert.deepEqual(document, before, "Planning is read-only");
      const after = assertCompletePlan(document, profile, plan, spec.display);
      assert.equal(after.views.main.layout?.typedLayout?.id, spec.layoutId);
      assert.equal(after.views.main.layout?.direction, direction);
      if (definition.systemId === "archimate4" && direction === definition.defaultDirection) {
        const render = (model: ModelDocument) =>
          renderViewSvg(
            { document: model, checksum: "a".repeat(64) },
            profile,
            projectView(model, profile, "main"),
            1024 * 1024,
            spec.display,
          );
        const original = render(before);
        const preview = render(after);
        assert.equal(preview.nodes, Object.keys(spec.objects).length);
        assert.equal(preview.edges, original.edges);
        assert.notEqual(preview.svg, original.svg);
        assert.doesNotMatch(preview.svg, /NaN|Infinity|undefined/);
        for (const node of Object.values(after.views.main.nodes))
          assert(preview.svg.includes(`translate(${node.x} ${node.y})`), node.id);
      }
      if (spec.directionPair) {
        const [a, b] = spec.directionPair.map((id) => after.views.main.nodes[id]);
        const first = direction === "right" || direction === "left" ? a.x : a.y;
        const second = direction === "right" || direction === "left" ? b.x : b.y;
        assert(
          direction === "right" || direction === "down" ? first < second : first > second,
          `${spec.directionPair.join(" then ")} follows ${direction}`,
        );
      }
    });
}

test("a moderately dense branched model honors the real shared five-second budget and returns only fully verified geometry or an explicit no-op", {
  timeout: 10_000,
}, async () => {
  const objects: FixtureSpec["objects"] = { start: "event", finish: "event" },
    arcs: Arc[] = [];
  const levels = 9,
    branches = 8;
  for (let level = 0; level < levels; level++)
    for (let branch = 0; branch < branches; branch++) {
      const id = `work-${level}-${branch}`;
      objects[id] = "process";
      if (level === 0) arcs.push([`start-${branch}`, "triggering", "start", id]);
      else
        for (const previous of [branch, (branch + 1) % branches, (branch + 2) % branches])
          arcs.push([
            `branch-${level}-${branch}-${previous}`,
            "triggering",
            `work-${level - 1}-${previous}`,
            id,
          ]);
      if (level === levels - 1) arcs.push([`finish-${branch}`, "triggering", id, "finish"]);
    }
  const spec: FixtureSpec = {
    layoutId: "archimate.process-spine",
    viewTypeId: "process",
    objects,
    arcs,
  };
  const { document, profile } = fixture(spec),
    original = structuredClone(document),
    checkpoints: SchematicLayoutPlan[] = [];
  const started = performance.now();
  const plan = await planTypedViewLayout(
    document,
    profile,
    "main",
    {
      algorithm: "typed",
      layoutId: spec.layoutId,
      direction: "right",
      spacing: 72,
      routeEdges: true,
      relationDirection: "forward",
      connectionRouting: "perpendicular",
    },
    undefined,
    { checkpoint: (value) => checkpoints.push(value) },
  );
  const elapsed = performance.now() - started;
  assert.equal(plan.stats.typedRefinement?.budgetMs, TYPED_LAYOUT_BUDGET_MS);
  // Wall-clock tolerance covers timer/CI scheduling, never another planning budget.
  assert(
    elapsed < TYPED_LAYOUT_BUDGET_MS + 1_000,
    `The shared ${TYPED_LAYOUT_BUDGET_MS} ms budget took ${elapsed.toFixed(0)} ms`,
  );
  assert.deepEqual(
    document,
    original,
    "The planner leaves the live view untouched during all passes",
  );
  for (const checkpoint of checkpoints) {
    assert(checkpoint.stats.typedRefinement?.qualityAfter?.complete);
    assert.equal(checkpoint.stats.typedRefinement.qualityAfter.invalidRoutes, 0);
    assert.equal(checkpoint.stats.typedRefinement.qualityAfter.obstacleViolations, 0);
    assert.equal(checkpoint.stats.typedRefinement.qualityAfter.routes, arcs.length);
    assertCompletePlan(document, profile, checkpoint);
  }
  if (plan.stats.typedRefinement?.qualityAfter) {
    assert(checkpoints.length > 0);
    assert.deepEqual(plan.operations, checkpoints.at(-1)!.operations);
    assertCompletePlan(document, profile, plan);
  } else {
    assert.deepEqual(plan.operations, []);
    assert.equal(plan.nodeCount, 0);
    assert.equal(plan.edgeCount, 0);
    assert.equal(plan.stats.typedRefinement?.stopReason, "budget");
    assert(plan.warnings.some((warning) => warning.includes("current view is unchanged")));
    assert.equal(checkpoints.length, 0, "No partially routed candidate was published");
    assert.deepEqual(document, original);
  }
});
