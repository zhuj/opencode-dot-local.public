import assert from "node:assert/strict";
import test from "node:test";
import {
  BALANCED_ROUTING_DEFAULTS,
  balancedRouteCaption,
  balancedRouteProblems,
  coincidentCrossingPoints,
  measureBalancedPair,
  measureBalancedRoutes,
  prepareBalancedRoute,
} from "../balanced-route-geometry.js";
import { routePoint, routeSegments, routeTangent } from "../client/routing.js";
import type {
  Bounds,
  EdgeMarker,
  EdgeRouting,
  NodeShape,
  Point,
  PortDefinition,
} from "../contracts.js";
import { centerBodyAnchor } from "../edge-anchors.js";
import { placedRouteLabel } from "../edge-labels.js";
import { nodePortBounds, portTabs } from "../port-geometry.js";
import { inflate } from "../schematic-geometry.js";
import { type SchematicRoutedEdge, schematicSegmentCrossesBounds } from "../schematic-sharing.js";
import type { SchematicNode } from "../schematic-types.js";

const node = (id: string, bounds: Bounds, ports?: PortDefinition[]): SchematicNode => ({
  occurrence: { id, entityId: id, ...bounds },
  type: { id: "box", label: "Box", shape: "rect", color: "#496998" },
  ...(ports ? { ports } : {}),
  envelope: nodePortBounds(bounds, ports),
  band: { id: "review", order: 0 },
});

function route(
  id: string,
  points: readonly Point[],
  options: {
    routing?: EdgeRouting;
    sourceId?: string;
    targetId?: string;
    sourcePortId?: string;
    targetPortId?: string;
    caption?: string;
    sourceMarker?: EdgeMarker;
    targetMarker?: EdgeMarker;
  } = {},
): SchematicRoutedEdge {
  const sourceId = options.sourceId ?? `${id}-source`,
    targetId = options.targetId ?? `${id}-target`;
  return {
    points,
    edge: {
      occurrence: {
        id,
        relationshipId: id,
        sourceOccurrenceId: sourceId,
        targetOccurrenceId: targetId,
        routing: options.routing ?? "polyline",
        routeMode: "auto",
      },
      relationship: {
        id,
        type: "relation",
        sourceId,
        targetId,
        properties: {},
        ...(options.sourcePortId === undefined ? {} : { sourcePortId: options.sourcePortId }),
        ...(options.targetPortId === undefined ? {} : { targetPortId: options.targetPortId }),
      },
      type: {
        id: "relation",
        label: "Relation",
        sources: ["box"],
        targets: ["box"],
        sourceMarker: options.sourceMarker ?? "none",
        targetMarker: options.targetMarker ?? "none",
      },
      role: { role: "association", direction: "forward" },
      caption: options.caption ?? "",
    },
  };
}

test("named-port endpoint exemptions never permit an inward path through its own body", () => {
  const source = node("source", { x: 0, y: 0, width: 100, height: 100 }, [
    { id: "out", label: "Out", side: "right", direction: "both" },
  ]);
  const target = node("target", { x: 300, y: -100, width: 100, height: 100 });
  const tab = portTabs(source.ports, source.occurrence)[0];
  assert(tab);
  const anchor = { x: source.occurrence.x + tab.anchor.x, y: source.occurrence.y + tab.anchor.y };
  const inward = [
    anchor,
    { x: -40, y: anchor.y },
    { x: -40, y: -150 },
    { x: 350, y: -150 },
    { x: 350, y: -100 },
  ];
  assert(
    schematicSegmentCrossesBounds(inward[0], inward[1], source.occurrence),
    "The named port stays fixed while this first run crosses its owner.",
  );

  for (const candidate of [
    route("inward-source", inward, { sourceId: "source", targetId: "target", sourcePortId: "out" }),
    route("inward-target", [...inward].reverse(), {
      sourceId: "target",
      targetId: "source",
      targetPortId: "out",
    }),
  ]) {
    const problem = balancedRouteProblems(prepareBalancedRoute(candidate), [source, target]);
    assert(
      problem.nodeCollisions > 0,
      "Only the outward attachment clearance is exempt, not the endpoint body.",
    );
    assert(problem.problem);
  }

  const outward = route(
    "outward",
    [
      anchor,
      { x: 220, y: anchor.y },
      { x: 220, y: -150 },
      { x: 350, y: -150 },
      { x: 350, y: -100 },
    ],
    { routing: "orthogonal-rounded", sourceId: "source", targetId: "target", sourcePortId: "out" },
  );
  assert.equal(
    balancedRouteProblems(prepareBalancedRoute(outward), [source, target]).problem,
    undefined,
    "A valid outward departure through the same endpoint clearance remains usable.",
  );
});

