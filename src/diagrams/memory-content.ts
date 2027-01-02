import type { Entity, NodeType } from "./contracts.js";

export interface MemoryContentSource {
  type: "memory";
  id: string;
  checksum: string;
  partial: boolean;
}

/** Resolve only native memory sources, using semantic type identity before display mapping. */
export function memoryContentSource(
  entity: Pick<Entity, "properties"> | undefined,
  type: NodeType | undefined,
  fallbackSystemId?: string,
): MemoryContentSource | undefined {
  if (!entity || !type || type.special || (type.localTypeId ?? type.id) !== "memory") return;
  const system = type.systemId ?? fallbackSystemId;
  if (system !== "memory" && system !== "dot-local") return;
  if (type.sourceKind !== "dot-local" && system !== "dot-local") return;
  const { sourceType, sourceId, sourceChecksum, sourcePartial } = entity.properties;
  if (sourceType !== "memory" || typeof sourceId !== "string" || !sourceId.trim()) return;
  return {
    type: "memory",
    id: sourceId,
    checksum: typeof sourceChecksum === "string" ? sourceChecksum : "",
    partial: sourcePartial === true,
  };
}
