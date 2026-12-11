import {
  DomainError,
  type ModelDocument,
  type Profile,
  type SystemPin,
  type TypeOrigin,
} from "./contracts.js";
import {
  DOT_LOCAL_SYSTEM_ID,
  dotLocalProfile,
  dotLocalTypeOrigin,
  isCanonicalDotLocalSourceSystem,
  isDotLocalSourceSystem,
  isRetiredDotLocalDefinition,
  isRetiredDotLocalType,
  legacyDotLocalProfile,
  nativeDotLocalProfiles,
  PROJECT_SOURCE_SYSTEM,
} from "./dot-local/catalog.js";
import { retainStoredVocabulary } from "./dot-local/stored-vocabulary.js";
import { composeIntegrationBridges } from "./packs/integration.js";
import { LEGACY_STRUCTREE_SYSTEM_ID, legacyStructreeProfile } from "./packs/structree.js";
import { UNIVERSAL_SYSTEM_ID, universalProfile } from "./packs/universal.js";
import { compareVersions } from "./profiles.js";
import { isRelationObjectType } from "./relation-object-identity.js";

export { UNIVERSAL_SYSTEM_ID };

const maximumTypeIdLength = 96;
export const maximumModelSystems = 256;

/** An unavailable pin for this system is repairable only when it is secondary and unused. */
export function isRetiredDiagramSystem(id: string): boolean {
  return id === "dependencies";
}

/** Qualified references that keep a secondary system pin live. */
export function qualifiedSystemReferenceIds(
  document: Pick<CompositionSource, "entities" | "relationships" | "views">,
  systemId: string,
): string[] {
  const prefix = `${systemId}:`;
  const ids: string[] = [];
  for (const view of Object.values(document.views ?? {}))
    if (view.viewTypeId?.startsWith(prefix)) ids.push(view.id);
  for (const entity of Object.values(document.entities ?? {}))
    if (
      entity.type.startsWith(prefix) ||
      entity.ports?.some((port) => port.edgeTypes?.some((id) => id.startsWith(prefix)))
    )
      ids.push(entity.id);
  for (const edge of Object.values(document.relationships ?? {}))
    if (edge.type.startsWith(prefix)) ids.push(edge.id);
  return ids;
}

type CompositionSource = Pick<ModelDocument, "profile" | "systems"> &
  Partial<Pick<ModelDocument, "entities" | "relationships" | "views">> & {
    nativeSourceTypes?: readonly string[];
  };
const legacyNodeIds = new Set(
  legacyStructreeProfile.nodeTypes.map((type) => `${LEGACY_STRUCTREE_SYSTEM_ID}:${type.id}`),
);
const legacyEdgeIds = new Set(
  legacyStructreeProfile.edgeTypes.map((type) => `${LEGACY_STRUCTREE_SYSTEM_ID}:${type.id}`),
);

/** Historical SAFe catalogs remain available for their stored pins, not new-model discovery. */
export function isLegacySafeSystem(id: string): boolean {
  return id === "safe-core" || id === "safe-ai";
}

function hasLegacyStructreeReferences(
  document: CompositionSource,
  primary: Profile | undefined,
): boolean {
  return (
    Object.values(document.entities ?? {}).some(
      ({ type, properties }) =>
        legacyNodeIds.has(type) &&
        !(typeof properties?.sourceType === "string" && typeof properties.sourceId === "string") &&
        !primary?.nodeTypes.some((item) => item.id === type),
    ) ||
    Object.values(document.relationships ?? {}).some(
      ({ type }) => legacyEdgeIds.has(type) && !primary?.edgeTypes.some((item) => item.id === type),
    )
  );
}

function hasCombinedSourceReferences(document: CompositionSource): boolean {
  const combined = (id: unknown) =>
    typeof id === "string" && id.startsWith(`${DOT_LOCAL_SYSTEM_ID}:`);
  return (
    Object.values(document.entities ?? {}).some(({ type }) => combined(type)) ||
    Object.values(document.relationships ?? {}).some(({ type }) => combined(type)) ||
    Object.values(document.views ?? {}).some(({ viewTypeId }) => combined(viewTypeId))
  );
}