test("three relationships meeting at one interior point are not isolated clean crossings", () => {
  const horizontal = route("horizontal", [
    { x: -160, y: 0 },
    { x: 160, y: 0 },
  ]);
  const vertical = route("vertical", [
    { x: 0, y: -160 },
    { x: 0, y: 160 },
  ]);
  const diagonal = route("diagonal", [
    { x: -120, y: -120 },
    { x: 120, y: 120 },
  ]);
  for (const pair of [
    [horizontal, vertical],
    [horizontal, diagonal],
    [vertical, diagonal],
  ]) {
    const measured = measureBalancedPair(
      prepareBalancedRoute(pair[0]),
      prepareBalancedRoute(pair[1]),
    );
    assert.equal(
      measured.cleanCrossings,
      1,
      "Each pair is transverse and away from endpoints in isolation.",
    );
  }
  const measured = measureBalancedRoutes([], [horizontal, vertical, diagonal]);
  assert(
    measured.invalidCrossings > 0,
    "The complete visible geometry must reject an ambiguous three-way join.",
  );
  assert.equal(
    measured.cleanCrossings,
    0,
    "The coincident join cannot also be advertised as isolated clean crossings.",
  );
});

test("nearby distinct crossings remain permitted and cost more than separated crossings", () => {
  const horizontal = route("horizontal", [
    { x: -160, y: 0 },
    { x: 160, y: 0 },
  ]);
  const vertical = route("vertical", [
    { x: 0, y: -160 },
    { x: 0, y: 160 },
  ]);
  const at = (x: number) =>
    route("second-vertical", [
      { x, y: -160 },
      { x, y: 160 },
    ]);
  const nearby = measureBalancedRoutes([], [horizontal, vertical, at(24)]);
  const separated = measureBalancedRoutes([], [horizontal, vertical, at(60)]);
  for (const measured of [nearby, separated]) {
    assert.equal(measured.cleanCrossings, 2);
    assert.equal(measured.invalidCrossings, 0);
    assert.equal(measured.overlaps, 0);
    assert.equal(measured.spacingViolations, 0);
  }
  assert.equal(nearby.totalLength, separated.totalLength);
  assert(
    nearby.cost > separated.cost,
    "Congestion is a finite preference, not a ban on distinct nearby crossings.",
  );
});

test("caption clearance covers the lines rendered for CR, LF and CRLF text", () => {
  const makeCaption = (separator: string) => {
    const value = route(
      "captioned",
      [
        { x: -120, y: 0 },
        { x: 120, y: 0 },
      ],
      { caption: `upper${separator}lower` },
    );
    value.edge.occurrence.labelPlacement = { segment: 0, ratio: 0.5, offset: -22 };
    return value;
  };
  const expected = balancedRouteCaption(makeCaption("\n"));
  assert(expected);
  for (const separator of ["\n", "\r", "\r\n"]) {
    const value = makeCaption(separator),
      caption = balancedRouteCaption(value);
    const rendered = placedRouteLabel(
      value.edge.caption,
      value.points,
      value.edge.occurrence.labelPlacement!,
    );
    assert(rendered);
    assert.equal(rendered.lines.length, 2);
    assert.deepEqual(
      caption,
      expected,
      "Equivalent rendered text must have equivalent collision bounds.",
    );
    const throughSecondLine = route("through-second-line", [
      { x: -20, y: -22 },
      { x: 20, y: -22 },
    ]);
    const pair = measureBalancedPair(
      prepareBalancedRoute(value),
      prepareBalancedRoute(throughSecondLine),
    );
    assert(
      pair.captionCollisions > 0,
      "A line through the second displayed line must be rejected.",
    );
  }
});

test("a collinear Smooth route supports the same clean crossing as its straight rendered geometry", () => {
  const smooth = route(
    "smooth-straight",
    [
      { x: -160, y: 0 },
      { x: 0, y: 0 },
      { x: 160, y: 0 },
    ],
    { routing: "smooth" },
  );
  const [segment] = routeSegments(smooth.points, "smooth");
  assert.ok(segment.firstControl, "The fixture exercises a quadratic renderer segment.");
  assert.equal(segment.secondControl, undefined);
  const transverse = route("transverse", [
    { x: 60, y: -120 },
    { x: 60, y: 120 },
  ]);
  const pair = measureBalancedPair(prepareBalancedRoute(smooth), prepareBalancedRoute(transverse));
  assert.equal(pair.cleanCrossings, 1);
  assert.equal(pair.invalidCrossings, 0);
  assert.equal(pair.problem, undefined);
});

