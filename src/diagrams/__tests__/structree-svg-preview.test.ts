import assert from "node:assert/strict";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { DiagramDisplayOptions, NodeType, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { legacyStructreeProfile } from "../packs/structree.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { structreeAppearance, structreeTypeStyle } from "../structree-appearance.js";
import { renderViewSvg } from "../svg-preview.js";

const kinds = [
  "project",
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "scenario_acceptance_criteria",
  "experiment",
  "experiment_run",
  "adr",
  "contract",
  "interface",
  "entity",
  "unit_test",
  "scenario_test",
  "acceptance_test",
];

function nativeProfile(): Profile {
  return composeModelProfile(
    { profile: { id: "structree", version: "2.0.0" } },
    new ProfileRegistry().list(),
  );
}

function fixture(types?: NodeType[]) {
  const native = nativeProfile();
  const profile: Profile = {
    ...native,
    nodeTypes:
      types ??
      kinds.map((kind) => {
        const type = native.nodeTypes.find(
          (candidate) =>
            candidate.sourceKind === "dot-local" &&
            candidate.systemId === "structree" &&
            candidate.localTypeId === kind,
        );
        assert.ok(type, `native type ${kind} exists`);
        return type;
      }),
    edgeTypes: [
      {
        id: "trace",
        label: "Trace",
        sources: [],
        targets: [],
        color: "#586C88",
        lineStyle: "dashed",
      },
    ],
  };
  const document = createDocument(
    { id: "structree-svg", name: "Structree export", profileId: profile.id },
    profile,
  );
  profile.nodeTypes.forEach((type, index) => {
    const id = `object-${index}`,
      occurrenceId = `node-${index}`;
    document.entities[id] = {
      id,
      type: type.id,
      label: `${index + 1}. Example <${type.label}>`,
      properties: {},
    };
    document.views.main.nodes[occurrenceId] = {
      id: occurrenceId,
      entityId: id,
      x: (index % 3) * 290,
      y: Math.floor(index / 3) * 140,
      width: 260,
      height: 104,
    };
  });
  if (profile.nodeTypes.length > 1) {
    document.relationships.trace = {
      id: "trace",
      type: "trace",
      sourceId: "object-0",
      targetId: "object-1",
      properties: {},
    };
    document.views.main.edges.trace = {
      id: "trace",
      relationshipId: "trace",
      sourceOccurrenceId: "node-0",
      targetOccurrenceId: "node-1",
      routing: "smooth",
      routeMode: "manual",
      routingPoints: [{ x: 270, y: -40 }],
    };
  }
  const render = (display: DiagramDisplayOptions = {}) =>
    renderViewSvg(
      { document, checksum: "a".repeat(64) },
      profile,
      projectView(document, profile, "main"),
      undefined,
      display,
    );
  return { profile, document, render };
}

function nodeBody(svg: string, kind: string): string {
  const match = svg.match(
    new RegExp(`<g\\b[^>]*data-structree-type="${kind}"[^>]*>([\\s\\S]*?)</g>`),
  );
  assert.ok(match, `export contains ${kind} notation`);
  return match[1];
}

function caption(body: string, part: "title" | "type" | "status"): string {
  const match = body.match(
    new RegExp(`<text\\b[^>]*data-structree-caption="${part}"[^>]*>([\\s\\S]*?)</text>`),
  );
  return (match?.[1] ?? "")
    .replace(/<\/tspan>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

test("SVG exports all native Structree silhouettes, family fills and readable type labels in each presentation", () => {
  const { profile, document, render } = fixture();
  const before = structuredClone(document);
  for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
    const output = render({ mode });
    assert.equal(output.nodes, 15);
    assert.equal(output.omittedNodes, 0);
    assert.equal(output.edges, 1);
    for (const type of profile.nodeTypes) {
      const expected = structreeAppearance(type, 260, 104);
      const style = structreeTypeStyle(type);
      assert.ok(expected && style);
      const body = nodeBody(output.svg, expected.kind);
      assert.ok(body.includes(`fill="${style.fill}"`), `${expected.kind} has its family fill`);
      assert.ok(
        (body.match(/data-structree-part=/g) ?? []).length >= 2,
        `${expected.kind} has its silhouette and glyph`,
      );
      assert.equal(caption(body, "type"), expected.typeLabel);
      assert.ok(caption(body, "title").includes("Example &lt;"));
      assert.ok(!body.includes("<script>"));
    }
    // Existing source presentations use neutral reference edges; the native
    // node notation must not change that relationship presentation policy.
    assert.ok(output.svg.includes(`stroke="${mode === "subsystem" ? "#586C88" : "#64748b"}"`));
  }
  assert.deepEqual(
    document,
    before,
    "rendering does not mutate positions, manual routes or semantic objects",
  );
});

test("Structree SVG status is a separate labeled badge and explicit presentation colors remain authoritative", () => {
  const native = nativeProfile().nodeTypes.find(
    (type) => type.systemId === "structree" && type.localTypeId === "unit_test",
  );
  assert.ok(native);
  const custom: NodeType = { ...native, fill: "#10213A", color: "#DAE9FF" };
  const { document, render } = fixture([custom]);
  const initial = nodeBody(render().svg, "unit_test");
  document.entities["object-0"].properties.status = "failed";
  const failed = nodeBody(render().svg, "unit_test");
  const expected = structreeAppearance(custom, 260, 104, { status: "failed" });
  assert.ok(expected?.status);
  assert.equal(caption(initial, "status"), "");
  assert.equal(caption(failed, "status"), expected.status.label);
  assert.equal(caption(initial, "type"), caption(failed, "type"));
  for (const body of [initial, failed]) {
    assert.ok(body.includes('fill="#10213A"'));
    assert.ok(body.includes('stroke="#DAE9FF"'));
    assert.ok(body.includes(`fill="${expected.ink}" data-structree-caption="title"`));
    assert.ok(body.includes(`fill="${expected.ink}" data-structree-caption="type"`));
  }
});

test("SVG native notation excludes legacy, custom source systems, foreign systems and unknown types", () => {
  const legacy = legacyStructreeProfile.nodeTypes.find((type) => type.id === "feature");
  assert.ok(legacy);
  const ordinary: NodeType = {
    id: "feature",
    label: "Feature",
    shape: "rounded",
    color: "#335577",
    fill: "#EEF4FA",
  };
  const cases: NodeType[] = [
    legacy,
    { ...ordinary, systemId: "structree" },
    { ...ordinary, sourceKind: "dot-local", systemId: "project-sources", localTypeId: "feature" },
    { ...ordinary, sourceKind: "dot-local", systemId: "custom-system", localTypeId: "feature" },
    {
      ...ordinary,
      id: "future_type",
      sourceKind: "dot-local",
      systemId: "structree",
      localTypeId: "future_type",
    },
  ];
  for (const type of cases) {
    const { render } = fixture([type]);
    const output = render();
    assert.equal(output.nodes, 1);
    assert.ok(!output.svg.includes("data-structree-type="), JSON.stringify(type));
    assert.ok(output.svg.includes(`stroke="${type.color}"`));
  }
});
