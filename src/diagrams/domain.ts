import { z } from "zod";
import { propertyValueError } from "../subsystems/base/property-constraints.ts";
import { validateEstimation } from "../subsystems/estimation/model.ts";
import { validatePlanning } from "../subsystems/progress/planning/model.ts";
import { assertionAnnotationSchema } from "../subsystems/semantics/schemas.ts";
import { maximumModelSystems } from "./composition.js";
import {
  MAX_EDGE_DISTANCE,
  MAX_NODE_DISTANCE,
  MAX_NODE_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  MIN_NODE_DISTANCE,
  MIN_NODE_EDGE_DISTANCE,
} from "./connection-preferences.js";
import {
  type AllViewLayout,
  type ChangeSet,
  CONNECTION_ROUTINGS,
  type Diagnostic,
  type DiagramView,
  DomainError,
  EDGE_LENGTH_PRIORITIES,
  EDGE_OVERLAPS,
  type EdgeGeometry,
  type EdgeGeometryPatch,
  type EdgeOccurrence,
  type EdgeType,
  type Entity,
  LAYOUT_DIRECTIONS,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
  type ModelDocument,
  type NodeOccurrence,
  type Operation,
  type Profile,
  type PropertySpec,
  RELATION_DIRECTIONS,
  type Relationship,
  type RelationshipOption,
  type RelationshipPorts,
  type ViewSourceRetention,
  type ViewSourceSelection,
} from "./contracts.js";
import { isRetiredDotLocalType } from "./dot-local/catalog.js";
import {
  normalizeViewSourceMembership,
  promoteViewSourceMembers,
  reconcileViewSources,
} from "./dynamic-views.js";
import {
  includeEdgeLabelDependencies,
  removedEdgeLabelOccurrences,
} from "./edge-label-lifecycle.js";
import { routeEditsForBoundsChanges } from "./edge-route-editing.js";
import {
  changedFlexCardTypeDiagnostics,
  flexCardDiagnostics,
  flexCardsSchema,
  flexCardTypeNameSchema,
  flexCardTypeSchema,
  flexCardTypesSchema,
} from "./flex-cards.js";
import { isGeometryOperation } from "./geometry-operations.js";
import {
  MAX_MODEL_ENTITIES,
  MAX_MODEL_OCCURRENCES,
  MAX_MODEL_RELATIONSHIPS,
  MAX_MODEL_VIEWS,
} from "./model-limits.js";
import {
  objectMetadataSchema as metadataSchema,
  objectTagsSchema as tagsSchema,
} from "./object-attributes.js";
import { identityAliasesSchema } from "./object-merge/schemas.js";
import { createBpmnConnectionCheck, validateBpmn } from "./packs/bpmn-validation.js";
import { validateDfd } from "./packs/dfd-validation.js";
import { validateIntegration } from "./packs/integration.js";
import { validateModeling } from "./packs/modeling.js";
import { isLegacyStructreeType } from "./packs/structree.js";
import {
  boundedRecord,
  identifierSchema,
  nameSchema,
  parseInput,
  portsSchema,
  propertiesSchema,
  propertyValueMatches,
  versionSchema,
} from "./profiles.js";
import {
  ALL_VIEW_ID,
  allNodeLayout,
  allowsEdgeType,
  allowsNodeType,
  GENERAL_VIEW_TYPE_ID,
  placeNodes,
  projectView,
  viewTypeFor,
} from "./projections.js";
import {
  isRelationObjectId,
  isRelationObjectType,
  relationObjectSourceId,
} from "./relation-object-identity.js";
import { projectRequestedRelationObjects } from "./relation-objects.js";
import {
  createViewGenerationSchema,
  viewMembershipDecisionSchema,
  viewPlacementPolicySchema,
  viewUpdatePolicySchema,
} from "./view-evolution/schemas.js";
import {
  ensureViewGeneration,
  forgetDeletedViewObject,
  generationAllowsRefresh,
  materializeView,
  preserveRetainedSupport,
  setGenerationPolicy,
  syncViewSupport,
  updateMembershipOverrides,
  validateMembershipDecision,
} from "./view-evolution/state.js";
import { viewSourcesSchema } from "./view-filters.js";
import { missingViewRelationships } from "./view-links.js";
import {
  isCanonicalViewReferenceId,
  viewReferenceAddress,
  viewReferenceId,
  viewReferencePropertiesSchema,
} from "./view-references.js";

const maximumBatchSize = 256;
const maximumDiagnostics = 100;
const maximumOccurrences = MAX_MODEL_OCCURRENCES;
const maximumEntities = MAX_MODEL_ENTITIES;
const maximumRelationships = MAX_MODEL_RELATIONSHIPS;
const maximumViews = MAX_MODEL_VIEWS;
const maximumObjectSelection = 256;
const coordinate = z.number().finite().min(-1_000_000).max(1_000_000);
const dimension = z.number().finite().positive().max(1_000_000);
const pointSchema = z.object({ x: coordinate, y: coordinate }).strict();
const boundsSchema = pointSchema.extend({ width: dimension, height: dimension }).strict();
const routingPointsSchema = z.array(pointSchema).max(128);
const routingSchema = z.enum(["smooth", "polyline", "orthogonal-rounded"]);
const routeModeSchema = z.enum(["auto", "manual"]);
const labelPlacementSchema = z
  .object({
    segment: z.number().int().min(0).max(128),
    ratio: z.number().finite().min(0).max(1),
    offset: coordinate,
    basis: z.literal("curve").optional(),
  })
  .strict();
const labelAppearanceSchema = z
  .object({
    mode: z.enum(["hidden", "label", "type"]).optional(),
    position: z
      .enum(["auto", "auto-horizontal", "auto-follow", "auto-follow-background"])
      .optional(),
    alignment: z.enum(["horizontal", "tangent"]).optional(),
    background: z.enum(["none", "box"]).optional(),
  })
  .strict();
const routeSchema = z
  .object({
    routingPoints: routingPointsSchema.optional(),
    routing: routingSchema.optional(),
    routeMode: routeModeSchema.optional(),
    labelPlacement: labelPlacementSchema.nullable().optional(),
    labelAppearance: labelAppearanceSchema.optional(),
  })
  .strict();
const routePatchSchema = routeSchema.extend({
  routing: routingSchema.nullable().optional(),
  routeMode: routeModeSchema.nullable().optional(),
  labelAppearance: labelAppearanceSchema.nullable().optional(),
});
const hasRoutePatch = (value: EdgeGeometryPatch): boolean =>
  value.routingPoints !== undefined ||
  value.routing !== undefined ||
  value.routeMode !== undefined ||
  value.labelPlacement !== undefined ||
  value.labelAppearance !== undefined;
const nodeLayoutHintSchema = z
  .object({
    pinned: z.boolean().optional(),
    edgeOccurrenceId: identifierSchema.optional(),
    viewReferenceDisplay: z.enum(["card", "embed"]).optional(),
    containerOccurrenceId: identifierSchema.optional(),
    showMembership: z.boolean().optional(),
    band: z.string().trim().min(1).max(128).optional(),
    order: coordinate.optional(),
    slotDisplay: z.enum(["expanded", "collapsed"]).optional(),
    branchSide: z.enum(["auto", "left", "right"]).optional(),
    ports: z
      .record(
        identifierSchema,
        z
          .object({
            side: z.enum(["auto", "left", "right", "top", "bottom"]).optional(),
            offset: z.number().finite().min(0).max(1).optional(),
          })
          .strict(),
      )
      .refine((value) => Object.keys(value).length <= 64, "Expected at most 64 port hints")
      .meta({ maxProperties: 64 })
      .optional(),
  })
  .strict();
const viewLayoutSettingsSchema = z
  .object({
    representation: z.enum(["presentation", "structree"]).optional(),
    slotDisplay: z.enum(["expanded", "collapsed"]).optional(),
    structreeMarkdown: z.enum(["per-node", "show", "hide"]).optional(),
    preset: z.enum(["schematic", "typed", "layered-enhanced"]).optional(),
    typedLayout: z
      .object({ id: z.string().min(1).max(96), version: z.number().int().min(1).max(1000000) })
      .strict()
      .optional(),
    arrangement: z.enum(["staggered", "banded"]).optional(),
    direction: z.enum(LAYOUT_DIRECTIONS).optional(),
    relationDirection: z.enum(RELATION_DIRECTIONS).optional(),
    connectionRouting: z.enum(CONNECTION_ROUTINGS).optional(),
    edgeOverlap: z.enum(EDGE_OVERLAPS).optional(),
    minimumNodeDistance: z
      .number()
      .finite()
      .min(MIN_NODE_DISTANCE)
      .max(MAX_NODE_DISTANCE)
      .optional(),
    minimumNodeEdgeDistance: z
      .number()
      .finite()
      .min(MIN_NODE_EDGE_DISTANCE)
      .max(MAX_NODE_EDGE_DISTANCE)
      .optional(),
    minimumEdgeDistance: z
      .number()
      .finite()
      .min(MIN_EDGE_DISTANCE)
      .max(MAX_EDGE_DISTANCE)
      .optional(),
    spacing: z.number().finite().min(1).max(400).optional(),
    layerWrapping: z.boolean().optional(),
    maxLayerSpan: z.number().finite().min(MIN_LAYER_SPAN).max(MAX_LAYER_SPAN).optional(),
    edgeLengthPriority: z.enum(EDGE_LENGTH_PRIORITIES).optional(),
    routingSpace: z.enum(["auto", "compact"]).optional(),
    caption: z.enum(["label", "type", "both", "hidden"]).optional(),
    labelPosition: labelAppearanceSchema.shape.position,
    labelAlignment: labelAppearanceSchema.shape.alignment,
    labelBackground: labelAppearanceSchema.shape.background,
    edgeRoles: boundedRecord(
      z
        .object({
          role: z.enum(["hierarchy", "traceability", "dependency", "association", "annotation"]),
          direction: z.enum(["forward", "reverse"]).optional(),
        })
        .strict(),
      maximumRelationships,
    ).optional(),
  })
  .strict();
const projectedViewIdSchema = z.union([identifierSchema, z.literal(ALL_VIEW_ID)]);
const objectIdsSchema = z
  .array(identifierSchema)
  .min(1)
  .max(maximumObjectSelection)
  .refine((ids) => new Set(ids).size === ids.length, "Expected unique object IDs");
const entityLabelSchema = z.string().max(256);
const revisionSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const sourceMembershipSchema = z
  .object({
    nodeIds: z
      .array(identifierSchema)
      .max(maximumEntities)
      .refine((ids) => new Set(ids).size === ids.length, "Expected unique generated node IDs"),
    edgeIds: z
      .array(identifierSchema)
      .max(maximumRelationships)
      .refine((ids) => new Set(ids).size === ids.length, "Expected unique generated edge IDs"),
  })
  .strict();

const entitySchema = z
  .object({
    id: identifierSchema,
    type: identifierSchema,
    label: entityLabelSchema,
    properties: propertiesSchema,
    ports: portsSchema.optional(),
    metadata: metadataSchema.optional(),
    tags: tagsSchema.optional(),
    flex: flexCardsSchema.optional(),
  })
  .strict();
const relationshipSchema = z
  .object({
    id: identifierSchema,
    type: identifierSchema,
    sourceId: identifierSchema,
    targetId: identifierSchema,
    label: entityLabelSchema.optional(),
    sourcePortId: identifierSchema.optional(),
    targetPortId: identifierSchema.optional(),
    properties: propertiesSchema,
    metadata: metadataSchema.optional(),
    tags: tagsSchema.optional(),
    flex: flexCardsSchema.optional(),
    assertion: assertionAnnotationSchema.optional(),
  })
  .strict();
const nodeOccurrenceSchema = boundsSchema
  .extend({ id: identifierSchema, entityId: identifierSchema })
  .strict();
const edgeOccurrenceSchema = routeSchema
  .extend({
    id: identifierSchema,
    relationshipId: identifierSchema,
    sourceOccurrenceId: identifierSchema,
    targetOccurrenceId: identifierSchema,
  })
  .strict();
const viewGenerationSchema = createViewGenerationSchema(
  nodeOccurrenceSchema,
  edgeOccurrenceSchema,
  nodeLayoutHintSchema,
  viewSourcesSchema,
);
const systemPinSchema = z.object({ id: identifierSchema, version: versionSchema }).strict();
export const diagramViewSchema = z
  .object({
    id: identifierSchema,
    name: nameSchema,
    viewTypeId: identifierSchema.optional(),
    parentViewId: projectedViewIdSchema.optional(),
    nodes: boundedRecord(nodeOccurrenceSchema, maximumEntities),
    edges: boundedRecord(edgeOccurrenceSchema, maximumRelationships),
    layout: viewLayoutSettingsSchema.optional(),
    nodeHints: boundedRecord(nodeLayoutHintSchema, maximumEntities).optional(),
    sources: viewSourcesSchema.optional(),
    sourceMembership: sourceMembershipSchema.optional(),
    generation: viewGenerationSchema.optional(),
  })
  .strict();
