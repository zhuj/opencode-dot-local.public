import { z } from "zod";
import {
  type Diagnostic,
  DomainError,
  type Entity,
  type ModelDocument,
  type Profile,
} from "./contracts.js";
import { ALL_VIEW_ID } from "./packs/view-types.js";
import { identifierSchema } from "./profiles.js";
import { sha256Hex } from "./sha256.js";

/** A view is identified by its owning model and local view ID, never its mutable name. */
export interface ViewReferenceAddress {
  modelId: string;
  viewId: string;
}
export const viewReferenceAddressSchema = z
  .object({
    modelId: identifierSchema,
    viewId: z.union([identifierSchema, z.literal(ALL_VIEW_ID)]),
  })
  .strict();
/** Missing modelId is accepted only as the historic containing-model shorthand. */
export const viewReferencePropertiesSchema = viewReferenceAddressSchema.extend({
  modelId: identifierSchema.optional(),
});
export const isCanonicalViewReferenceId = (id: string): boolean => /^view-[a-f0-9]{40}$/.test(id);

/** Same bounded deterministic identity in the source adapter, server, and browser. */
export function viewReferenceId(modelId: string, viewId: string): string {
  const address = viewReferenceAddressSchema.parse({ modelId, viewId });
  return `view-${sha256Hex(new TextEncoder().encode(JSON.stringify(["view", address.modelId, address.viewId]))).slice(0, 40)}`;
}

export function viewReferenceAddress(
  entity: Pick<Entity, "properties">,
  ownerModelId: string,
): ViewReferenceAddress | undefined {
  const parsed = viewReferencePropertiesSchema.safeParse(entity.properties);
  if (!parsed.success) return;
  return { modelId: parsed.data.modelId ?? ownerModelId, viewId: parsed.data.viewId };
}

/** Prefer the canonical pointer while keeping already-authored legacy reference IDs usable. */
export function existingViewReference(
  document: ModelDocument,
  profile: Profile,
  address: ViewReferenceAddress,
): Entity | undefined {
  const types = new Set(
    profile.nodeTypes.filter((type) => type.special === "view").map((type) => type.id),
  );
  const matches = (entity: Entity | undefined): entity is Entity => {
    if (!entity || !types.has(entity.type)) return false;
    const target = viewReferenceAddress(entity, document.id);
    return target?.modelId === address.modelId && target.viewId === address.viewId;
  };
  const canonical = document.entities[viewReferenceId(address.modelId, address.viewId)];
  return matches(canonical) ? canonical : Object.values(document.entities).find(matches);
}

/** Palette and direct placement share one reference identity, including compatible legacy pointers. */
export function prepareViewReference(
  document: ModelDocument,
  profile: Profile,
  properties: Entity["properties"],
): {
  id: string;
  address: ViewReferenceAddress;
  existing?: Entity;
} {
  const address = viewReferenceAddress({ properties }, document.id);
  if (!address)
    throw new DomainError("invalid_view_reference", "Select a valid view and owning model.");
  const canonicalId = viewReferenceId(address.modelId, address.viewId);
  const canonical = document.entities[canonicalId];
  if (
    Object.hasOwn(document.relationships, canonicalId) ||
    (canonical &&
      (!profile.nodeTypes.some((type) => type.id === canonical.type && type.special === "view") ||
        viewReferenceAddress(canonical, document.id)?.modelId !== address.modelId ||
        viewReferenceAddress(canonical, document.id)?.viewId !== address.viewId))
  )
    throw new DomainError(
      "view_reference_identity_conflict",
      "The canonical view reference ID is already used by another object. Resolve the source conflict first.",
      [],
      409,
    );
  const existing = existingViewReference(document, profile, address);
  return { id: existing?.id ?? canonicalId, address, ...(existing ? { existing } : {}) };
}

/** Cross-model resolution is supplied by the host; this helper never reads a filesystem or copies a view. */
export function viewReferenceDiagnostics(
  document: ModelDocument,
  profile: Profile,
  targets: ReadonlyMap<string, Pick<ModelDocument, "id" | "views">>,
): Diagnostic[] {
  const types = new Set(
    profile.nodeTypes.filter((type) => type.special === "view").map((type) => type.id),
  );
  return Object.values(document.entities).flatMap((entity) => {
    if (isCanonicalViewReferenceId(entity.id) && !types.has(entity.type))
      return [
        {
          code: "view_reference_identity_conflict",
          severity: "error" as const,
          message: "Canonical view reference IDs are reserved for their addressed view.",
          elementIds: [entity.id],
        },
      ];
    if (!types.has(entity.type)) return [];
    const address = viewReferenceAddress(entity, document.id);
    if (!address)
      return [
        {
          code: "invalid_view_reference",
          severity: "error" as const,
          message:
            "A view reference needs a valid modelId and viewId, without additional properties.",
          elementIds: [entity.id],
        },
      ];
    if (
      isCanonicalViewReferenceId(entity.id) &&
      entity.id !== viewReferenceId(address.modelId, address.viewId)
    )
      return [
        {
          code: "invalid_view_reference_identity",
          severity: "error" as const,
          message:
            "A canonical view reference cannot change its target. Create a reference to the other view instead.",
          elementIds: [entity.id],
        },
      ];
    const target = targets.get(address.modelId);
    if (!target || target.id !== address.modelId)
      return [
        {
          code: "missing_referenced_model",
          severity: "error" as const,
          message: `View reference "${entity.label || entity.id}" points to unavailable model "${address.modelId}".`,
          elementIds: [entity.id, address.modelId],
        },
      ];
    if (address.viewId !== ALL_VIEW_ID && !Object.hasOwn(target.views, address.viewId))
      return [
        {
          code: "missing_referenced_view",
          severity: "error" as const,
          message: `View reference "${entity.label || entity.id}" points to missing view "${address.modelId}/${address.viewId}".`,
          elementIds: [entity.id, address.modelId, address.viewId],
        },
      ];
    return [];
  });
}
