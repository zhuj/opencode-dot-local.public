import type { Entity, NodeType } from "./contracts.js";
export interface MemoryContentSource {
    type: "memory";
    id: string;
    checksum: string;
    partial: boolean;
}
/** Resolve only native memory sources, using semantic type identity before display mapping. */
export declare function memoryContentSource(entity: Pick<Entity, "properties"> | undefined, type: NodeType | undefined, fallbackSystemId?: string): MemoryContentSource | undefined;
