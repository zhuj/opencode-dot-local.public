import type { Entity, ModelDocument, NodeType } from "./contracts.js";
import { ALL_VIEW_ID } from "./packs/view-types.js";
import { viewReferenceAddress } from "./view-references.js";

export const DYNAMIC_VIEW_MARKER = "*";
export const DYNAMIC_VIEW_LABEL = "Dynamic view";

/** Source-backed membership remains dynamic while its definitions are paused. */
export function isDynamicView(document: Pick<ModelDocument, "views">, viewId: string): boolean {
  return viewId === ALL_VIEW_ID || !!document.views[viewId]?.sources?.length;
}

/** Only an available target model can establish the kind of a view reference. */
export function isDynamicViewReference(
  document: Pick<ModelDocument, "id" | "views">,
  entity: Pick<Entity, "properties">,
  type: Pick<NodeType, "special"> | undefined,
  resolveModel?: (modelId: string) => Pick<ModelDocument, "id" | "views"> | undefined,
): boolean {
  if (type?.special !== "view") return false;
  const address = viewReferenceAddress(entity, document.id);
  if (!address) return false;
  const target = address.modelId === document.id ? document : resolveModel?.(address.modelId);
  return target?.id === address.modelId && isDynamicView(target, address.viewId);
}