const allLayoutSchema = z
  .object({
    nodes: boundedRecord(boundsSchema, maximumEntities),
    edges: boundedRecord(routeSchema, maximumRelationships),
    layout: viewLayoutSettingsSchema.optional(),
    nodeHints: boundedRecord(nodeLayoutHintSchema, maximumEntities).optional(),
  })
  .strict();
const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: identifierSchema,
    name: nameSchema,
    revision: revisionSchema,
    profile: systemPinSchema,
    systems: z
      .array(systemPinSchema)
      .max(maximumModelSystems)
      .refine(
        (pins) => new Set(pins.map((pin) => pin.id)).size === pins.length,
        "Expected at most one version per system",
      )
      .optional(),
    entities: boundedRecord(entitySchema, maximumEntities),
    flexCardTypes: flexCardTypesSchema.optional(),
    identityAliases: identityAliasesSchema.optional(),
    relationships: boundedRecord(relationshipSchema, maximumRelationships),
    views: boundedRecord(diagramViewSchema, maximumViews),
    allLayout: z
      .object({
        nodes: boundedRecord(boundsSchema, maximumEntities),
        edges: boundedRecord(routeSchema, maximumRelationships),
        layout: viewLayoutSettingsSchema.optional(),
        nodeHints: boundedRecord(nodeLayoutHintSchema, maximumEntities).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((document, context) => {
    const occurrences = Object.values(document.views).reduce(
      (count, view) => count + Object.keys(view.nodes).length + Object.keys(view.edges).length,
      0,
    );
    if (occurrences > maximumOccurrences) {
      context.addIssue({
        code: "custom",
        path: ["views"],
        message: `Expected at most ${maximumOccurrences} occurrences`,
      });
    }
  });

export const operationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("createEntity"), entity: entitySchema }).strict(),
  z
    .object({
      kind: z.literal("updateEntity"),
      entityId: identifierSchema,
      type: identifierSchema.optional(),
      label: entityLabelSchema.optional(),
      properties: propertiesSchema.optional(),
      unsetProperties: z.array(identifierSchema).max(64).optional(),
      metadata: metadataSchema.nullable().optional(),
      tags: tagsSchema.nullable().optional(),
      flex: flexCardsSchema.nullable().optional(),
    })
    .strict(),
  z
    .object({ kind: z.literal("setEntityPorts"), entityId: identifierSchema, ports: portsSchema })
    .strict(),
  z
    .object({
      kind: z.literal("deleteEntity"),
      entityId: identifierSchema,
      cascade: z.boolean().optional(),
    })
    .strict(),
  z.object({ kind: z.literal("createRelationship"), relationship: relationshipSchema }).strict(),
  z
    .object({
      kind: z.literal("updateRelationship"),
      relationshipId: identifierSchema,
      type: identifierSchema.optional(),
      label: entityLabelSchema.nullable().optional(),
      sourceId: identifierSchema.optional(),
      targetId: identifierSchema.optional(),
      properties: propertiesSchema.optional(),
      unsetProperties: z.array(identifierSchema).max(64).optional(),
      sourcePortId: identifierSchema.nullable().optional(),
      targetPortId: identifierSchema.nullable().optional(),
      metadata: metadataSchema.nullable().optional(),
      tags: tagsSchema.nullable().optional(),
      flex: flexCardsSchema.nullable().optional(),
      assertion: assertionAnnotationSchema.nullable().optional(),
    })
    .strict(),
  z.object({ kind: z.literal("deleteRelationship"), relationshipId: identifierSchema }).strict(),
  z
    .object({
      kind: z.literal("setFlexCardType"),
      typeName: flexCardTypeNameSchema,
      definition: flexCardTypeSchema,
    })
    .strict(),
  z.object({ kind: z.literal("removeFlexCardType"), typeName: flexCardTypeNameSchema }).strict(),
  z
    .object({
      kind: z.literal("createView"),
      viewId: identifierSchema,
      name: nameSchema,
      viewTypeId: identifierSchema.optional(),
      parentViewId: projectedViewIdSchema.optional(),
    })
    .strict(),
  z.object({ kind: z.literal("renameView"), viewId: identifierSchema, name: nameSchema }).strict(),
  z
    .object({
      kind: z.literal("setViewType"),
      viewId: identifierSchema,
      viewTypeId: identifierSchema,
    })
    .strict(),
  z.object({ kind: z.literal("deleteView"), viewId: identifierSchema }).strict(),
  z
    .object({
      kind: z.literal("setViewSources"),
      viewId: identifierSchema,
      sources: viewSourcesSchema,
    })
    .strict(),
  z.object({ kind: z.literal("refreshViewSources"), viewId: identifierSchema }).strict(),
  z
    .object({
      kind: z.literal("setViewGeneration"),
      viewId: identifierSchema,
      policy: viewUpdatePolicySchema.optional(),
      paused: z.boolean().optional(),
      placement: viewPlacementPolicySchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("setViewMembership"),
      viewId: identifierSchema,
      decision: viewMembershipDecisionSchema,
    })
    .strict(),
  z.object({ kind: z.literal("materializeView"), viewId: identifierSchema }).strict(),
  z
    .object({
      kind: z.literal("restoreViewState"),
      viewId: identifierSchema,
      view: diagramViewSchema.nullable(),
    })
    .strict(),
  z.object({ kind: z.literal("restoreAllLayout"), layout: allLayoutSchema.nullable() }).strict(),
  z
    .object({
      kind: z.literal("restoreIdentityAliases"),
      aliases: identityAliasesSchema.nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("restoreViewSources"),
      viewId: identifierSchema,
      sources: viewSourcesSchema.optional(),
      sourceMembership: sourceMembershipSchema.optional(),
      generation: viewGenerationSchema.optional(),
      occurrences: z
        .object({
          nodes: boundedRecord(nodeOccurrenceSchema, maximumEntities),
          edges: boundedRecord(edgeOccurrenceSchema, maximumRelationships),
          nodeHints: boundedRecord(nodeLayoutHintSchema, maximumEntities).optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("cloneView"),
      sourceViewId: projectedViewIdSchema,
      viewId: identifierSchema,
      name: nameSchema,
      selection: objectIdsSchema.optional(),
      viewTypeId: identifierSchema.optional(),
      parentViewId: projectedViewIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("includeObjects"),
      viewId: identifierSchema,
      entityIds: objectIdsSchema.optional(),
      relationshipIds: objectIdsSchema.optional(),
      includeRelations: z.boolean().optional(),
      position: pointSchema.optional(),
    })
    .strict()
    .refine(
      (value) =>
        (value.entityIds?.length ?? 0) + (value.relationshipIds?.length ?? 0) <=
        maximumObjectSelection,
      `Select at most ${maximumObjectSelection} objects`,
    )
    .refine(
      (value) => !!value.entityIds || !!value.relationshipIds || value.includeRelations === true,
      "Select at least one object or include relationships between existing nodes",
    ),
  z
    .object({
      kind: z.literal("addNodeOccurrence"),
      viewId: identifierSchema,
      occurrence: nodeOccurrenceSchema,
      includeRelations: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("updateNodeOccurrence"),
      viewId: projectedViewIdSchema,
      occurrenceId: identifierSchema,
      bounds: boundsSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("addEdgeOccurrence"),
      viewId: identifierSchema,
      occurrence: edgeOccurrenceSchema,
    })
    .strict(),
  routePatchSchema
    .extend({
      kind: z.literal("updateEdgeOccurrence"),
      viewId: projectedViewIdSchema,
      occurrenceId: identifierSchema,
    })
    .strict()
    .refine(
      hasRoutePatch,
      "An edge update must include points, routing, route ownership, label placement, or label appearance",
    ),
  z
    .object({
      kind: z.literal("updateViewLayout"),
      viewId: projectedViewIdSchema,
      nodes: boundedRecord(boundsSchema, maximumEntities).optional(),
      edges: boundedRecord(
        routePatchSchema.refine(
          hasRoutePatch,
          "An edge update must include points, routing, route ownership, label placement, or label appearance",
        ),
        maximumRelationships,
      ).optional(),
      settings: viewLayoutSettingsSchema.nullable().optional(),
      nodeHints: boundedRecord(nodeLayoutHintSchema.nullable(), maximumEntities).optional(),
    })
    .strict()
    .refine(
      (value) =>
        value.settings !== undefined ||
        Object.keys(value.nodes ?? {}).length +
          Object.keys(value.edges ?? {}).length +
          Object.keys(value.nodeHints ?? {}).length >
          0,
      "A layout update must include geometry, settings, or node hints",
    ),
  z
    .object({
      kind: z.literal("removeOccurrence"),
      viewId: identifierSchema,
      occurrenceId: identifierSchema,
    })
    .strict(),
]);
const operationsSchema = z.preprocess((input, context) => {
  if (Array.isArray(input) && input.length > maximumBatchSize) {
    context.addIssue({
      code: "custom",
      message: `Expected at most ${maximumBatchSize} operations`,
      fatal: true,
    });
    return z.NEVER;
  }
  return input;
}, z.array(operationSchema).min(1));
const changeSetSchema = z
  .object({
    expectedRevision: revisionSchema,
    expectedChecksum: z.string().regex(/^[a-f0-9]{64}$/, "Expected a SHA-256 checksum"),
    operations: operationsSchema,
  })
  .strict();
const createDocumentSchema = z
  .object({
    id: identifierSchema,
    name: nameSchema,
    profileId: identifierSchema.optional(),
    profileVersion: versionSchema.optional(),
  })
  .strict();

export function parseDocument(input: unknown): ModelDocument {
  const document = parseInput(documentSchema, input, "invalid_document", "Document is invalid");
  // Source files may use null to clear a caption anchor. Snapshots keep one sparse representation.
  for (const view of [
    ...Object.values(document.views),
    ...(document.allLayout ? [document.allLayout] : []),
  ]) {
    for (const edge of Object.values(view.edges))
      if (edge.labelPlacement === null) delete edge.labelPlacement;
    if (view.nodeHints && !Object.keys(view.nodeHints).length) delete view.nodeHints;
  }
  return document;
}

export function parseChangeSet(input: unknown): ChangeSet {
  return parseInput(changeSetSchema, input, "invalid_change_set", "Change set is invalid");
}

export function createDocument(
  input: { id: string; name: string; profileId?: string; profileVersion?: string },
  profile: Profile,
): ModelDocument {
  const model = parseInput(
    createDocumentSchema,
    input,
    "invalid_document",
    "Model creation input is invalid",
  );
  const document: ModelDocument = {
    schemaVersion: 1,
    id: model.id,
    name: model.name,
    revision: 0,
    profile: {
      id: model.profileId ?? profile.id,
      version: model.profileVersion ?? profile.version,
    },
    ...(profile.systems ? { systems: structuredClone(profile.systems) } : {}),
    entities: {},
    relationships: {},
    views: { main: { id: "main", name: "Main", nodes: {}, edges: {} } },
  };
  requireValidDocument(document, profile);
  return document;
}

function diagnostic(code: string, message: string, ...elementIds: string[]): Diagnostic {
  return { code, message, severity: "error", elementIds };
}

function fail(code: string, message: string, ...elementIds: string[]): never {
  throw new DomainError(code, message, [diagnostic(code, message, ...elementIds)]);
}

function findEntry<T>(entries: Record<string, T>, id: string): T | undefined {
  return Object.hasOwn(entries, id) ? entries[id] : undefined;
}

function requireEntry<T>(entries: Record<string, T>, id: string, kind: string): T {
  return findEntry(entries, id) ?? fail("not_found", `${kind} "${id}" was not found`, id);
}

function requireUnusedId<T>(entries: Record<string, T>, id: string, kind: string): void {
  if (Object.hasOwn(entries, id)) fail("duplicate_id", `${kind} "${id}" already exists`, id);
}

function relationshipKey(...parts: string[]): string {
  return parts.join("\0");
}

function groupRelationship(
  groups: Map<string, Relationship[]>,
  key: string,
  relationship: Relationship,
): void {
  const group = groups.get(key);
  if (group) group.push(relationship);
  else groups.set(key, [relationship]);
}

function checkRelationship(
  relationship: Relationship,
  type: EdgeType,
  sourceType: string,
  targetType: string,
  report: (issue: Diagnostic) => void,
): void {
  const pairAllowed =
    type.connections === undefined ||
    type.connections.some((pair) => pair.source === sourceType && pair.target === targetType);
  if (!type.sources.includes(sourceType) || !type.targets.includes(targetType) || !pairAllowed) {
    report(
      diagnostic(
        "invalid_connection",
        `"${type.label}" does not connect ${sourceType} to ${targetType}`,
        relationship.id,
        relationship.sourceId,
        relationship.targetId,
      ),
    );
  }
  if (!type.allowSelf && relationship.sourceId === relationship.targetId) {
    report(
      diagnostic(
        "self_connection",
        `"${type.label}" does not allow self-connections`,
        relationship.id,
        relationship.sourceId,
      ),
    );
  }
}

