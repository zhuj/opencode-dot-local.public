/** Matched routing measurements for the synthetic aligned-card acceptance fixture. */
import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  comparableCrossingFixture,
  crossingDetourFixture,
} from "#diagram/__tests__/fixtures/balanced-crossing.js";
import { alignedCardsFixture } from "#diagram/__tests__/fixtures/balanced-routing.js";
import {
  BALANCED_ROUTING_DEFAULTS,
  type BalancedRoutingMetrics,
  measureBalancedRoutes,
} from "#diagram/balanced-route-geometry.js";
import { originalBalancedRoute } from "#diagram/balanced-routing.js";
import {
  effectiveEdgeRouting,
  resolveConnectionPreferences,
} from "#diagram/connection-preferences.js";
import type { ModelDocument, Profile } from "#diagram/contracts.js";
import { applyOperations } from "#diagram/domain.js";
import { nodePortLayoutBounds } from "#diagram/port-geometry.js";
import { portsForView } from "#diagram/port-placement.js";
import { projectView, viewRelationshipCaption } from "#diagram/projections.js";
import {
  planSchematicLayout,
  retainedSchematicRoute,
  type SchematicLayoutOptions,
} from "#diagram/schematic-layout.js";
import { schematicBand, schematicEdgeRole } from "#diagram/schematic-policy.js";
import { routeSchematicEdgesSync } from "#diagram/schematic-routing.js";
import type { SchematicRoutedEdge } from "#diagram/schematic-sharing.js";
import type { SchematicNode } from "#diagram/schematic-types.js";
import { effectiveSlotDisplay } from "#diagram/slot-presentation.js";
import { renderViewSvg } from "#diagram/svg-preview.js";
import { edgeTypeForView, nodeTypeForView } from "#diagram/view-representation.js";

const usage = `Usage: bun scripts/benchmark-balanced-routing.ts [--output report.json] [--svg-dir directory]

Measures the original, existing route-only router, and balanced router on the same
synthetic 22-node/21-edge fixture. This is a recreation of the described topology,
not the user's original manually routed diagram. Captions remain visible.
JSON is written to stdout; --output also saves it. --svg-dir exports all three views.
Two smaller calibration fixtures compare already-valid crossing/detour alternatives.
Incomplete or geometrically invalid baselines are explicitly identified; their
raw lengths are not evidence of equivalent-quality routing improvements.`;