test("smooth quadratic review follows the visible arc and retains the authored runs at its halves", () => {
  const smooth = route(
    "smooth-curve",
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ],
    { routing: "smooth" },
  );
  const prepared = prepareBalancedRoute(smooth);
  assert.ok(prepared.valid);
  assert.ok(prepared.pieces.every((piece) => piece.curved));
  const outgoing = prepared.pieces.findIndex((piece) => piece.original === 1);
  assert.ok(outgoing > 0);
  assert.deepEqual(prepared.pieces[outgoing - 1].end, { x: 75, y: 25 });
  assert.deepEqual(prepared.pieces[outgoing].start, { x: 75, y: 25 });
  const transverse = route("quadratic-crossing", [
    { x: 74.99, y: 25.01 },
    { x: 75.01, y: 24.99 },
  ]);
  const pair = measureBalancedPair(prepared, prepareBalancedRoute(transverse), 0);
  assert.equal(pair.cleanCrossings, 0);
  assert.equal(pair.invalidCrossings, 1);
});

test("duplicate smooth endpoints do not earn false collisions with their own nodes", () => {
  const source = node("source", { x: -100, y: -40, width: 100, height: 80 });
  const target = node("target", { x: 240, y: -40, width: 100, height: 80 });
  const start = { x: 0, y: 0 },
    end = { x: 240, y: 0 };
  const smooth = route("duplicate-anchors", [start, start, { x: 120, y: 0 }, end, end], {
    sourceId: "source",
    targetId: "target",
    routing: "smooth",
  });
  const problems = balancedRouteProblems(prepareBalancedRoute(smooth), [source, target]);
  assert.equal(problems.nodeCollisions, 0);
});

test("rounded rendered corners are checked even when the stored waypoint segments clear the obstacle", () => {
  const obstacle = node("corner-obstacle", { x: 10, y: 7, width: 85.5, height: 85 });
  const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 120 },
    ],
    clearance = 4;
  const expanded = inflate(obstacle.envelope, clearance);
  for (let index = 1; index < points.length; index++)
    assert.equal(schematicSegmentCrossesBounds(points[index - 1], points[index], expanded), false);
  const straight = prepareBalancedRoute(route("straight", points));
  const rounded = prepareBalancedRoute(route("rounded", points, { routing: "orthogonal-rounded" }));
  assert.equal(
    balancedRouteProblems(straight, [obstacle], { minimumNodeEdgeDistance: clearance })
      .nodeCollisions,
    0,
  );
  assert(
    balancedRouteProblems(rounded, [obstacle], { minimumNodeEdgeDistance: clearance })
      .nodeCollisions > 0,
    "Rounding cuts inside the otherwise valid right-angle waypoint path.",
  );
});

test("the rendered diamond marker cannot intrude into a nearby unrelated node", () => {
  const obstacle = node("marker-obstacle", { x: 185, y: 4.2, width: 14, height: 20 });
  const points = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ],
    clearance = 4;
  assert.equal(
    schematicSegmentCrossesBounds(points[0], points[1], inflate(obstacle.envelope, clearance)),
    false,
    "The center line has the required clearance; only the marker footprint intrudes.",
  );
  const undecorated = balancedRouteProblems(
    prepareBalancedRoute(route("plain", points)),
    [obstacle],
    { minimumNodeEdgeDistance: clearance },
  );
  assert.equal(undecorated.nodeCollisions, 0);
  const decorated = balancedRouteProblems(
    prepareBalancedRoute(route("diamond", points, { targetMarker: "diamond-filled" })),
    [obstacle],
    { minimumNodeEdgeDistance: clearance },
  );
  assert(
    decorated.nodeCollisions > 0,
    "The diamond extends five units to the side of the center line.",
  );
});