function availableProfileMap(
  nativeAvailable: boolean,
  availableProfiles: readonly Profile[],
): Map<string, Map<string, Profile>> {
  const available = new Map<string, Map<string, Profile>>();
  for (const profile of [
    legacyStructreeProfile,
    legacyDotLocalProfile,
    dotLocalProfile,
    ...(nativeAvailable ? nativeDotLocalProfiles : []),
    ...availableProfiles,
    universalProfile,
  ]) {
    const versions = available.get(profile.id) ?? new Map<string, Profile>();
    versions.set(profile.version, profile);
    available.set(profile.id, versions);
  }
  return available;
}

/**
 * Explicit pins (document profile + systems[]) that composition cannot
 * resolve — the same availability semantics resolveSystems applies
 * (canonical/legacy-safe skip rules operate on auto-appended systems,
 * never on explicit pins). Doctor diagnosis reuses this so its retired
 * pin findings cannot diverge from editor composition.
 */
export function unavailablePinnedSystems(
  pins: readonly SystemPin[],
  availableProfiles: readonly Profile[],
): SystemPin[] {
  const nativeAvailable =
    pins.some((pin) => isCanonicalDotLocalSourceSystem(pin.id, pin.version)) ||
    availableProfiles.some((profile) =>
      isCanonicalDotLocalSourceSystem(profile.id, profile.version),
    );
  const available = availableProfileMap(nativeAvailable, availableProfiles);
  return pins.filter((pin) => !available.get(pin.id)?.has(pin.version));
}

function resolveSystems(
  document: CompositionSource,
  availableProfiles: readonly Profile[],
): Profile[] {
  const pins = new Map<string, SystemPin>([[document.profile.id, document.profile]]);
  for (const pin of document.systems ?? []) if (!pins.has(pin.id)) pins.set(pin.id, pin);
  const pinnedNative = [...pins.values()].some((pin) =>
    isCanonicalDotLocalSourceSystem(pin.id, pin.version),
  );
  const nativeAvailable =
    pinnedNative ||
    availableProfiles.some((profile) =>
      isCanonicalDotLocalSourceSystem(profile.id, profile.version),
    );
  const available = availableProfileMap(nativeAvailable, availableProfiles);
  // Mirror doctor's RETIRED_SYSTEM_PIN rule: an unavailable retired pin that
  // no artifact references (and that is not the primary pin) is dropped for
  // loading instead of failing the whole model; a pin still in use, and any
  // primary pin, keep the profile_not_found error below.
  for (const pin of [...pins.values()]) {
    if (pin.id === document.profile.id || !isRetiredDiagramSystem(pin.id)) continue;
    if (available.get(pin.id)?.has(pin.version)) continue;
    if (qualifiedSystemReferenceIds(document, pin.id).length === 0) pins.delete(pin.id);
  }
  const legacySafe = [...pins.keys()].some(isLegacySafeSystem);
  const primary = available.get(document.profile.id)?.get(document.profile.version);
  const legacyStructree =
    pins.get(LEGACY_STRUCTREE_SYSTEM_ID)?.version === legacyStructreeProfile.version ||
    (!pinnedNative && hasLegacyStructreeReferences(document, primary));
  const combined =
    pins.has(DOT_LOCAL_SYSTEM_ID) ||
    (!pinnedNative && hasCombinedSourceReferences(document)) ||
    (nativeAvailable
      ? legacyStructree
      : availableProfiles.some((profile) => profile.id === DOT_LOCAL_SYSTEM_ID));
  // Append new systems without changing the earlier allocation of qualified identifiers.
  for (const id of [...available.keys()].sort()) {
    if (pins.has(id)) continue;
    if (id === DOT_LOCAL_SYSTEM_ID && !combined) continue;
    if (id === LEGACY_STRUCTREE_SYSTEM_ID && legacyStructree) {
      pins.set(id, { id, version: legacyStructreeProfile.version });
      continue;
    }
    if (
      isCanonicalDotLocalSourceSystem(id) &&
      ((combined && id !== PROJECT_SOURCE_SYSTEM) || !nativeAvailable)
    )
      continue;
    if (isLegacySafeSystem(id) && !legacySafe) continue;
    if (id === "safe" && legacySafe) continue;
    const versions = [...available.get(id)!.keys()].sort((left, right) =>
      compareVersions(right, left),
    );
    pins.set(id, { id, version: versions[0] });
  }
  if (pins.size > maximumModelSystems) {
    throw new DomainError(
      "model_system_limit",
      `A model supports at most ${maximumModelSystems} systems.`,
    );
  }
  const resolved = [...pins.values()].map(({ id, version }) => {
    const profile = available.get(id)?.get(version);
    if (!profile)
      throw new DomainError(
        "profile_not_found",
        `The model requires system "${id}" version "${version}", which is unavailable.`,
        [],
        404,
      );
    return profile;
  });
  for (const profile of resolved)
    for (const dependency of profile.dependencies ?? []) {
      const target = resolved.find((candidate) => candidate.id === dependency.id);
      if (!target || target.version !== dependency.version)
        throw new DomainError(
          "vocabulary_dependency",
          `System "${profile.id}" requires "${dependency.id}" version "${dependency.version}". Pin that exact available version in the model's systems before using its cross-subsystem relationships.`,
          [],
          422,
        );
    }
  return resolved;
}

