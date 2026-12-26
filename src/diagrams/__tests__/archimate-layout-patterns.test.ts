import assert from "node:assert/strict";
import test from "node:test";
import { viewGroupFrames, visibleViewEdges } from "../container-presentation.js";
import { createDocument } from "../domain.js";
import { layoutActionOptions } from "../layout-actions.js";
import { planLayoutFix } from "../layout-fixes.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";
import { typedLayoutsForView } from "../typed-layout/availability.js";
import { typedLayoutContext } from "../typed-layout/context.js";

const profile = new ProfileRegistry().get("archimate4");
function fixture(type = "capability", viewTypeId = "strategy") {
  const document = createDocument({ id: "design", name: "Design", profileId: profile.id }, profile);
  const view = document.views.main;
  view.viewTypeId = viewTypeId;
  for (const [i, id] of ["a", "b", "c", "d"].entries()) {
    document.entities[id] = { id, type, label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x: i * 260, y: 0, width: 120 + i * 10, height: 60 };
  }
  const link = (sourceId: string, targetId: string, type = "composition") => {
    const id = sourceId + targetId;
    document.relationships[id] = { id, sourceId, targetId, type, properties: {} };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
    };
  };
  return { document, view, link };
}
const selection = { viewId: "main", nodeIds: ["a", "b", "c", "d"] };

test("equal capability tiles keep semantic relationships and hide only enclosed ownership lines", async () => {
  const { document, view, link } = fixture();
  link("a", "b");
  link("a", "c", "aggregation");
  link("a", "d");
  const before = structuredClone(document);
  const { proposed, readability } = await planLayoutFix(document, profile, {
    ...selection,
    action: "capability-tiles",
  });
  assert.deepEqual(document, before);
  assert.deepEqual(proposed.relationships, document.relationships);
  const next = proposed.views.main;
  assert.deepEqual(Object.keys(next.edges), Object.keys(view.edges));
  const frames = viewGroupFrames(proposed, profile, next);
  assert.equal(frames.get("a")?.directMembers.length, 3);
  assert.equal(visibleViewEdges(proposed, profile, next, frames).length, 0);
  assert.equal(next.nodes.b.width, 150);
  assert.equal(next.nodes.c.width, 150);
  assert(next.nodes.d.y > next.nodes.b.y);
  assert.equal(readability.after.nodeOverlaps, 0);
  const render = (model: typeof document) =>
    renderViewSvg(
      { document: model, checksum: "a".repeat(64) },
      profile,
      projectView(model, profile, "main"),
    );
  const original = render(document);
  const tiled = render(proposed);
  assert.equal(original.edges, 3);
  assert.equal(tiled.edges, 0);
  assert.equal(tiled.nodes, 4);
  assert.match(tiled.svg, /data-group-frame="true"/);
  assert.doesNotMatch(original.svg, /data-group-frame="true"/);
});

test("nesting requires exclusive recorded ownership, rejects cycles and preserves manual endpoints", async () => {
  const { document, view, link } = fixture("process", "process");
  const fix = () => planLayoutFix(document, profile, { ...selection, action: "nest-members" });
  link("a", "b", "triggering");
  await assert.rejects(fix, /ownership/);
  link("b", "c");
  link("c", "d");
  view.edges.ab.routeMode = "manual";
  await assert.rejects(fix, /Protected/);
  view.edges.ab.routeMode = "auto";
  const result = await fix();
  const frames = viewGroupFrames(result.proposed, profile, result.proposed.views.main);
  assert.deepEqual(frames.get("b")?.members.sort(), ["c", "d"]);
  link("d", "b");
  await assert.rejects(fix, /cycle/i);
  link("a", "c", "aggregation");
  await assert.rejects(fix, /multiple/i);
});

test("alternative patterns never silently override the existing hierarchy purpose", () => {
  const { document, view } = fixture("process", "service-realization");
  const action = () => layoutActionOptions(document, profile, "main", { preset: "hierarchy" });
  const defaultAction = action();
  assert(defaultAction.algorithm === "typed");
  assert.equal(defaultAction.layoutId, "archimate.realization-layers");
  view.layout = { preset: "typed", typedLayout: { id: "archimate.traceability", version: 1 } };
  const saved = action();
  assert(saved.algorithm === "typed");
  assert.equal(saved.layoutId, "archimate.traceability");
  assert.equal(saved.direction, "up");
});

test("traceability preserves separate columns for unequal-length threads", () => {
  const { document, view, link } = fixture("process", "service-realization");
  document.entities.b.type = "service";
  document.entities.d.type = "service";
  link("a", "b", "realization");
  link("c", "d", "realization");
  link("b", "c", "association");
  document.entities.e = { id: "e", type: "process", label: "e", properties: {} };
  view.nodes.e = { ...view.nodes.a, id: "e", entityId: "e", x: 1200 };
  link("b", "e", "serving");
  const recipe = typedLayoutsForView(profile, view.viewTypeId!).find(
    (item) => item.id === "archimate.traceability",
  )!;
  const { cells } = recipe.arrange(typedLayoutContext(document, profile, "main"));
  const positions = Object.fromEntries(cells.map((cell) => [cell.id, cell]));
  assert.equal(positions.a.column, positions.b.column);
  assert.equal(positions.c.column, positions.d.column);
  assert.notEqual(positions.a.column, positions.c.column);
  assert(positions.a.row > positions.b.row);
});