/** The same direct endpoint rule used by final validation, without claiming instance feasibility. */
export function relationshipTypeDiagnostics(
  type: EdgeType,
  sourceType: string,
  targetType: string,
): Diagnostic[] {
  const issues: Diagnostic[] = [];
  checkRelationship(
    {
      id: "proposed-relationship",
      type: type.id,
      sourceId: "proposed-source",
      targetId: "proposed-target",
      properties: {},
    },
    type,
    sourceType,
    targetType,
    (issue) => issues.push(issue),
  );
  return issues;
}

function checkProperties(
  item: Entity | Relationship,
  specs: Record<string, PropertySpec>,
  report: (issue: Diagnostic) => void,
): void {
  for (const [key, spec] of Object.entries(specs)) {
    const value = findEntry(item.properties, key);
    if (value === undefined && spec.required)
      report(diagnostic("required_property", `"${spec.label}" is required`, item.id));
    else if (value !== undefined && !propertyValueMatches(spec, value)) {
      report(
        diagnostic(
          "invalid_property",
          `"${spec.label}" ${propertyValueError(spec, value) ?? `must be a valid ${spec.type} value`}`,
          item.id,
        ),
      );
    }
  }
}

function checkPorts(
  relationship: Relationship,
  source: Entity,
  target: Entity,
  report: (issue: Diagnostic) => void,
): void {
  for (const [end, entity] of [
    ["source", source],
    ["target", target],
  ] as const) {
    const portId = relationship[end === "source" ? "sourcePortId" : "targetPortId"];
    if (portId === undefined) continue;
    const port = entity.ports?.find((item) => item.id === portId);
    if (!port) {
      report(
        diagnostic(
          "missing_port",
          `Port "${portId}" does not exist on "${entity.label || entity.id}"`,
          relationship.id,
          entity.id,
        ),
      );
      continue;
    }
    if (
      (end === "source" && port.direction === "in") ||
      (end === "target" && port.direction === "out")
    ) {
      report(
        diagnostic(
          "port_direction",
          `Port "${port.label}" cannot be used as a relationship ${end}`,
          relationship.id,
          entity.id,
        ),
      );
    }
    if (port.edgeTypes !== undefined && !port.edgeTypes.includes(relationship.type)) {
      report(
        diagnostic(
          "port_edge_type",
          `Port "${port.label}" does not accept relationship type "${relationship.type}"`,
          relationship.id,
          entity.id,
        ),
      );
    }
  }
}

/** Junctions share an incident relationship kind and preserve the rules of every directed end-to-end path. */
function checkJunctions(
  document: ModelDocument,
  profile: Profile,
  report: (issue: Diagnostic) => void,
): void {
  const kinds = new Set(profile.nodeTypes.filter((type) => type.junction).map((type) => type.id));
  if (!kinds.size) return;
  const junctions = new Set(
    Object.values(document.entities)
      .filter((entity) => kinds.has(entity.type))
      .map((entity) => entity.id),
  );
  if (!junctions.size) return;
  const incoming = new Map<string, Relationship[]>();
  const outgoing = new Map<string, Relationship[]>();
  const universalTypes = new Set(
    profile.edgeTypes.filter((type) => type.universalKind).map((type) => type.id),
  );
  const relationships = Object.values(document.relationships).filter(
    (edge) => !universalTypes.has(edge.type),
  );
  for (const edge of relationships) {
    groupRelationship(incoming, edge.targetId, edge);
    groupRelationship(outgoing, edge.sourceId, edge);
  }
  for (const id of junctions) {
    const ins = incoming.get(id) ?? [];
    const outs = outgoing.get(id) ?? [];
    if (new Set([...ins, ...outs].map((edge) => edge.type)).size > 1) {
      report(
        diagnostic(
          "junction_type_mismatch",
          "Every segment at a junction must have the same relationship type",
          id,
          ...[...ins, ...outs].map((edge) => edge.id),
        ),
      );
    }
    if (!ins.length || !outs.length)
      report({
        code: "junction_incomplete",
        message: "Connect both incoming and outgoing segments to complete this junction.",
        severity: "warning",
        elementIds: [id],
      });
  }
  const cycle = findCycle(
    relationships.filter((edge) => junctions.has(edge.sourceId) && junctions.has(edge.targetId)),
  );
  if (cycle)
    report(
      diagnostic("junction_cycle", "A chain of junctions cannot form a directed cycle", ...cycle),
    );
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const checked = new Set<string>();
  for (const entry of relationships) {
    if (junctions.has(entry.sourceId) || !junctions.has(entry.targetId)) continue;
    const source = document.entities[entry.sourceId];
    const type = edgeTypes.get(entry.type);
    if (!source || !type) continue;
    const visited = new Set<string>([entry.targetId]);
    const queue = [entry.targetId];
    for (let index = 0; index < queue.length; index++)
      for (const edge of outgoing.get(queue[index]) ?? []) {
        if (edge.type !== entry.type) continue;
        if (junctions.has(edge.targetId)) {
          if (!visited.has(edge.targetId)) {
            visited.add(edge.targetId);
            queue.push(edge.targetId);
          }
        } else {
          const target = document.entities[edge.targetId];
          const key = relationshipKey(entry.type, entry.sourceId, edge.targetId);
          if (!target || checked.has(key)) continue;
          checked.add(key);
          checkRelationship(
            { ...entry, targetId: edge.targetId },
            type,
            source.type,
            target.type,
            (issue) =>
              report({
                ...issue,
                code: "junction_invalid_connection",
                elementIds: [entry.id, edge.id, ...visited],
              }),
          );
        }
      }
  }
}

function checkOwnership(
  document: ModelDocument,
  profile: Profile,
  report: (issue: Diagnostic) => void,
): void {
  const types = new Set(
    profile.edgeTypes
      .filter((type) => type.singleOwner && !type.universalKind)
      .map((type) => type.id),
  );
  if (!types.size) return;
  const junctionKinds = new Set(
    profile.nodeTypes.filter((type) => type.junction).map((type) => type.id),
  );
  const junctions = new Set(
    Object.values(document.entities)
      .filter((entity) => junctionKinds.has(entity.type))
      .map((entity) => entity.id),
  );
  const edges = Object.values(document.relationships).filter((edge) => types.has(edge.type));
  const outgoing = new Map<string, Relationship[]>();
  for (const edge of edges)
    groupRelationship(outgoing, relationshipKey(edge.type, edge.sourceId), edge);
  const owners = new Map<string, Set<string>>();
  for (const entry of edges) {
    if (junctions.has(entry.sourceId)) continue;
    const queue = [entry.targetId];
    const visited = new Set(queue);
    for (let index = 0; index < queue.length; index++) {
      const targetId = queue[index];
      if (junctions.has(targetId)) {
        for (const edge of outgoing.get(relationshipKey(entry.type, targetId)) ?? []) {
          if (!visited.has(edge.targetId)) {
            visited.add(edge.targetId);
            queue.push(edge.targetId);
          }
        }
      } else {
        const key = relationshipKey(entry.type, targetId);
        const sources = owners.get(key) ?? new Set<string>();
        const priorSize = sources.size;
        sources.add(entry.sourceId);
        owners.set(key, sources);
        if (priorSize === 1 && sources.size === 2)
          report(
            diagnostic(
              "multiple_owners",
              "An element can have at most one distinct owner for this relationship type",
              targetId,
              ...sources,
            ),
          );
      }
    }
  }
}

function findCycle(relationships: Relationship[]): string[] | undefined {
  const incoming = new Map<string, Relationship[]>();
  const outgoing = new Map<string, Relationship[]>();
  for (const relationship of relationships) {
    groupRelationship(incoming, relationship.targetId, relationship);
    groupRelationship(outgoing, relationship.sourceId, relationship);
  }

  const remaining = new Map([...incoming].map(([id, edges]) => [id, edges.length]));
  const available = [...outgoing.keys()].filter((id) => !remaining.has(id));
  for (let index = 0; index < available.length; index++) {
    for (const edge of outgoing.get(available[index]) ?? []) {
      const count = (remaining.get(edge.targetId) ?? 0) - 1;
      if (count === 0) {
        remaining.delete(edge.targetId);
        available.push(edge.targetId);
      } else {
        remaining.set(edge.targetId, count);
      }
    }
  }
  if (remaining.size === 0) return undefined;

  // Every unprocessed node has a predecessor in the remainder. Following those
  // predecessors returns the edges of a cycle, without marking its descendants.
  let id = remaining.keys().next().value!;
  const positions = new Map<string, number>();
  const path: string[] = [];
  while (!positions.has(id)) {
    positions.set(id, path.length);
    const preceding = incoming.get(id)!.find((edge) => remaining.has(edge.sourceId))!;
    path.push(preceding.id);
    id = preceding.sourceId;
  }
  return path.slice(positions.get(id)).reverse();
}

function checkView(
  document: ModelDocument,
  view: DiagramView,
  profile: Profile,
  report: (issue: Diagnostic) => void,
): void {
  for (const [field, occurrences] of [
    ["nodeIds", view.nodes],
    ["edgeIds", view.edges],
  ] as const) {
    for (const id of view.sourceMembership?.[field] ?? [])
      if (!Object.hasOwn(occurrences, id)) {
        report(
          diagnostic(
            "source_membership_missing_occurrence",
            "Generated membership refers to a missing occurrence",
            view.id,
            id,
          ),
        );
      }
  }
  for (const id of Object.keys(view.nodeHints ?? {})) {
    if (!Object.hasOwn(view.nodes, id))
      report(
        diagnostic(
          "layout_hint_missing_occurrence",
          `Layout hint refers to a missing node occurrence in view "${view.name}"`,
          view.id,
          id,
        ),
      );
    const anchor = view.nodeHints?.[id]?.edgeOccurrenceId;
    if (anchor) {
      const node = view.nodes[id],
        entity = node && document.entities[node.entityId];
      const backing = entity && relationObjectSourceId(entity);
      if (
        !backing ||
        backing !== view.edges[anchor]?.relationshipId ||
        !isRelationObjectType(
          profile.nodeTypes.find((type) => type.id === entity?.type),
          profile.id,
        )
      )
        report(
          diagnostic(
            "edge_label_endpoint_mismatch",
            "An edge label join must refer to the appearance of its own backing relationship.",
            view.id,
            id,
            anchor,
          ),
        );
    }
  }
  for (const [id, node] of Object.entries(view.nodes)) {
    if (id !== node.id)
      report(
        diagnostic(
          "id_mismatch",
          "Node occurrence key does not match its ID",
          view.id,
          id,
          node.id,
        ),
      );
    if (!findEntry(document.entities, node.entityId)) {
      report(
        diagnostic(
          "missing_entity",
          `View "${view.name}" refers to missing entity "${node.entityId}"`,
          node.id,
          node.entityId,
        ),
      );
    }
  }
  for (const [id, edge] of Object.entries(view.edges)) {
    if (id !== edge.id)
      report(
        diagnostic(
          "id_mismatch",
          "Edge occurrence key does not match its ID",
          view.id,
          id,
          edge.id,
        ),
      );
    if (Object.hasOwn(view.nodes, id))
      report(diagnostic("duplicate_id", "A node and edge share an occurrence ID", view.id, id));
    const relationship = findEntry(document.relationships, edge.relationshipId);
    if (!relationship) {
      report(
        diagnostic(
          "missing_relationship",
          `View "${view.name}" refers to a missing relationship`,
          edge.id,
          edge.relationshipId,
        ),
      );
      continue;
    }
    const source = findEntry(view.nodes, edge.sourceOccurrenceId);
    const target = findEntry(view.nodes, edge.targetOccurrenceId);
    if (!source || !target) {
      report(
        diagnostic(
          "missing_occurrence",
          `Edge "${edge.id}" requires both endpoint occurrences in view "${view.name}"`,
          edge.id,
          edge.sourceOccurrenceId,
          edge.targetOccurrenceId,
        ),
      );
    } else if (
      source.entityId !== relationship.sourceId ||
      target.entityId !== relationship.targetId
    ) {
      report(
        diagnostic(
          "occurrence_endpoint_mismatch",
          `Edge "${edge.id}" must match its relationship endpoints in view "${view.name}"`,
          edge.id,
          relationship.id,
        ),
      );
    }
  }
}

