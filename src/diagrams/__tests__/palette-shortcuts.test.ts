import assert from "node:assert/strict";
import test from "node:test";
import { createPaletteShortcuts, paletteShortcutKey } from "../client/palette-shortcuts.js";
import { composeModelProfile } from "../composition.js";
import { builtInProfiles } from "../profiles.js";

function storage(initial: string | null = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => {
      value = next;
    },
    saved: () => value,
  };
}

const eligible = (...ids: string[]) => new Set(ids);

test("pinning and unpinning persist only type IDs across instances", () => {
  const disk = storage();
  const shortcuts = createPaletteShortcuts(() => disk);
  shortcuts.togglePin("archimate:goal");
  shortcuts.recordUse("general:note");

  const restored = createPaletteShortcuts(() => disk);
  assert.equal(restored.isPinned("archimate:goal"), true);
  assert.deepEqual(JSON.parse(disk.saved() ?? "null"), {
    pinned: ["archimate:goal"],
    recent: ["general:note"],
  });
  restored.togglePin("archimate:goal");
  assert.equal(createPaletteShortcuts(() => disk).isPinned("archimate:goal"), false);
});

test("recent selections are newest first, deduplicated, and limited to six", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const shortcuts = createPaletteShortcuts(() => storage());
  for (const id of [...ids, "c"]) shortcuts.recordUse(id);

  assert.deepEqual(shortcuts.visible(eligible(...ids)).recent, ["c", "g", "f", "e", "d", "b"]);
});

test("visibility excludes unavailable IDs and pins from Recent without dropping their history", () => {
  const disk = storage('{"pinned":["a","b"],"recent":["b","c","a"]}');
  const shortcuts = createPaletteShortcuts(() => disk);

  assert.deepEqual(shortcuts.visible(eligible("b")), { pinned: ["b"], recent: [] });
  shortcuts.togglePin("b");
  assert.deepEqual(shortcuts.visible(eligible("a", "b", "c")), {
    pinned: ["a"],
    recent: ["b", "c"],
  });
});

test("invalid JSON starts empty and the next interaction replaces it", () => {
  const disk = storage("not JSON");
  const shortcuts = createPaletteShortcuts(() => disk);
  assert.deepEqual(shortcuts.visible(eligible("node")), { pinned: [], recent: [] });

  shortcuts.togglePin("node");
  assert.deepEqual(JSON.parse(disk.saved() ?? "null"), { pinned: ["node"], recent: [] });
});

test("malformed fields are ignored and valid IDs are normalized", () => {
  const disk = storage('{"pinned":{"id":"a"},"recent":["a","",{},"a",3,"b"]}');
  const shortcuts = createPaletteShortcuts(() => disk);

  assert.deepEqual(shortcuts.visible(eligible("", "a", "b")), { pinned: [], recent: ["a", "b"] });
});

test("blocked storage access and failed writes leave shortcuts usable in memory", () => {
  const blocked = createPaletteShortcuts(() => {
    throw new Error("storage access denied");
  });
  const readOnly = createPaletteShortcuts(() => ({
    getItem: () => '{"pinned":["a"]}',
    setItem: () => {
      throw new Error("quota exceeded");
    },
  }));

  blocked.togglePin("a");
  readOnly.recordUse("b");
  assert.deepEqual(blocked.visible(eligible("a")), { pinned: ["a"], recent: [] });
  assert.deepEqual(readOnly.visible(eligible("a", "b")), { pinned: ["a"], recent: ["b"] });
});

test("saved shortcuts match the same type after its composed ID changes", () => {
  const primary = composeModelProfile(
    { profile: { id: "archimate4", version: "4.0.0" } },
    builtInProfiles,
  );
  const secondary = composeModelProfile(
    { profile: { id: "safe", version: "1.0.0" } },
    builtInProfiles,
  );
  const primaryType = primary.nodeTypes.find((type) => type.id === "businessActor");
  const secondaryType = secondary.nodeTypes.find((type) => type.id === "archimate4:businessActor");
  assert.ok(primaryType && secondaryType);
  assert.notEqual(primaryType.id, secondaryType.id);
  const primaryKey = paletteShortcutKey("node", primary.id, primaryType);
  const secondaryKey = paletteShortcutKey("node", secondary.id, secondaryType);
  const disk = storage();
  const shortcuts = createPaletteShortcuts(() => disk);
  shortcuts.recordUse(primaryKey);
  shortcuts.togglePin(primaryKey);

  const restored = createPaletteShortcuts(() => disk);
  assert.deepEqual(restored.visible(eligible(secondaryKey)), {
    pinned: [secondaryKey],
    recent: [],
  });
  restored.togglePin(secondaryKey);
  assert.deepEqual(restored.visible(eligible(secondaryKey)), {
    pinned: [],
    recent: [secondaryKey],
  });
});

test("a node and an edge with the same type ID keep independent shortcuts", () => {
  const type = { id: "shared", systemId: "vocabulary", localTypeId: "shared" };
  const node = paletteShortcutKey("node", "model-profile", type);
  const edge = paletteShortcutKey("edge", "model-profile", type);
  const shortcuts = createPaletteShortcuts(() => storage());
  shortcuts.togglePin(node);
  shortcuts.recordUse(edge);

  assert.deepEqual(shortcuts.visible(eligible(node, edge)), { pinned: [node], recent: [edge] });
});

test("identical local IDs in different raw profiles do not inherit shortcuts", () => {
  const type = { id: "shared" };
  const first = paletteShortcutKey("node", "one", type);
  const second = paletteShortcutKey("node", "two", type);
  const shortcuts = createPaletteShortcuts(() => storage());
  shortcuts.togglePin(first);
  shortcuts.recordUse(first);

  assert.deepEqual(shortcuts.visible(eligible(second)), { pinned: [], recent: [] });
});

test("separators in vocabulary and local IDs do not alias shortcut keys", () => {
  const first = paletteShortcutKey("node", "primary", {
    id: "one:two:three",
    systemId: "one:two",
    localTypeId: "three",
  });
  const second = paletteShortcutKey("node", "primary", {
    id: "one:two:three",
    systemId: "one",
    localTypeId: "two:three",
  });

  assert.notEqual(first, second);
});