function typeIdDigest(id: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < id.length; index++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(id.charCodeAt(index))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}

function allocateTypeIds(
  types: readonly { id: string }[],
  system: Profile,
  used: Set<string>,
  primary: boolean,
): Map<string, string> {
  const ids = new Map<string, string>();
  for (const { id: localId } of types) {
    const qualified = `${system.id}:${localId}`;
    let id = primary ? localId : qualified;
    if (!primary && (id.length > maximumTypeIdLength || used.has(id))) {
      // Bound identifiers while distinguishing packs whose IDs already contain colons.
      const base = `${qualified.slice(0, 64)}::${typeIdDigest(JSON.stringify([system.id, localId]))}`;
      id = base;
      for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
    }
    ids.set(localId, id);
    used.add(id);
  }
  return ids;
}

function origin(profile: Profile, localTypeId: string): TypeOrigin {
  return { systemId: profile.id, systemLabel: profile.label, localTypeId };
}

function referencesRetiredDotLocal(
  allocated: Map<string, string>,
  usedIds: readonly (string | undefined)[],
): boolean {
  const ids = new Set(usedIds);
  return [...allocated].some(
    ([localTypeId, id]) =>
      ids.has(id) && isRetiredDotLocalType(origin(legacyDotLocalProfile, localTypeId)),
  );
}

const retiredDotLocalProfile: Profile = {
  ...legacyDotLocalProfile,
  nodeTypes: legacyDotLocalProfile.nodeTypes.filter((type) =>
    isRetiredDotLocalType(origin(legacyDotLocalProfile, type.id)),
  ),
  edgeTypes: legacyDotLocalProfile.edgeTypes.filter((type) =>
    isRetiredDotLocalType(origin(legacyDotLocalProfile, type.id)),
  ),
  viewTypes: legacyDotLocalProfile.viewTypes?.filter((type) =>
    isRetiredDotLocalType(origin(legacyDotLocalProfile, type.id)),
  ),
};

interface Allocation {
  system: Profile;
  nodes: Map<string, string>;
  edges: Map<string, string>;
  views: Map<string, string>;
}

function retainsRetiredDotLocal(
  document: CompositionSource,
  { nodes, edges, views }: Allocation,
): boolean {
  return (
    !!document.nativeSourceTypes?.some(isRetiredDotLocalDefinition) ||
    referencesRetiredDotLocal(
      nodes,
      Object.values(document.entities ?? {}).map((item) => item.type),
    ) ||
    referencesRetiredDotLocal(
      edges,
      Object.values(document.relationships ?? {}).map((item) => item.type),
    ) ||
    referencesRetiredDotLocal(
      views,
      Object.values(document.views ?? {}).map((item) => item.viewTypeId),
    )
  );
}

function registerNativeIds(
  target: Map<string, string>,
  source: Map<string, string>,
  types: readonly ({ id: string } & TypeOrigin)[],
  profile: Profile,
): void {
  for (const { id: localId, systemId: owner } of types) {
    const id = source.get(localId)!;
    target.set(localId, id);
    const systemId =
      profile.id === DOT_LOCAL_SYSTEM_ID
        ? (owner ?? dotLocalTypeOrigin(localId).systemId)
        : profile.id;
    target.set(`${systemId}:${localId}`, id);
  }
}