test("body attachments respect nonrectangular outlines while rejecting inward travel", () => {
  for (const shape of [
    "ellipse",
    "junction",
    "diamond",
    "octagon",
  ] as const satisfies readonly NodeShape[]) {
    const source = node("source", { x: 0, y: 0, width: 120, height: 80 });
    source.type = { ...source.type, shape };
    const outside = { x: 220, y: -70 },
      anchor = centerBodyAnchor(source.occurrence, shape, outside);
    const outward = route(`${shape}-outward`, [anchor, outside], { sourceId: "source" });
    assert.equal(
      balancedRouteProblems(prepareBalancedRoute(outward), [source]).problem,
      undefined,
      `${shape} attachments may be inside the body's axis-aligned bounding box while outside its outline.`,
    );
    const inward = route(`${shape}-inward`, [anchor, { x: 60, y: 40 }, { x: -120, y: 40 }], {
      sourceId: "source",
    });
    assert(
      balancedRouteProblems(prepareBalancedRoute(inward), [source]).nodeCollisions > 0,
      `${shape} still blocks its own interior.`,
    );
  }
});

test("an endpoint departure cannot pass through its own exterior caption", () => {
  const source = node("source", { x: 0, y: 0, width: 100, height: 100 });
  source.exteriorObstacles = [{ x: 20, y: 110, width: 60, height: 20 }];
  const downward = route(
    "through-caption",
    [
      { x: 50, y: 100 },
      { x: 50, y: 220 },
    ],
    { sourceId: "source" },
  );
  assert(balancedRouteProblems(prepareBalancedRoute(downward), [source]).nodeCollisions > 0);
  const sideways = route(
    "beside-caption",
    [
      { x: 100, y: 50 },
      { x: 220, y: 50 },
    ],
    { sourceId: "source" },
  );
  assert.equal(balancedRouteProblems(prepareBalancedRoute(sideways), [source]).problem, undefined);
});

test("named-port marker guards include the live editor normal and exported path tangent", () => {
  const source = node("source", { x: 0, y: 0, width: 100, height: 100 }, [
    { id: "out", label: "Out", side: "right", direction: "both" },
  ]);
  const tab = portTabs(source.ports, source.occurrence)[0],
    anchor = tab.anchor;
  const decorated = route("named-marker", [anchor, { x: anchor.x + 200, y: anchor.y + 200 }], {
    sourceId: "source",
    sourcePortId: "out",
    sourceMarker: "diamond-filled",
  });
  const obstacle = node("normal-only-obstacle", {
    x: anchor.x + 14,
    y: anchor.y - 5,
    width: 1,
    height: 1,
  });
  assert.equal(
    balancedRouteProblems(prepareBalancedRoute(decorated), [source, obstacle], {
      minimumNodeEdgeDistance: 0,
    }).nodeCollisions,
    0,
    "The SVG tangent footprint alone clears this obstacle.",
  );
  assert(
    balancedRouteProblems(prepareBalancedRoute(decorated, [source, obstacle]), [source, obstacle], {
      minimumNodeEdgeDistance: 0,
    }).nodeCollisions > 0,
    "The editor keeps the source marker horizontal at a right-side named port.",
  );
});

test("an oblique marker cannot lean back into its own body or named-port tab", () => {
  const source = node("source", { x: 0, y: 0, width: 100, height: 100 }, [
    { id: "out", label: "Out", side: "right", direction: "both" },
  ]);
  const anchor = portTabs(source.ports, source.occurrence)[0].anchor;
  const decorated = route("oblique-marker", [anchor, { x: anchor.x + 30, y: anchor.y + 200 }], {
    sourceId: "source",
    sourcePortId: "out",
    sourceMarker: "diamond-filled",
  });
  const plain = route("oblique-line", decorated.points, {
    sourceId: "source",
    sourcePortId: "out",
  });
  assert.equal(
    balancedRouteProblems(prepareBalancedRoute(plain, [source]), [source]).problem,
    undefined,
    "The center line departs outward from the exact port anchor.",
  );
  assert(
    balancedRouteProblems(prepareBalancedRoute(decorated, [source]), [source]).nodeCollisions > 0,
  );
  const normal = route("normal-marker", [anchor, { x: anchor.x + 200, y: anchor.y }], {
    sourceId: "source",
    sourcePortId: "out",
    sourceMarker: "diamond-filled",
  });
  assert.equal(
    balancedRouteProblems(prepareBalancedRoute(normal, [source]), [source]).problem,
    undefined,
    "Ordinary marker attachment retains its painted boundary contact.",
  );

  const ellipse = node("ellipse", { x: 0, y: 0, width: 200, height: 20 });
  ellipse.type = { ...ellipse.type, shape: "ellipse" };
  const outside = { x: 300, y: 45.2654 },
    bodyAnchor = centerBodyAnchor(ellipse.occurrence, "ellipse", outside);
  const radial = route("radial-line", [bodyAnchor, outside], { sourceId: "ellipse" });
  assert.equal(balancedRouteProblems(prepareBalancedRoute(radial), [ellipse]).problem, undefined);
  const flared = route("flared-marker", radial.points, {
    sourceId: "ellipse",
    sourceMarker: "diamond-filled",
  });
  assert(
    balancedRouteProblems(prepareBalancedRoute(flared, [ellipse]), [ellipse]).nodeCollisions > 0,
    "A wide marker can cross an elongated ellipse outline even when its radial center line leaves the body.",
  );
});