function checkViews(
  document: ModelDocument,
  profile: Profile,
  report: (issue: Diagnostic) => void,
): void {
  for (const [id, view] of Object.entries(document.views)) {
    if (id === ALL_VIEW_ID || view.id === ALL_VIEW_ID)
      report(diagnostic("reserved_view", "All model is a computed view", id));
    if (id !== view.id)
      report(diagnostic("id_mismatch", "View key does not match its ID", id, view.id));
    if (!viewTypeFor(profile, view.viewTypeId))
      report(
        diagnostic(
          "view_type_not_found",
          `View type "${view.viewTypeId}" is unavailable in this profile`,
          id,
        ),
      );
    for (const source of view.sources ?? [])
      if (source.enabled !== false && !viewTypeFor(profile, source.viewTypeId)) {
        report(
          diagnostic(
            "view_type_not_found",
            `View source type "${source.viewTypeId}" is unavailable in this profile`,
            id,
            source.id,
          ),
        );
      }
    const ancestors = new Set([id]);
    let parent = view.parentViewId;
    while (parent !== undefined && parent !== ALL_VIEW_ID) {
      if (ancestors.has(parent)) {
        report(
          diagnostic("view_lineage_cycle", "View lineage cannot contain a cycle", ...ancestors),
        );
        break;
      }
      ancestors.add(parent);
      const parentView = findEntry(document.views, parent);
      if (!parentView) {
        report(
          diagnostic(
            "missing_parent_view",
            `View "${view.name}" refers to a missing parent view`,
            id,
            parent,
          ),
        );
        break;
      }
      parent = parentView.parentViewId;
    }
    checkView(document, view, profile, report);
  }
  for (const id of Object.keys(document.allLayout?.nodes ?? {})) {
    if (!Object.hasOwn(document.entities, id))
      report(
        diagnostic(
          "all_layout_missing_entity",
          "All model node layout refers to a missing entity",
          id,
        ),
      );
  }
  for (const id of Object.keys(document.allLayout?.edges ?? {})) {
    if (!Object.hasOwn(document.relationships, id))
      report(
        diagnostic(
          "all_layout_missing_relationship",
          "All model edge layout refers to a missing relationship",
          id,
        ),
      );
  }
  for (const id of Object.keys(document.allLayout?.nodeHints ?? {})) {
    if (!Object.hasOwn(document.entities, id))
      report(
        diagnostic(
          "all_layout_missing_entity",
          "All model layout hint refers to a missing entity",
          id,
        ),
      );
    const anchor = document.allLayout?.nodeHints?.[id]?.edgeOccurrenceId;
    if (anchor) {
      const entity = document.entities[id],
        backing = entity && relationObjectSourceId(entity);
      if (
        !backing ||
        backing !== anchor ||
        !Object.hasOwn(document.relationships, anchor) ||
        !isRelationObjectType(
          profile.nodeTypes.find((type) => type.id === entity?.type),
          profile.id,
        )
      )
        report(
          diagnostic(
            "edge_label_endpoint_mismatch",
            "An All model edge label join must refer to its own backing relationship.",
            id,
            anchor,
          ),
        );
    }
  }
}

function checkViewReference(
  document: ModelDocument,
  entity: Entity,
  report: (issue: Diagnostic) => void,
): void {
  const parsed = viewReferencePropertiesSchema.safeParse(entity.properties);
  if (!parsed.success) {
    report(
      diagnostic(
        "invalid_view_reference",
        "A view reference must identify a saved view or All model and an optional valid owning model; other properties are not allowed.",
        entity.id,
      ),
    );
    return;
  }
  const address = viewReferenceAddress(entity, document.id)!;
  if (
    isCanonicalViewReferenceId(entity.id) &&
    entity.id !== viewReferenceId(address.modelId, address.viewId)
  ) {
    report(
      diagnostic(
        "invalid_view_reference_identity",
        "A canonical view reference cannot change its target. Create a reference to the other view instead.",
        entity.id,
      ),
    );
    return;
  }
  // Other models are resolved by the source host against the same guarded observation.
  if (address.modelId !== document.id || address.viewId === ALL_VIEW_ID) return;
  if (!Object.hasOwn(document.views, address.viewId)) {
    report(
      diagnostic(
        "missing_referenced_view",
        `View reference "${entity.label || entity.id}" points to missing view "${address.viewId}".`,
        entity.id,
        address.viewId,
      ),
    );
  }
}

function checkCustomVerb(relationship: Relationship, report: (issue: Diagnostic) => void): void {
  const verb = relationship.properties.verb;
  if (
    typeof verb === "string" &&
    (!verb.trim() || verb.length > 256 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(verb))
  ) {
    report(
      diagnostic(
        "invalid_relationship_verb",
        "The verb must be nonblank plain text of at most 256 characters on one line.",
        relationship.id,
      ),
    );
  }
}

export function validateDocument(document: ModelDocument, profile: Profile): Diagnostic[] {
  if (document.profile.id !== profile.id || document.profile.version !== profile.version) {
    return [
      diagnostic(
        "profile_mismatch",
        "Document and active profile versions do not match",
        document.id,
      ),
    ];
  }
  const errors: Diagnostic[] = [];
  const otherIssues: Diagnostic[] = [];
  const report = (issue: Diagnostic): void => {
    const target = issue.severity === "error" ? errors : otherIssues;
    if (target.length < maximumDiagnostics) target.push(issue);
  };
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  for (const [id, entity] of Object.entries(document.entities)) {
    if (
      Object.hasOwn(document.identityAliases?.entities ?? {}, id) ||
      Object.hasOwn(document.identityAliases?.relationships ?? {}, id)
    )
      report(
        diagnostic(
          "retired_identity_reused",
          "An active object cannot reuse a retired canonical identity. Restore the historical alias state explicitly when undoing a merge.",
          id,
        ),
      );
    if (id !== entity.id)
      report(diagnostic("id_mismatch", "Entity key does not match its ID", id, entity.id));
    if (Object.hasOwn(document.relationships, id)) {
      report(diagnostic("duplicate_id", "An entity and relationship share a semantic ID", id));
    }
    const type = nodeTypes.get(entity.type);
    if (!type) {
      report(diagnostic("unknown_node_type", `Unknown node type "${entity.type}"`, entity.id));
      continue;
    }
    checkProperties(entity, type.properties ?? {}, report);
    if (isCanonicalViewReferenceId(entity.id) && type.special !== "view")
      report(
        diagnostic(
          "view_reference_identity_conflict",
          "Canonical view reference IDs are reserved for their addressed view.",
          entity.id,
        ),
      );
    if (type.special === "view") checkViewReference(document, entity, report);
    for (const port of entity.ports ?? []) {
      if (port.edgeTypes?.some((id) => !edgeTypes.has(id)))
        report(
          diagnostic(
            "unknown_port_edge_type",
            `Port "${port.label}" names an unavailable relationship type`,
            entity.id,
          ),
        );
    }
  }

  const incoming = new Map<string, Relationship[]>();
  const outgoing = new Map<string, Relationship[]>();
  const parallel = new Map<string, Relationship[]>();
  const byType = new Map<string, Relationship[]>();
  for (const [id, relationship] of Object.entries(document.relationships)) {
    if (
      Object.hasOwn(document.identityAliases?.entities ?? {}, id) ||
      Object.hasOwn(document.identityAliases?.relationships ?? {}, id)
    )
      report(
        diagnostic(
          "retired_identity_reused",
          "An active object cannot reuse a retired canonical identity. Restore the historical alias state explicitly when undoing a merge.",
          id,
        ),
      );
    if (isCanonicalViewReferenceId(id))
      report(
        diagnostic(
          "view_reference_identity_conflict",
          "Canonical view reference IDs cannot identify relationships.",
          id,
        ),
      );
    if (id !== relationship.id)
      report(
        diagnostic("id_mismatch", "Relationship key does not match its ID", id, relationship.id),
      );
    const type = edgeTypes.get(relationship.type);
    if (!type) {
      report(
        diagnostic(
          "unknown_edge_type",
          `Unknown relationship type "${relationship.type}"`,
          relationship.id,
        ),
      );
      continue;
    }
    const source = findEntry(document.entities, relationship.sourceId);
    const target = findEntry(document.entities, relationship.targetId);
    if (!source || !target) {
      report(
        diagnostic(
          "missing_endpoint",
          `"${type.label}" refers to a missing source or target`,
          relationship.id,
          relationship.sourceId,
          relationship.targetId,
        ),
      );
      continue;
    }
    checkRelationship(relationship, type, source.type, target.type, report);
    checkPorts(relationship, source, target, report);
    checkProperties(relationship, type.properties ?? {}, report);
    if (type.universalKind === "custom") checkCustomVerb(relationship, report);
    groupRelationship(byType, type.id, relationship);
    if (!type.allowParallel) {
      const reverse = type.universalKind === "is-the-same" && source.id > target.id;
      groupRelationship(
        parallel,
        relationshipKey(
          type.id,
          reverse ? target.id : source.id,
          (reverse ? relationship.targetPortId : relationship.sourcePortId) ?? "",
          reverse ? source.id : target.id,
          (reverse ? relationship.sourcePortId : relationship.targetPortId) ?? "",
        ),
        relationship,
      );
    }
    if (type.maxIncoming !== undefined)
      groupRelationship(incoming, relationshipKey(type.id, target.id), relationship);
    if (type.maxOutgoing !== undefined)
      groupRelationship(outgoing, relationshipKey(type.id, source.id), relationship);
  }
  for (const group of parallel.values()) {
    if (group.length > 1) {
      report(
        diagnostic(
          "parallel_connection",
          "Parallel relationships of this type are not allowed",
          ...group.map((edge) => edge.id),
        ),
      );
    }
  }
  for (const group of incoming.values()) {
    const maximum = edgeTypes.get(group[0].type)!.maxIncoming!;
    if (group.length > maximum) {
      report(
        diagnostic(
          "maximum_incoming",
          `At most ${maximum} incoming relationships of this type are allowed`,
          group[0].targetId,
          ...group.map((edge) => edge.id),
        ),
      );
    }
  }
  for (const group of outgoing.values()) {
    const maximum = edgeTypes.get(group[0].type)!.maxOutgoing!;
    if (group.length > maximum) {
      report(
        diagnostic(
          "maximum_outgoing",
          `At most ${maximum} outgoing relationships of this type are allowed`,
          group[0].sourceId,
          ...group.map((edge) => edge.id),
        ),
      );
    }
  }

  for (const constraint of profile.constraints) {
    const edges = constraint.edgeTypes.flatMap((type) => byType.get(type) ?? []);
    if (constraint.kind === "forest") {
      const children = new Map<string, Relationship[]>();
      for (const edge of edges) groupRelationship(children, edge.targetId, edge);
      for (const [child, parents] of children) {
        if (parents.length > 1) {
          report(
            diagnostic(
              "multiple_parents",
              "A node can have at most one parent in a forest",
              child,
              ...parents.map((edge) => edge.id),
            ),
          );
        }
      }
    }
    const cycle = findCycle(edges);
    if (cycle) report(diagnostic("cycle", "These relationships form a directed cycle", ...cycle));
  }

  checkJunctions(document, profile, report);
  checkOwnership(document, profile, report);
  for (const issue of validateBpmn(document, profile)) report(issue);
  for (const issue of validateModeling(document, profile)) report(issue);
  for (const issue of validateIntegration(document, profile)) report(issue);
  for (const issue of validateDfd(document, profile)) report(issue);
  for (const issue of validateEstimation(document, profile)) report(issue);
  for (const issue of validatePlanning(document, profile)) report(issue);

  checkViews(document, profile, report);
  for (const issue of flexCardDiagnostics(document, profile)) report(issue);
  return [...errors, ...otherIssues].slice(0, maximumDiagnostics);
}

function requireValidDocument(document: ModelDocument, profile: Profile): void {
  const issues = validateDocument(document, profile).filter((issue) => issue.severity === "error");
  if (issues.length > 0) throw new DomainError("model_invalid", issues[0].message, issues);
}

function removeNodeOccurrence(view: DiagramView, id: string): void {
  delete view.nodes[id];
  if (view.nodeHints) delete view.nodeHints[id];
  for (const [edgeId, edge] of Object.entries(view.edges)) {
    if (edge.sourceOccurrenceId === id || edge.targetOccurrenceId === id) delete view.edges[edgeId];
  }
}

function deleteRelationship(document: ModelDocument, id: string): void {
  forgetDeletedViewObject(document, "edge", id);
  delete document.relationships[id];
  if (document.allLayout) delete document.allLayout.edges[id];
  for (const view of Object.values(document.views)) {
    for (const [edgeId, edge] of Object.entries(view.edges)) {
      if (edge.relationshipId === id) delete view.edges[edgeId];
    }
  }
}

function cascadeEntity(document: ModelDocument, entityId: string): void {
  const deletedRelationships = new Set<string>();
  for (const [id, relationship] of Object.entries(document.relationships)) {
    if (relationship.sourceId === entityId || relationship.targetId === entityId) {
      deletedRelationships.add(id);
      forgetDeletedViewObject(document, "edge", id);
      delete document.relationships[id];
      if (document.allLayout) delete document.allLayout.edges[id];
    }
  }
  for (const view of Object.values(document.views)) {
    const deletedNodes = new Set<string>();
    for (const [id, occurrence] of Object.entries(view.nodes)) {
      if (occurrence.entityId === entityId) {
        deletedNodes.add(id);
        delete view.nodes[id];
        if (view.nodeHints) delete view.nodeHints[id];
      }
    }
    for (const [id, occurrence] of Object.entries(view.edges)) {
      if (
        deletedRelationships.has(occurrence.relationshipId) ||
        deletedNodes.has(occurrence.sourceOccurrenceId) ||
        deletedNodes.has(occurrence.targetOccurrenceId)
      ) {
        delete view.edges[id];
      }
    }
  }
}

