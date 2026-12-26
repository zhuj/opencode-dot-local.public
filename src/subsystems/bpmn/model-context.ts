import type { NotationNode, Properties, SystemPin } from "../base/notation.ts";
import {
  BPMN_SYSTEM_ID,
  type BpmnReferenceField,
  bpmnReferenceFields,
  bpmnReferenceTargetTypes,
  bpmnVocabulary,
} from "./vocabulary.ts";

export interface Entity {
  readonly id: string;
  readonly type: string;
  readonly properties: Readonly<Properties>;
}

interface Relationship extends Entity {
  readonly sourceId: string;
  readonly targetId: string;
}

export interface ModelDocument {
  readonly entities: Readonly<Record<string, Entity>>;
  readonly relationships: Readonly<Record<string, Relationship>>;
}

interface TypeIdentity {
  readonly id: string;
  readonly systemId?: string;
  readonly localTypeId?: string;
}

export interface Profile extends SystemPin {
  readonly systems?: readonly SystemPin[];
  readonly nodeTypes: readonly (TypeIdentity & Pick<NotationNode, "properties">)[];
  readonly edgeTypes: readonly TypeIdentity[];
}

export interface Diagnostic {
  code: string;
  message: string;
  severity: "error" | "warning";
  elementIds: string[];
}

type References = Partial<Record<BpmnReferenceField, string>>;
interface Scope {
  processId?: string | undefined;
  participantId?: string | undefined;
}

export function issue(code: string, message: string, ...elementIds: string[]): Diagnostic {
  return { code, message, elementIds, severity: "error" };
}

export function differs(left: string | undefined, right: string | undefined): boolean {
  return left !== undefined && right !== undefined && left !== right;
}

function group<T>(index: Map<string, T[]>, key: string, item: T): void {
  const items = index.get(key);
  if (items) items.push(item);
  else index.set(key, [item]);
}