test("multiplicity and influence labels remain obstacles even when the relationship caption is empty", () => {
  for (const [property, position] of [
    ["sourceMultiplicity", -72],
    ["targetMultiplicity", 72],
    ["influenceStrength", 0],
  ] as const) {
    const annotated = route("annotated", [
      { x: -120, y: 0 },
      { x: 120, y: 0 },
    ]);
    annotated.edge.relationship.properties[property] = "1..*";
    const prepared = prepareBalancedRoute(annotated);
    assert.equal(prepared.caption, undefined);
    assert.equal(prepared.captions.length, 1);
    const crossingLabel = route("label-intrusion", [
      { x: position - 8, y: -9 },
      { x: position + 8, y: -9 },
    ]);
    assert(
      measureBalancedPair(prepared, prepareBalancedRoute(crossingLabel), 0).captionCollisions > 0,
      `${property} is rendered text and must not disappear from collision checks.`,
    );
  }
});

test("coincident crossing detection tolerates numeric boundary noise without merging distinct crossings", () => {
  assert(
    coincidentCrossingPoints([
      { x: 0.0004999, y: 10 },
      { x: 0.0005001, y: 10 },
    ]).length > 0,
  );
  assert.deepEqual(
    coincidentCrossingPoints([
      { x: 0, y: 10 },
      { x: 24, y: 10 },
    ]),
    [],
  );
});

test("pathological curves fail explicitly within the preparation cap", () => {
  const points = Array.from({ length: 130 }, (_, index) => ({
    x: index % 2 ? 900_000 : -900_000,
    y: index % 3 === 0 ? 900_000 : index % 3 === 1 ? -900_000 : 0,
  }));
  const large = route("bounded-curve", points, { routing: "smooth" }),
    prepared = prepareBalancedRoute(large);
  assert.equal(prepared.valid, false);
  assert(prepared.problem?.includes("budget exhausted"));
  assert(prepared.pieces.length <= BALANCED_ROUTING_DEFAULTS.maximumRoutePieces);
  const measured = measureBalancedRoutes([], [large]);
  assert.equal(measured.invalidRoutes, 1);
  assert.equal(
    measured.unresolvedRoutes,
    0,
    "Unresolved reports failed routing searches, not malformed unsearched input.",
  );
  assert.equal(
    measured.selfIntersections,
    0,
    "A capped audit must not fabricate a self-intersection measurement.",
  );
});

test("degenerate and non-finite route geometry is explicitly invalid", () => {
  for (const points of [
    [
      { x: 1, y: 2 },
      { x: 1, y: 2 },
    ],
    [
      { x: 0, y: 0 },
      { x: Number.NaN, y: 1 },
    ],
  ]) {
    const candidate = route("invalid", points),
      prepared = prepareBalancedRoute(candidate);
    assert.equal(prepared.valid, false);
    assert(balancedRouteProblems(prepared, []).problem);
    assert.equal(measureBalancedRoutes([], [candidate]).invalidRoutes, 1);
  }
});