function expectKnownViewType(profile: Profile, id?: string): void {
  if (id !== undefined && !viewTypeFor(profile, id))
    fail("view_type_not_found", `View type "${id}" is unavailable in this profile`, id);
}

function eligibleEntity(profile: Profile, typeId: string, entity: Entity): void {
  if (!allowsNodeType(profile, typeId, entity.type))
    fail("view_node_type", `View type "${typeId}" does not allow ${entity.type} nodes`, entity.id);
}

function eligibleRelationship(
  document: ModelDocument,
  profile: Profile,
  typeId: string,
  relationship: Relationship,
): void {
  if (!allowsEdgeType(profile, typeId, relationship.type))
    fail(
      "view_edge_type",
      `View type "${typeId}" does not allow ${relationship.type} relationships`,
      relationship.id,
    );
  eligibleEntity(
    profile,
    typeId,
    requireEntry(document.entities, relationship.sourceId, "Source entity"),
  );
  eligibleEntity(
    profile,
    typeId,
    requireEntry(document.entities, relationship.targetId, "Target entity"),
  );
}

function requireRoomForView(document: ModelDocument, id: string): void {
  requireUnusedId(document.views, id, "View");
  if (Object.keys(document.views).length >= maximumViews)
    fail("view_limit", `A model can have at most ${maximumViews} saved views`, id);
}

function requireOccurrenceCapacity(document: ModelDocument, count: number): void {
  const existing = Object.values(document.views).reduce(
    (total, view) => total + Object.keys(view.nodes).length + Object.keys(view.edges).length,
    0,
  );
  if (existing + count > maximumOccurrences)
    fail(
      "occurrence_limit",
      `A model can have at most ${maximumOccurrences} saved occurrences`,
      document.id,
    );
}

function allocateOccurrenceId(taken: Set<string>, preferred: string, prefix: string): string {
  let id = preferred;
  let index = 0;
  while (taken.has(id)) id = `${prefix}-${++index}`;
  taken.add(id);
  return id;
}

type RelationshipEndpoints = Pick<Relationship, "sourceId" | "targetId">;
type ImplicitEdgePlacements = WeakMap<EdgeOccurrence, RelationshipEndpoints>;
type ViewLinkChanges = Map<
  DiagramView,
  { newNodes: Map<string, NodeOccurrence[]>; removedRelationships: Set<string> }
>;

function viewLinkChanges(view: DiagramView, changes: ViewLinkChanges) {
  const existing = changes.get(view);
  if (existing) return existing;
  const entry = {
    newNodes: new Map<string, NodeOccurrence[]>(),
    removedRelationships: new Set<string>(),
  };
  changes.set(view, entry);
  return entry;
}

function trackAutoPlacement(
  view: DiagramView,
  changes: ViewLinkChanges,
  node: NodeOccurrence,
): void {
  const { newNodes } = viewLinkChanges(view, changes);
  const placements = newNodes.get(node.entityId) ?? [];
  placements.push(node);
  newNodes.set(node.entityId, placements);
}

function addIncludedEdge(
  view: DiagramView,
  link: Pick<EdgeOccurrence, "relationshipId" | "sourceOccurrenceId" | "targetOccurrenceId">,
  taken: Set<string>,
  index: number,
  placements: ImplicitEdgePlacements,
): void {
  const { relationshipId, sourceOccurrenceId, targetOccurrenceId } = link;
  const id = allocateOccurrenceId(taken, relationshipId, `edge-include-${index + 1}`);
  const occurrence = { id, relationshipId, sourceOccurrenceId, targetOccurrenceId };
  view.edges[id] = occurrence;
  placements.set(occurrence, {
    sourceId: view.nodes[sourceOccurrenceId].entityId,
    targetId: view.nodes[targetOccurrenceId].entityId,
  });
}

function includeNewEndpointRelationships(
  document: ModelDocument,
  profile: Profile,
  changes: ViewLinkChanges,
  placements: ImplicitEdgePlacements,
): void {
  for (const [view, { newNodes, removedRelationships }] of changes) {
    if (document.views[view.id] !== view || !newNodes.size) continue;
    const introduced = new Set<string>();
    for (const [entityId, nodes] of newNodes) {
      if (nodes.some((node) => view.nodes[node.id] === node)) introduced.add(entityId);
    }
    if (!introduced.size) continue;
    const links = missingViewRelationships(document, profile, view.id).filter(
      (link) =>
        link.eligible &&
        !removedRelationships.has(link.relationshipId) &&
        (introduced.has(view.nodes[link.sourceOccurrenceId].entityId) ||
          introduced.has(view.nodes[link.targetOccurrenceId].entityId)),
    );
    if (!links.length) continue;
    if (Object.keys(view.edges).length + links.length > maximumRelationships) {
      fail(
        "occurrence_limit",
        `A view can have at most ${maximumRelationships} edge occurrences`,
        view.id,
      );
    }
    requireOccurrenceCapacity(document, links.length);
    const taken = new Set([...Object.keys(view.nodes), ...Object.keys(view.edges)]);
    links.forEach((link, index) => addIncludedEdge(view, link, taken, index, placements));
  }
}

function reconcileViewEndpoints(
  document: ModelDocument,
  view: DiagramView,
  placements: ImplicitEdgePlacements,
): DiagramView {
  let edges = view.edges;
  let uniqueNodes: Map<string, string | null> | undefined;
  const resolveNode = (entityId: string): string | null | undefined => {
    if (!uniqueNodes) {
      uniqueNodes = new Map();
      for (const node of Object.values(view.nodes)) {
        uniqueNodes.set(node.entityId, uniqueNodes.has(node.entityId) ? null : node.id);
      }
    }
    return uniqueNodes.get(entityId);
  };
  for (const occurrence of Object.values(view.edges)) {
    const original = placements.get(occurrence);
    const current = findEntry(document.relationships, occurrence.relationshipId);
    if (!original || !current) continue;
    const resolveEnd = (occurrenceId: string, originalId: string, currentId: string): string =>
      originalId !== currentId && findEntry(view.nodes, occurrenceId)?.entityId !== currentId
        ? (resolveNode(currentId) ?? occurrenceId)
        : occurrenceId;
    const sourceOccurrenceId = resolveEnd(
      occurrence.sourceOccurrenceId,
      original.sourceId,
      current.sourceId,
    );
    const targetOccurrenceId = resolveEnd(
      occurrence.targetOccurrenceId,
      original.targetId,
      current.targetId,
    );
    if (
      sourceOccurrenceId === occurrence.sourceOccurrenceId &&
      targetOccurrenceId === occurrence.targetOccurrenceId
    )
      continue;
    if (edges === view.edges) edges = { ...edges };
    edges[occurrence.id] = { ...occurrence, sourceOccurrenceId, targetOccurrenceId };
  }
  return edges === view.edges ? view : { ...view, edges };
}

function cloneView(
  document: ModelDocument,
  profile: Profile,
  operation: Extract<Operation, { kind: "cloneView" }>,
  placements: ImplicitEdgePlacements,
): DiagramView {
  const { viewId, sourceViewId, selection, name } = operation;
  requireRoomForView(document, viewId);
  const rawSource =
    sourceViewId === ALL_VIEW_ID
      ? undefined
      : requireEntry(document.views, sourceViewId, "Source view");
  let source: DiagramView;
  if (rawSource) {
    const effective = reconcileViewEndpoints(document, rawSource, placements);
    source = selection
      ? projectView(
          { ...document, views: { ...document.views, [sourceViewId]: effective } },
          profile,
          sourceViewId,
        )
      : effective;
  } else {
    source = projectView(document, profile, ALL_VIEW_ID);
  }
  const type = operation.viewTypeId ?? source.viewTypeId;
  expectKnownViewType(profile, type);
  const parent = operation.parentViewId ?? (selection ? sourceViewId : source.parentViewId);
  const result: DiagramView = {
    id: viewId,
    name,
    nodes: {},
    edges: {},
    ...(type ? { viewTypeId: type } : {}),
    ...(parent ? { parentViewId: parent } : {}),
  };
  if (source.layout !== undefined) result.layout = structuredClone(source.layout);
  const nodeIds = new Set(selection ? [] : Object.keys(source.nodes));
  const edgeIds = new Set(selection ? [] : Object.keys(source.edges));
  if (selection) {
    for (const id of selection) {
      const node = findEntry(source.nodes, id);
      if (node) {
        nodeIds.add(id);
        continue;
      }
      const edge = requireEntry(source.edges, id, "Visible source occurrence");
      edgeIds.add(id);
      nodeIds.add(edge.sourceOccurrenceId);
      nodeIds.add(edge.targetOccurrenceId);
    }
    includeEdgeLabelDependencies(document, source, nodeIds);
    for (const edge of Object.values(source.edges)) {
      if (nodeIds.has(edge.sourceOccurrenceId) && nodeIds.has(edge.targetOccurrenceId))
        edgeIds.add(edge.id);
    }
  }
  requireOccurrenceCapacity(document, nodeIds.size + edgeIds.size);
  const taken = new Set([...Object.keys(source.nodes), ...Object.keys(source.edges)]);
  const remapped = new Map<string, string>();
  for (const [index, oldId] of [...nodeIds].entries()) {
    const node = requireEntry(source.nodes, oldId, "Source node occurrence");
    const id = allocateOccurrenceId(taken, `node-copy-${index + 1}`, `node-copy-${index + 1}`);
    remapped.set(oldId, id);
    result.nodes[id] = { ...node, id };
    const hint = source.nodeHints && findEntry(source.nodeHints, oldId);
    if (hint) (result.nodeHints ??= {})[id] = structuredClone(hint);
  }
  for (const [index, oldId] of [...edgeIds].entries()) {
    const edge = requireEntry(source.edges, oldId, "Source edge occurrence");
    const sourceOccurrenceId = remapped.get(edge.sourceOccurrenceId);
    const targetOccurrenceId = remapped.get(edge.targetOccurrenceId);
    if (!sourceOccurrenceId || !targetOccurrenceId)
      fail("missing_occurrence", "The source edge requires both endpoint occurrences", oldId);
    const id = allocateOccurrenceId(taken, `edge-copy-${index + 1}`, `edge-copy-${index + 1}`);
    const copied = { ...structuredClone(edge), id, sourceOccurrenceId, targetOccurrenceId };
    result.edges[id] = copied;
    remapped.set(oldId, id);
    const current = findEntry(document.relationships, edge.relationshipId);
    if (current) {
      const prior = rawSource && placements.get(rawSource.edges[oldId]);
      // A copied endpoint may still be waiting for a unique node in this batch.
      const sourceId =
        result.nodes[sourceOccurrenceId].entityId === current.sourceId
          ? current.sourceId
          : (prior?.sourceId ?? current.sourceId);
      const targetId =
        result.nodes[targetOccurrenceId].entityId === current.targetId
          ? current.targetId
          : (prior?.targetId ?? current.targetId);
      placements.set(copied, { sourceId, targetId });
    }
  }
  for (const [oldId, node] of Object.entries(source.nodes)) {
    const id = remapped.get(oldId);
    if (!id) continue;
    const entity = document.entities[node.entityId],
      backing = entity && relationObjectSourceId(entity);
    const anchor =
      source.nodeHints?.[oldId]?.edgeOccurrenceId ??
      (source.id === ALL_VIEW_ID ? backing : undefined);
    if (anchor && remapped.has(anchor))
      ((result.nodeHints ??= {})[id] ??= {}).edgeOccurrenceId = remapped.get(anchor)!;
  }
  if (!selection && rawSource?.sources) result.sources = structuredClone(rawSource.sources);
  if (!selection && rawSource?.sourceMembership) {
    result.sourceMembership = {
      nodeIds: rawSource.sourceMembership.nodeIds.flatMap((id) =>
        remapped.has(id) ? [remapped.get(id)!] : [],
      ),
      edgeIds: rawSource.sourceMembership.edgeIds.flatMap((id) =>
        remapped.has(id) ? [remapped.get(id)!] : [],
      ),
    };
    normalizeViewSourceMembership(result);
  }
  if (!selection && rawSource?.generation) {
    result.generation = structuredClone(rawSource.generation);
    result.generation.support = {
      nodes: Object.fromEntries(
        Object.entries(rawSource.generation.support.nodes).flatMap(([id, value]) =>
          remapped.has(id)
            ? [
                [
                  remapped.get(id)!,
                  {
                    ...value,
                    requiredByManualEdgeIds: value.requiredByManualEdgeIds.flatMap((edgeId) =>
                      remapped.has(edgeId) ? [remapped.get(edgeId)!] : [],
                    ),
                  },
                ],
              ]
            : [],
        ),
      ),
      edges: Object.fromEntries(
        Object.entries(rawSource.generation.support.edges).flatMap(([id, value]) =>
          remapped.has(id) ? [[remapped.get(id)!, { ...value, requiredByManualEdgeIds: [] }]] : [],
        ),
      ),
    };
    result.generation.retired = { nodes: [], edges: [] };
    delete result.generation.fingerprints;
    syncViewSupport(result);
  }
  return result;
}

