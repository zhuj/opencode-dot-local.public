import type { TypeOrigin } from "../contracts.js";

type ShortcutIdentity = Pick<TypeOrigin, "systemId" | "localTypeId"> & { readonly id: string };

/** A composed type ID depends on the active model's primary vocabulary. */
export function paletteShortcutKey(
  kind: "node" | "edge",
  profileId: string,
  type: ShortcutIdentity,
): string {
  return JSON.stringify([kind, type.systemId ?? profileId, type.localTypeId ?? type.id]);
}

type ShortcutStorage = Pick<Storage, "getItem" | "setItem">;

const STORAGE_KEY = "dot-local:diagram-palette-shortcuts:v1";
const RECENT_LIMIT = 6;

function storedKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((key): key is string => typeof key === "string" && !!key.trim())),
  ];
}

function readShortcuts(getStorage: () => ShortcutStorage) {
  try {
    const value: unknown = JSON.parse(getStorage().getItem(STORAGE_KEY) ?? "null");
    if (typeof value === "object" && value !== null) {
      return {
        pinned: storedKeys("pinned" in value ? value.pinned : undefined),
        recent: storedKeys("recent" in value ? value.recent : undefined).slice(0, RECENT_LIMIT),
      };
    }
  } catch {
    // Storage can be inaccessible, or its saved value malformed.
  }
  return { pinned: [], recent: [] };
}

export function createPaletteShortcuts(getStorage: () => ShortcutStorage) {
  const initial = readShortcuts(getStorage);
  const pinned = new Set(initial.pinned);
  let recent = initial.recent;
  const save = () => {
    try {
      getStorage().setItem(STORAGE_KEY, JSON.stringify({ pinned: [...pinned], recent }));
    } catch {
      // Keep the in-memory choices when persistence is unavailable.
    }
  };

  return {
    isPinned: (key: string) => pinned.has(key),
    togglePin(key: string): void {
      if (!pinned.delete(key)) pinned.add(key);
      save();
    },
    recordUse(key: string): boolean {
      if (recent[0] === key) return false;
      recent = [key, ...recent.filter((entry) => entry !== key)].slice(0, RECENT_LIMIT);
      save();
      return true;
    },
    visible(eligible: ReadonlySet<string>) {
      return {
        pinned: [...pinned].filter((key) => eligible.has(key)),
        recent: recent.filter((key) => eligible.has(key) && !pinned.has(key)),
      };
    },
  };
}