/** Split a mounted combined pack by actual ownership; project-owned aliases live in project-sources. */
function combinedPartition(profile: Profile, retired: boolean): Profile {
  const safeNodes = new Set(
    profile.nodeTypes
      .filter(
        (node) =>
          node.systemId === DOT_LOCAL_SYSTEM_ID ||
          (node.systemId === undefined && isRetiredDotLocalDefinition(node.id)),
      )
      .map((node) => node.id),
  );
  const nodeTypes = profile.nodeTypes.filter((node) => safeNodes.has(node.id) === retired);
  const edgeTypes = profile.edgeTypes.filter((edge) =>
    retired
      ? edge.sources.some((id) => safeNodes.has(id))
      : ![...edge.sources, ...edge.targets].some((id) => safeNodes.has(id)),
  );
  const edges = new Set(edgeTypes.map((type) => type.id));
  return {
    ...profile,
    nodeTypes: nodesWithAvailablePorts(nodeTypes, edges),
    edgeTypes,
    viewTypes: profile.viewTypes
      ?.filter((view) => (view.id === "safe") === retired)
      .map((view) => ({
        ...view,
        ...(retired
          ? {}
          : {
              nodeTypes: view.nodeTypes?.filter((id) => !safeNodes.has(id)),
              edgeTypes: view.edgeTypes?.filter((id) => edges.has(id)),
            }),
      })),
  };
}

function nodesWithAvailablePorts(
  nodes: Profile["nodeTypes"],
  edges: ReadonlySet<string>,
): Profile["nodeTypes"] {
  return nodes.map((node) =>
    !node.ports
      ? node
      : {
          ...node,
          ports: node.ports.flatMap((port) => {
            if (!port.edgeTypes?.length) return [port];
            const edgeTypes = port.edgeTypes.filter((id) => edges.has(id));
            return edgeTypes.length ? [{ ...port, edgeTypes }] : [];
          }),
        },
  );
}

/** A project may declare a relation to a native SAFe type even when no such sources
 * exist yet. Its port and edge become available together with the retained endpoint. */
function withRetainedTargets(system: Profile, nodes: ReadonlyMap<string, string>): Profile {
  const retained = (id: string) => !id.startsWith(`${DOT_LOCAL_SYSTEM_ID}:`) || nodes.has(id);
  const edgeTypes = system.edgeTypes.filter((edge) => edge.targets.every(retained));
  if (edgeTypes.length === system.edgeTypes.length) return system;
  const edges = new Set(edgeTypes.map((edge) => edge.id));
  return {
    ...system,
    edgeTypes,
    nodeTypes: nodesWithAvailablePorts(system.nodeTypes, edges),
    viewTypes: system.viewTypes?.map((view) => ({
      ...view,
      nodeTypes: view.nodeTypes?.filter(retained),
      edgeTypes: view.edgeTypes?.filter((id) => edges.has(id)),
    })),
  };
}