function includeObjects(
  document: ModelDocument,
  profile: Profile,
  operation: Extract<Operation, { kind: "includeObjects" }>,
  placements: ImplicitEdgePlacements,
  changes: ViewLinkChanges,
): void {
  const view = requireEntry(document.views, operation.viewId, "View");
  const viewType = view.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
  const entities = new Map<string, Entity>();
  const relationships = new Map<string, Relationship>();
  const includeEntity = (id: string) => {
    const entity = requireEntry(document.entities, id, "Entity");
    eligibleEntity(profile, viewType, entity);
    entities.set(id, entity);
  };
  (operation.entityIds ?? []).forEach(includeEntity);
  for (const id of operation.relationshipIds ?? []) {
    const edge = requireEntry(document.relationships, id, "Relationship");
    eligibleRelationship(document, profile, viewType, edge);
    includeEntity(edge.sourceId);
    includeEntity(edge.targetId);
    relationships.set(id, edge);
  }
  const nodeByEntity = new Map<string, string>();
  for (const node of Object.values(view.nodes)) {
    if (!nodeByEntity.has(node.entityId)) nodeByEntity.set(node.entityId, node.id);
  }
  const newNodes = [...entities.values()].filter((entity) => !nodeByEntity.has(entity.id));
  if (Object.keys(view.nodes).length + newNodes.length > maximumEntities) {
    fail(
      "occurrence_limit",
      `A view can have at most ${maximumEntities} node occurrences`,
      view.id,
    );
  }

  const present = new Set([...nodeByEntity.keys(), ...entities.keys()]);
  if (operation.includeRelations === true)
    for (const edge of Object.values(document.relationships)) {
      if (changes.get(view)?.removedRelationships.has(edge.id)) continue;
      const source = findEntry(document.entities, edge.sourceId);
      const target = findEntry(document.entities, edge.targetId);
      if (
        present.has(edge.sourceId) &&
        present.has(edge.targetId) &&
        source &&
        target &&
        allowsEdgeType(profile, viewType, edge.type) &&
        allowsNodeType(profile, viewType, source.type) &&
        allowsNodeType(profile, viewType, target.type)
      ) {
        relationships.set(edge.id, edge);
      }
    }
  const existingEdges = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
  const newEdges = [...relationships.values()].filter((edge) => !existingEdges.has(edge.id));
  if (Object.keys(view.edges).length + newEdges.length > maximumRelationships) {
    fail(
      "occurrence_limit",
      `A view can have at most ${maximumRelationships} edge occurrences`,
      view.id,
    );
  }
  requireOccurrenceCapacity(document, newNodes.length + newEdges.length);

  const layout = placeNodes(newNodes, profile, Object.values(view.nodes), operation.position);
  const taken = new Set([...Object.keys(view.nodes), ...Object.keys(view.edges)]);
  for (const [index, entity] of newNodes.entries()) {
    const id = allocateOccurrenceId(taken, entity.id, `node-include-${index + 1}`);
    const node = { id, entityId: entity.id, ...layout[entity.id] };
    view.nodes[id] = node;
    nodeByEntity.set(entity.id, id);
    if (operation.includeRelations === undefined) trackAutoPlacement(view, changes, node);
  }
  for (const [index, edge] of newEdges.entries()) {
    addIncludedEdge(
      view,
      {
        relationshipId: edge.id,
        sourceOccurrenceId: nodeByEntity.get(edge.sourceId)!,
        targetOccurrenceId: nodeByEntity.get(edge.targetId)!,
      },
      taken,
      index,
      placements,
    );
  }
  promoteViewSourceMembers(view, new Set(entities.keys()), new Set(relationships.keys()));
}

type ViewInclusion = { view: DiagramView; type: string; member: NodeOccurrence | EdgeOccurrence };

function checkViewInclusions(
  document: ModelDocument,
  profile: Profile,
  checks: ViewInclusion[],
): void {
  for (const { view, type, member } of checks) {
    if (document.views[view.id] !== view) continue;
    if ("entityId" in member && view.nodes[member.id] === member) {
      const entity = findEntry(document.entities, member.entityId);
      if (entity) eligibleEntity(profile, type, entity);
    } else if ("relationshipId" in member && view.edges[member.id] === member) {
      const relationship = findEntry(document.relationships, member.relationshipId);
      if (relationship) eligibleRelationship(document, profile, type, relationship);
    }
  }
}

