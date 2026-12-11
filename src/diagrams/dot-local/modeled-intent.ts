import { canonicalObjectType } from "../../subsystems/domain-objects/storage.ts";
import { objectReference } from "../../subsystems/object-reference-values.ts";
import type {
  ModeledIntentReader,
  ModeledIntentSource,
} from "../../subsystems/workflows/intent-target-reader.ts";
import type { ModelSnapshot, Profile, Relationship } from "../contracts.js";
import { DomainError } from "../contracts.js";
import {
  isRelationObjectType,
  relationObjectId,
  relationObjectSourceId,
} from "../relation-object-identity.js";
import { semanticEntityReference } from "../semantic-projection.js";
import { sha256Hex } from "../sha256.js";
import { viewReferenceAddress } from "../view-references.js";
import type { SourceObject } from "./storage-contracts.js";

export interface ModeledIntentObservation {
  snapshot: ModelSnapshot;
  profile: Profile;
  partial: boolean;
  /** Source inventory acquired with this model observation, before any optimistic projection. */
  sources?: readonly SourceObject[];
}

export interface ModeledIntentHost {
  model(id: string): Promise<ModeledIntentObservation>;
  source(modelId: string, type: string, id: string): Promise<SourceObject>;
}
const digest = (value: unknown) => sha256Hex(new TextEncoder().encode(JSON.stringify(value)));