function parseArguments(args: string[]): { output?: string; svgDirectory?: string } {
  const result: { output?: string; svgDirectory?: string } = {};
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${option}.`);
    if (option === "--output" && result.output === undefined) result.output = path.resolve(value);
    else if (option === "--svg-dir" && result.svgDirectory === undefined)
      result.svgDirectory = path.resolve(value);
    else throw new Error(`Unknown or repeated option: ${option}.`);
  }
  return result;
}

const sorted = <T extends { id: string }>(values: Record<string, T>) =>
  Object.values(values).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Reconstruct from the saved geometry and effective styles, as SVG/editor rendering does. */
function metricsFor(document: ModelDocument, profile: Profile, unresolvedRoutes = 0) {
  const started = performance.now();
  const view = projectView(document, profile, "main");
  const preferences = resolveConnectionPreferences(view.layout);
  const ports = portsForView(document, profile, view);
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const nodes: SchematicNode[] = sorted(view.nodes).map((occurrence) => {
    const entity = document.entities[occurrence.entityId];
    assert(entity);
    const type = nodeTypes.get(entity.type);
    assert(type);
    const placed = ports.get(occurrence.id);
    return {
      occurrence,
      type: nodeTypeForView(type, undefined, entity),
      ...(placed ? { ports: placed } : {}),
      slotDisplay: effectiveSlotDisplay({}, entity.id),
      envelope: nodePortLayoutBounds(occurrence, placed),
      band: schematicBand(profile, type, view.nodeHints?.[occurrence.id]),
    };
  });
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const routes: SchematicRoutedEdge[] = sorted(view.edges).map((occurrence) => {
    const relationship = document.relationships[occurrence.relationshipId];
    assert(relationship);
    const type = edgeTypes.get(relationship.type);
    assert(type);
    const appearance = edgeTypeForView(type, undefined, relationship);
    const edge = {
      occurrence: { ...occurrence, routing: effectiveEdgeRouting(occurrence, preferences) },
      relationship,
      type: appearance,
      role: schematicEdgeRole(profile, type, view.layout?.edgeRoles),
      caption: viewRelationshipCaption(relationship, appearance, profile.id, view.layout?.caption),
    };
    const points = retainedSchematicRoute(edge, byId, preferences);
    assert(points, `Cannot reconstruct edge ${occurrence.id}.`);
    return { edge, points };
  });
  const metrics = measureBalancedRoutes(nodes, routes, { ...preferences, unresolvedRoutes });
  return {
    metrics,
    measurementRuntimeMs: performance.now() - started,
    renderedEdges: routes.length,
  };
}

function hardViolations(metrics: BalancedRoutingMetrics): number {
  return (
    metrics.invalidRoutes +
    metrics.overlaps +
    metrics.nodeCollisions +
    metrics.captionCollisions +
    metrics.invalidCrossings +
    metrics.selfIntersections +
    metrics.spacingViolations
  );
}

function calibrate(factory: typeof crossingDetourFixture, description: string) {
  const { nodes, moving, fixed } = factory();
  const untouched = structuredClone({ nodes, moving, fixed });
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node]));
  const original = originalBalancedRoute(moving, byId);
  assert(original);
  const before = measureBalancedRoutes(nodes, [original, fixed]);
  const started = performance.now();
  const result = routeSchematicEdgesSync(nodes, [moving], {
    crossingPolicy: "balanced",
    edgeOverlap: "none",
    fixedRoutes: [fixed],
  });
  const planningRuntimeMs = performance.now() - started;
  assert.deepEqual(
    { nodes, moving, fixed },
    untouched,
    "Calibration must preserve the fixture and fixed route.",
  );
  const geometry = result.edges[moving.occurrence.id];
  const proposed = geometry
    ? originalBalancedRoute({ ...moving, occurrence: { ...moving.occurrence, ...geometry } }, byId)
    : original;
  assert(proposed);
  const after = measureBalancedRoutes(nodes, [proposed, fixed], {
    unresolvedRoutes: result.failed.length,
  });
  return {
    description,
    nodes: nodes.length,
    edges: 2,
    captionNote:
      "These geometry-only fixtures define no captions; the aligned-card benchmark keeps its defined captions visible.",
    before,
    after,
    planningRuntimeMs,
    failedEdges: result.failed.length,
    unresolved: result.balanced?.unresolved ?? [],
    qualityComparable:
      result.failed.length === 0 && hardViolations(before) === 0 && hardViolations(after) === 0,
    lengthReductionUnits: before.totalLength - after.totalLength,
    lengthReductionPercent:
      before.totalLength > 0
        ? ((before.totalLength - after.totalLength) / before.totalLength) * 100
        : null,
    warnings: result.warnings,
  };
}

async function benchmark(configuration: { output?: string; svgDirectory?: string }) {
  const { document, profile } = alignedCardsFixture();
  const initialView = document.views.main;
  assert(initialView);
  const input = structuredClone(document);
  const options: SchematicLayoutOptions = {
    operation: "route-only",
    arrangement: "staggered",
    direction: "down",
    spacing: 72,
    routingSpace: "compact",
    caption: "label",
    connectionRouting: "perpendicular",
    edgeOverlap: "none",
    minimumNodeEdgeDistance: 10,
    minimumEdgeDistance: 18,
    preserveManualRoutes: true,
  };
  const run = async (crossingPolicy: "avoid" | "balanced") => {
    const started = performance.now();
    const plan = await planSchematicLayout(document, profile, "main", {
      ...options,
      crossingPolicy,
    });
    const planningRuntimeMs = performance.now() - started;
    assert.deepEqual(document, input, "Planning must leave the input unchanged.");
    const saved = applyOperations(document, profile, plan.operations);
    assert.deepEqual(
      saved.views.main?.nodes,
      input.views.main?.nodes,
      "Route-only must keep nodes fixed.",
    );
    assert.deepEqual(saved.entities, input.entities);
    assert.deepEqual(saved.relationships, input.relationships);
    assert.deepEqual(saved.views.reference, input.views.reference);
    const measurement = metricsFor(saved, profile, plan.stats.failedEdges);
    return {
      saved,
      result: {
        policy: crossingPolicy,
        ...measurement,
        planningRuntimeMs,
        failedEdges: plan.stats.failedEdges,
        changedEdges: plan.edgeCount,
        allEligibleRoutesResolved: plan.stats.failedEdges === 0,
        complete: plan.stats.failedEdges === 0 && hardViolations(measurement.metrics) === 0,
        validGeometry: hardViolations(measurement.metrics) === 0,
        warnings: plan.warnings,
        ...(plan.stats.balancedRouting
          ? {
              unresolved: plan.stats.balancedRouting.unresolved,
              workUnits: plan.stats.balancedRouting.workUnits,
              workLimit: plan.stats.balancedRouting.workLimit,
              budgetExhausted: plan.stats.balancedRouting.budgetExhausted,
              refinements: plan.stats.balancedRouting.refinements,
              candidateEvaluations: plan.stats.balancedRouting.candidateEvaluations,
              renderAuditWorkUnits: plan.stats.balancedRouting.renderAuditWorkUnits,
              renderAuditWorkLimit: plan.stats.balancedRouting.renderAuditWorkLimit,
            }
          : {}),
      },
    };
  };
  const initial = metricsFor(document, profile);
  const current = await run("avoid");
  const balanced = await run("balanced");
  const comparable =
    current.result.complete &&
    current.result.validGeometry &&
    balanced.result.complete &&
    balanced.result.validGeometry;
  const baselineLength = current.result.metrics.totalLength;
  const warnings = comparable
    ? []
    : [
        "At least one routed result is incomplete or contains geometry violations. Raw length differences are descriptive, not an equivalent-quality improvement claim.",
      ];
  const report = {
    benchmark: "balanced-routing-synthetic/1",
    generatedAt: new Date().toISOString(),
    runtime: { bun: Bun.version, platform: process.platform, architecture: process.arch },
    methodology:
      "One measured run per policy, existing router first, in one process. Planning times include each policy's initialization; geometry measurement is timed separately. Input is inspected without planning.",
    unresolvedMetric:
      "unresolvedRoutes counts failed searches, not all invalid geometry. Input has no searches and therefore reports zero; its collision and overlap counts describe existing hazards.",
    fixture: {
      description:
        "Synthetic recreation of two aligned card columns, shared-source fan-out, horizontal references and one oversized card; not the original manually routed example.",
      nodes: Object.keys(initialView.nodes).length,
      edges: Object.keys(initialView.edges).length,
      sha256: createHash("sha256").update(JSON.stringify(document)).digest("hex"),
      viewId: "main",
    },
    options,
    costDefaults: BALANCED_ROUTING_DEFAULTS,
    input: { ...initial, status: "not-planned", planningRuntimeMs: 0 },
    currentRouter: current.result,
    balanced: balanced.result,
    comparison: {
      qualityComparable: comparable,
      lengthReductionUnits: baselineLength - balanced.result.metrics.totalLength,
      lengthReductionPercent:
        baselineLength > 0
          ? ((baselineLength - balanced.result.metrics.totalLength) / baselineLength) * 100
          : null,
    },
    calibration: {
      crossingVsDetour: calibrate(
        crossingDetourFixture,
        "An already-valid long route around a protected edge competes with a short route through one clean crossing.",
      ),
      comparableCrossingFree: calibrate(
        comparableCrossingFixture,
        "A comparable-length crossing-free alternative competes with an existing valid crossing route.",
      ),
    },
    warnings,
  };
  if (configuration.svgDirectory) {
    await mkdir(configuration.svgDirectory, { recursive: true });
    for (const [name, value] of [
      ["input", document],
      ["current-router", current.saved],
      ["balanced", balanced.saved],
    ] as const) {
      const svg = renderViewSvg(
        { document: value, checksum: "benchmark" },
        profile,
        projectView(value, profile, "main"),
        2 * 1024 * 1024,
      );
      assert.equal(svg.omittedNodes, 0);
      assert.equal(svg.omittedEdges, 0);
      await writeFile(path.join(configuration.svgDirectory, `${name}.svg`), svg.svg);
    }
  }
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (configuration.output) {
    await mkdir(path.dirname(configuration.output), { recursive: true });
    await writeFile(configuration.output, json);
  }
  process.stdout.write(json);
}

if (process.argv.slice(2).includes("--help")) process.stdout.write(`${usage}\n`);
else await benchmark(parseArguments(process.argv.slice(2)));