function applyOperation(
  document: ModelDocument,
  profile: Profile,
  operation: Operation,
  inclusions: ViewInclusion[],
  placements: ImplicitEdgePlacements,
  changes: ViewLinkChanges,
  refreshes: Set<string>,
): void {
  const semanticNode =
    operation.kind === "createEntity"
      ? operation.entity
      : operation.kind === "updateEntity" ||
          operation.kind === "setEntityPorts" ||
          operation.kind === "deleteEntity"
        ? { id: operation.entityId, type: document.entities[operation.entityId]?.type }
        : undefined;
  if (
    semanticNode &&
    (isRelationObjectId(semanticNode.id) ||
      isRelationObjectType(
        profile.nodeTypes.find((type) => type.id === semanticNode.type),
        profile.id,
      ))
  )
    throw new DomainError(
      "SOURCE_EDIT_REQUIRED",
      "A relationship object is readonly. Edit its backing relationship source or its view occurrence.",
      [],
      409,
    );
  switch (operation.kind) {
    case "createEntity": {
      const { entity } = operation;
      requireUnusedId(document.entities, entity.id, "Entity");
      const type = profile.nodeTypes.find((type) => type.id === entity.type);
      const specs = type?.properties ?? {};
      const properties = { ...entity.properties };
      for (const [key, spec] of Object.entries(specs)) {
        if (spec.default !== undefined && !Object.hasOwn(properties, key))
          properties[key] = spec.default;
      }
      document.entities[entity.id] = {
        ...entity,
        properties,
        ...(entity.ports === undefined && type?.ports
          ? { ports: structuredClone(type.ports) }
          : {}),
      };
      return;
    }
    case "updateEntity": {
      const entity = requireEntry(document.entities, operation.entityId, "Entity");
      if (operation.type !== undefined) entity.type = operation.type;
      if (operation.label !== undefined) entity.label = operation.label;
      if (operation.properties)
        entity.properties = { ...entity.properties, ...operation.properties };
      for (const key of operation.unsetProperties ?? []) {
        if (operation.properties && Object.hasOwn(operation.properties, key))
          fail(
            "conflicting_property_update",
            "A property cannot be set and removed in the same operation",
            entity.id,
          );
        delete entity.properties[key];
      }
      for (const field of ["metadata", "tags", "flex"] as const) {
        if (operation[field] === null) delete entity[field];
        else if (operation[field] !== undefined)
          Object.assign(entity, { [field]: structuredClone(operation[field]) });
      }
      return;
    }
    case "setEntityPorts": {
      requireEntry(document.entities, operation.entityId, "Entity").ports = operation.ports;
      return;
    }
    case "deleteEntity": {
      requireEntry(document.entities, operation.entityId, "Entity");
      forgetDeletedViewObject(document, "node", operation.entityId);
      delete document.entities[operation.entityId];
      if (document.allLayout) {
        delete document.allLayout.nodes[operation.entityId];
        if (document.allLayout.nodeHints) delete document.allLayout.nodeHints[operation.entityId];
      }
      if (operation.cascade) {
        cascadeEntity(document, operation.entityId);
        for (const { newNodes } of changes.values()) newNodes.delete(operation.entityId);
      }
      return;
    }
    case "createRelationship": {
      const { relationship } = operation;
      requireUnusedId(document.relationships, relationship.id, "Relationship");
      const properties = { ...relationship.properties };
      for (const [key, spec] of Object.entries(
        profile.edgeTypes.find((type) => type.id === relationship.type)?.properties ?? {},
      )) {
        if (spec.default !== undefined && !Object.hasOwn(properties, key))
          properties[key] = spec.default;
      }
      document.relationships[relationship.id] = { ...relationship, properties };
      return;
    }
    case "updateRelationship": {
      const relationship = requireEntry(
        document.relationships,
        operation.relationshipId,
        "Relationship",
      );
      if (operation.type !== undefined) relationship.type = operation.type;
      if (operation.label === null) delete relationship.label;
      else if (operation.label !== undefined) relationship.label = operation.label;
      if (operation.sourceId !== undefined) relationship.sourceId = operation.sourceId;
      if (operation.targetId !== undefined) relationship.targetId = operation.targetId;
      for (const key of ["sourcePortId", "targetPortId"] as const) {
        if (operation[key] === null) delete relationship[key];
        else if (operation[key] !== undefined) relationship[key] = operation[key];
      }
      if (operation.properties)
        relationship.properties = { ...relationship.properties, ...operation.properties };
      for (const key of operation.unsetProperties ?? []) {
        if (operation.properties && Object.hasOwn(operation.properties, key))
          fail(
            "conflicting_property_update",
            "A property cannot be set and removed in the same operation",
            relationship.id,
          );
        delete relationship.properties[key];
      }
      for (const field of ["metadata", "tags", "flex", "assertion"] as const) {
        if (operation[field] === null) delete relationship[field];
        else if (operation[field] !== undefined)
          Object.assign(relationship, { [field]: structuredClone(operation[field]) });
      }
      return;
    }
    case "setFlexCardType": {
      document.flexCardTypes ??= {};
      document.flexCardTypes[operation.typeName] = structuredClone(operation.definition);
      return;
    }
    case "removeFlexCardType": {
      if (!document.flexCardTypes || !Object.hasOwn(document.flexCardTypes, operation.typeName))
        fail("not_found", `Card type "${operation.typeName}" is unavailable.`);
      delete document.flexCardTypes[operation.typeName];
      if (!Object.keys(document.flexCardTypes).length) delete document.flexCardTypes;
      return;
    }
    case "deleteRelationship": {
      requireEntry(document.relationships, operation.relationshipId, "Relationship");
      deleteRelationship(document, operation.relationshipId);
      return;
    }
    case "createView": {
      requireRoomForView(document, operation.viewId);
      expectKnownViewType(profile, operation.viewTypeId);
      const { viewId, name, viewTypeId, parentViewId } = operation;
      document.views[viewId] = {
        id: viewId,
        name,
        nodes: {},
        edges: {},
        ...(viewTypeId ? { viewTypeId } : {}),
        ...(parentViewId ? { parentViewId } : {}),
      };
      return;
    }
    case "renameView": {
      requireEntry(document.views, operation.viewId, "View").name = operation.name;
      return;
    }
    case "setViewType": {
      expectKnownViewType(profile, operation.viewTypeId);
      requireEntry(document.views, operation.viewId, "View").viewTypeId = operation.viewTypeId;
      return;
    }
    case "setViewSources": {
      const view = requireEntry(document.views, operation.viewId, "View");
      const firstSources = !view.sources?.length && !view.generation;
      if (operation.sources.length) view.sources = structuredClone(operation.sources);
      else delete view.sources;
      if (firstSources && operation.sources.length) ensureViewGeneration(view).policy = "review";
      refreshes.add(operation.viewId);
      return;
    }
    case "setViewGeneration": {
      setGenerationPolicy(requireEntry(document.views, operation.viewId, "View"), operation);
      return;
    }
    case "materializeView": {
      materializeView(requireEntry(document.views, operation.viewId, "View"));
      refreshes.delete(operation.viewId);
      return;
    }
    case "setViewMembership": {
      const view = requireEntry(document.views, operation.viewId, "View"),
        decision = operation.decision;
      validateMembershipDecision(document, view, decision);
      const state = ensureViewGeneration(view);
      syncViewSupport(view);
      const previouslyManual = new Set(
        Object.entries(state.support.nodes)
          .filter(([, value]) => value.manual)
          .map(([id]) => id),
      );
      updateMembershipOverrides(view, decision);
      for (const [field, ids] of [
        ["entityIds", decision.keepEntityIds ?? []],
        ["relationshipIds", decision.keepRelationshipIds ?? []],
      ] as const)
        for (let at = 0; at < ids.length; at += maximumObjectSelection)
          includeObjects(
            document,
            profile,
            {
              kind: "includeObjects",
              viewId: view.id,
              [field]: ids.slice(at, at + maximumObjectSelection),
              includeRelations: false,
            },
            placements,
            changes,
          );
      for (const node of Object.values(view.nodes))
        if (!previouslyManual.has(node.id) && !decision.keepEntityIds?.includes(node.entityId))
          state.support.nodes[node.id]!.manual = false;
      const excludedNodes = new Set(decision.excludeEntityIds ?? []),
        excludedEdges = new Set(decision.excludeRelationshipIds ?? []);
      for (const edge of Object.values(view.edges))
        if (
          excludedEdges.has(edge.relationshipId) ||
          [edge.sourceOccurrenceId, edge.targetOccurrenceId].some((id) =>
            excludedNodes.has(view.nodes[id]?.entityId ?? ""),
          )
        ) {
          const relation = document.relationships[edge.relationshipId];
          if (relation)
            state.retired.edges = [
              ...state.retired.edges.filter((value) => value.occurrence.id !== edge.id),
              {
                occurrence: structuredClone(edge),
                type: relation.type,
                reason: "excluded" as const,
              },
            ].slice(-256);
          delete view.edges[edge.id];
        }
      for (const node of Object.values(view.nodes))
        if (excludedNodes.has(node.entityId)) {
          const entity = document.entities[node.entityId];
          if (entity)
            state.retired.nodes = [
              ...state.retired.nodes.filter((value) => value.occurrence.id !== node.id),
              {
                occurrence: structuredClone(node),
                type: entity.type,
                reason: "excluded" as const,
                ...(view.nodeHints?.[node.id]
                  ? { hint: structuredClone(view.nodeHints[node.id]) }
                  : {}),
              },
            ].slice(-128);
          removeNodeOccurrence(view, node.id);
        }
      syncViewSupport(view);
      return;
    }
    case "restoreViewState": {
      if (operation.view === null) {
        if (document.views[operation.viewId])
          applyOperation(
            document,
            profile,
            { kind: "deleteView", viewId: operation.viewId },
            inclusions,
            placements,
            changes,
            refreshes,
          );
      } else {
        if (operation.view.id !== operation.viewId)
          fail(
            "id_mismatch",
            "The restored view identity must match its target.",
            operation.viewId,
          );
        if (!Object.hasOwn(document.views, operation.viewId))
          requireRoomForView(document, operation.viewId);
        document.views[operation.viewId] = structuredClone(operation.view);
      }
      refreshes.delete(operation.viewId);
      return;
    }
    case "restoreAllLayout": {
      if (operation.layout === null) delete document.allLayout;
      else document.allLayout = structuredClone(operation.layout);
      return;
    }
    case "restoreIdentityAliases": {
      if (operation.aliases === null) delete document.identityAliases;
      else document.identityAliases = structuredClone(operation.aliases);
      return;
    }
    case "refreshViewSources": {
      requireEntry(document.views, operation.viewId, "View");
      refreshes.add(operation.viewId);
      return;
    }
    case "restoreViewSources": {
      const view = requireEntry(document.views, operation.viewId, "View");
      if (operation.occurrences) {
        view.nodes = structuredClone(operation.occurrences.nodes);
        view.edges = structuredClone(operation.occurrences.edges);
        if (operation.occurrences.nodeHints === undefined) delete view.nodeHints;
        else view.nodeHints = structuredClone(operation.occurrences.nodeHints);
      }
      for (const field of ["sources", "sourceMembership", "generation"] as const) {
        if (operation[field] === undefined) delete view[field];
        else Object.assign(view, { [field]: structuredClone(operation[field]) });
      }
      for (const id of view.sourceMembership?.nodeIds ?? [])
        requireEntry(view.nodes, id, "Generated node occurrence");
      for (const id of view.sourceMembership?.edgeIds ?? [])
        requireEntry(view.edges, id, "Generated edge occurrence");
      refreshes.delete(operation.viewId);
      return;
    }
    case "deleteView": {
      const removed = requireEntry(document.views, operation.viewId, "View");
      changes.delete(removed);
      refreshes.delete(operation.viewId);
      delete document.views[operation.viewId];
      for (const view of Object.values(document.views)) {
        if (view.parentViewId === operation.viewId) delete view.parentViewId;
      }
      const referenceId = viewReferenceId(document.id, operation.viewId);
      const reference = findEntry(document.entities, referenceId);
      if (
        reference?.properties.modelId === document.id &&
        reference.properties.viewId === operation.viewId &&
        profile.nodeTypes.some((type) => type.id === reference.type && type.special === "view") &&
        !Object.values(document.relationships).some(
          (edge) => edge.sourceId === referenceId || edge.targetId === referenceId,
        ) &&
        !Object.values(document.views).some((view) =>
          Object.values(view.nodes).some((node) => node.entityId === referenceId),
        )
      ) {
        // The deterministic endpoint has no independent use; arbitrary legacy reference objects remain untouched.
        delete document.entities[referenceId];
        if (document.allLayout) {
          delete document.allLayout.nodes[referenceId];
          if (document.allLayout.nodeHints) delete document.allLayout.nodeHints[referenceId];
        }
        for (const { newNodes } of changes.values()) newNodes.delete(referenceId);
      }
      return;
    }
    case "cloneView": {
      document.views[operation.viewId] = cloneView(document, profile, operation, placements);
      return;
    }
    case "includeObjects": {
      includeObjects(document, profile, operation, placements, changes);
      return;
    }
    case "addNodeOccurrence":
    case "addEdgeOccurrence": {
      const view = requireEntry(document.views, operation.viewId, "View");
      requireUnusedId(view.nodes, operation.occurrence.id, "Occurrence");
      requireUnusedId(view.edges, operation.occurrence.id, "Occurrence");
      if (operation.kind === "addNodeOccurrence") {
        const node = operation.occurrence;
        if (
          operation.includeRelations !== false &&
          (changes.get(view)?.newNodes.has(node.entityId) ||
            !Object.values(view.nodes).some((member) => member.entityId === node.entityId))
        ) {
          trackAutoPlacement(view, changes, node);
        }
        view.nodes[node.id] = node;
      } else view.edges[operation.occurrence.id] = operation.occurrence;
      if (view.viewTypeId && view.viewTypeId !== GENERAL_VIEW_TYPE_ID) {
        inclusions.push({ view, type: view.viewTypeId, member: operation.occurrence });
      }
      return;
    }
    case "updateNodeOccurrence": {
      if (operation.viewId === ALL_VIEW_ID) {
        requireEntry(document.entities, operation.occurrenceId, "Entity");
        (document.allLayout ??= { nodes: {}, edges: {} }).nodes[operation.occurrenceId] =
          operation.bounds;
        return;
      }
      const view = requireEntry(document.views, operation.viewId, "View");
      const node = requireEntry(view.nodes, operation.occurrenceId, "Node occurrence");
      Object.assign(node, operation.bounds);
      return;
    }
    case "updateEdgeOccurrence": {
      const { viewId, occurrenceId } = operation;
      if (viewId === ALL_VIEW_ID)
        requireEntry(document.relationships, occurrenceId, "Relationship");
      const edge =
        viewId === ALL_VIEW_ID
          ? ((document.allLayout ??= { nodes: {}, edges: {} }).edges[occurrenceId] ??= {})
          : requireEntry(
              requireEntry(document.views, viewId, "View").edges,
              occurrenceId,
              "Edge occurrence",
            );
      applyEdgeGeometryPatch(edge, operation);
      if (viewId === ALL_VIEW_ID && !Object.keys(edge).length)
        delete document.allLayout!.edges[occurrenceId];
      return;
    }
    case "updateViewLayout": {
      const view =
        operation.viewId === ALL_VIEW_ID
          ? undefined
          : requireEntry(document.views, operation.viewId, "View");
      const all = view ? undefined : (document.allLayout ??= { nodes: {}, edges: {} });
      for (const [id, bounds] of Object.entries(operation.nodes ?? {})) {
        if (all) {
          requireEntry(document.entities, id, "Entity");
          all.nodes[id] = bounds;
        } else Object.assign(requireEntry(view!.nodes, id, "Node occurrence"), bounds);
      }
      for (const [id, route] of Object.entries(operation.edges ?? {})) {
        if (all) requireEntry(document.relationships, id, "Relationship");
        const edge = all
          ? (all.edges[id] ??= {})
          : requireEntry(view!.edges, id, "Edge occurrence");
        applyEdgeGeometryPatch(edge, route);
        if (all && !Object.keys(edge).length) delete all.edges[id];
      }
      applyViewLayoutSettings(all ?? view!, operation, (id) => {
        if (all) requireEntry(document.entities, id, "Entity");
        else requireEntry(view!.nodes, id, "Node occurrence");
      });
      return;
    }
    case "removeOccurrence": {
      const view = requireEntry(document.views, operation.viewId, "View");
      const node = findEntry(view.nodes, operation.occurrenceId);
      if (node) {
        removeNodeOccurrence(view, operation.occurrenceId);
        const introduced = changes.get(view)?.newNodes;
        if (
          introduced?.has(node.entityId) &&
          !Object.values(view.nodes).some((member) => member.entityId === node.entityId)
        ) {
          introduced.delete(node.entityId);
        }
      } else {
        const edge = requireEntry(view.edges, operation.occurrenceId, "Edge occurrence");
        viewLinkChanges(view, changes).removedRelationships.add(edge.relationshipId);
        delete view.edges[operation.occurrenceId];
      }
    }
  }
}

function applyEdgeGeometryPatch(edge: EdgeGeometry, patch: EdgeGeometryPatch): void {
  if (patch.routingPoints !== undefined) edge.routingPoints = patch.routingPoints;
  for (const key of ["routing", "routeMode", "labelPlacement", "labelAppearance"] as const) {
    if (patch[key] === null) delete edge[key];
    else if (patch[key] !== undefined) Object.assign(edge, { [key]: patch[key] });
  }
}

function applyViewLayoutSettings(
  view: DiagramView | AllViewLayout,
  operation: Extract<Operation, { kind: "updateViewLayout" }>,
  requireNode: (id: string) => void,
): void {
  if (operation.settings === null) delete view.layout;
  else if (operation.settings !== undefined) view.layout = operation.settings;
  for (const [id, hint] of Object.entries(operation.nodeHints ?? {})) {
    requireNode(id);
    if (hint === null) {
      if (view.nodeHints) delete view.nodeHints[id];
    } else (view.nodeHints ??= {})[id] = hint;
  }
  if (view.nodeHints && !Object.keys(view.nodeHints).length) delete view.nodeHints;
}

function materializeAllNodes(document: ModelDocument, profile: Profile): void {
  // Relation pointers are derived on demand. Default layout must not turn an
  // ephemeral validation endpoint into a persistent presentation request.
  const entities = Object.fromEntries(
    Object.entries(document.entities).filter(([id]) => !isRelationObjectId(id)),
  );
  if (!Object.keys(entities).length) return;
  const nodes = allNodeLayout({ ...document, entities }, profile);
  const layout = (document.allLayout ??= { nodes: {}, edges: {} });
  Object.assign(layout.nodes, nodes);
}

export interface ApplyOperationContext {
  /** Prepared asynchronously against this command's exact guarded snapshot. */
  viewSourceSelections?: ReadonlyMap<string, ViewSourceSelection>;
  retainedViews?: Readonly<Record<string, ViewSourceRetention>>;
  /** Internal preparation only; a transaction must never publish this intermediate document. */
  deferViewSources?: boolean;
}

/** Only operation endpoints and explicit placements can request optional edge-object nodes. */
function requestedRelationObjectIds(
  document: ModelDocument,
  operations: readonly Operation[],
): string[] {
  const requested = new Set<string>();
  const add = (id: string | undefined) => {
    if (id && isRelationObjectId(id)) requested.add(id);
  };
  for (const operation of operations) {
    switch (operation.kind) {
      case "createRelationship":
        add(operation.relationship.sourceId);
        add(operation.relationship.targetId);
        break;
      case "updateRelationship":
        add(operation.sourceId);
        add(operation.targetId);
        break;
      case "addNodeOccurrence":
        add(operation.occurrence.entityId);
        break;
      case "includeObjects":
        for (const id of operation.entityIds ?? []) add(id);
        for (const id of operation.relationshipIds ?? []) {
          const edge = document.relationships[id];
          add(edge?.sourceId);
          add(edge?.targetId);
        }
        break;
      case "updateNodeOccurrence":
        if (operation.viewId === ALL_VIEW_ID) add(operation.occurrenceId);
        break;
      case "updateViewLayout":
        if (operation.viewId === ALL_VIEW_ID) {
          for (const id of Object.keys(operation.nodes ?? {})) add(id);
          for (const id of Object.keys(operation.nodeHints ?? {})) add(id);
        }
        break;
    }
  }
  return [...requested];
}

