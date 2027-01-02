import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import { applyOperations, createDocument, validateDocument } from "../domain.js";
import { archimateProfile } from "../packs/archimate.js";
import { archimateExampleOperations } from "../packs/archimate-example.js";
import { safeAiProfile, safeCoreProfile } from "../packs/safe.js";
import { safeDemoSamples } from "../packs/safe-examples.js";
import { safeUnifiedProfile } from "../packs/safe-unified.js";
import { builtInProfiles } from "../profiles.js";
import { convertSafeModel } from "../safe-conversion.js";

// Audited profiles after the shared notation refresh, including order of types, pairs and views.
// Sort object keys only: changing the order of an endpoint array must fail this check.
function digest(profile: unknown) {
  const json = JSON.stringify(profile, (_, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  );
  return createHash("sha256").update(json).digest("hex");
}

test("the four packs match their audited visual and vocabulary declarations", () => {
  assert.deepEqual(
    [safeCoreProfile, safeAiProfile, safeUnifiedProfile, archimateProfile].map(digest),
    [
      "844d4b40972063b38b31525dd855754a23530375ae8637ca68f35bdb55b6d38b",
      "0848d7ef85efa1c51d9b2daefcb26e8ca06952f4bd701d67cc738e835475beda",
      "53f1b996fe9dfd6dee53a7a608f30a651d134fb6b7c5941d2fc6f31fb090b8d1",
      "d44b559578aa5abeb42b2a758cd4da2f475c4aeff3c829b84505d8462f678cfc",
    ],
  );
});

test("domain vocabularies expose ordered pairs, properties and constraints without drawing styles", async () => {
  const { archimateVocabulary } = await import("../../subsystems/archimate/vocabulary.ts");
  const { safeVocabulary } = await import("../../subsystems/safe/vocabulary/unified.ts");
  for (const vocabulary of [archimateVocabulary, safeVocabulary]) {
    for (const declaration of [...vocabulary.nodeTypes, ...vocabulary.edgeTypes]) {
      for (const key of ["color", "icon", "shape", "lineStyle", "sourceMarker", "targetMarker"]) {
        assert.ok(!Object.hasOwn(declaration, key));
      }
    }
  }
  const composition = archimateVocabulary.edgeTypes.find((edge) => edge.id === "composition");
  assert.equal(composition?.singleOwner, true);
  assert.ok(
    composition?.connections?.some(
      (pair) => pair.source === "applicationComponent" && pair.target === "applicationInterface",
    ),
  );
  const organizes = safeVocabulary.edgeTypes.find((edge) => edge.id === "organizes");
  assert.ok(
    organizes?.connections?.some((pair) => pair.source === "art" && pair.target === "agileTeam"),
  );
  assert.ok(
    !organizes?.connections?.some((pair) => pair.source === "agileTeam" && pair.target === "art"),
  );
  assert.deepEqual(
    safeVocabulary.nodeTypes.find((node) => node.id === "art")?.properties?.operatingModel?.options,
    ["Core", "AI-Native"],
  );
  assert.notEqual(safeVocabulary.constraints, safeUnifiedProfile.constraints);
  assert.notEqual(
    archimateVocabulary.edgeTypes[0].connections,
    archimateProfile.edgeTypes[0].connections,
  );
});

for (const sample of safeDemoSamples) {
  test(`copy of ${sample.id} preserves endpoints, ports and legacy operating model`, () => {
    const profile = composeModelProfile(
      { profile: { id: sample.profileId, version: "1.0.0" } },
      builtInProfiles,
    );
    const doc = createDocument({ id: sample.id, name: sample.name }, profile);
    const source = applyOperations(doc, profile, sample.operations);
    const original = structuredClone(source);
    const copy = convertSafeModel(source, builtInProfiles, {
      id: `${sample.id}-copy`,
      name: "Copy",
    });
    assert.deepEqual(source, original);
    assert.deepEqual(copy.document.profile, { id: "safe", version: "1.0.0" });
    const train = copy.document.entities["support-train"];
    assert.equal(train.type, "art");
    assert.equal(
      train.properties.operatingModel,
      sample.profileId === "safe-ai" ? "AI-Native" : "Core",
    );
    assert.deepEqual(copy.document.relationships, source.relationships);
    assert.deepEqual(copy.document.views, source.views);
    for (const entity of Object.values(source.entities))
      assert.deepEqual(copy.document.entities[entity.id].ports, entity.ports);
    assert.deepEqual(
      validateDocument(copy.document, copy.profile).filter((issue) => issue.severity === "error"),
      [],
    );
  });
}

test("ArchiMate sample remains valid under the extracted matrix and junction semantics", () => {
  const profile = composeModelProfile(
    { profile: { id: "archimate4", version: "4.0.0" } },
    builtInProfiles,
  );
  const doc = createDocument({ id: "archimate-sample", name: "Sample" }, profile);
  const sample = applyOperations(doc, profile, archimateExampleOperations());
  assert.deepEqual(
    validateDocument(sample, profile).filter((issue) => issue.severity === "error"),
    [],
  );
  assert.ok(Object.values(sample.relationships).length > 0);
});
