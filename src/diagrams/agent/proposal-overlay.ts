import type {
  ChangeSet,
  DiagramView,
  ModelDocument,
  ModelSnapshot,
  Operation,
  PreparedChange,
  PreparedChangeDetails,
  PreparedChangeReadOptions,
  PreviewResult,
  Profile,
  ViewProjection,
} from "../contracts.js";
import { preparedDigest, preparedValidationDigest } from "../prepared-changes.js";
import { entityCaption, projectView, viewRelationshipCaption } from "../projections.js";
import { viewReferenceAddress } from "../view-references.js";
import type {
  AgentOverlayChange,
  AgentOverlayEdge,
  AgentOverlayNode,
  AgentOverlayScene,
  AgentProposalOverlayCapture,
  AgentProposalOverlayView,
} from "./proposal-overlay-contracts.js";

const MAX_CAPTURE_BYTES = 96 * 1024;
const MAX_VIEWS = 256;
const MAX_SCENES = 8;
const MAX_MODEL_ITEMS = 50_000;
const MAX_NODES = 80;
const MAX_EDGES = 120;
const MAX_CHANGES = 128;
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const different = (a: unknown, b: unknown) =>
  preparedDigest(a ?? null) !== preparedDigest(b ?? null);
const fields = (a: object | undefined, b: object | undefined): string[] =>
  a && b
    ? [...new Set([...Object.keys(a), ...Object.keys(b)])]
        .filter((key) =>
          different((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
        )
        .slice(0, 16)
    : [];
const action = (before: unknown, after: unknown): "added" | "changed" | "removed" =>
  !before ? "added" : !after ? "removed" : "changed";
const reference = ({ summary: _summary, ...identity }: PreparedChange) => preparedDigest(identity);

export interface AgentOverlaySource {
  getPreparedChange(
    modelId: string,
    changeSetId: string,
    options?: PreparedChangeReadOptions,
  ): Promise<PreparedChangeDetails>;
  getModel(modelId: string): Promise<ModelSnapshot>;
  preview?(modelId: string, change: ChangeSet): Promise<PreviewResult>;
  getModelProfile?(document: ModelDocument): Profile;
}

function unavailable(
  prepared: PreparedChange,
  code: string,
  message: string,
): AgentProposalOverlayCapture {
  return {
    version: 1,
    status: "unavailable",
    capturedAt: new Date().toISOString(),
    baseRevision: prepared.expectedRevision,
    baseChecksum: prepared.expectedChecksum,
    proposedRevision: prepared.proposedRevision,
    proposedChecksum: prepared.proposedChecksum,
    operationsDigest: prepared.operationsDigest,
    views: [],
    totalAffectedViews: 0,
    omittedViews: 0,
    notices: [],
    error: { code, message },
  };
}

/** Read the complete native intent. No partial operation page is ever simulated. */
async function operationsFor(
  source: AgentOverlaySource,
  prepared: PreparedChange,
): Promise<Operation[]> {
  const operations: Operation[] = [];
  while (operations.length < prepared.summary.operationCount) {
    const details = await source.getPreparedChange(prepared.modelId, prepared.id, {
      includeOperations: true,
      offset: operations.length,
      limit: 256,
      maxBytes: 128 * 1024,
    });
    if (reference(details.changeSet) !== reference(prepared))
      throw new Error("The native prepared identity changed while its operations were being read.");
    if (
      !details.operations?.length ||
      details.page?.offset !== operations.length ||
      details.page.total !== prepared.summary.operationCount ||
      details.page.oversizedOperation
    )
      throw new Error(
        "The exact operation pages exceed the overlay budget or are incomplete. Use the native prepared review.",
      );
    operations.push(...details.operations);
    if (
      operations.length > 256 ||
      operations.length > prepared.summary.operationCount ||
      bytes(operations) > 1024 * 1024
    )
      throw new Error(
        "The exact operation batch exceeds the overlay budget. Use the native prepared review.",
      );
    if (
      operations.length < prepared.summary.operationCount &&
      details.page.nextOffset !== operations.length
    )
      throw new Error("The exact operation pages are not contiguous. No overlay was generated.");
  }
  return operations;
}

function projected(
  document: ModelDocument,
  profile: Profile,
  id: string,
): ViewProjection | undefined {
  return id === "@all" || Object.hasOwn(document.views, id)
    ? projectView(document, profile, id)
    : undefined;
}
function node(
  document: ModelDocument,
  profile: Profile,
  view: ViewProjection,
  id: string,
): AgentOverlayNode | undefined {
  const occurrence = view.nodes[id];
  if (!occurrence) return;
  const entity = document.entities[occurrence.entityId];
  return {
    id,
    sourceId: occurrence.entityId,
    label: (entity
      ? entityCaption(
          entity,
          profile.nodeTypes.find((type) => type.id === entity.type),
          document,
        )
      : occurrence.entityId
    ).slice(0, 200),
    x: occurrence.x,
    y: occurrence.y,
    width: occurrence.width,
    height: occurrence.height,
  };
}
function edge(
  document: ModelDocument,
  profile: Profile,
  view: ViewProjection,
  id: string,
): AgentOverlayEdge | undefined {
  const occurrence = view.edges[id];
  if (!occurrence) return;
  const source = view.nodes[occurrence.sourceOccurrenceId],
    target = view.nodes[occurrence.targetOccurrenceId];
  if (!source || !target) return;
  const relationship = document.relationships[occurrence.relationshipId];
  return {
    id,
    sourceId: occurrence.relationshipId,
    label: (relationship
      ? viewRelationshipCaption(
          relationship,
          profile.edgeTypes.find((type) => type.id === relationship.type),
          profile.id,
          occurrence.labelAppearance?.mode ?? view.layout?.caption,
        )
      : occurrence.relationshipId
    ).slice(0, 200),
    points: [
      { x: source.x + source.width / 2, y: source.y + source.height / 2 },
      ...(occurrence.routingPoints ?? []).slice(0, 32),
      { x: target.x + target.width / 2, y: target.y + target.height / 2 },
    ],
  };
}
function nodeValue(
  document: ModelDocument,
  view: ViewProjection | undefined,
  id: string,
  visual?: AgentOverlayNode,
  embeddedReference?: string,
) {
  const occurrence = view?.nodes[id];
  return (
    occurrence && {
      occurrence,
      source: document.entities[occurrence.entityId],
      hint: view?.nodeHints?.[id],
      label: visual?.label,
      cardTypes: usedCardTypes(document, document.entities[occurrence.entityId]),
      embeddedReference,
    }
  );
}
function edgeValue(
  document: ModelDocument,
  view: ViewProjection | undefined,
  id: string,
  visual?: AgentOverlayEdge,
) {
  const occurrence = view?.edges[id];
  return (
    occurrence && {
      occurrence,
      source: document.relationships[occurrence.relationshipId],
      geometry: visual?.points,
      label: visual?.label,
      cardTypes: usedCardTypes(document, document.relationships[occurrence.relationshipId]),
    }
  );
}
function usedCardTypes(
  document: ModelDocument,
  source: { flex?: Array<{ type: string }> } | undefined,
) {
  return source?.flex?.length
    ? Object.fromEntries(
        source.flex.map((card) => [card.type, document.flexCardTypes?.[card.type]]),
      )
    : undefined;
}
/** Embedded references draw one level. Do not follow a preview contained in that preview. */
function embeddedReferenceContent(
  document: ModelDocument,
  profile: Profile,
  view: ViewProjection | undefined,
  id: string,
  cache: Map<string, string>,
): string | undefined {
  const occurrence = view?.nodes[id],
    entity = occurrence && document.entities[occurrence.entityId];
  if (
    !entity ||
    view?.nodeHints?.[id]?.viewReferenceDisplay !== "embed" ||
    !profile.nodeTypes.some((type) => type.id === entity.type && type.special === "view")
  )
    return;
  const address = viewReferenceAddress(entity, document.id);
  if (!address || address.modelId !== document.id) return;
  if (address.viewId === view.id) return "self-reference";
  const known = cache.get(address.viewId);
  if (known) return known;
  const target = projected(document, profile, address.viewId);
  const digest = preparedDigest(
    target
      ? {
          name: target.name,
          viewTypeId: target.viewTypeId,
          layout: target.layout,
          nodes: Object.values(target.nodes).map((item) => ({
            occurrence: item,
            source: document.entities[item.entityId],
            label: node(document, profile, target, item.id)?.label,
            cardTypes: usedCardTypes(document, document.entities[item.entityId]),
          })),
          edges: Object.values(target.edges).map((item) => ({
            occurrence: item,
            source: document.relationships[item.relationshipId],
            label: edge(document, profile, target, item.id)?.label,
            cardTypes: usedCardTypes(document, document.relationships[item.relationshipId]),
          })),
        }
      : null,
  );
  cache.set(address.viewId, digest);
  return digest;
}
function viewSettings(view: DiagramView | undefined) {
  if (!view) return;
  const { nodes: _nodes, edges: _edges, nodeHints: _hints, ...settings } = view;
  return settings;
}
function changedIds<T>(before: Record<string, T>, after: Record<string, T>): Set<string> {
  return new Set(
    [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((id) =>
      different(before[id], after[id]),
    ),
  );
}
function hiddenImpact(
  view: DiagramView | undefined,
  visible: ViewProjection | undefined,
  entities: ReadonlySet<string>,
  relationships: ReadonlySet<string>,
): Set<string> {
  const found = new Set<string>();
  if (!view) return found;
  for (const occurrence of Object.values(view.nodes))
    if (entities.has(occurrence.entityId) && !visible?.nodes[occurrence.id])
      found.add(`node:${occurrence.id}`);
  for (const occurrence of Object.values(view.edges))
    if (relationships.has(occurrence.relationshipId) && !visible?.edges[occurrence.id])
      found.add(`edge:${occurrence.id}`);
  return found;
}

function sceneFor(
  before: ModelDocument,
  profile: Profile,
  previous: ViewProjection | undefined,
  changes: AgentOverlayChange[],
): AgentOverlayScene {
  const focus = new Set(
    changes.filter((change) => change.kind === "node").map((change) => change.id),
  );
  for (const change of changes)
    if (change.kind === "edge") {
      const occurrence = previous?.edges[change.id];
      if (occurrence) {
        focus.add(occurrence.sourceOccurrenceId);
        focus.add(occurrence.targetOccurrenceId);
      }
    }
  const ids = Object.keys(previous?.nodes ?? {}).sort(
    (a, b) => Number(focus.has(b)) - Number(focus.has(a)) || a.localeCompare(b),
  );
  const nodes = previous
    ? ids.slice(0, MAX_NODES).map((id) => node(before, profile, previous, id)!)
    : [];
  const included = new Set(nodes.map((value) => value.id));
  const edgeIds = Object.values(previous?.edges ?? {})
    .filter(
      (value) => included.has(value.sourceOccurrenceId) && included.has(value.targetOccurrenceId),
    )
    .map((value) => value.id);
  const edges = previous
    ? edgeIds.slice(0, MAX_EDGES).map((id) => edge(before, profile, previous, id)!)
    : [];
  return {
    nodes,
    edges,
    changes: changes.slice(0, MAX_CHANGES),
    omittedNodes: ids.length - nodes.length,
    omittedEdges: Object.keys(previous?.edges ?? {}).length - edges.length,
    omittedChanges: changes.length - Math.min(changes.length, MAX_CHANGES),
  };
}

/** Diff native projected results, including every occurrence of changed shared objects. */
export function buildProposalOverlay(
  prepared: PreparedChange,
  before: ModelSnapshot,
  after: ModelSnapshot,
  profile: Profile,
  preferredViewId?: string,
): AgentProposalOverlayCapture {
  const itemCount = [before.document, after.document].reduce(
    (sum, document) =>
      sum +
      Object.keys(document.entities).length +
      Object.keys(document.relationships).length +
      Object.values(document.views).reduce(
        (total, view) =>
          total + 1 + Object.keys(view.nodes).length + Object.keys(view.edges).length,
        0,
      ),
    0,
  );
  if (itemCount > MAX_MODEL_ITEMS)
    return unavailable(
      prepared,
      "OVERLAY_MODEL_LIMIT",
      "This model exceeds the bounded overlay comparison budget. Inspect exact operations and shared-object usage through the source tools.",
    );
  const captured = unavailable(prepared, "", "");
  delete captured.error;
  captured.status = "ready";
  captured.notices = [
    "This is captured source geometry, not the current canvas. It never applies a change.",
    "Boxes show occurrence bounds. Lines use at most 32 saved bends and endpoint centers; automatic routing and notation-specific rendering are not reproduced.",
    "Labels are abbreviated to 200 characters. The native prepared review retains the exact operations.",
    "The affected-view list covers this model, including shared-object uses and direct embedded references. External referring models are not expanded.",
  ];
  const entityIds = changedIds(before.document.entities, after.document.entities);
  const relationshipIds = changedIds(before.document.relationships, after.document.relationships);
  const ids = [
    ...new Set([
      ...Object.keys(before.document.views),
      ...Object.keys(after.document.views),
      "@all",
    ]),
  ].sort(
    (a, b) =>
      Number(b === preferredViewId) - Number(a === preferredViewId) ||
      Number(a === "@all") - Number(b === "@all") ||
      a.localeCompare(b),
  );
  let scenes = 0;
  const beforeReferences = new Map<string, string>(),
    afterReferences = new Map<string, string>();
  for (const id of ids) {
    const previous = projected(before.document, profile, id),
      next = projected(after.document, profile, id);
    const changes: AgentOverlayChange[] = [];
    for (const nodeId of new Set([
      ...Object.keys(previous?.nodes ?? {}),
      ...Object.keys(next?.nodes ?? {}),
    ])) {
      const oldNode = previous && node(before.document, profile, previous, nodeId),
        newNode = next && node(after.document, profile, next, nodeId);
      const oldValue = nodeValue(
        before.document,
        previous,
        nodeId,
        oldNode,
        embeddedReferenceContent(before.document, profile, previous, nodeId, beforeReferences),
      );
      const newValue = nodeValue(
        after.document,
        next,
        nodeId,
        newNode,
        embeddedReferenceContent(after.document, profile, next, nodeId, afterReferences),
      );
      if (different(oldValue, newValue))
        changes.push({
          kind: "node",
          id: nodeId,
          action: action(oldNode, newNode),
          fields: fields(oldValue, newValue),
          ...(oldNode ? { before: oldNode } : {}),
          ...(newNode ? { after: newNode } : {}),
        });
    }
    for (const edgeId of new Set([
      ...Object.keys(previous?.edges ?? {}),
      ...Object.keys(next?.edges ?? {}),
    ])) {
      const oldEdge = previous && edge(before.document, profile, previous, edgeId),
        newEdge = next && edge(after.document, profile, next, edgeId);
      const oldValue = edgeValue(before.document, previous, edgeId, oldEdge),
        newValue = edgeValue(after.document, next, edgeId, newEdge);
      if (different(oldValue, newValue))
        changes.push({
          kind: "edge",
          id: edgeId,
          action: action(oldEdge, newEdge),
          fields: fields(oldValue, newValue),
          ...(oldEdge ? { before: oldEdge } : {}),
          ...(newEdge ? { after: newEdge } : {}),
        });
    }
    const hidden = new Set([
      ...hiddenImpact(before.document.views[id], previous, entityIds, relationshipIds),
      ...hiddenImpact(after.document.views[id], next, entityIds, relationshipIds),
    ]);
    const settingsChanged = different(viewSettings(previous), viewSettings(next));
    const rawChanged = different(before.document.views[id], after.document.views[id]);
    if (!changes.length && !hidden.size && !settingsChanged && !rawChanged) continue;
    captured.totalAffectedViews++;
    if (captured.views.length >= MAX_VIEWS) {
      captured.omittedViews++;
      continue;
    }
    const view: AgentProposalOverlayView = {
      id,
      name: (next?.name ?? previous?.name ?? id).slice(0, 200),
      action: action(previous, next),
      changedNodes: changes.filter((change) => change.kind === "node").length,
      changedEdges: changes.filter((change) => change.kind === "edge").length,
      hiddenChanges: hidden.size,
      settingsChanged,
    };
    captured.views.push(view);
    if (scenes < MAX_SCENES) {
      view.scene = sceneFor(before.document, profile, previous, changes);
      if (bytes(captured) > MAX_CAPTURE_BYTES - 1024) delete view.scene;
      else scenes++;
    }
  }
  while (bytes(captured) > MAX_CAPTURE_BYTES - 2048 && captured.views.some((view) => view.scene)) {
    const last = [...captured.views].reverse().find((view) => view.scene)!;
    delete last.scene;
  }
  while (bytes(captured) > MAX_CAPTURE_BYTES - 2048 && captured.views.length) captured.views.pop();
  captured.omittedViews = captured.totalAffectedViews - captured.views.length;
  if (captured.omittedViews)
    captured.notices.push(
      `${captured.omittedViews} affected views exceed the bounded view-list budget; this list is incomplete.`,
    );
  if (captured.views.some((view) => !view.scene))
    captured.notices.push(
      `Geometry is retained for at most ${MAX_SCENES} views within a 96 KiB capture budget. Other affected views remain listed.`,
    );
  if (captured.views.some((view) => view.hiddenChanges))
    captured.notices.push(
      "Changed occurrences hidden by a view type are counted, but cannot be drawn in that view.",
    );
  if (captured.views.some((view) => view.settingsChanged))
    captured.notices.push(
      "View settings are included in the affected list; this geometry layer does not reproduce notation or filter behavior.",
    );
  return captured;
}

/** Native preview is read-only; exact checksum equality rejects changed/query-dependent results. */
export async function capturePreparedOverlay(
  source: AgentOverlaySource,
  prepared: PreparedChange,
  preferredViewId?: string,
): Promise<AgentProposalOverlayCapture> {
  if (!source.preview || !source.getModelProfile)
    return unavailable(
      prepared,
      "OVERLAY_UNAVAILABLE",
      "This source does not expose a guarded native preview.",
    );
  try {
    const before = await source.getModel(prepared.modelId);
    if (
      before.document.revision !== prepared.expectedRevision ||
      before.checksum !== prepared.expectedChecksum
    )
      return unavailable(
        prepared,
        "OVERLAY_BASE_UNAVAILABLE",
        "The prepared base has already changed. A historical baseline was not captured; current source will not be substituted.",
      );
    const profile = source.getModelProfile(before.document);
    if (preparedValidationDigest(profile) !== prepared.validationDigest)
      return unavailable(
        prepared,
        "OVERLAY_PROFILE_CHANGED",
        "The validation profile differs from the prepared batch. Prepare a fresh change.",
      );
    const operations = await operationsFor(source, prepared);
    const preview = await source.preview(prepared.modelId, {
      expectedRevision: prepared.expectedRevision,
      expectedChecksum: prepared.expectedChecksum,
      operations,
    });
    if (
      !preview.valid ||
      !preview.snapshot ||
      preview.baseRevision !== prepared.expectedRevision ||
      preview.snapshot.document.revision !== prepared.proposedRevision ||
      preview.snapshot.checksum !== prepared.proposedChecksum
    )
      return unavailable(
        prepared,
        "OVERLAY_RESULT_MISMATCH",
        "The guarded native preview did not reproduce this exact prepared result. Dynamic source/query operations may need a fresh preparation; no approximate changes are shown.",
      );
    return buildProposalOverlay(prepared, before, preview.snapshot, profile, preferredViewId);
  } catch (error) {
    return unavailable(
      prepared,
      "OVERLAY_CAPTURE_FAILED",
      (error instanceof Error
        ? error.message
        : "The native prepared preview could not be captured."
      ).slice(0, 1000),
    );
  }
}