export function applyOperations(
  document: ModelDocument,
  profile: Profile,
  operations: Operation[],
  context: ApplyOperationContext = {},
): ModelDocument {
  const parsedOperations = parseInput(
    operationsSchema,
    operations,
    "invalid_operations",
    "Operations are invalid",
  );
  const next = parseDocument(document);
  if (next.revision >= Number.MAX_SAFE_INTEGER)
    fail("revision_limit", "Document revision limit reached", next.id);
  if (profile.systems) next.systems = structuredClone(profile.systems);
  for (const entity of projectRequestedRelationObjects(
    { ...next, profile },
    requestedRelationObjectIds(next, parsedOperations),
  ))
    next.entities[entity.id] = entity;
  if (parsedOperations.every(isGeometryOperation)) {
    const allNodes = parsedOperations.some(
      (operation) =>
        operation.viewId === ALL_VIEW_ID &&
        (operation.kind === "updateNodeOccurrence" ||
          (operation.kind === "updateViewLayout" && !!operation.nodes)),
    );
    if (allNodes) materializeAllNodes(next, profile);
    for (const operation of parsedOperations)
      applyOperation(next, profile, operation, [], new WeakMap(), new Map(), new Set());
    for (const operation of routeEditsForBoundsChanges(document, next, profile, parsedOperations))
      applyOperation(next, profile, operation, [], new WeakMap(), new Map(), new Set());
    const validated = parseDocument(next);
    requireValidDocument(validated, profile);
    validated.revision++;
    return validated;
  }
  // Explicit addEdgeOccurrence mappings belong to the caller. Existing and
  // implicitly placed occurrences can follow a semantic endpoint to a unique node.
  const placements: ImplicitEdgePlacements = new WeakMap();
  for (const view of Object.values(next.views))
    for (const edge of Object.values(view.edges)) {
      const relationship = findEntry(next.relationships, edge.relationshipId);
      if (relationship)
        placements.set(edge, { sourceId: relationship.sourceId, targetId: relationship.targetId });
    }
  const inclusions: ViewInclusion[] = [];
  const linkChanges: ViewLinkChanges = new Map();
  const refreshes = new Set<string>();
  const layoutChanges = parsedOperations.some(
    (operation) =>
      operation.kind === "createEntity" ||
      operation.kind === "deleteEntity" ||
      ((operation.kind === "updateNodeOccurrence" ||
        (operation.kind === "updateViewLayout" && !!operation.nodes)) &&
        operation.viewId === ALL_VIEW_ID),
  );
  if (layoutChanges) materializeAllNodes(next, profile);
  for (const operation of parsedOperations) {
    applyOperation(next, profile, operation, inclusions, placements, linkChanges, refreshes);
  }
  // Default inclusion observes final membership and lets explicit placements win.
  includeNewEndpointRelationships(next, profile, linkChanges, placements);
  for (const view of Object.values(next.views)) {
    view.edges = reconcileViewEndpoints(next, view, placements).edges;
  }
  checkViewInclusions(next, profile, inclusions);
  for (const view of Object.values(next.views)) {
    preserveRetainedSupport(view, document.views[view.id], context.retainedViews?.[view.id]);
    normalizeViewSourceMembership(view, context.retainedViews?.[view.id]);
  }
  if (!context.deferViewSources)
    for (const id of refreshes) {
      if (!generationAllowsRefresh(next.views[id])) continue;
      let selection = context.viewSourceSelections?.get(id);
      if (!selection && !next.views[id].sources?.some((source) => source.enabled !== false))
        selection = { entityIds: [], relationshipIds: [] };
      if (!selection)
        throw new DomainError(
          "VIEW_SOURCE_EVALUATION_REQUIRED",
          "View sources must be evaluated before committing their guarded membership.",
          [],
          409,
        );
      next.views[id] = reconcileViewSources(
        next,
        profile,
        id,
        selection,
        context.retainedViews?.[id],
      ).view;
    }
  for (const view of Object.values(next.views)) {
    const removed = removedEdgeLabelOccurrences(document.views[view.id], view);
    for (const id of removed.nodeIds) removeNodeOccurrence(view, id);
    if (removed.nodeIds.length)
      normalizeViewSourceMembership(view, context.retainedViews?.[view.id]);
  }
  if (layoutChanges) materializeAllNodes(next, profile);
  for (const operation of routeEditsForBoundsChanges(document, next, profile, parsedOperations))
    applyOperation(next, profile, operation, inclusions, placements, linkChanges, refreshes);
  const validated = parseDocument(next);
  const cardChanges = changedFlexCardTypeDiagnostics(document, validated);
  if (cardChanges.length)
    throw new DomainError(
      "invalid_flex_cards",
      "Card definitions must remain compatible with existing cards.",
      cardChanges,
    );
  requireValidDocument(validated, profile);
  validated.revision++;
  return validated;
}

function prepareRelationshipGuidance(document: ModelDocument, profile: Profile) {
  const existingIssue = validateDocument(document, profile).find(
    (issue) => issue.severity === "error",
  );
  const relationships = Object.values(document.relationships);
  const byType = new Map<string, Relationship[]>();
  for (const relationship of relationships)
    groupRelationship(byType, relationship.type, relationship);
  const types = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const junctionKinds = new Set(
    profile.nodeTypes.filter((type) => type.junction).map((type) => type.id),
  );
  let candidateId = "candidate";
  while (
    Object.hasOwn(document.entities, candidateId) ||
    Object.hasOwn(document.relationships, candidateId)
  )
    candidateId += "x";
  const globalReason =
    existingIssue?.message ??
    (relationships.length >= maximumRelationships
      ? "Relationship limit reached."
      : document.revision >= Number.MAX_SAFE_INTEGER
        ? "Document revision limit reached."
        : undefined);
  return {
    document,
    profile,
    byType,
    types,
    junctionKinds,
    candidateId,
    globalReason,
    bpmnCheck: createBpmnConnectionCheck(document, profile),
  };
}

function checkPreparedCandidates(
  guidance: ReturnType<typeof prepareRelationshipGuidance>,
  edgeTypeId: string,
  sourceId: string,
  targetIds: string[],
  ports: RelationshipPorts,
): { targetId: string; allowed: boolean; reason?: string }[] {
  const { document, profile, byType, types, junctionKinds, candidateId } = guidance;
  const type = types.get(edgeTypeId);
  const source = findEntry(document.entities, sourceId);
  const globalReason =
    guidance.globalReason ??
    (!type
      ? "Relationship type is unavailable."
      : !source
        ? "Source entity does not exist."
        : undefined);
  if (globalReason || !type || !source)
    return targetIds.map((targetId) => ({ targetId, allowed: false, reason: globalReason }));
  const typed = byType.get(edgeTypeId) ?? [];
  const outgoingCount = typed.filter((item) => item.sourceId === sourceId).length;
  const parallelTargets = new Set(
    typed
      .filter((item) => item.sourceId === sourceId)
      .map((item) =>
        relationshipKey(item.targetId, item.sourcePortId ?? "", item.targetPortId ?? ""),
      ),
  );
  if (type.universalKind === "is-the-same")
    for (const item of typed)
      if (item.targetId === sourceId)
        parallelTargets.add(
          relationshipKey(item.sourceId, item.targetPortId ?? "", item.sourcePortId ?? ""),
        );
  const incoming = new Map<string, number>();
  for (const relationship of typed)
    incoming.set(relationship.targetId, (incoming.get(relationship.targetId) ?? 0) + 1);
  const topology = profile.constraints
    .filter((rule) => rule.edgeTypes.includes(edgeTypeId))
    .map((rule) => {
      const reverse = new Map<string, string[]>();
      const parentCounts = new Map<string, number>();
      for (const relationship of rule.edgeTypes.flatMap((id) => byType.get(id) ?? [])) {
        const entries = reverse.get(relationship.targetId) ?? [];
        entries.push(relationship.sourceId);
        reverse.set(relationship.targetId, entries);
        parentCounts.set(relationship.targetId, (parentCounts.get(relationship.targetId) ?? 0) + 1);
      }
      const ancestors = new Set<string>([sourceId]);
      const queue = [sourceId];
      for (let index = 0; index < queue.length; index++)
        for (const predecessor of reverse.get(queue[index]) ?? []) {
          if (!ancestors.has(predecessor)) {
            ancestors.add(predecessor);
            queue.push(predecessor);
          }
        }
      return { kind: rule.kind, ancestors, parentCounts };
    });
  const properties = Object.fromEntries(
    Object.entries(type.properties ?? {})
      .filter(([, spec]) => spec.default !== undefined)
      .map(([key, spec]) => [key, spec.default!]),
  );
  return targetIds.map((targetId) => {
    const target = findEntry(document.entities, targetId);
    if (!target) return { targetId, allowed: false, reason: "Target entity does not exist." };
    const issues: Diagnostic[] = [];
    const candidate: Relationship = {
      id: candidateId,
      type: edgeTypeId,
      sourceId,
      targetId,
      ...ports,
      properties,
    };
    checkRelationship(candidate, type, source.type, target.type, (issue) => issues.push(issue));
    checkPorts(candidate, source, target, (issue) => issues.push(issue));
    let reason: string | undefined = issues[0]?.message;
    if (!reason) reason = guidance.bpmnCheck(edgeTypeId, sourceId, targetId);
    if (
      !reason &&
      !type.allowParallel &&
      parallelTargets.has(
        relationshipKey(targetId, ports.sourcePortId ?? "", ports.targetPortId ?? ""),
      )
    )
      reason = "A relationship of this type already connects these endpoints.";
    if (!reason && type.maxOutgoing !== undefined && outgoingCount >= type.maxOutgoing)
      reason = `At most ${type.maxOutgoing} outgoing relationships of this type are allowed`;
    if (
      !reason &&
      type.maxIncoming !== undefined &&
      (incoming.get(targetId) ?? 0) >= type.maxIncoming
    )
      reason = `At most ${type.maxIncoming} incoming relationships of this type are allowed`;
    for (const rule of topology) {
      if (!reason && rule.kind === "forest" && (rule.parentCounts.get(targetId) ?? 0) > 0)
        reason = "A node can have at most one parent in a forest";
      if (!reason && rule.ancestors.has(targetId))
        reason = "These relationships would form a directed cycle";
    }
    if (
      !reason &&
      !type.universalKind &&
      (type.singleOwner || junctionKinds.has(source.type) || junctionKinds.has(target.type))
    ) {
      const next = {
        ...document,
        relationships: { ...document.relationships, [candidateId]: candidate },
      };
      const extra: Diagnostic[] = [];
      checkJunctions(next, profile, (issue) => extra.push(issue));
      checkOwnership(next, profile, (issue) => extra.push(issue));
      reason = extra.find((issue) => issue.severity === "error")?.message;
    }
    return { targetId, allowed: !reason, ...(reason ? { reason } : {}) };
  });
}

/** Indexed endpoint/graph guidance. Preview and commit also validate the prospective property payload. */
function relationshipGuidanceDocument(
  document: ModelDocument,
  profile: Profile,
  ids: readonly string[],
): ModelDocument {
  const pointers = projectRequestedRelationObjects({ ...document, profile }, ids);
  return pointers.length
    ? {
        ...document,
        entities: {
          ...document.entities,
          ...Object.fromEntries(pointers.map((entity) => [entity.id, entity])),
        },
      }
    : document;
}

export function checkRelationshipCandidates(
  document: ModelDocument,
  profile: Profile,
  edgeTypeId: string,
  sourceId: string,
  targetIds = Object.keys(document.entities),
  ports: RelationshipPorts = {},
): { targetId: string; allowed: boolean; reason?: string }[] {
  return checkPreparedCandidates(
    prepareRelationshipGuidance(
      relationshipGuidanceDocument(document, profile, [sourceId, ...targetIds]),
      profile,
    ),
    edgeTypeId,
    sourceId,
    targetIds,
    ports,
  );
}

/** Find types and orientations for an endpoint pair before collecting relationship properties. */
export function relationshipOptions(
  document: ModelDocument,
  profile: Profile,
  sourceId: string,
  targetId: string,
  ports: RelationshipPorts = {},
): RelationshipOption[] {
  const guidance = prepareRelationshipGuidance(
    relationshipGuidanceDocument(document, profile, [sourceId, targetId]),
    profile,
  );
  const options: RelationshipOption[] = [];
  const reversedPorts = { sourcePortId: ports.targetPortId, targetPortId: ports.sourcePortId };
  const identicalEnds = sourceId === targetId && ports.sourcePortId === ports.targetPortId;
  for (const type of profile.edgeTypes) {
    if (isLegacyStructreeType(type) || isRetiredDotLocalType(type)) continue;
    const requiredProperties = Object.fromEntries(
      Object.entries(type.properties ?? {}).filter(
        ([, spec]) => spec.required && spec.default === undefined,
      ),
    );
    const forward = checkPreparedCandidates(guidance, type.id, sourceId, [targetId], ports)[0]
      .allowed;
    if (forward) options.push({ typeId: type.id, direction: "forward", requiredProperties });
    if (
      identicalEnds ||
      (forward && (type.universalKind === "relates" || type.universalKind === "is-the-same"))
    )
      continue;
    const reverse = checkPreparedCandidates(
      guidance,
      type.id,
      targetId,
      [sourceId],
      reversedPorts,
    )[0].allowed;
    if (reverse) options.push({ typeId: type.id, direction: "reverse", requiredProperties });
  }
  return options;
}