export function createContext(
  document: ModelDocument,
  profile: Profile,
  report?: (diagnostic: Diagnostic) => void,
) {
  const pinnedVersion = profile.systems?.find((pin) => pin.id === BPMN_SYSTEM_ID)?.version;
  const rawBpmn =
    profile.systems === undefined &&
    profile.id === BPMN_SYSTEM_ID &&
    profile.version === bpmnVocabulary.version;
  const isNative = (type: TypeIdentity) =>
    (pinnedVersion === bpmnVocabulary.version && type.systemId === BPMN_SYSTEM_ID) ||
    (rawBpmn && type.systemId === undefined);
  const nodeTypes = new Map(
    profile.nodeTypes
      .filter(isNative)
      .map((type) => [type.id, { properties: type.properties, kind: type.localTypeId ?? type.id }]),
  );
  const edgeTypes = new Map(
    profile.edgeTypes.filter(isNative).map((type) => [type.id, type.localTypeId ?? type.id]),
  );
  const entities = new Map(
    (nodeTypes.size ? Object.values(document.entities) : [])
      .filter((entity) => nodeTypes.has(entity.type))
      .map((entity) => [entity.id, entity]),
  );
  const kind = (entity: Entity) => nodeTypes.get(entity.type)?.kind ?? "";
  const property = (entity: Entity, field: string) =>
    entity.properties[field] ?? nodeTypes.get(entity.type)?.properties?.[field]?.default;
  const eventKind = (entity: Entity) => String(property(entity, "eventKind") ?? "");
  const taskKind = (entity: Entity) => String(property(entity, "taskKind") ?? "");

  function reference(
    item: Entity,
    field: BpmnReferenceField,
    ownerKind: string,
    label: string,
  ): string | undefined {
    const value = item.properties[field];
    if (value === undefined) return;
    const allowed = bpmnReferenceTargetTypes(field, ownerKind) ?? [];
    const target = typeof value === "string" ? entities.get(value) : undefined;
    if (target && allowed.includes(kind(target))) return target.id;
    report?.(
      issue(
        "bpmn_invalid_reference",
        `"${label}" must refer to an existing BPMN ${allowed.join(" or ")} entity.`,
        item.id,
        ...(typeof value === "string" && Object.hasOwn(document.entities, value) ? [value] : []),
      ),
    );
  }

  const references = new Map<string, References>();
  const attachedActivities = new Set<string>();
  const processParticipants = new Map<string, string[]>();
  for (const entity of entities.values()) {
    const ownKind = kind(entity);
    const spec = nodeTypes.get(entity.type)?.properties;
    const refs: References = {};
    for (const field of bpmnReferenceFields) {
      if (!spec || !Object.hasOwn(spec, field)) continue;
      const fieldSpec = spec[field];
      if (!fieldSpec) continue;
      const id = reference(entity, field, ownKind, fieldSpec.label);
      if (id) refs[field] = id;
    }
    if (refs.activityId) attachedActivities.add(refs.activityId);
    if (ownKind === "participant" && refs.processId)
      group(processParticipants, refs.processId, entity.id);
    references.set(entity.id, refs);
  }

  const immediateScopes = new Map<string, Scope>();
  function immediateScope(id: string): Scope {
    const existing = immediateScopes.get(id);
    if (existing) return existing;
    const entity = entities.get(id);
    const refs = references.get(id);
    if (!entity || !refs) return {};
    const lane = refs.laneId ? immediateScope(refs.laneId) : {};
    const activity = refs.activityId ? immediateScope(refs.activityId) : {};
    const participantId =
      kind(entity) === "participant"
        ? id
        : (refs.participantId ?? lane.participantId ?? activity.participantId);
    const processId =
      refs.processId ??
      lane.processId ??
      activity.processId ??
      (participantId ? references.get(participantId)?.processId : undefined);
    const scope = { processId, participantId };
    immediateScopes.set(id, scope);
    return scope;
  }

  const parentProcess = (id: string) => immediateScope(id).processId;
  const roots = new Map<
    string,
    { root?: string | undefined; participantId?: string | undefined }
  >();
  function topLevelProcess(id: string) {
    const path = new Set<string>();
    let current: string | undefined = id;
    while (current && !roots.has(current)) {
      if (path.has(current)) {
        report?.(
          issue(
            "bpmn_scope_cycle",
            "BPMN Sub-Process containment cannot contain a cycle.",
            ...path,
          ),
        );
        break;
      }
      path.add(current);
      current = parentProcess(current);
    }
    let resolved = current ? (roots.get(current) ?? {}) : {};
    for (const processId of [...path].reverse()) {
      const process = entities.get(processId);
      const isRoot = process && kind(process) === "process";
      resolved = {
        root: isRoot ? processId : resolved.root,
        participantId: immediateScope(processId).participantId ?? resolved.participantId,
      };
      roots.set(processId, resolved);
    }
    return roots.get(id);
  }

  const scopes = new Map<string, Scope>();
  const ambiguousParticipants = new Set<string>();
  for (const entity of entities.values()) {
    const direct = immediateScope(entity.id);
    const inherited = direct.processId ? topLevelProcess(direct.processId) : undefined;
    const participants = inherited?.root ? processParticipants.get(inherited.root) : undefined;
    const inferredParticipant = participants?.length === 1 ? participants[0] : undefined;
    const participantId = direct.participantId ?? inherited?.participantId ?? inferredParticipant;
    if (!participantId && participants && participants.length > 1)
      ambiguousParticipants.add(entity.id);
    scopes.set(entity.id, { ...direct, participantId });
  }

  function dataInScope(data: Entity, consumer: Entity): boolean {
    const dataScope = scopes.get(data.id);
    const consumerScope = scopes.get(consumer.id);
    if (differs(dataScope?.participantId, consumerScope?.participantId)) return false;
    if (!dataScope?.processId || !consumerScope?.processId || consumer.id === dataScope.processId)
      return true;
    const visited = new Set<string>();
    let current: string | undefined = consumerScope.processId;
    while (current && !visited.has(current)) {
      if (current === dataScope.processId) return true;
      visited.add(current);
      current = parentProcess(current);
    }
    return false;
  }

  const relationships: {
    relationship: Relationship;
    kind: string;
    source: Entity;
    target: Entity;
  }[] = [];
  const outgoing = new Map<string, Relationship[]>();
  const incoming = new Map<string, Relationship[]>();
  for (const relationship of edgeTypes.size ? Object.values(document.relationships) : []) {
    const edgeKind = edgeTypes.get(relationship.type);
    const source = entities.get(relationship.sourceId);
    const target = entities.get(relationship.targetId);
    if (!edgeKind || !source || !target) continue;
    relationships.push({ relationship, kind: edgeKind, source, target });
    group(outgoing, `${edgeKind}\0${relationship.sourceId}`, relationship);
    group(incoming, `${edgeKind}\0${relationship.targetId}`, relationship);
  }
  return {
    entity: (id: string) => entities.get(id),
    entities,
    edgeTypes,
    kind,
    eventKind,
    taskKind,
    property,
    reference,
    references,
    attachedActivities,
    scopes,
    ambiguousParticipants,
    parentProcess,
    topLevelProcess,
    dataInScope,
    relationships,
    outgoing: (id: string, edgeKind: string) => outgoing.get(`${edgeKind}\0${id}`) ?? [],
    incoming: (id: string, edgeKind: string) => incoming.get(`${edgeKind}\0${id}`) ?? [],
  };
}