test("shared segments, parallel spacing, low-angle intersections and T-junctions are hard conflicts", () => {
  const horizontal = prepareBalancedRoute(
    route("horizontal", [
      { x: -160, y: 0 },
      { x: 160, y: 0 },
    ]),
  );
  const cases = [
    {
      name: "shared",
      points: [
        { x: -80, y: 0 },
        { x: 200, y: 0 },
      ],
      field: "overlaps",
    },
    {
      name: "parallel",
      points: [
        { x: -80, y: 8 },
        { x: 80, y: 8 },
      ],
      field: "spacingViolations",
    },
    {
      name: "near-parallel",
      points: [
        { x: -80, y: 10 },
        { x: 80, y: 16 },
      ],
      field: "spacingViolations",
    },
    {
      name: "low-angle",
      points: [
        { x: -100, y: -26 },
        { x: 100, y: 26 },
      ],
      field: "invalidCrossings",
    },
    {
      name: "T-junction",
      points: [
        { x: 0, y: -100 },
        { x: 0, y: 0 },
      ],
      field: "invalidCrossings",
    },
  ] as const;
  for (const fixture of cases) {
    const pair = measureBalancedPair(
      horizontal,
      prepareBalancedRoute(route(fixture.name, [...fixture.points])),
    );
    assert(pair[fixture.field] > 0, fixture.name);
    assert(pair.problem, fixture.name);
    assert.equal(pair.cleanCrossings, 0, fixture.name);
  }
  const diagonal = prepareBalancedRoute(
    route("diagonal", [
      { x: -100, y: -100 },
      { x: 100, y: 100 },
    ]),
  );
  const sharedDiagonal = prepareBalancedRoute(
    route("shared-diagonal", [
      { x: -40, y: -40 },
      { x: 140, y: 140 },
    ]),
  );
  assert(
    measureBalancedPair(diagonal, sharedDiagonal).overlaps > 0,
    "Segment sharing is forbidden for diagonal runs too.",
  );
});

test("backtracking and self-intersection remain explicit route hazards", () => {
  const backtrack = route("backtrack", [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 50, y: 0 },
  ]);
  const crossing = route("self-crossing", [
    { x: -100, y: -100 },
    { x: 100, y: 100 },
    { x: -100, y: 100 },
    { x: 100, y: -100 },
  ]);
  assert(balancedRouteProblems(prepareBalancedRoute(backtrack), []).overlaps > 0);
  assert(balancedRouteProblems(prepareBalancedRoute(crossing), []).selfIntersections > 0);
});

test("a shared named-port endpoint permits immediate divergence but never a shared departure segment", () => {
  const common = { sourceId: "owner", sourcePortId: "out" };
  const above = prepareBalancedRoute(
    route(
      "above",
      [
        { x: 0, y: 0 },
        { x: 160, y: -160 },
      ],
      common,
    ),
  );
  const below = prepareBalancedRoute(
    route(
      "below",
      [
        { x: 0, y: 0 },
        { x: 160, y: 160 },
      ],
      common,
    ),
  );
  assert.equal(measureBalancedPair(above, below).problem, undefined);
  const sharedAbove = prepareBalancedRoute(
    route(
      "shared-above",
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 160, y: -160 },
      ],
      common,
    ),
  );
  const sharedBelow = prepareBalancedRoute(
    route(
      "shared-below",
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 160, y: 160 },
      ],
      common,
    ),
  );
  assert(measureBalancedPair(sharedAbove, sharedBelow).overlaps > 0);
});

test("a true arc contact cannot escape validation by falling between flattened chords", () => {
  const rounded = route(
    "rounded-contact",
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 120 },
    ],
    { routing: "orthogonal-rounded" },
  );
  const prepared = prepareBalancedRoute(rounded),
    curve = routeSegments(rounded.points, "orthogonal-rounded").find(
      (segment) => segment.firstControl,
    )!;
  const distanceToChord = (point: Point, start: Point, end: Point) => {
    const dx = end.x - start.x,
      dy = end.y - start.y;
    const ratio = Math.max(
      0,
      Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)),
    );
    return Math.hypot(point.x - start.x - ratio * dx, point.y - start.y - ratio * dy);
  };
  const samples = [0.07, 0.19, 0.31, 0.43, 0.57, 0.69, 0.81, 0.93]
    .map((t) => {
      const point = routePoint(curve, t);
      return {
        t,
        point,
        distance: Math.min(
          ...prepared.pieces.map((piece) => distanceToChord(point, piece.start, piece.end)),
        ),
      };
    })
    .sort((a, b) => b.distance - a.distance);
  const sample = samples[0],
    tangent = routeTangent(curve, sample.t);
  assert(
    sample.distance > 0.002,
    "The fixture has a visible-curve point strictly away from every flattened chord.",
  );
  const span = Math.hypot(tangent.x, tangent.y),
    half = sample.distance / 3;
  const normal = { x: (-tangent.y / span) * half, y: (tangent.x / span) * half };
  const touch = route("true-arc-touch", [
    { x: sample.point.x - normal.x, y: sample.point.y - normal.y },
    { x: sample.point.x + normal.x, y: sample.point.y + normal.y },
  ]);
  assert(
    measureBalancedPair(prepared, prepareBalancedRoute(touch), 0).invalidCrossings > 0,
    "The renderer crosses this short line even though the approximating chords cannot reach it.",
  );
});
