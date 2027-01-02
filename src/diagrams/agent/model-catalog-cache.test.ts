import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentModelOptions } from "./contracts.js";
import { ModelCatalogCache } from "./model-catalog-cache.js";

const profile = { profileId: "fixture", profileFingerprint: "configured" };
const options: AgentModelOptions = {
  source: "config-option",
  configId: "engine",
  currentModelId: "fast",
  models: [
    { id: "fast", name: "Fast", group: "Local" },
    { id: "quality", name: "Quality", description: "More deliberate" },
  ],
  variant: {
    configId: "reasoning",
    name: "Effort",
    currentVariantId: "default",
    variants: [{ id: "default", name: "Default" }],
  },
};

test("restoring a snapshot preserves choices, defaults, observation order, and time", () => {
  const cache = new ModelCatalogCache();
  cache.record(profile, 4, options, true, false, 1000);
  cache.record(
    profile,
    5,
    { ...options, currentModelId: "quality", variant: undefined },
    false,
    false,
    2000,
  );
  const snapshot = cache.snapshot();
  const restored = new ModelCatalogCache();
  assert.equal(restored.restore(JSON.parse(JSON.stringify(snapshot))), 5);
  assert.equal(restored.snapshot().profiles[0]?.observedAt, 2000);
  assert.deepEqual(restored.snapshot(), snapshot);
  assert.deepEqual(restored.read(profile), options);
  assert.equal(restored.read(profile, "quality")?.currentModelId, "quality");
  restored.record(profile, 4, null, false, true, 3000);
  assert.deepEqual(restored.read(profile), options);
});

test("restore clears the entire catalog when the snapshot shape is malformed or every entry is corrupt", () => {
  const cache = new ModelCatalogCache();
  cache.record(profile, 1, options, true);
  const snapshot = cache.snapshot();
  const entry = snapshot.profiles[0];
  assert.ok(entry);
  for (const invalid of [
    null,
    { ...snapshot, profiles: Array.from({ length: 33 }, () => entry) },
    { ...snapshot, profiles: [{ ...entry, observedAt: "1000" }] },
    { ...snapshot, profiles: [{ ...entry, options: { ...entry.options, models: [{ id: 2 }] } }] },
    {
      ...snapshot,
      profiles: [
        { ...entry, options: { ...entry.options, models: Array(2049).fill(options.models[0]) } },
      ],
    },
    { ...snapshot, profiles: [{ ...entry, variants: Array(33).fill(entry.variants[0]) }] },
  ]) {
    cache.restore(snapshot);
    assert.equal(cache.restore(invalid), 0);
    assert.equal(cache.read(profile), undefined);
  }
});

test("restore salvages valid entries when another entry is corrupt and counts only restored observations", () => {
  const cache = new ModelCatalogCache();
  const otherProfile = { profileId: "other", profileFingerprint: "second" };
  const corruptProfile = { profileId: "corrupt", profileFingerprint: "third" };
  cache.record(profile, 4, options, true);
  cache.record(otherProfile, 7, options, true);
  cache.record(corruptProfile, 9, options, true);
  const snapshot = cache.snapshot();
  const corrupt = snapshot.profiles.map((entry) =>
    entry.profile.profileId === "corrupt" ? { ...entry, observedAt: "1000" } : entry,
  );
  const restored = new ModelCatalogCache();
  // The corrupt entry carried the highest observation (9); it must not count.
  assert.equal(restored.restore({ ...snapshot, profiles: corrupt }), 7);
  assert.deepEqual(restored.read(profile), options);
  assert.deepEqual(restored.read(otherProfile), options);
  assert.equal(restored.read(corruptProfile), undefined);
  assert.deepEqual(
    restored.snapshot().profiles.map((entry) => entry.profile.profileId),
    ["fixture", "other"],
  );
});

test("fresh sessions get cached models and variants without another session’s unresolved current variant", () => {
  const cache = new ModelCatalogCache();
  cache.record(profile, 1, options, true);
  const changed = {
    configId: "reasoning",
    name: "Effort",
    variants: [{ id: "quick", name: "Quick" }],
  };
  cache.record(profile, 2, { ...options, variant: { ...changed, currentVariantId: "quick" } });
  assert.deepEqual(cache.read(profile), { ...options, variant: changed });
  assert.deepEqual(cache.read(profile, "fast"), { ...options, variant: changed });
});

test("only a known catalog for this profile fingerprint can rule out a stored choice", () => {
  const cache = new ModelCatalogCache();
  assert.equal(cache.modelKnownUnavailable(profile, "quality"), false);
  cache.record(profile, 1, options, true);
  assert.equal(cache.modelKnownUnavailable(profile, "quality"), false);
  cache.record(profile, 2, { ...options, models: options.models.slice(0, 1) }, true);
  assert.equal(cache.modelKnownUnavailable(profile, "quality"), true);
  assert.equal(
    cache.modelKnownUnavailable({ ...profile, profileFingerprint: "other" }, "quality"),
    false,
  );
});

test("restored legacy observations are cold and do not overrule a supported observation", () => {
  const cache = new ModelCatalogCache();
  cache.record(profile, 1, options, true);
  const snapshot = cache.snapshot();
  const stale = {
    ...snapshot,
    profiles: snapshot.profiles.map((entry) => ({
      ...entry,
      options: { source: "legacy", models: options.models },
    })),
  };
  const restored = new ModelCatalogCache();
  assert.equal(restored.restore(stale), 0);
  assert.equal(restored.read(profile), undefined);
  assert.equal(restored.modelKnownUnavailable(profile, "fast"), false);
  restored.record(profile, 1, options, true);
  restored.record(profile, 2, { ...options, source: "legacy" }, true);
  assert.deepEqual(restored.read(profile), options);
});