/** Compose raw vocabulary packs for a model without modifying the document or the packs. */
export function composeModelProfile(
  document: CompositionSource,
  availableProfiles: readonly Profile[],
): Profile {
  const systems = resolveSystems(document, availableProfiles);
  const [primary] = systems;
  const usedNodes = new Set<string>();
  const usedEdges = new Set<string>();
  const usedViews = new Set<string>();
  const model: Profile = {
    id: primary.id,
    version: primary.version,
    label: primary.label,
    description: primary.description,
    nodeTypes: [],
    edgeTypes: [],
    viewTypes: [],
    constraints: [],
    systems: systems.map(({ id, version }) => ({ id, version })),
  };
  const allocate = (system: Profile, vocabulary = system): Allocation => {
    const isPrimary = system.id === primary.id && system.version === primary.version;
    return {
      system,
      nodes: allocateTypeIds(vocabulary.nodeTypes, system, usedNodes, isPrimary),
      edges: allocateTypeIds(vocabulary.edgeTypes, system, usedEdges, isPrimary),
      views: allocateTypeIds(vocabulary.viewTypes ?? [], system, usedViews, isPrimary),
    };
  };
  const mountedCombined = availableProfiles.findLast(
    (profile) =>
      profile.id === DOT_LOCAL_SYSTEM_ID && profile.version === legacyDotLocalProfile.version,
  );
  const extend = (allocation: Allocation, system: Profile): Allocation => {
    const more = allocate(system, {
      ...system,
      nodeTypes: system.nodeTypes.filter((type) => !allocation.nodes.has(type.id)),
      edgeTypes: system.edgeTypes.filter((type) => !allocation.edges.has(type.id)),
      viewTypes: system.viewTypes?.filter((type) => !allocation.views.has(type.id)),
    });
    return {
      system,
      nodes: new Map([...allocation.nodes, ...more.nodes]),
      edges: new Map([...allocation.edges, ...more.edges]),
      views: new Map([...allocation.views, ...more.views]),
    };
  };
  const footprint = [...systems];
  const nativeStructree = systems.findIndex(
    (system) =>
      system.id === LEGACY_STRUCTREE_SYSTEM_ID && system.version !== legacyStructreeProfile.version,
  );
  const retainLegacyStructree =
    nativeStructree < 0 || hasLegacyStructreeReferences(document, primary);
  if (nativeStructree >= 0) {
    // Reserve qualified historical IDs before allocating the native vocabulary, even when no historical objects are present.
    footprint.splice(Math.max(1, nativeStructree), 0, legacyStructreeProfile);
  }
  const allocations = footprint
    .map((source) => {
      const builtInDotLocal =
        source.id === DOT_LOCAL_SYSTEM_ID &&
        (source.version === dotLocalProfile.version ||
          source.version === legacyDotLocalProfile.version);
      if (!builtInDotLocal) return allocate(source);
      // Reserve historical allocations so loading old source files cannot reassign stored IDs.
      const allocation = allocate(source, legacyDotLocalProfile);
      const retain = retainsRetiredDotLocal(document, allocation);
      const catalog = mountedCombined
        ? retainStoredVocabulary(
            retain ? source : combinedPartition(source, false),
            legacyDotLocalProfile,
            document,
            allocation,
          )
        : retain
          ? legacyDotLocalProfile
          : dotLocalProfile;
      return extend(allocation, { ...catalog, version: source.version });
    })
    .filter(({ system }) => system !== legacyStructreeProfile || retainLegacyStructree);
  if (
    systems.some((system) => isCanonicalDotLocalSourceSystem(system.id, system.version)) &&
    !systems.some((system) => system.id === DOT_LOCAL_SYSTEM_ID)
  ) {
    const archive = allocate(retiredDotLocalProfile);
    if (retainsRetiredDotLocal(document, archive))
      allocations.push(
        mountedCombined
          ? extend(
              archive,
              retainStoredVocabulary(
                combinedPartition(mountedCombined, true),
                retiredDotLocalProfile,
                document,
                archive,
              ),
            )
          : archive,
      );
  }

  const nativeNodes = new Map<string, string>();
  const nativeEdges = new Map<string, string>();
  const referencedNodes = new Map<string, string>();
  for (const { system, nodes } of allocations) {
    // Historical identifiers remain reserved, but only retained vocabulary
    // declarations are available as cross-pack endpoints. A reserved ID alone
    // must not resurrect an omitted native type in another pack's relations.
    for (const type of system.nodeTypes) {
      const id = nodes.get(type.id);
      if (id) referencedNodes.set(`${system.id}:${type.id}`, id);
    }
    if (!isDotLocalSourceSystem(system.id, system.version)) continue;
    registerNativeIds(nativeNodes, nodes, system.nodeTypes, system);
  }
  const active = allocations.map((allocation) =>
    isDotLocalSourceSystem(allocation.system.id, allocation.system.version)
      ? { ...allocation, system: withRetainedTargets(allocation.system, nativeNodes) }
      : allocation,
  );
  for (const { system, edges } of active) {
    if (!isDotLocalSourceSystem(system.id, system.version)) continue;
    registerNativeIds(nativeEdges, edges, system.edgeTypes, system);
  }
  for (const { system: source, nodes, edges, views } of active) {
    const system = structuredClone(source);
    const native = isDotLocalSourceSystem(system.id, system.version);
    const typeOrigin = (type: { id: string } & TypeOrigin): TypeOrigin =>
      native
        ? system.id === DOT_LOCAL_SYSTEM_ID
          ? {
              ...dotLocalTypeOrigin(type.id),
              ...(type.systemId ? { systemId: type.systemId, systemLabel: type.systemLabel } : {}),
            }
          : { ...origin(system, type.id), sourceKind: "dot-local" }
        : origin(system, type.id);
    for (const reference of system.nodeReferences ?? []) {
      if (
        system.dependencies?.some((dependency) => reference.startsWith(`${dependency.id}:`)) &&
        !referencedNodes.has(reference)
      )
        throw new DomainError(
          "vocabulary_reference",
          `System "${system.id}" references unavailable type "${reference}" in its pinned dependency.`,
          [],
          422,
        );
    }
    const nodeId = (id: string) =>
      (nodes.get(id) ??
        (native ? nativeNodes.get(id) : undefined) ??
        (system.nodeReferences?.includes(id)
          ? (nativeNodes.get(id) ?? referencedNodes.get(id))
          : undefined))!;
    const edgeId = (id: string) => (edges.get(id) ?? (native ? nativeEdges.get(id) : undefined))!;
    model.nodeTypes.push(
      ...system.nodeTypes.map((type) => ({
        ...type,
        ...typeOrigin(type),
        id: nodeId(type.id),
        ...(type.ports
          ? {
              ports: type.ports.map((port) => ({
                ...port,
                ...(port.edgeTypes ? { edgeTypes: port.edgeTypes.map(edgeId) } : {}),
              })),
            }
          : {}),
      })),
    );
    const availableEdges = system.edgeTypes.flatMap((type) => {
      const sources = type.sources.map(nodeId).filter((id): id is string => !!id);
      const targets = type.targets.map(nodeId).filter((id): id is string => !!id);
      const connections = type.connections?.flatMap(({ source, target }) =>
        nodeId(source) && nodeId(target)
          ? [{ source: nodeId(source), target: nodeId(target) }]
          : [],
      );
      // A mounted catalog may omit a referenced native task type. Keep the local
      // planning vocabulary usable without advertising unresolved endpoints.
      return !sources.length || !targets.length || (connections && !connections.length)
        ? []
        : [
            {
              ...type,
              ...typeOrigin(type),
              id: edgeId(type.id),
              sources,
              targets,
              ...(connections ? { connections } : {}),
            },
          ];
    });
    const availableEdgeIds = new Set(availableEdges.map((type) => type.id));
    model.edgeTypes.push(...availableEdges);
    model.constraints.push(
      ...system.constraints.flatMap((rule) => {
        const edgeTypes = rule.edgeTypes.map(edgeId).filter((id) => availableEdgeIds.has(id));
        return edgeTypes.length ? [{ ...rule, edgeTypes }] : [];
      }),
    );
    model.viewTypes!.push(
      ...(system.viewTypes ?? []).map((type) => ({
        ...type,
        ...typeOrigin(type),
        id: views.get(type.id)!,
        ...(native ? { group: typeOrigin(type).systemLabel } : {}),
        ...(type.nodeTypes
          ? { nodeTypes: type.nodeTypes.map(nodeId).filter((id): id is string => !!id) }
          : {}),
        ...(type.edgeTypes
          ? { edgeTypes: type.edgeTypes.map(edgeId).filter((id): id is string => !!id) }
          : {}),
      })),
    );
  }

  composeIntegrationBridges(model);
  const allNodeIds = model.nodeTypes.map((type) => type.id);
  const allEdgeIds = new Set(model.edgeTypes.map((type) => type.id));
  const annotationId = model.nodeTypes.find((type) => type.special === "annotation")!.id;
  const specialNodeIds = model.nodeTypes
    .filter((type) => type.special || isRelationObjectType(type, model.id))
    .map((type) => type.id);
  const universalEdges = model.edgeTypes.filter((type) => type.universalKind);
  for (const type of universalEdges) {
    type.sources = type.universalKind === "annotates" ? [annotationId] : allNodeIds;
    type.targets = allNodeIds;
  }
  for (const preset of model.viewTypes!) {
    if (preset.nodeTypes) preset.nodeTypes.push(...specialNodeIds);
    // Native views may refer to another pack's edges, including a pack composed
    // later. Resolve availability against the completed model, not one pack.
    if (preset.edgeTypes)
      preset.edgeTypes = preset.edgeTypes
        .filter((id) => allEdgeIds.has(id))
        .concat(universalEdges.map((type) => type.id));
  }
  return model;
}