/** Resolve the declared model scope and source owner; a projection never becomes a second owner. */
export function modeledIntentReader(host: ModeledIntentHost): ModeledIntentReader {
  return async (reference, signal) => {
    signal?.throwIfAborted();
    const { type, id, modelId } = reference.target;
    if (!modelId)
      throw new DomainError(
        "INTENT_MODEL_REQUIRED",
        "A modeled target requires its owning modelId.",
      );
    const observation = await host.model(modelId);
    const { document } = observation.snapshot;
    const { profile } = observation;
    const missing = (): never => {
      throw new DomainError(
        observation.partial ? "INTENT_SOURCE_INCOMPLETE" : "INTENT_TARGET_MISSING",
        observation.partial
          ? "The model source observation is incomplete; absence cannot be established."
          : "The target does not exist in this model scope.",
      );
    };
    const fromSource = (source: SourceObject): ModeledIntentSource => ({
      type,
      id,
      title: String(source.object.title ?? source.object.label ?? source.id),
      path: source.path,
      checksum: source.checksum,
      partial: source.partial,
      retired: source.object.retiredAt != null,
    });
    const readSource = async (
      observed: ModeledIntentObservation,
      ownerModelId: string,
      sourceType: string,
      sourceId: string,
    ): Promise<SourceObject> => {
      if (observed.sources === undefined) return host.source(ownerModelId, sourceType, sourceId);
      const matches = observed.sources.filter(
        (source) => source.type === sourceType && source.id === sourceId,
      );
      if (matches.length > 1)
        throw new DomainError(
          "DUPLICATE_SOURCE_ID",
          "Several source files claim the intent target identity.",
        );
      if (!matches.length)
        throw new DomainError(
          observed.partial ? "INTENT_SOURCE_INCOMPLETE" : "INTENT_TARGET_MISSING",
          "The target source is unavailable in this model observation.",
        );
      return matches[0]!;
    };
    const readView = async (
      targetModelId: string,
      viewId: string,
    ): Promise<ModeledIntentSource> => {
      const observed = targetModelId === modelId ? observation : await host.model(targetModelId);
      const target = observed.snapshot.document;
      const view = target.views[viewId];
      if (viewId !== "@all" && !view) {
        throw new DomainError(
          observed.partial ? "INTENT_SOURCE_INCOMPLETE" : "INTENT_TARGET_MISSING",
          "The referenced view is unavailable in its declared model scope.",
        );
      }
      const capability = observed.profile.viewTypes?.find((item) => item.id === view?.viewTypeId);
      const entities = view
        ? Object.values(view.nodes)
            .map((node) => target.entities[node.entityId])
            .filter((entity) => !!entity)
        : Object.values(target.entities);
      const edges = view
        ? Object.values(view.edges)
            .map((edge) => target.relationships[edge.relationshipId])
            .filter((edge) => !!edge)
        : Object.values(target.relationships);
      const members = [
        ...new Set([
          ...entities.map((entity) => semanticEntityReference(entity, observed.profile, target)),
          ...edges.map((edge) =>
            objectReference({
              type: `edge:${canonicalObjectType("relationship", edge, observed.profile)}`,
              id: edge.id,
            }),
          ),
        ]),
      ].sort();
      const source =
        viewId === "@all" ? undefined : await readSource(observed, targetModelId, "view", viewId);
      return {
        ...(source
          ? fromSource(source)
          : {
              type,
              id,
              title: "All model",
              path: `${targetModelId}/@all`,
              checksum: observed.snapshot.checksum,
            }),
        partial:
          observed.partial ||
          source?.partial === true ||
          (!!view &&
            (entities.length !== Object.keys(view.nodes).length ||
              edges.length !== Object.keys(view.edges).length)),
        viewTypeId: capability
          ? capability.systemId
            ? `${capability.systemId}:${capability.localTypeId ?? capability.id}`
            : capability.id
          : "general",
        renderer: capability?.renderer ?? "graph",
        memberReferences: members,
        membershipFingerprint: digest(members),
      };
    };
    const readEdge = async (edge: Relationship): Promise<ModeledIntentSource> => {
      const definition = profile.edgeTypes.find((item) => item.id === edge.type);
      const sourceEntity = document.entities[edge.sourceId];
      if (
        definition?.sourceKind === "dot-local" &&
        sourceEntity &&
        typeof sourceEntity.properties.sourceType === "string" &&
        typeof sourceEntity.properties.sourceId === "string"
      ) {
        const source = await readSource(
          observation,
          modelId,
          sourceEntity.properties.sourceType,
          sourceEntity.properties.sourceId,
        );
        return {
          ...fromSource(source),
          title: edge.label || definition.label,
          checksum: digest([source.checksum, edge]),
          partial: source.partial,
        };
      }
      return fromSource(
        await readSource(
          observation,
          modelId,
          `edge:${canonicalObjectType("relationship", edge, profile)}`,
          edge.id,
        ),
      );
    };
    let result: ModeledIntentSource;
    if (type === "view") result = await readView(modelId, id);
    else if (type.startsWith("node:")) {
      const entity = document.entities[id];
      // The relationship projection need not have an occurrence before its first
      // use as an intent endpoint. Its exact backing edge is the sole source.
      const backing =
        !entity && type === "node:universal:relation"
          ? Object.values(document.relationships).find((edge) => relationObjectId(edge.id) === id)
          : undefined;
      if (backing) return readEdge(backing);
      if (!entity || canonicalObjectType("entity", entity, profile) !== type.slice(5))
        return missing();
      const definition = profile.nodeTypes.find((item) => item.id === entity.type);
      if (definition?.special === "view") {
        const address = viewReferenceAddress(entity, modelId);
        if (!address) return missing();
        result = await readView(address.modelId, address.viewId);
      } else if (isRelationObjectType(definition, profile.id)) {
        const relationshipId = relationObjectSourceId(entity);
        const edge = relationshipId ? document.relationships[relationshipId] : undefined;
        if (!edge) return missing();
        result = await readEdge(edge);
      } else if (
        definition?.sourceKind === "dot-local" &&
        typeof entity.properties.sourceType === "string" &&
        typeof entity.properties.sourceId === "string"
      ) {
        result = fromSource(
          await readSource(
            observation,
            modelId,
            entity.properties.sourceType,
            entity.properties.sourceId,
          ),
        );
      } else result = fromSource(await readSource(observation, modelId, type, id));
    } else if (type.startsWith("edge:")) {
      const edge = document.relationships[id];
      if (!edge || canonicalObjectType("relationship", edge, profile) !== type.slice(5))
        return missing();
      result = await readEdge(edge);
    } else
      throw new DomainError(
        "INTENT_TARGET_TYPE",
        "The target is not a qualified modeled object, relationship or view.",
      );
    signal?.throwIfAborted();
    return result;
  };
}
