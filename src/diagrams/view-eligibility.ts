import type { Profile, ViewType } from "./contracts.js";
import { GENERAL_VIEW_TYPE_ID } from "./packs/view-types.js";

const general: ViewType = {
  id: GENERAL_VIEW_TYPE_ID,
  label: "General",
  description: "Allow all object types in this model.",
};

export function getViewTypes(profile: Profile): ViewType[] {
  return structuredClone([general, ...(profile.viewTypes ?? [])]);
}

export function viewTypeFor(profile: Profile, id = GENERAL_VIEW_TYPE_ID): ViewType | undefined {
  return id === GENERAL_VIEW_TYPE_ID ? general : profile.viewTypes?.find((type) => type.id === id);
}

export function allowsNodeType(profile: Profile, viewTypeId: string, typeId: string): boolean {
  const viewType = viewTypeFor(profile, viewTypeId);
  return (
    !!viewType &&
    profile.nodeTypes.some((type) => type.id === typeId) &&
    (viewType.nodeTypes?.includes(typeId) ?? true)
  );
}

export function allowsEdgeType(profile: Profile, viewTypeId: string, typeId: string): boolean {
  const viewType = viewTypeFor(profile, viewTypeId);
  return (
    !!viewType &&
    profile.edgeTypes.some((type) => type.id === typeId) &&
    (viewType.edgeTypes?.includes(typeId) ?? true)
  );
}
