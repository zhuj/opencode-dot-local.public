import { DomainError, type Profile } from "./contracts.js";
import { profileDigest } from "./profile-digest.js";

export function profileIdentity(profile: Profile) {
  return {
    id: profile.id,
    version: profile.version,
    systems: profile.systems ?? [{ id: profile.id, version: profile.version }],
    digest: profileDigest(profile),
  };
}

type ProfileSelector = { modelId: string } | { profileId: string; version: string };

function profileLookups(selector: ProfileSelector) {
  return {
    types: {
      tool: "modelId" in selector ? "diagram_get_model_profile" : "diagram_get_profile",
      arguments: { ...selector, detail: "full" },
    },
    ...("modelId" in selector
      ? {
          endpoints: {
            tool: "diagram_get_relationship_options",
            arguments: { modelId: selector.modelId },
            requiredArguments: ["sourceTypeId", "targetTypeId"],
          },
        }
      : {}),
  };
}

export function profileSummary(profile: Profile, selector: ProfileSelector) {
  const typeIdentity = ({
    id,
    label,
    systemId,
    localTypeId,
  }: {
    id: string;
    label: string;
    systemId?: string;
    localTypeId?: string;
  }) => ({
    id,
    label,
    ...(systemId === undefined ? {} : { systemId }),
    ...(localTypeId === undefined ? {} : { localTypeId }),
  });
  return {
    ...profileIdentity(profile),
    label: profile.label,
    nodeTypes: profile.nodeTypes.map(typeIdentity),
    edgeTypes: profile.edgeTypes.map(typeIdentity),
    viewTypes: (profile.viewTypes ?? []).map(typeIdentity),
    counts: {
      nodeTypes: profile.nodeTypes.length,
      edgeTypes: profile.edgeTypes.length,
      viewTypes: profile.viewTypes?.length ?? 0,
    },
    lookup: profileLookups(selector),
  };
}

export function profileFragment(
  profile: Profile,
  ids: readonly string[],
  selector: ProfileSelector,
) {
  const wanted = new Set(ids);
  const all = [...profile.nodeTypes, ...profile.edgeTypes, ...(profile.viewTypes ?? [])];
  if ([...wanted].some((id) => !all.some((type) => type.id === id)))
    throw new DomainError("INVALID_TYPE", "A requested type is not available in this profile.");
  const edgeTypes = profile.edgeTypes.filter((type) => wanted.has(type.id));
  return {
    ...profileIdentity(profile),
    partial: true,
    nodeTypes: profile.nodeTypes.filter((type) => wanted.has(type.id)),
    edgeTypes,
    viewTypes: (profile.viewTypes ?? []).filter((type) => wanted.has(type.id)),
    constraints: profile.constraints.filter((rule) =>
      rule.edgeTypes.some((id) => edgeTypes.some((type) => type.id === id)),
    ),
    lookup: profileLookups(selector),
  };
}
