import { GEdge, GGraph, type GModelElement, GNode, GPort } from "@eclipse-glsp/graph";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import { containerRelationOwner } from "../container-membership.js";
import {
  bodiesOverlap,
  ContainerOccurrenceIndex,
  isContainedMembershipEdge,
  isContainerType,
  membershipConnectors,
  orderedViewNodes,
  viewGroupFrames,
} from "../container-presentation.js";
import type { DiagramDisplayOptions, DiagramView, ModelSnapshot, Profile } from "../contracts.js";
import { edgeAppearance } from "../edge-appearance.js";
import { edgeLabelOccurrenceId } from "../edge-label-endpoints.js";
import { resolveEdgeLabelGeometry } from "../edge-label-geometry.js";
import { effectiveLabelAppearance } from "../edge-labels.js";
import {
  embeddedContentDescriptor,
  embeddedContentRevision,
  structreeMarkdownOverride,
} from "../embedded-content/catalog.js";
import { memoryContentSource } from "../memory-content.js";
import { isDfdDataFlow } from "../packs/dfd.js";
import { portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import {
  ALL_VIEW_ID,
  entityCaption,
  GENERAL_VIEW_TYPE_ID,
  referencedViewName,
} from "../projections.js";
import { isRelationObjectType, relationObjectId } from "../relation-object-identity.js";
import { effectiveSlotDisplay } from "../slot-presentation.js";
import { structreeStatus } from "../structree-appearance.js";
import { referencedViewPreview } from "../svg-preview.js";
import { allowsNodeType } from "../view-eligibility.js";
import { isDynamicViewReference } from "../view-kind.js";
import {
  edgeTypeForView,
  nodeTypeForView,
  presentationMode,
  viewRepresentation,
} from "../view-representation.js";
import {
  edgeKey,
  edgeType,
  endpointKey,
  nodeKey,
  nodeType,
  PORT_TYPE,
  portKey,
  SMOOTH_ROUTER,
} from "./wire.js";

/** View-scoped presentation cache. Source object identity invalidates semantic
 * content; resolved geometry also captures changes to neighboring port sides. */
export class DiagramProjectionCache {
  readonly elements = new Map<
    string,
    { object: object; type: object; geometry: string; element: GModelElement }
  >();
}

export function projectDiagram(
  snapshot: ModelSnapshot,
  view: DiagramView,
  profile: Profile,
  cache?: DiagramProjectionCache,
  display: DiagramDisplayOptions = {},
): GGraph {
  const { document, checksum } = snapshot;
  let contentRevision: string | undefined;
  const graph = GGraph.builder()
    .id(`view:${view.id}`)
    .addArgs({
      modelId: document.id,
      viewId: view.id,
      viewTypeId: view.viewTypeId ?? GENERAL_VIEW_TYPE_ID,
      all: view.id === ALL_VIEW_ID,
      domainRevision: document.revision,
      checksum,
      ...(snapshot.projectionGeneration === undefined
        ? {}
        : { projectionGeneration: snapshot.projectionGeneration }),
      ...(snapshot.projectionEpoch === undefined
        ? {}
        : { projectionEpoch: snapshot.projectionEpoch }),
    });
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const labelGeometry = resolveEdgeLabelGeometry(document, profile, view, display);
  const relationType = profile.nodeTypes.find((type) => isRelationObjectType(type, profile.id));
  const labelNodes = new Map<string, string>();
  for (const [nodeId, edgeId] of labelGeometry.bindings)
    if (!labelNodes.has(edgeId)) labelNodes.set(edgeId, nodeId);
  if (
    relationType &&
    allowsNodeType(profile, view.viewTypeId ?? GENERAL_VIEW_TYPE_ID, relationType.id)
  )
    for (const edge of Object.values(view.edges)) {
      if (labelNodes.has(edge.id)) continue;
      const id =
        view.id === ALL_VIEW_ID
          ? relationObjectId(edge.relationshipId)
          : edgeLabelOccurrenceId(edge.id);
      if (!view.nodes[id] && !view.edges[id]) labelNodes.set(edge.id, id);
    }
  const placedPorts = portsForView(document, profile, view, display);
  const retained = new Set<string>();
  const containerIndex = new ContainerOccurrenceIndex(document, profile, view);
  const containers = containerIndex.facts;
  const frames = viewGroupFrames(document, profile, view, display, undefined, {
    index: containerIndex,
  });
  const hasMember = (ownerId: string, memberId: string) =>
    frames.get(ownerId)?.directMembers.includes(memberId) === true;
  const ownedEntities = new Set(
    [...containers.members.values()].flatMap((members) => [...members]),
  );
  const unownedOccurrences = Object.values(view.nodes)
    .filter((node) => !ownedEntities.has(node.entityId))
    .map((node) => node.id);
  // Repeated occurrences of one referenced view reuse one rendered target scene.
  const viewPreviews = new Map<string, ReturnType<typeof referencedViewPreview>>();
  for (const occurrence of Object.values(view.edges)) {
    const relation = document.relationships[occurrence.relationshipId];
    const sourceType = edgeTypes.get(relation?.type);
    if (!relation || !sourceType) continue;
    const type = edgeTypeForView(sourceType, display, relation);
    const cacheKey = edgeKey(occurrence.id);
    retained.add(cacheKey);
    const sourceId = endpointKey(
      occurrence.sourceOccurrenceId,
      effectiveSlotDisplay(display, relation.sourceId) === "collapsed"
        ? undefined
        : relation.sourcePortId,
    );
    const targetId = endpointKey(
      occurrence.targetOccurrenceId,
      effectiveSlotDisplay(display, relation.targetId) === "collapsed"
        ? undefined
        : relation.targetPortId,
    );
    const routing = effectiveEdgeRouting(occurrence, view.layout);
    const membershipOwner = containerRelationOwner(
      sourceType,
      relation,
      profile.id,
      containers.containers.has(relation.sourceId),
    );
    const membershipHidden = isContainedMembershipEdge(
      occurrence.sourceOccurrenceId,
      occurrence.targetOccurrenceId,
      membershipOwner,
      hasMember,
    );
    const labelEndpoint = labelNodes.get(occurrence.id);
    const label = effectiveLabelAppearance(occurrence.labelAppearance, view.layout);
    const geometry = JSON.stringify([
      occurrence,
      routing,
      view.layout?.caption,
      label.position,
      label.alignment,
      label.background,
      presentationMode(display),
      profile.id,
      sourceId,
      targetId,
      membershipOwner,
      membershipHidden,
      labelEndpoint,
    ]);
    const cached = cache?.elements.get(cacheKey);
    if (cached?.object === relation && cached.type === sourceType && cached.geometry === geometry) {
      graph.add(cached.element);
      continue;
    }
    const caption = (key: string): string => {
      const value = relation.properties[key];
      return typeof value === "string" || typeof value === "number" ? String(value) : "";
    };
    const semanticCaption = type.universalKind === "custom" || isDfdDataFlow(type, profile.id);
    const mappedCaption =
      type.sourceKind === "dot-local" &&
      type.systemId === "safe" &&
      relation.properties.safeModeledEdge === type.localTypeId;
    const relationshipLabel = labelGeometry.captions.get(occurrence.id) ?? "";
    const edge = GEdge.builder()
      .id(edgeKey(occurrence.id))
      .type(edgeType(type.id))
      .sourceId(sourceId)
      .targetId(targetId)
      .routerKind(SMOOTH_ROUTER)
      .addRoutingPoints(occurrence.routingPoints ?? [])
      .addArgs({
        occurrenceId: occurrence.id,
        relationshipId: relation.id,
        ...edgeAppearance(type, relation.properties),
        sourcePortId: relation.sourcePortId ?? "",
        targetPortId: relation.targetPortId ?? "",
        representation: viewRepresentation(display),
        presentationMode: presentationMode(display),
        semanticSystemId: sourceType.systemId ?? profile.id,
        systemId: type.systemId ?? "",
        universalKind: type.universalKind ?? "",
        label:
          semanticCaption || mappedCaption
            ? relationshipLabel || type.label
            : (relation.label ?? type.label),
        typeLabel: type.label,
        relationshipLabel,
        effectiveRouting: routing,
        ...(labelEndpoint ? { edgeLabelEndpoint: nodeKey(labelEndpoint) } : {}),
        ...(membershipOwner ? { membershipOwner, membershipHidden } : {}),
        ...(occurrence.routing === undefined ? {} : { routing: occurrence.routing }),
        routeMode: occurrence.routeMode ?? "",
        ...(occurrence.labelPlacement
          ? {
              labelSegment: occurrence.labelPlacement.segment,
              labelRatio: occurrence.labelPlacement.ratio,
              labelOffset: occurrence.labelPlacement.offset,
              ...(occurrence.labelPlacement.basis === undefined
                ? {}
                : { labelBasis: occurrence.labelPlacement.basis }),
            }
          : {}),
        ...(label.mode ? { labelMode: label.mode } : {}),
        ...(label.position ? { labelPosition: label.position } : {}),
        ...(label.alignment ? { labelAlignment: label.alignment } : {}),
        ...(label.background ? { labelBackground: label.background } : {}),
        sourceMultiplicity: caption("sourceMultiplicity"),
        targetMultiplicity: caption("targetMultiplicity"),
        influenceStrength: caption("influenceStrength"),
      })
      .build();
    cache?.elements.set(cacheKey, { object: relation, type: sourceType, geometry, element: edge });
    graph.add(edge);
  }
  for (const occurrence of orderedViewNodes(document, profile, view, frames, containerIndex)) {
    if (labelGeometry.bindings.has(occurrence.id)) continue;
    const entity = document.entities[occurrence.entityId];
    const sourceType = nodeTypes.get(entity?.type);
    if (!entity || !sourceType) continue;
    const type = nodeTypeForView(sourceType, display, entity);
    const referencedViewId =
      type.special === "view" && typeof entity.properties.viewId === "string"
        ? entity.properties.viewId
        : "";
    const destination = type.special === "view" ? (referencedViewName(document, entity) ?? "") : "";
    const systemId = type.systemId ?? profile.id;
    const ports = placedPorts.get(occurrence.id) ?? [];
    const slotDisplay = effectiveSlotDisplay(display, entity.id);
    const dynamicView = isDynamicViewReference(document, entity, sourceType);
    const memory = memoryContentSource(entity, sourceType, profile.id);
    const content = embeddedContentDescriptor(entity, sourceType, profile.id);
    const embeddedKind =
      sourceType.special === "view" ? "view" : content ? (memory ? "memory" : "content") : "";
    const embedded =
      !!embeddedKind &&
      (structreeMarkdownOverride(content, view.layout?.structreeMarkdown) ??
        view.nodeHints?.[occurrence.id]?.viewReferenceDisplay) === "embed";
    const contentVersion =
      embedded && content ? (contentRevision ??= embeddedContentRevision(document)) : "";
    let preview: ReturnType<typeof referencedViewPreview> | undefined;
    if (embedded && embeddedKind === "view") {
      preview = viewPreviews.get(entity.id);
      if (!preview) {
        preview = referencedViewPreview(snapshot, profile, view.id, entity);
        viewPreviews.set(entity.id, preview);
      }
    }
    const container = containers.containers.has(entity.id) || embedded;
    const frame = frames.get(occurrence.id);
    const groupFrameHeader = frame
      ? JSON.stringify({
          ...frame.header,
          x: frame.header.x - occurrence.x,
          y: frame.header.y - occurrence.y,
        })
      : "";
    const groupFrameMembers = frame ? JSON.stringify(frame.effectiveMembers) : "";
    const nativeContainer = isContainerType(sourceType, profile.id);
    const frameTitle =
      container && !entity.label ? entityCaption(entity, type, document) : undefined;
    const containerGeometricCandidates = nativeContainer
      ? JSON.stringify(unownedOccurrences.filter((id) => id !== occurrence.id))
      : "";
    const containerLinks = container
      ? JSON.stringify([...(containers.links.get(entity.id) ?? [])])
      : "";
    const memberIds = container ? containerIndex.members(occurrence.id) : [];
    const containerMembers = container ? JSON.stringify(memberIds) : "";
    const embeddedMemberBottom =
      embedded && memberIds.length
        ? Math.max(
            0,
            ...memberIds
              .map((id) => view.nodes[id]!)
              .filter((member) => bodiesOverlap(occurrence, member))
              .map((member) => member.y + member.height - occurrence.y),
          )
        : 0;
    const containerMoveMembers = container
      ? JSON.stringify(containerIndex.movement(occurrence.id))
      : "";
    const showMembership = container && view.nodeHints?.[occurrence.id]?.showMembership === true;
    const membershipRail =
      systemId === "bpmn" && ["participant", "lane"].includes(type.localTypeId ?? type.id);
    const membershipGeometry = showMembership
      ? JSON.stringify(
          membershipConnectors(
            occurrence,
            memberIds.map((id) => view.nodes[id]),
            membershipRail,
          ),
        )
      : "";
    const cacheKey = nodeKey(occurrence.id);
    retained.add(cacheKey);
    const portHints = view.nodeHints?.[occurrence.id]?.ports;
    const geometry = JSON.stringify([
      occurrence,
      ports,
      portHints,
      destination,
      systemId,
      slotDisplay,
      dynamicView,
      presentationMode(display),
      embedded,
      embeddedKind,
      memory?.checksum,
      contentVersion,
      preview,
      containerLinks,
      containerMembers,
      containerMoveMembers,
      showMembership,
      membershipGeometry,
      embeddedMemberBottom,
      nativeContainer,
      groupFrameHeader,
      groupFrameMembers,
      containerGeometricCandidates,
      frameTitle,
    ]);
    const cached = cache?.elements.get(cacheKey);
    if (cached?.object === entity && cached.type === sourceType && cached.geometry === geometry) {
      graph.add(cached.element);
      continue;
    }
    const node = GNode.builder()
      .id(nodeKey(occurrence.id))
      .type(nodeType(type.id))
      .position(occurrence.x, occurrence.y)
      .size(occurrence.width, occurrence.height)
      .addArgs({
        occurrenceId: occurrence.id,
        entityId: entity.id,
        label: entity.label,
        hasNamedSlots: !!entity.ports?.length,
        slotDisplay,
        dynamicView,
        container,
        containerLinks,
        containerMembers,
        containerMoveMembers,
        embedded,
        showMembership,
        membershipRail,
        membershipGeometry,
        nativeContainer,
        groupFrame: !!frame,
        groupFrameHeader,
        groupFrameMembers,
        containerGeometricCandidates,
        ...(frameTitle ? { frameTitle } : {}),
        ...(embedded ? { embeddedKind } : {}),
        ...(contentVersion ? { contentVersion } : {}),
        ...(embeddedMemberBottom ? { embeddedMemberBottom } : {}),
        ...(memory ? { sourceChecksum: memory.checksum } : {}),
        ...(preview
          ? {
              embedHref: preview.href ?? "",
              embedCaption: preview.caption,
              embedState: preview.state,
            }
          : {}),
        representation: viewRepresentation(display),
        presentationMode: presentationMode(display),
        semanticSystemId: sourceType.systemId ?? profile.id,
        typeLabel: type.label,
        shape: type.shape,
        color: type.color,
        fill: type.fill ?? "",
        group: type.group ?? "",
        icon: type.icon ?? "",
        junction: type.junction ?? "",
        systemId,
        localTypeId: type.localTypeId ?? type.id,
        sourceKind: type.sourceKind ?? "",
        ...(/^(safe|safe-core|safe-ai)$/.test(systemId)
          ? {
              notationProperties: JSON.stringify({
                kind: entity.properties.kind,
                operatingModel: entity.properties.operatingModel,
              }),
            }
          : {}),
        ...(systemId === "bpmn" ? { bpmnProperties: JSON.stringify(entity.properties) } : {}),
        special: type.special ?? "",
        viewId: referencedViewId,
        referencedModelId:
          type.special === "view" ? (entity.properties.modelId ?? document.id) : "",
        referencedViewName: destination,
        annotationText:
          type.special === "annotation" && typeof entity.properties.text === "string"
            ? entity.properties.text
            : "",
        status:
          structreeStatus(type, entity.properties) ??
          (typeof entity.properties.status === "string" ? entity.properties.status : ""),
      });
    const portById = new Map(ports.map((port) => [port.id, port]));
    for (const [schemaOrder, tab] of portTabs(ports, occurrence).entries()) {
      const port = portById.get(tab.id)!;
      node.add(
        GPort.builder()
          .id(portKey(occurrence.id, port.id))
          .type(PORT_TYPE)
          .position(tab.x, tab.y)
          .size(tab.width, tab.height)
          .addArgs({
            entityId: entity.id,
            occurrenceId: occurrence.id,
            portId: port.id,
            label: port.label,
            direction: port.direction,
            side: port.side,
            property: port.property ?? "",
            layoutSide: portHints?.[port.id]?.side ?? "auto",
            ...(portHints?.[port.id]?.offset === undefined
              ? {}
              : { layoutOffset: portHints[port.id].offset }),
            namedTab: true,
            schemaOrder,
            attachmentOffset: tab.attachmentOffset,
            crowded: tab.crowded,
            tabLeader: JSON.stringify(tab.leader ?? []),
            edgeTypes: port.edgeTypes ? JSON.stringify(port.edgeTypes) : "",
            color: type.color,
          })
          .build(),
      );
    }
    const element = node.build();
    cache?.elements.set(cacheKey, { object: entity, type: sourceType, geometry, element });
    graph.add(element);
  }
  // These connectable projections have no card body. Only a newly used label
  // is persisted as a relation occurrence by the guarded endpoint resolver.
  const anchoredNodes = new Map(labelGeometry.bindings);
  for (const [edgeId, nodeId] of labelNodes) anchoredNodes.set(nodeId, edgeId);
  if (relationType)
    for (const [id, edgeId] of anchoredNodes) {
      const occurrence = view.edges[edgeId],
        relation = occurrence && document.relationships[occurrence.relationshipId];
      const bounds = labelGeometry.anchors.get(edgeId);
      if (!relation || !bounds) continue;
      const fallback = view.nodes[id] ?? bounds;
      const cacheKey = nodeKey(id),
        type = nodeTypeForView(relationType, display);
      retained.add(cacheKey);
      const hasCaption = !!labelGeometry.captions.get(edgeId)?.trim();
      const geometry = JSON.stringify([
        bounds,
        fallback,
        edgeId,
        hasCaption,
        presentationMode(display),
      ]);
      const cached = cache?.elements.get(cacheKey);
      if (
        cached?.object === relation &&
        cached.type === relationType &&
        cached.geometry === geometry
      ) {
        graph.add(cached.element);
        continue;
      }
      const node = GNode.builder()
        .id(cacheKey)
        .type(nodeType(type.id))
        .position(bounds.x, bounds.y)
        .size(bounds.width, bounds.height)
        .addArgs({
          occurrenceId: id,
          entityId: relationObjectId(relation.id),
          label: relation.label ?? "",
          edgeLabelAnchor: true,
          edgeOccurrenceId: edgeId,
          edgeLabelVirtual: !view.nodes[id],
          edgeLabelHasCaption: hasCaption,
          edgeLabelFallbackX: fallback.x,
          edgeLabelFallbackY: fallback.y,
          edgeLabelFallbackWidth: fallback.width,
          edgeLabelFallbackHeight: fallback.height,
          shape: "rect",
          systemId: type.systemId ?? "universal",
          localTypeId: type.localTypeId ?? "relation",
          typeLabel: relationType.label,
          representation: viewRepresentation(display),
          presentationMode: presentationMode(display),
        })
        .build();
      cache?.elements.set(cacheKey, {
        object: relation,
        type: relationType,
        geometry,
        element: node,
      });
      graph.add(node);
    }
  if (cache)
    for (const key of cache.elements.keys()) if (!retained.has(key)) cache.elements.delete(key);
  const result = graph.build();
  // A frame's fill belongs behind relationships; member cards stay above them.
  result.children?.sort(
    (a, b) => Number(b.args?.groupFrame === true) - Number(a.args?.groupFrame === true),
  );
  return result;
}
