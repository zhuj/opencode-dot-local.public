import type { TypeOrigin } from "../contracts.js";
type ShortcutIdentity = Pick<TypeOrigin, "systemId" | "localTypeId"> & {
    readonly id: string;
};
/** A composed type ID depends on the active model's primary vocabulary. */
export declare function paletteShortcutKey(kind: "node" | "edge", profileId: string, type: ShortcutIdentity): string;
type ShortcutStorage = Pick<Storage, "getItem" | "setItem">;
export declare function createPaletteShortcuts(getStorage: () => ShortcutStorage): {
    isPinned: (key: string) => boolean;
    togglePin(key: string): void;
    recordUse(key: string): boolean;
    visible(eligible: ReadonlySet<string>): {
        pinned: string[];
        recent: string[];
    };
};
export {};
