import type { ObjectDefinition, StoredObject } from "../../lib/types.ts";
export declare const LIFECYCLE_ACTIONS: readonly ["archive", "unarchive", "delete", "undelete"];
export type ObjectLifecycleAction = (typeof LIFECYCLE_ACTIONS)[number];
export declare function supportsObjectLifecycle(definition: ObjectDefinition): boolean;
export declare function assertNoLifecycleValues(object: unknown): void;
export declare function changeObjectLifecycle(current: StoredObject, action: ObjectLifecycleAction, now: Date): {
    object: {
        id: string;
        name: string;
        title: string;
        description: string;
        createdAt: Date;
        retiredAt: Date | null;
        archivedAt?: Date | null;
        deletedAt?: Date | null;
        tags: Readonly<Record<string, string>>;
        metadata: Readonly<Record<string, any>>;
        updatedAt: Date;
    };
    body: string;
};
