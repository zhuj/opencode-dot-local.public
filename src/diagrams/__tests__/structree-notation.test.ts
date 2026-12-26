import assert from "node:assert/strict";
import test from "node:test";
import type { GNode } from "@eclipse-glsp/graph";
import { createNativeSourceCatalog } from "../../app/source-catalog.js";
import { structreeDefinitions } from "../../subsystems/structree/registry.js";
import { composeModelProfile } from "../composition.js";
import { createDocument } from "../domain.js";
import { dotLocalProfile, nativeDotLocalProfiles } from "../dot-local/catalog.js";
import { liveSourceProfiles } from "../dot-local/live-profiles.js";
import { nativeDisplayProperties } from "../dot-local/safe-display.js";
import { projectDiagram } from "../glsp/diagram-projection.js";
import { legacyStructreeProfile } from "../packs/structree.js";
import { ProfileRegistry, validateProfile } from "../profiles.js";
import { projectView } from "../projections.js";
import {
  STRUCTREE_TYPES,
  structreeAppearance,
  structreeKind,
  structreeStatus,
  structreeTypeStyle,
} from "../structree-appearance.js";
import { renderViewSvg } from "../svg-preview.js";
import { nodeTypeForView } from "../view-representation.js";

const catalog = createNativeSourceCatalog(structreeDefinitions);
const registry = new ProfileRegistry();
const profile = composeModelProfile(
  { profile: { id: "structree", version: "2.0.0" } },
  registry.list(),
);

test("native notation passes authored-profile validation and is activated by composed source identity", () => {
  for (const authored of [...nativeDotLocalProfiles, dotLocalProfile])
    assert.deepEqual(validateProfile(authored), authored);
  const native = profile.nodeTypes.filter(
    (type) => type.systemId === "structree" && type.sourceKind === "dot-local",
  );
  assert.equal(native.length, 15);
  assert.deepEqual(
    native.map((type) => structreeKind(type)).sort(),
    Object.keys(STRUCTREE_TYPES).sort(),
  );
  for (const type of native) {
    const style = structreeTypeStyle(type)!;
    assert.deepEqual(
      { shape: type.shape, color: type.color, fill: type.fill, icon: type.icon },
      style,
    );
    for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
      assert.equal(
        nodeTypeForView(type, { mode }),
        type,
        `${type.id} retains its identity and slot contract in ${mode}`,
      );
    }
  }
  assert.deepEqual(registry.get("structree", "1.0.0"), legacyStructreeProfile);
  for (const type of legacyStructreeProfile.nodeTypes)
    assert.equal(structreeAppearance(type, 200, 62), undefined);
});

test("live source palettes agree with static native palettes without claiming a project-owned type with the same local name", () => {
  const before = structuredClone(catalog.definitions);
  const live = liveSourceProfiles(catalog.definitions).find((value) => value.id === "structree")!;
  for (const type of live.nodeTypes) {
    const expected = profile.nodeTypes.find(
      (candidate) => candidate.systemId === "structree" && candidate.localTypeId === type.id,
    )!;
    assert.equal(structreeKind(type), type.id);
    assert.deepEqual(
      { shape: type.shape, color: type.color, fill: type.fill, icon: type.icon },
      { shape: expected.shape, color: expected.color, fill: expected.fill, icon: expected.icon },
    );
  }
  const feature = catalog.definitions.find((definition) => definition.name === "feature")!;
  const custom = liveSourceProfiles([{ ...feature, group: "project" }]).find(
    (value) => value.id === "project-sources",
  )!.nodeTypes[0];
  assert.equal(custom.id, "feature");
  assert.equal(custom.systemId, "project-sources");
  assert.equal(structreeKind(custom), undefined);
  assert.deepEqual(catalog.definitions, before);
});

test("native status display uses only authored requirement, decision and run values, without propagating outcomes", () => {
  const examples = [
    { kind: "prr", source: { requirements: { status: "accepted" } }, expected: "accepted" },
    { kind: "adr", source: { decision: { status: "proposed" } }, expected: "proposed" },
    {
      kind: "experiment_run",
      source: { verdict: "failed", criterionResults: [{ status: "failed" }] },
      expected: "failed",
    },
  ];
  for (const { kind, source, expected } of examples) {
    const definition = catalog.definitions.find((item) => item.name === kind)!;
    const before = structuredClone(source);
    assert.deepEqual(nativeDisplayProperties(definition, source), { structreeStatus: expected });
    assert.deepEqual(nativeDisplayProperties({ ...definition, group: "project" }, source), {});
    assert.deepEqual(source, before);
  }
  for (const definition of catalog.definitions) {
    assert.deepEqual(nativeDisplayProperties(definition, {}), {});
    assert.deepEqual(nativeDisplayProperties(definition, null), {});
    if (["prr", "adr", "experiment_run"].includes(definition.name)) continue;
    assert.deepEqual(
      nativeDisplayProperties(definition, {
        relations: { relatesTo: ["failed-run"] },
        verdict: "passed",
        criterionResults: [{ status: "passed" }],
      }),
      {},
      `${definition.name} must not inherit a linked execution result`,
    );
  }
});

test("GLSP and SVG carry the same truthful neutral status through every presentation without writing source or geometry", () => {
  const document = createDocument({ id: "native-notation", name: "Native notation" }, profile);
  const kinds = ["prr", "adr", "experiment_run", "unit_test"];
  const source = [
    { requirements: { status: "accepted" } },
    { decision: { status: "proposed" } },
    { verdict: "failed" },
    {},
  ];
  for (const [index, kind] of kinds.entries()) {
    const type = profile.nodeTypes.find(
      (candidate) => candidate.systemId === "structree" && candidate.localTypeId === kind,
    )!;
    const definition = catalog.definitions.find((item) => item.name === kind)!;
    document.entities[kind] = {
      id: kind,
      type: type.id,
      label: `Authored ${kind}`,
      properties: nativeDisplayProperties(definition, source[index]),
    };
    document.views.main.nodes[kind] = {
      id: kind,
      entityId: kind,
      x: index * 300,
      y: 30,
      width: 240,
      height: 94,
    };
  }
  const before = structuredClone(document);
  for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
    const snapshot = { document, checksum: "native-notation" },
      view = projectView(document, profile, "main");
    const graph = projectDiagram(snapshot, view, profile, undefined, { mode });
    const svg = renderViewSvg(snapshot, profile, view, undefined, { mode }).svg;
    for (const [index, kind] of kinds.entries()) {
      const node = graph.children.find((child) => child.id === `node:${kind}`) as GNode;
      assert.equal(node.args?.sourceKind, "dot-local");
      assert.equal(node.args?.systemId, "structree");
      assert.equal(node.args?.status, ["accepted", "proposed", "failed", ""][index]);
      assert.deepEqual(node.position, { x: index * 300, y: 30 });
      assert.deepEqual(node.size, { width: 240, height: 94 });
    }
    assert.equal((svg.match(/data-structree-caption="status"/g) ?? []).length, 3);
    for (const status of ["Accepted", "Proposed", "Failed"])
      assert.ok(svg.includes(`>${status}</tspan>`));
  }
  const unit = profile.nodeTypes.find(
    (type) => type.systemId === "structree" && type.localTypeId === "unit_test",
  )!;
  assert.equal(structreeStatus(unit, { status: "authored status" }), "authored status");
  assert.equal(
    structreeStatus({ ...unit, systemId: "custom" }, { structreeStatus: "failed" }),
    undefined,
  );
  assert.deepEqual(document, before);
});
