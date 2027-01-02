import "./schema-runtime.js";
import { semanticEntityReference } from "../semantic-projection.js";
import { openCrossContext } from "./cross-context-ui.js";
import { openMermaidExport } from "./mermaid-export-ui.js";
import { downloadSvgExport } from "./svg-export-ui.js";
import { withExportSync } from "./working-export.js";
import "reflect-metadata";
import "@eclipse-glsp/client/css/glsp-sprotty.css";
import "./style.css";
import "./topbar.css";
import "./view-display-controls.css";
import { DeleteElementOperation } from "@eclipse-glsp/client";
import {
  PLANNING_SOURCE_TYPES,
  planningNativeKindForSourceType,
} from "../../subsystems/progress/planning/vocabulary.ts";
import { buildSemanticCatalog } from "../../subsystems/semantics/catalog.ts";
import type { AgentContext } from "../agent/contracts.js";
import { composeModelProfile, isLegacySafeSystem } from "../composition.js";
import { effectiveEdgeRouting, resolveConnectionPreferences } from "../connection-preferences.js";
import {
  resetAllEdgeDefaults,
  resetViewEdgeLabels,
  resetViewEdgeStyles,
} from "../connection-style-operations.js";
import { applyOperations, relationshipOptions } from "../domain.js";
import type { PlanningNodeCreateRequest } from "../dot-local/storage-contracts.js";
import type { CommittedModelProjectionBlock } from "../model-creation.js";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
import { isEstimationView } from "../packs/estimation.js";
import { isModelingView } from "../packs/modeling.js";
import { isPlanningView } from "../packs/planning.js";
import {
  type PlanningRelationsWrite,
  planningAttachOperations,
  planningAttachTaskOperations,
  planningCreateScopeViewOperations,
} from "../planning-operations.js";
import { projectModelStatements } from "../semantic-projection.js";
import { typeHelp } from "../type-help.js";
import { createAgentProposalOverlay } from "./agent-proposal-overlay.js";
import { createAgentSelectionDrag } from "./agent-selection-drag.js";
import { type AgentContextReference, createAgentWorkspace } from "./agent-workspace.js";
import { assertionDetails, openAssertionEditor } from "./assertion-ui.js";
import { chooseAutoEdge } from "./auto-edge-ui.js";
import { orthogonalPoints } from "./bend-gesture.js";
import {
  AUTO_CONNECTION_TYPE,
  type AutoConnectionRequest,
  type CanvasCallbacks,
  type ConnectedNodeRequest,
  canvasActions,
  createCanvas,
  type DiagramCanvas,
} from "./canvas.js";
import { filteredProjection } from "./canvas-filter.js";
import {
  bindCaptionPositionFields,
  bindCaptionPositionMode,
  CaptionPositionDraft,
  type CaptionPositionPreview,
  seedCaptionPosition,
} from "./caption-position-inspector.js";
import { confirmAction } from "./confirm-dialog.js";
import {
  type ConnectionSettingsAction,
  type ConnectionSettingsDraft,
  type ConnectionSettingsTarget,
  edgeCaptionOptions,
} from "./connection-settings-ui.js";
import type { CreationCounts } from "./creation-preview.js";
import { nodePreview, relationshipPreview } from "./diagram-preview.js";
import { configureDialogDate, formatDialogDate, withDialogDatePicker } from "./dialog-date.js";
import { createEditorActivityReporter } from "./editor-activity.js";
import { createEstimationCanvas, isEstimationCanvas } from "./estimation-canvas.js";
import { watchFieldInformation } from "./field-information.js";
import { snapNodePosition } from "./grid.js";
import { iconButton, plusIcon, searchIcon, svgIcon, trashIcon } from "./icons.js";
import { createUuid } from "./id.js";
import { pickIdentity } from "./identity-picker.js";
import {
  type IdentityChoice,
  identityDescription,
  localIdentityProvider,
} from "./identity-picker-model.js";
import { createIdleWorkQueue, type IdleWorkTask } from "./idle-work.js";
import {
  attachInformation,
  disposeInformation,
  hasPinnedInformation,
  informationButton,
  sectionHeading,
} from "./information-ui.js";
import { inspectorActionButton, inspectorActionRow } from "./inspector-actions.js";
import { InspectorAutosave } from "./inspector-autosave.js";
import { inspectorDisclosure, inspectorSection } from "./inspector-sections.js";
import { createLensCanvas, isLensCanvas, isLensView } from "./lens-canvas.js";
import { equalDraftValue, rebaseDraftValue } from "./live-draft.js";
import {
  isMarkdownProperty,
  type MarkdownEditor,
  markdownEditor,
  markdownElement,
} from "./markdown-ui.js";
import { openModelEvolution } from "./model-evolution-ui.js";
import { isMatchedPendingReceipt, parseModelNotice, snapshotFromNotice } from "./model-notice.js";
import { createModelingCanvas, isModelingCanvas } from "./modeling-canvas.js";
import { MutationQueue } from "./mutation-queue.js";
import { isConceptType } from "./object-conversion-state.js";
import { type ObjectConversionDialog, openObjectConversion } from "./object-conversion-ui.js";
import { selectedMergeObjectIds } from "./object-merge-state.js";
import { type ObjectMergeDialog, openObjectMerge } from "./object-merge-ui.js";
import { OptimisticEdits } from "./optimistic-edits.js";
import { canRebaseOptimisticOperations } from "./optimistic-projection.js";
import { type PaletteState, renderTypePalette } from "./palette-ui.js";
import {
  createPlanningCanvas,
  isPlanningCanvas,
  type PlanningCanvasNodeCreateInput,
} from "./planning-canvas.js";
import { planningNodePreview } from "./planning-node-preview.js";
import { planningTaskPreview } from "./planning-task-preview.js";
import { openPlanningTaskDialog } from "./planning-task-ui.js";
import { type ModelObservation, sameDiagramProfileInputs } from "./profile-load.js";
import {
  applyPropertyConstraints,
  bindPropertyDialogDate,
  propertyDialogDateKind,
} from "./property-constraints-ui.js";
import {
  ApiError,
  describeError,
  isVersionConflict,
  logClientError,
  readApiResponse,
} from "./request-errors.js";
import { watchSearchableSelects } from "./searchable-select-lifecycle.js";
import { SemanticWorkspaceUI } from "./semantic-workspace.js";
import { createSyncStatus } from "./sync-status-ui.js";
import { openViewEvolution, type ViewEvolutionDialog } from "./view-evolution-ui.js";
import { openViewExpansionDialog } from "./view-expansion-ui.js";
import { assertPrefillPreviewCurrent } from "./view-prefill-state.js";
import { ViewUI } from "./view-ui.js";
import { createWorkspaceLayout } from "./workspace-layout.js";
import "./inspector-markdown-editor.css";
import "./inspector-actions.css";
import { formatLogMessage } from "../../logging.js";
import type {
  ViewEvolutionStatus,
  ViewReconciliationApplied,
  ViewReconciliationPlan,
} from "../view-evolution/contracts.js";
import { resolveViewGeneration } from "../view-evolution/state.js";
import {
  editorRouteUrl,
  navigationSelection,
  type RouteHistoryMode,
  readEditorRoute,
  rememberEditorRoute,
} from "./browser-navigation.js";
import {
  assertReferencedView,
  readReferencedModel,
  referenceNavigationAddress,
} from "./reference-navigation.js";
import { hierarchyManagedViews, managedViews } from "./view-manager-state.js";
import {
  clampScrollPosition,
  navigateViewTree,
  ViewTreeNavigation,
  viewTreeAncestors,
  viewTreeFocusId,
  viewTreeScrollOffset,
  viewTreeState,
  visibleViewTreeRows,
} from "./view-tree-state.js";
import "./view-tree.css";
import { canonicalObjectType } from "../../subsystems/domain-objects/storage.js";
import type {
  ChangeSet,
  Diagnostic,
  EdgeLabelAppearance,
  EdgeLabelPlacement,
  EdgeRouting,
  EdgeType,
  Entity,
  ModelSnapshot,
  ModelSummary,
  NodeLayoutHint,
  NodeType,
  Operation,
  Point,
  PortDefinition,
  PortLayoutHint,
  PresentationMode,
  Profile,
  Properties,
  PropertySpec,
  SafeCopyResult,
  Scalar,
  SlotDisplay,
  ViewProjection,
} from "../contracts.js";
import { LAYOUT_DIRECTIONS, type LayoutDirection } from "../contracts.js";
import {
  isDotLocalSourceSystem,
  isDotLocalSourceType,
  isRetiredDotLocalType,
} from "../dot-local/catalog.js";
import type { SourceMutationResult, SourceObject } from "../dot-local/storage-contracts.js";
import { createEdgeEndpointResolver } from "../edge-label-endpoints.js";
import { resolveEdgeLabelGeometry } from "../edge-label-geometry.js";
import {
  captionPositionNames,
  captionPreset,
  effectiveLabelAppearance,
  isCaptionPosition,
} from "../edge-labels.js";
import type { EmbeddedContent } from "../embedded-content/contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import { edgeKey, nodeKey, nodeSize } from "../glsp/wire.js";
import { layoutActionOptions } from "../layout-actions.js";
import { reviewLayout } from "../layout-review.js";
import { isBalancedRouting } from "../layout-routing-strategy.js";
import type { LiveHierarchyRoutingPlan } from "../live-hierarchy-routing.js";
import { isDfdDataFlow } from "../packs/dfd.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import {
  ALL_VIEW_ID,
  allowsEdgeType,
  allowsNodeType,
  listViews,
  projectView,
  viewRelationshipCaption,
} from "../projections.js";
import {
  isRelationObjectId,
  isRelationObjectType,
  relationObjectId,
  relationObjectSourceId,
} from "../relation-object-identity.js";
import { projectRelationObjects } from "../relation-objects.js";
import { applySnapshotDelta, type SnapshotReceipt } from "../snapshot-delta.js";
import {
  hasComparableProjectionOrder,
  isOlderSnapshot,
  type SnapshotVersion,
  snapshotPublicationKey,
  snapshotVersion,
} from "../snapshot-order.js";
import {
  isCanonicalViewReferenceId,
  prepareViewReference,
  type ViewReferenceAddress,
  viewReferenceAddress,
  viewReferenceAddressSchema,
} from "../view-references.js";
import { nodeTypeForView } from "../view-representation.js";
import { DynamicLayoutUI } from "./dynamic-layout-ui.js";
import type { ViewFilterResult } from "./dynamic-view-ui.js";
import { EditorUI } from "./editor-ui.js";
import { ExistingLinksUI } from "./existing-links-ui.js";
import { completedLayoutPlans } from "./layout-plan-cache.js";
import { createLayoutProgress } from "./layout-progress.js";
import { layoutProgressState } from "./layout-progress-label.js";
import { type LayoutTask, type LayoutTaskContext, startLayoutTask } from "./layout-task.js";
import { type LayoutDialogLaunch, openLayoutDialog } from "./layout-ui.js";
import { confirmLiveLayout } from "./live-layout-confirmation.js";
import { liveRoutingSignature } from "./live-routing-state.js";
import { nativeAttributeUpdate, nativeAttributeValues } from "./native-attribute-save.js";
import { objectAttributeOperations } from "./object-attribute-edits.js";
import {
  type ObjectAttributesContext,
  openFlexCardTypes,
  openObjectAttributes,
} from "./object-attributes-ui.js";
import {
  getDisplayOptions,
  getPresentationMode,
  setNodeSlotDisplay,
  setPresentationMode,
} from "./presentation-state.js";
import { openSafeCopyDialog } from "./safe-copy-ui.js";
import { openSchemaOverview } from "./schema-ui.js";
import { createLayoutRunner } from "./schematic-layout-runner.js";
import { diagramLabelMode, setDiagramLabelMode } from "./semantic-details.js";
import { type SourcePlacement, StorageUI } from "./storage-ui.js";
import {
  DYNAMIC_VIEW_MARKER,
  dynamicViewMarker,
  isDynamicView,
  layoutWarningsForView,
  viewAccessibleLabel,
} from "./view-presentation.js";

function isSpecialCanvas(
  canvas: DiagramCanvas | undefined,
): canvas is
  | ReturnType<typeof createEstimationCanvas>
  | ReturnType<typeof createPlanningCanvas>
  | ReturnType<typeof createModelingCanvas>
  | ReturnType<typeof createLensCanvas> {
  return (
    isEstimationCanvas(canvas) ||
    isPlanningCanvas(canvas) ||
    isModelingCanvas(canvas) ||
    isLensCanvas(canvas)
  );
}
const estimationPresentation = (profile: Profile, view: ViewProjection) =>
  getPresentationMode() === "subsystem" && isEstimationView(profile, view.viewTypeId);
const planningPresentation = (profile: Profile, view: ViewProjection) =>
  getPresentationMode() === "subsystem" && isPlanningView(profile, view.viewTypeId);
const modelingPresentation = (profile: Profile, view: ViewProjection) =>
  getPresentationMode() === "subsystem" && isModelingView(profile, view.viewTypeId);
const lensPresentation = (profile: Profile, view: ViewProjection) =>
  getPresentationMode() === "subsystem" && isLensView(profile, view.viewTypeId);
const presentationPreferenceKey = "model-studio.presentation-mode.v1";
try {
  const saved = localStorage.getItem(presentationPreferenceKey);
  if (saved === "subsystem" || saved === "structree" || saved === "structree-with-slots")
    setPresentationMode(saved);
} catch {
  /* The session default still works when browser storage is unavailable. */
}

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const modelDialog = el<HTMLDialogElement>("model-dialog");
const _viewDialog = el<HTMLDialogElement>("view-dialog");
const modelForm = el<HTMLFormElement>("model-form");
const nodeDialog = el<HTMLDialogElement>("node-dialog");
const nodeForm = el<HTMLFormElement>("node-form");
const modelProfile = el<HTMLSelectElement>("model-profile");
const canvasHost = el("canvas-host");
const workspaceLayout = createWorkspaceLayout();
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) workspaceLayout.dispose();
});
const backgroundWork = createIdleWorkQueue({ onError: (error) => report(error) });
const activityClientId = createUuid();
const editorActivity = createEditorActivityReporter({
  async send(modelId, active) {
    await fetch(`/api/models/${encodeURIComponent(modelId)}/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({ clientId: activityClientId, active }),
      keepalive: true,
    });
  },
});
const activityListeners = new AbortController();
const pageLifetime = new AbortController();
const stopSearchableSelects = watchSearchableSelects();
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) stopSearchableSelects();
});
for (const event of ["pointerdown", "pointermove", "keydown", "input", "wheel"])
  window.addEventListener(
    event,
    () => {
      backgroundWork.activity();
      editorActivity.activity();
    },
    { capture: true, passive: true, signal: activityListeners.signal },
  );
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    pageLifetime.abort();
    activityListeners.abort();
    editorActivity.dispose();
    backgroundWork.dispose();
  }
});

let profiles: Profile[] = [];
let models: ModelSummary[] = [];
let storageMode: { kind: "dot-local" | "legacy"; storageParent?: string } = { kind: "legacy" };
let nativeAutoType: string | undefined;
let snapshot: ModelSnapshot | undefined;
let lastIndexedPublication: { modelId: string; version: SnapshotVersion } | undefined;
let viewId = "";
let activeCanvas: DiagramCanvas | undefined;
let openGeneration = 0;
let navigationRequest: AbortController | undefined;
let referenceNavigationRequest: AbortController | undefined;
let initialReferenceFailure: string | undefined;
let routeRequest = 0;
let routeReadyGeneration = 0;
let sourceRefreshRequest: AbortController | undefined;
let selected: string[] = [];
let agentWorkspace: ReturnType<typeof createAgentWorkspace> | undefined;
let agentSelectionDrag: ReturnType<typeof createAgentSelectionDrag> | undefined;
let agentProposalOverlay: ReturnType<typeof createAgentProposalOverlay> | undefined;
let retainedContext: { reference: string; label: string }[] = [];
let retainedContextModelId: string | undefined;
let restoringContext = 0;
let viewFilter: ViewFilterResult | undefined;
let filterApplication = 0;
let selectionToken = "";
let inspectorMarkdownRequest: AbortController | undefined;
const inspectorMarkdownEditors: MarkdownEditor[] = [];
const destroyInspectorMarkdownEditors = () => {
  for (const editor of inspectorMarkdownEditors.splice(0)) editor.destroy();
};
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) destroyInspectorMarkdownEditors();
});
interface InspectorValues {
  label: string;
  properties: Properties;
  ports?: PortDefinition[];
  sourceOccurrenceId?: string;
  targetOccurrenceId?: string;
  sourcePortId?: string;
  targetPortId?: string;
  routing?: EdgeRouting;
  routingPoints?: Point[];
  routeMode?: "auto" | "manual";
  labelPlacement?: EdgeLabelPlacement | null;
  labelAppearance?: EdgeLabelAppearance;
  layoutHint?: NodeLayoutHint;
  bounds?: { x: number; y: number; width: number; height: number };
}
interface InspectorFormValues extends InspectorValues {
  readonly invalidDateInputs: ReadonlyMap<string, string>;
}
interface InspectorDraft extends InspectorFormValues {
  base: ModelSnapshot;
}
const inspectorDrafts = new Map<string, InspectorDraft>();
const savingInspectorKeys = new Set<string>();
const inspectorSubmissionIds = new Map<string, string[]>();
const inspectorAutosave = new InspectorAutosave({
  save: saveInspectorDraft,
  changed: syncNodeInspectorControls,
});
let visibleDraftKey = "";
let captionPositionPreview: (CaptionPositionPreview & { key: string }) | undefined;
let inspectorDisplayedSnapshot: ModelSnapshot | undefined;
let refreshSequence = 0;
let canvasVersion: SnapshotVersion | undefined;
let pendingGeometry = 0;
let rejectedLiveGeometry = false;
const projectionWarnings = new Map<string, string>();
let canvasSerial = 0;
let activeTool: { kind: "node" | "edge"; type: string } | undefined;
let pendingNode:
  | {
      kind: "node" | "edge";
      type: string;
      fields: PropertyField[];
      resolve?: (properties: Properties | undefined) => void;
    }
  | undefined;
let toastTimer: number | undefined;
let diagnostics: Diagnostic[] | undefined;
let readability:
  | { document: ModelSnapshot["document"]; viewId: string; report: ReturnType<typeof reviewLayout> }
  | undefined;
let exclusiveAction = false;
const mutationQueue = new MutationQueue(256);
const optimisticModels = new Map<string, OptimisticEdits>();
const scheduledEdits = new Set<string>();
type NativeEditTransport = (confirmed: ModelSnapshot) => Promise<ModelSnapshot>;
const editCallbacks = new Map<
  string,
  { trackHistory: boolean; onConflict?: () => void; send?: NativeEditTransport }
>();
let syncStatus: ReturnType<typeof createSyncStatus> | undefined;
// Saving is a property of individual changes, not a lock on the editor.
const isBusy = () => exclusiveAction;
const pendingEdits = () => snapshot && optimisticModels.get(snapshot.document.id)?.state;
const confirmedSnapshot = (modelId: string) => optimisticModels.get(modelId)?.confirmed;
let creationCounts: CreationCounts = { saving: 0, failed: 0, uncertain: 0 };
let deletionCounts: CreationCounts = { saving: 0, failed: 0, uncertain: 0 };
let finiteLayout: LayoutTask | undefined;
let finiteLayoutIndicator: ReturnType<typeof createLayoutProgress> | undefined;
let geometryEditSequence = 0;
let layoutNavigationSequence = 0;
let removedViewNavigation: { modelId: string; viewId: string; targetViewId: string } | undefined;
const paletteState: PaletteState = { query: "", group: "", system: "", expanded: new Map() };
const profileCache = new WeakMap<ModelSnapshot, Profile>();
let mountedProfile: { modelId: string; profile: Profile } | undefined;

const profileOf = (model: ModelSnapshot): Profile | undefined => {
  if (mountedProfile?.modelId === model.document.id) return mountedProfile.profile;
  if (!profiles.length) return undefined;
  let profile = profileCache.get(model);
  if (!profile) {
    profile = composeModelProfile(model.document, profiles);
    profileCache.set(model, profile);
  }
  return profile;
};
const activeProfile = (): Profile | undefined => snapshot && profileOf(snapshot);
let projectedView:
  | {
      document: ModelSnapshot["document"];
      profile: Profile;
      viewId: string;
      value: ReturnType<typeof projectView>;
    }
  | undefined;
const activeView = () => {
  const profile = activeProfile();
  if (
    !snapshot ||
    !profile ||
    (viewId !== ALL_VIEW_ID && !Object.hasOwn(snapshot.document.views, viewId))
  )
    return;
  if (
    projectedView?.document !== snapshot.document ||
    projectedView.profile !== profile ||
    projectedView.viewId !== viewId
  )
    projectedView = {
      document: snapshot.document,
      profile,
      viewId,
      value: projectView(snapshot.document, profile, viewId),
    };
  return projectedView.value;
};
const encode = encodeURIComponent;
const viewUI = new ViewUI({
  idleWork: backgroundWork.scope("usage"),
  revealTools: () => workspaceLayout.revealTools(),
  reviewStatements: () => semanticWorkspace.open("statements"),
  snapshot: () => snapshot,
  profile: activeProfile,
  projection: activeView,
  viewId: () => viewId,
  selection: () => selected,
  visibleFilter: () => (viewFilter?.mode === "visible" ? viewFilter : undefined),
  canvas: () => activeCanvas,
  ready: () => !!canvasVersion && canvasVersion.checksum === snapshot?.checksum,
  openContextMenu: (items, options) => editorUI.openExternalMenu(items, options),
  submit: submitChanges,
  setFilter: applyViewFilter,
  refreshSources: refreshViewSources,
  reviewSources: (target) => showViewUpdates(target, false, "sources"),
  beforeFilter: () => {
    if (isBusy() || finiteLayout?.phase === "saving") return false;
    cancelFiniteLayout("Layout cancelled because the view filter changed.");
    finiteLayoutIndicator?.dispose();
    dynamicLayout.pause();
    return true;
  },
  openViewInNewWindow,
  openView: async (id, next, selection) => {
    if (!snapshot) return;
    const modelId = next?.document.id ?? snapshot.document.id;
    const navigation = layoutNavigationSequence;
    // A newly created view can already be in the optimistic model while GLSP
    // still reads the confirmed source. Wait for its creation before mounting it.
    if (
      id !== ALL_VIEW_ID &&
      next?.document.views[id] &&
      !optimisticModels.get(modelId)?.confirmed.document.views[id]
    ) {
      await mutationQueue.idle(modelId);
      if (snapshot?.document.id !== modelId || navigation !== layoutNavigationSequence) return;
      const confirmed = optimisticModels.get(modelId)?.confirmed;
      if (!confirmed?.document.views[id])
        throw new Error(
          "The new view has not been saved. Review the pending edit before opening it.",
        );
      next = confirmed;
    }
    await openModel(modelId, id, next, { selection });
  },
  deactivate: () => deactivateTool(),
  report,
  notify: (message) => toast(message, "INFO"),
});

async function applyViewFilter(result: ViewFilterResult | undefined): Promise<void> {
  // The first deferred panel render can clear an already empty filter mid-gesture.
  // Calling setVisibility would cancel that gesture even though nothing changed.
  if (!result && !viewFilter) return;
  const matchesSnapshot = () =>
    !result ||
    (snapshot?.document.id === result.modelId &&
      viewId === result.viewId &&
      snapshot.checksum === result.checksum);
  if (!matchesSnapshot()) return;
  const sequence = ++filterApplication,
    canvas = activeCanvas;
  const presentationChanged = (viewFilter?.mode === "visible") !== (result?.mode === "visible");
  viewFilter = result;
  if (!canvas) return;
  const visible =
    result?.mode === "visible"
      ? [
          ...result.nodeIds.map(nodeKey),
          ...result.contextNodeIds.map(nodeKey),
          ...[...result.edgeIds, ...(result.contextEdgeIds ?? [])].map(edgeKey),
        ]
      : undefined;
  await canvas.setVisibility(visible);
  if (sequence !== filterApplication || canvas !== activeCanvas) return;
  if (!matchesSnapshot()) {
    viewFilter = undefined;
    await canvas.setVisibility(undefined);
    renderWorkspace();
    viewUI.render();
    dynamicLayout.presentationChanged();
    refreshStatus();
    return;
  }
  if (result?.mode === "select")
    await canvas.select([...result.nodeIds.map(nodeKey), ...result.edgeIds.map(edgeKey)]);
  if (presentationChanged) {
    renderWorkspace();
    viewUI.render();
    dynamicLayout.presentationChanged();
  }
  refreshStatus();
}

let viewUpdateReview: ViewEvolutionDialog | undefined;
let modelEvolutionDialog: { close(): void } | undefined;
let objectMergeDialog: ObjectMergeDialog | undefined;
let objectConversionDialog: ObjectConversionDialog | undefined;
let viewExpansionDialog: { close(): void } | undefined;
let viewStatusReadKey = "";
const viewUpdateStatuses = new Map<string, ViewEvolutionStatus>();
const sourceOpenFailures = new Map<string, string>();

const evolutionRequest = <T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal) =>
  api<T>(path, method as "GET" | "POST" | "PUT" | "DELETE", body, signal);

async function committedEvolution(
  before: ModelSnapshot,
  after: ModelSnapshot,
  label: string,
): Promise<void> {
  editorUI.history.committed(before, after, label);
  if (snapshot?.document.id === after.document.id) await refreshOpen(after.document.id, after);
  viewStatusReadKey = "";
  renderViewUpdateStatus();
}

async function submitEvolutionSettings(
  operations: Operation[],
  before: ModelSnapshot,
): Promise<ModelSnapshot | undefined> {
  if (!(await preparePersistentAction())) return;
  const accepted = await submitChanges(operations, before);
  if (!accepted) return;
  await mutationQueue.idle(before.document.id);
  const pending = optimisticModels.get(before.document.id)?.state.pending;
  if (pending?.length)
    throw new Error(
      "The settings could not be confirmed. Review pending changes before continuing.",
    );
  return snapshot?.document.id === before.document.id ? snapshot : undefined;
}

async function showViewUpdates(
  targetView = viewId,
  batch = false,
  initialTab?: "sources",
): Promise<void> {
  if (!snapshot || isBusy() || (targetView === ALL_VIEW_ID && !batch)) return;
  if (!(await preparePersistentAction())) return;
  const modelId = snapshot.document.id;
  await mutationQueue.idle(modelId);
  if (optimisticModels.get(modelId)?.state.pending.length)
    throw new Error("Resolve unsaved or conflicting edits before reviewing view updates.");
  const profile = activeProfile();
  if (!snapshot || snapshot.document.id !== modelId || !profile) return;
  if (targetView === ALL_VIEW_ID)
    targetView =
      Object.values(snapshot.document.views).find((view) => view.sources?.length)?.id ??
      Object.keys(snapshot.document.views)[0];
  if (!targetView || !snapshot.document.views[targetView]) return;
  el<HTMLDetailsElement>("view-menu").open = false;
  viewUpdateReview?.close();
  viewUpdateReview = openViewEvolution({
    snapshot,
    profile,
    viewId: targetView,
    batch,
    initialTab,
    currentSnapshot: () => snapshot,
    currentProfile: activeProfile,
    request: evolutionRequest,
    submit: submitEvolutionSettings,
    onApplied: committedEvolution,
    onClosed() {
      viewUpdateReview = undefined;
      viewStatusReadKey = "";
      renderViewUpdateStatus();
    },
  });
}

async function refreshViewSources(targetView: string): Promise<void> {
  await showViewUpdates(targetView);
}

const reviewAllViewsButton = button(
  "Review affected views…",
  "",
  () => void showViewUpdates(viewId, true).catch(report),
);
reviewAllViewsButton.id = "review-affected-views";
reviewAllViewsButton.setAttribute("aria-haspopup", "dialog");
const evolveModelButton = button(
  "Evolve model…",
  "",
  () =>
    void (async () => {
      if (!snapshot || isBusy() || !(await preparePersistentAction())) return;
      const modelId = snapshot.document.id;
      await mutationQueue.idle(modelId);
      if (optimisticModels.get(modelId)?.state.pending.length)
        throw new Error("Resolve unsaved or conflicting edits before evolving the model.");
      const profile = activeProfile();
      if (!snapshot || snapshot.document.id !== modelId || !profile) return;
      el<HTMLDetailsElement>("view-menu").open = false;
      modelEvolutionDialog?.close();
      modelEvolutionDialog = openModelEvolution({
        snapshot,
        profile,
        viewId,
        currentSnapshot: () => snapshot,
        request: evolutionRequest,
        onApplied: committedEvolution,
        onObserved: async (after) => {
          await refreshOpen(after.document.id, after);
        },
      });
    })().catch(report),
);
evolveModelButton.id = "evolve-model";
evolveModelButton.setAttribute("aria-haspopup", "dialog");
const mergeObjectsButton = button(
  "Equivalence & merge…",
  "",
  () => void showObjectMerge().catch(report),
);
mergeObjectsButton.id = "merge-objects";
mergeObjectsButton.setAttribute("aria-haspopup", "dialog");
el("refresh-view-sources").textContent = "Check view updates…";
el("refresh-view-sources").after(reviewAllViewsButton, evolveModelButton, mergeObjectsButton);
const viewUpdateIndicator = button(
  "Check updates",
  "view-update-indicator",
  () => void showViewUpdates().catch(report),
);
viewUpdateIndicator.id = "view-update-indicator";
viewUpdateIndicator.hidden = true;
el("view-policy").after(viewUpdateIndicator);

function renderViewUpdateStatus(): void {
  const view = snapshot?.document.views[viewId];
  evolveModelButton.disabled = !snapshot || isBusy();
  reviewAllViewsButton.disabled = !snapshot || isBusy();
  mergeObjectsButton.disabled = !snapshot || isBusy();
  viewUpdateIndicator.hidden = !view?.sources?.length;
  if (!snapshot || !view?.sources?.length) return;
  const key = `${snapshot.document.id}/${viewId}`;
  const generation = resolveViewGeneration(view),
    known = viewUpdateStatuses.get(key),
    failure = sourceOpenFailures.get(key);
  const labels: Record<ViewEvolutionStatus["status"], string> = {
    manual: "Manual contents",
    paused: "Updates paused",
    current: "View current",
    unchecked: "Check updates",
    updates: "Updates available",
    blocked: "Updates need attention",
  };
  const state = failure
    ? "blocked"
    : generation.paused
      ? "paused"
      : generation.policy === "manual"
        ? "manual"
        : (known?.status ?? "unchecked");
  viewUpdateIndicator.textContent = labels[state];
  viewUpdateIndicator.dataset.state = state;
  viewUpdateIndicator.title = failure
    ? `Showing saved view. ${failure}`
    : (known?.message ?? "Check sources and review changes without changing the view.");
  viewUpdateIndicator.disabled = isBusy();
  const readKey = `${key}/${snapshot.checksum}/${JSON.stringify(view.generation)}`;
  if (viewStatusReadKey === readKey) return;
  viewStatusReadKey = readKey;
  const modelId = snapshot.document.id,
    targetView = viewId;
  backgroundWork.schedule("view-update-status", async (task) => {
    const statuses = await api<ViewEvolutionStatus[]>(
      `/api/models/${encode(modelId)}/view-updates?viewId=${encode(targetView)}`,
      "GET",
      undefined,
      task.signal,
    );
    if (
      !task.isCurrent() ||
      snapshot?.document.id !== modelId ||
      viewId !== targetView ||
      viewStatusReadKey !== readKey
    )
      return;
    const status = statuses.find((item) => item.viewId === targetView);
    if (status) {
      viewUpdateStatuses.set(key, status);
      if (status.status !== "blocked" && status.checkedAt) sourceOpenFailures.delete(key);
    }
    renderViewUpdateStatus();
  });
}

const editorUI = new EditorUI({
  idleWork: backgroundWork.scope("history"),
  snapshot: () => snapshot,
  profile: activeProfile,
  projection: activeView,
  viewId: () => viewId,
  selection: () => selected,
  visibleFilter: () => viewFilter?.mode === "visible",
  canvas: () => activeCanvas,
  ready: () => !exclusiveAction && !!canvasVersion && canvasVersion.checksum === snapshot?.checksum,
  pending: () =>
    isBusy() ||
    pendingGeometry > 0 ||
    !!finiteLayout ||
    dynamicLayout.active() ||
    inspectorAutosave.hasUnsettled() ||
    activeCanvas?.gestureState() !== "idle" ||
    (!!snapshot && !!optimisticModels.get(snapshot.document.id)?.state.pending.length),
  submit: submitChanges,
  deleteEverywhere,
  deactivate: deactivateTool,
  createNode: createNodeAt,
  submitLive: (operations, base, rebase) =>
    submitChanges(operations, base, undefined, true, rebase),
  canCreateType: (type) =>
    !isLegacyStructreeType(type) &&
    !isRelationObjectType(type) &&
    !isRetiredDotLocalType(type) &&
    // Native planning records are created through the planning canvas, not
    // as source-less entities from the generic palette.
    !(
      storageMode.kind === "dot-local" &&
      type.sourceKind === "dot-local" &&
      planningNativeKindForSourceType(type.localTypeId ?? type.id) !== undefined
    ) &&
    // In filesystem storages planning nodes are native progress sources;
    // legacy diagram-local planning types remain for source-free models.
    !(
      storageMode.kind === "dot-local" &&
      type.sourceKind !== "dot-local" &&
      type.systemId === "planning" &&
      (type.localTypeId === "scope" ||
        type.localTypeId === "phase" ||
        type.localTypeId === "milestone" ||
        type.localTypeId === "syncpoint")
    ) &&
    (!isDotLocalSourceType(type) || storageMode.kind === "dot-local"),
  openView: async (id, modelId) => {
    if (snapshot) {
      const owner = modelId ?? snapshot.document.id;
      await openReferencedModel(owner, id);
    }
  },
  openViewInNewWindow,
  sourceAction: sourceEditorAction,
  linkContext: showCrossContext,
  exportMermaid: showMermaidExport,
  exportSvg: async () => {
    await showSvgExport();
  },
  openObjectMerge: (ids) => showObjectMerge(ids),
  openObjectConversion: (ids, mode) => showObjectConversion(ids, mode),
  generateView: (ids) => showGeneratedView(ids),
  expandView: (ids) => showViewExpansion(ids),
  readMarkdownBody: readObjectMarkdownBody,
  openLayout: (initial, launch) => showLayout(initial, launch),
  reviewLayout: () => {
    const profile = activeProfile();
    if (!snapshot || !profile || !activeView()) return;
    readability = {
      document: snapshot.document,
      viewId,
      report: reviewLayout(snapshot.document, profile, viewId),
    };
    renderDiagnostics();
  },
  applyConnections: applyConnectionSettings,
  canRetryConnections: (target) => {
    const edits = optimisticModels.get(target.modelId);
    return (
      !!edits &&
      (connectionSubmissionIds.get(JSON.stringify([target.modelId, target.viewId])) ?? []).every(
        (id) => {
          const pending = edits.get(id);
          return !pending || pending.status === "failed";
        },
      )
    );
  },
  beforeNodeAction: preparePersistentAction,
  editProperties: async (objectId) => {
    const occurrence = Object.values(activeView()?.nodes ?? {}).find(
      (node) => node.entityId === objectId,
    );
    if (!occurrence || !activeCanvas) return;
    await activeCanvas.select([nodeKey(occurrence.id)]);
    renderInspector(true);
    workspaceLayout.revealInspector();
    const field = el("inspector-content").querySelector<HTMLElement>(
      "input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])",
    );
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "nearest" });
  },
  revealUsage: (objectId, targetViewId) => viewUI.reveal(objectId, targetViewId),
  toolsChanged: renderPalette,
  replaySubmit: (operations, base) => submitChanges(operations, base, undefined, false),
  cancelEdit: (id) => {
    const edits = snapshot && optimisticModels.get(snapshot.document.id);
    if (!edits?.cancel(id)) return;
    publishWorkingModel(edits);
    return edits.state.snapshot;
  },
  usage: (id, anchor) => viewUI.showUsage(id, anchor),
  report,
  notify: (message) => toast(message, "INFO"),
});

const existingLinksUI = new ExistingLinksUI({
  snapshot: () => snapshot,
  profile: activeProfile,
  viewId: () => viewId,
  visibleFilter: () => viewFilter?.mode === "visible",
  ready: () => !isBusy() && !!canvasVersion && canvasVersion.checksum === snapshot?.checksum,
  canvas: () => activeCanvas,
  submit: submitChanges,
  report,
  notify: (message) => toast(message, "INFO"),
});

const dynamicLayout = new DynamicLayoutUI({
  snapshot: () => snapshot,
  profile: activeProfile,
  viewId: () => viewId,
  selection: () => selected,
  visibleFilter: () => viewFilter?.mode === "visible",
  canvas: () => activeCanvas,
  ready: () => !isBusy() && !!canvasVersion && canvasVersion.checksum === snapshot?.checksum,
  confirmLayout: (modelId, targetViewId, positions, signal) =>
    confirmLiveLayout({
      modelId,
      viewId: targetViewId,
      positions,
      signal,
      idle: () => mutationQueue.idle(modelId),
      current: () => snapshot?.document.id === modelId && viewId === targetViewId,
      read: () => {
        const edits = optimisticModels.get(modelId),
          profile = activeProfile();
        return edits && profile
          ? {
              confirmed: edits.confirmed,
              working: edits.state.snapshot,
              pending: edits.state.pending,
              profile,
            }
          : undefined;
      },
    }),
  async routeHierarchy(modelId, targetViewId, options, signal) {
    const base = snapshot,
      profile = activeProfile(),
      canvas = activeCanvas;
    if (
      !base ||
      !profile ||
      !canvas ||
      base.document.id !== modelId ||
      viewId !== targetViewId ||
      signal.aborted
    )
      return;
    const display = getDisplayOptions(modelId),
      beforeRouting = liveRoutingSignature(base.document, profile, targetViewId, display);
    const editsSequence = geometryEditSequence,
      generation = openGeneration;
    const current = () =>
      !signal.aborted &&
      snapshot?.document === base.document &&
      snapshot.checksum === base.checksum &&
      viewId === targetViewId &&
      openGeneration === generation &&
      activeCanvas === canvas &&
      geometryEditSequence === editsSequence &&
      pendingGeometry === 0 &&
      !isBusy() &&
      liveRoutingSignature(
        base.document,
        activeProfile() ?? profile,
        targetViewId,
        getDisplayOptions(modelId),
      ) === beforeRouting;
    if (!current()) return;
    const view = projectView(base.document, profile, targetViewId);
    const runner = createLayoutRunner();
    try {
      const plan = (await runner.plan(
        base.document,
        profile,
        targetViewId,
        {
          algorithm: "schematic",
          operation: "route-only",
          arrangement: "banded",
          direction: options.direction,
          spacing: Math.max(40, Math.min(1000, options.linkDistance)),
          preserveManualRoutes: options.preserveManualRoutes,
          respectPins: options.respectPins,
          caption: view.layout?.caption ?? "label",
          ...resolveConnectionPreferences(view.layout, {
            relationDirection: options.relationDirection,
            minimumNodeDistance: options.minimumNodeDistance,
            minimumNodeEdgeDistance: options.minimumNodeEdgeDistance,
            minimumEdgeDistance: options.minimumEdgeDistance,
          }),
          display,
        },
        { signal, liveHierarchyRoutes: true },
      )) as LiveHierarchyRoutingPlan;
      if (!current()) return;
      if (!plan.liveRouting)
        throw new Error("The hierarchy router returned no connection quality result.");
      const edgeIds: string[] = [];
      for (const operation of plan.operations) {
        if (
          operation.kind !== "updateViewLayout" ||
          operation.viewId !== targetViewId ||
          Object.keys(operation).some((key) => !["kind", "viewId", "edges"].includes(key))
        )
          throw new Error(
            "Hierarchical connection routing may only update routes in the current view.",
          );
        edgeIds.push(...Object.keys(operation.edges ?? {}));
      }
      const accepted = plan.operations.length
        ? await submitChanges(plan.operations, base, undefined, true, undefined, current)
        : base;
      if (!accepted) throw new Error("The routed connections could not be saved.");
      const expectedRouting = liveRoutingSignature(
        accepted.document,
        profile,
        targetViewId,
        display,
      );
      const positions = Object.values(view.nodes).map((node) => ({
        occurrenceId: node.id,
        x: node.x,
        y: node.y,
      }));
      const confirmed = await confirmLiveLayout({
        modelId,
        viewId: targetViewId,
        positions,
        edgeIds,
        signal,
        idle: () => mutationQueue.idle(modelId),
        current: () =>
          !signal.aborted &&
          snapshot?.document.id === modelId &&
          viewId === targetViewId &&
          openGeneration === generation &&
          activeCanvas === canvas &&
          geometryEditSequence === editsSequence,
        read: () => {
          const edits = optimisticModels.get(modelId),
            latestProfile = activeProfile();
          return edits && latestProfile
            ? {
                confirmed: edits.confirmed,
                working: edits.state.snapshot,
                pending: edits.state.pending,
                profile: latestProfile,
              }
            : undefined;
        },
      });
      if (signal.aborted) return;
      const saved = optimisticModels.get(modelId)?.confirmed,
        latestProfile = activeProfile();
      if (
        !confirmed ||
        !saved ||
        !latestProfile ||
        liveRoutingSignature(
          saved.document,
          latestProfile,
          targetViewId,
          getDisplayOptions(modelId),
        ) !== expectedRouting
      )
        throw new Error(
          "The routed connections or their endpoints changed before storage was confirmed. Retry routing after resolving pending edits.",
        );
      return { quality: plan.liveRouting, signature: expectedRouting };
    } finally {
      runner.dispose();
    }
  },
  changed: refreshSaveState,
  report,
});

function cancelFiniteLayout(message = "Layout cancelled.", notify = false): void {
  if (!finiteLayout?.cancel()) return;
  console.info(formatLogMessage(`[Model Studio] ${message}`));
  if (notify) toast(message, "INFO");
}

async function preparePersistentAction(cancelLayout = true): Promise<boolean> {
  if (cancelLayout) cancelFiniteLayout("Layout cancelled because another edit started.", true);
  if (!(await inspectorAutosave.flush(visibleDraftKey))) return false;
  if (!(await dynamicLayout.pauseAndFlush())) return false;
  return activeCanvas ? activeCanvas.flushGeometry() : true;
}

async function showGeneratedView(
  entityIds = selectedMergeObjectIds(activeView(), selected),
): Promise<void> {
  if (!snapshot || isBusy() || !entityIds.length || !(await preparePersistentAction())) return;
  const modelId = snapshot.document.id,
    previousViewId = viewId;
  await mutationQueue.idle(modelId);
  if (!snapshot || snapshot.document.id !== modelId || viewId !== previousViewId) return;
  await deactivateTool();
  viewUI.showDialog("generate", entityIds);
}

/** Expand saved-view membership from selected existing identities, never create new objects. */
async function showViewExpansion(
  entityIds = selectedMergeObjectIds(activeView(), selected),
): Promise<void> {
  const modelId = snapshot?.document.id,
    targetViewId = viewId,
    canvas = activeCanvas;
  const anchorIds = [...new Set(entityIds)];
  if (
    !modelId ||
    !anchorIds.length ||
    targetViewId === ALL_VIEW_ID ||
    !snapshot?.document.views[targetViewId] ||
    isBusy() ||
    !(await preparePersistentAction())
  )
    return;
  await mutationQueue.idle(modelId);
  if (snapshot?.document.id !== modelId || viewId !== targetViewId || activeCanvas !== canvas)
    return;
  if (optimisticModels.get(modelId)?.state.pending.length)
    throw new Error("Resolve unsaved or conflicting edits before expanding this view.");
  await deactivateTool();
  if (snapshot?.document.id !== modelId || viewId !== targetViewId || activeCanvas !== canvas)
    return;
  const profile = activeProfile(),
    view = activeView();
  if (!profile || !view || view.all || !snapshot.document.views[targetViewId]) return;
  const document = snapshot.document;
  const present = new Set(Object.values(view.nodes).map((node) => node.entityId));
  if (anchorIds.some((id) => !present.has(id) || !document.entities[id]))
    throw new Error(
      "A selected object is no longer in this view. Select the starting nodes again.",
    );
  viewExpansionDialog?.close();
  const current = () =>
    snapshot?.document.id === modelId &&
    viewId === targetViewId &&
    !!snapshot.document.views[targetViewId];
  viewExpansionDialog = openViewExpansionDialog({
    snapshot,
    profile,
    viewId: targetViewId,
    anchorIds,
    currentSnapshot: () => (current() ? snapshot : undefined),
    currentProfile: () => (current() ? activeProfile() : undefined),
    apply: async (operations, base) => {
      if (!current())
        throw new Error("The current view changed. Reopen Expand view before applying.");
      assertPrefillPreviewCurrent(base, snapshot);
      // Add only missing memberships. In generated views this preserves existing
      // source support instead of promoting existing endpoints to manual nodes.
      const baseView = base.document.views[targetViewId];
      const entityIds = new Set(Object.values(baseView.nodes).map((node) => node.entityId));
      const relationshipIds = new Set(
        Object.values(baseView.edges).map((edge) => edge.relationshipId),
      );
      if (
        operations.some((operation) => {
          if (operation.kind === "includeObjects")
            return operation.viewId !== targetViewId || operation.includeRelations !== false;
          if (operation.kind !== "setViewMembership" || operation.viewId !== targetViewId)
            return true;
          return (
            Object.keys(operation.decision).some(
              (key) => key !== "keepEntityIds" && key !== "keepRelationshipIds",
            ) ||
            operation.decision.keepEntityIds?.some((id) => entityIds.has(id)) ||
            operation.decision.keepRelationshipIds?.some((id) => relationshipIds.has(id))
          );
        })
      )
        throw new Error("Expansion can only add existing objects to the current view.");
      return !!(await submitChanges(operations, base, undefined, true, undefined, current));
    },
    onClosed() {
      viewExpansionDialog = undefined;
    },
  });
}

async function showObjectMerge(
  entityIds = selectedMergeObjectIds(activeView(), selected),
): Promise<void> {
  if (!snapshot || isBusy() || !(await preparePersistentAction())) return;
  const modelId = snapshot.document.id,
    targetViewId = viewId;
  await mutationQueue.idle(modelId);
  if (optimisticModels.get(modelId)?.state.pending.length)
    throw new Error("Resolve unsaved or conflicting edits before merging objects.");
  const profile = activeProfile();
  if (!snapshot || snapshot.document.id !== modelId || viewId !== targetViewId || !profile) return;
  await deactivateTool();
  el<HTMLDetailsElement>("view-menu").open = false;
  const priorSelection = [...selected];
  const recordedReceipts = new Set<string>();
  objectMergeDialog = openObjectMerge({
    snapshot,
    profile,
    viewId: targetViewId,
    selectedEntityIds: entityIds,
    currentSnapshot: () => snapshot,
    request: evolutionRequest,
    onConvert: async (ids, mode) => {
      try {
        await showObjectConversion(ids, mode);
      } catch (error) {
        report(error);
      }
    },
    async onApplied(result) {
      if (result.native || result.replayed || recordedReceipts.has(result.receipt.requestId))
        await refreshOpen(modelId);
      else {
        recordedReceipts.add(result.receipt.requestId);
        await committedEvolution(
          result.before,
          result.snapshot,
          result.receipt.kind === "merge" ? "Merge duplicate objects" : "Update equivalence",
        );
      }
      if (snapshot?.document.id !== modelId || viewId !== targetViewId) return;
      const projection = activeView();
      const retained = priorSelection.filter((key) =>
        key.startsWith("node:")
          ? !!projection?.nodes[key.slice(5)]
          : key.startsWith("edge:") && !!projection?.edges[key.slice(5)],
      );
      editorUI.selectAfter(snapshot, retained);
    },
    onClosed() {
      objectMergeDialog = undefined;
    },
  });
}

async function showObjectConversion(
  entityIds: string[],
  mode: ObjectConversionMode = "in-place",
): Promise<void> {
  if (!snapshot || isBusy() || !(await preparePersistentAction())) return;
  const modelId = snapshot.document.id,
    targetViewId = viewId;
  await mutationQueue.idle(modelId);
  if (optimisticModels.get(modelId)?.state.pending.length)
    throw new Error("Resolve unsaved or conflicting edits before converting objects.");
  const profile = activeProfile();
  if (!snapshot || snapshot.document.id !== modelId || viewId !== targetViewId || !profile) return;
  await deactivateTool();
  el<HTMLDetailsElement>("view-menu").open = false;
  const recordedReceipts = new Set<string>();
  objectConversionDialog = openObjectConversion({
    snapshot,
    profile,
    viewId: targetViewId,
    selectedEntityIds: entityIds,
    mode,
    currentSnapshot: () => snapshot,
    request: evolutionRequest,
    async onApplied(result, plan) {
      if (result.native || result.replayed || recordedReceipts.has(result.receipt.requestId))
        await refreshOpen(modelId);
      else {
        recordedReceipts.add(result.receipt.requestId);
        await committedEvolution(
          result.before,
          result.snapshot,
          plan.mode === "equivalent-concept"
            ? "Generate equivalent concepts"
            : plan.mode === "related"
              ? "Create specialized copies"
              : "Convert concept types",
        );
      }
      if (snapshot?.document.id !== modelId || viewId !== targetViewId) return;
      const resultIds = new Set(plan.resultingEntityIds),
        projection = activeView();
      const keys = Object.values(projection?.nodes ?? {})
        .filter((node) => resultIds.has(node.entityId))
        .map((node) => `node:${node.id}`);
      editorUI.selectAfter(snapshot, keys);
    },
    onMerge: async (ids) => {
      try {
        await showObjectMerge(ids);
      } catch (error) {
        report(error);
      }
    },
    onClosed() {
      objectConversionDialog = undefined;
    },
  });
}

function renderPresentationControl(): void {
  const control = el<HTMLSelectElement>("presentation-mode");
  control.value = getPresentationMode();
  control.disabled =
    isBusy() || (!!snapshot && (!canvasVersion || canvasVersion.checksum !== snapshot.checksum));
}

/** Repaint the open view only. Display changes never evaluate saved view sources. */
async function refreshPresentation(): Promise<void> {
  const view = activeView(),
    profile = activeProfile();
  if (
    snapshot &&
    view &&
    profile &&
    activeCanvas &&
    (isEstimationCanvas(activeCanvas) !== estimationPresentation(profile, view) ||
      isPlanningCanvas(activeCanvas) !== planningPresentation(profile, view) ||
      isModelingCanvas(activeCanvas) !== modelingPresentation(profile, view) ||
      isLensCanvas(activeCanvas) !== lensPresentation(profile, view))
  ) {
    await openModel(snapshot.document.id, viewId, snapshot, {
      settleInline: false,
      refreshSources: false,
      history: "replace",
    });
  } else await activeCanvas?.refreshPresentation?.();
  dynamicLayout.presentationChanged();
  renderWorkspace();
  renderInspector(true);
}

async function changePresentationMode(mode: PresentationMode): Promise<void> {
  if (isBusy() || mode === getPresentationMode()) {
    renderPresentationControl();
    return;
  }
  exclusiveAction = true;
  renderPresentationControl();
  try {
    if (isSpecialCanvas(activeCanvas) && !(await activeCanvas.finishEditing())) return;
    if (!(await preparePersistentAction())) return;
    setPresentationMode(mode);
    try {
      localStorage.setItem(presentationPreferenceKey, mode);
    } catch {
      /* Keep the session preference. */
    }
    await refreshPresentation();
  } finally {
    exclusiveAction = false;
    renderPresentationControl();
    existingLinksUI.render();
    viewUI.render();
    editorUI.render();
    refreshSaveState();
  }
}

async function changeNodeSlots(occurrenceId: string, display: SlotDisplay): Promise<void> {
  if (!snapshot || isBusy() || getPresentationMode() === "subsystem") return;
  const modelId = snapshot.document.id,
    targetViewId = viewId;
  exclusiveAction = true;
  renderPresentationControl();
  try {
    if (
      !(await preparePersistentAction()) ||
      snapshot?.document.id !== modelId ||
      viewId !== targetViewId ||
      getPresentationMode() === "subsystem"
    )
      return;
    const node = activeView()?.nodes[occurrenceId];
    if (!node || !snapshot.document.entities[node.entityId]?.ports?.length) return;
    setNodeSlotDisplay(modelId, node.entityId, display);
    await refreshPresentation();
  } finally {
    exclusiveAction = false;
    renderPresentationControl();
    existingLinksUI.render();
    viewUI.render();
    editorUI.render();
    refreshSaveState();
  }
}

el<HTMLSelectElement>("presentation-mode").addEventListener("change", (event) => {
  const value = (event.currentTarget as HTMLSelectElement).value;
  if (value === "subsystem" || value === "structree" || value === "structree-with-slots")
    void changePresentationMode(value).catch(report);
});

for (const root of [el("inspector-content"), el("node-fields"), el("palette")]) {
  watchFieldInformation(
    root,
    (id) =>
      activeProfile()?.nodeTypes.find((type) => type.id === id) ??
      activeProfile()?.edgeTypes.find((type) => type.id === id),
  );
}
nodeDialog.addEventListener("cancel", (event) => {
  if (hasPinnedInformation(nodeDialog)) event.preventDefault();
});

async function api<T>(
  path: string,
  method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
  body?: unknown,
  signal?: AbortSignal,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  if (method !== "GET" && /^\/api\/storages\/[^/]+\/sources(?:\/|$)/.test(path)) {
    if (!(await preparePersistentAction()))
      throw new Error(
        "The pending layout could not be saved. Resolve it before changing a source.",
      );
  }
  try {
    const response = await fetch(path, {
      method,
      signal,
      headers: {
        "X-Diagram-Client": "1",
        ...extraHeaders,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await readApiResponse<T>(response, { method, path });
  } catch (error) {
    if (!signal?.aborted) logClientError(error, `${method} ${path}`);
    throw error;
  }
}

const storageUI = new StorageUI({
  api,
  currentView: (storageId) => (snapshot?.document.id === storageId ? viewId : undefined),
  activeView: () => (snapshot ? viewId : undefined),
  changed: sourceChanged,
  include: includeSource,
  locate: locateSource,
});

const semanticWorkspace = new SemanticWorkspaceUI({
  snapshot: () => snapshot,
  profile: activeProfile,
  selectedObject: () => {
    const view = activeView(),
      key = selected[0];
    return selected.length !== 1
      ? undefined
      : key.startsWith("node:")
        ? view?.nodes[key.slice(5)]?.entityId
        : view?.edges[key.slice(5)]?.relationshipId;
  },
  reveal: revealSemanticObject,
  edit: async (id) => {
    const edit = sourceEditorAction(id);
    if (edit) await edit();
    else await revealSemanticObject(id);
  },
  annotate: showStatementMetadata,
  compose: composeStatement,
  schema: (owner) => {
    const profile = activeProfile();
    if (profile) openSchemaOverview(profile, owner, () => semanticWorkspace.open("vocabulary"));
  },
  report,
});

async function revealSemanticObject(id: string): Promise<void> {
  const model = snapshot?.document,
    current = activeView();
  if (!model || !current) return;
  const targetView =
    Object.values(current.nodes).some((node) => node.entityId === id) ||
    Object.values(current.edges).some((edge) => edge.relationshipId === id)
      ? viewId
      : ALL_VIEW_ID;
  if (targetView !== viewId)
    await openModel(model.id, targetView, snapshot, { selection: objectSelection(id, targetView) });
  const view = activeView();
  if (!view) return;
  const keys = [
    ...Object.values(view.nodes)
      .filter((node) => node.entityId === id)
      .map((node) => nodeKey(node.id)),
    ...Object.values(view.edges)
      .filter((edge) => edge.relationshipId === id)
      .map((edge) => edgeKey(edge.id)),
  ];
  if (!keys.length) {
    toast("The object is hidden by the active view filter. Clear the filter to locate it.", "INFO");
    return;
  }
  await activeCanvas?.select(keys, { center: true });
  renderInspector(true);
  workspaceLayout.revealInspector();
}

async function showStatementMetadata(id: string): Promise<void> {
  if (!(await preparePersistentAction())) return;
  const base = snapshot,
    profile = activeProfile(),
    source = sourceEditorAction(id);
  if (!base || !profile || !base.document.relationships[id]) return;
  if (source) {
    await source();
    return;
  }
  const relation = base.document.relationships[id];
  const projection = projectModelStatements(base.document, profile);
  openAssertionEditor({
    title: `${base.document.entities[relation.sourceId]?.label ?? relation.sourceId} → ${profile.edgeTypes.find((type) => type.id === relation.type)?.label ?? relation.type} → ${base.document.entities[relation.targetId]?.label ?? relation.targetId}`,
    initial: relation.assertion,
    references: projection.objects.map((item) => ({
      id: item.reference,
      label: item.label,
      type: item.type,
      owner: item.origin.owner,
    })),
    predicates: buildSemanticCatalog([], [profile]).predicates,
    save: async (assertion) => {
      if (snapshot?.document.id !== base.document.id || snapshot.checksum !== base.checksum)
        throw new Error(
          "The model changed while this statement was open. Close and reopen its metadata to review the latest values.",
        );
      return !!(await submitChanges(
        [{ kind: "updateRelationship", relationshipId: id, assertion }],
        base,
      ));
    },
  });
}

async function composeStatement(subjectId?: string): Promise<void> {
  if (!(await preparePersistentAction())) return;
  const base = snapshot,
    profile = activeProfile(),
    view = activeView();
  if (!base || !profile || !view || !canvasVersion) return;
  const candidates = [...new Set(Object.values(view.nodes).map((node) => node.entityId))].map(
    (id) => {
      const entity = base.document.entities[id],
        type = profile.nodeTypes.find((type) => type.id === entity.type);
      return {
        id,
        label: entity.label,
        type: type?.label ?? entity.type,
        owner: type?.systemLabel ?? type?.systemId,
      };
    },
  );
  const subject = await pickIdentity({
    title: "Statement subject",
    provider: localIdentityProvider(candidates),
    selected: candidates.filter((item) => item.id === subjectId),
    description:
      "Choose an existing object in this view. The resulting relationship is shared across the model.",
  });
  if (!subject?.[0]) return;
  const object = await pickIdentity({
    title: "Statement object",
    provider: localIdentityProvider(candidates),
    description:
      "Choose the related object in this view. The next step offers compatible registered predicates. Edit literal facts through the owning object fields.",
  });
  if (!object?.[0]) return;
  if (snapshot?.checksum !== base.checksum || viewId !== view.id)
    throw new Error("The model or view changed. Start the statement again.");
  const source = Object.values(view.nodes).find((node) => node.entityId === subject[0].id)!,
    target = Object.values(view.nodes).find((node) => node.entityId === object[0].id)!;
  await createAutoConnection(
    {
      source: { id: nodeKey(source.id), occurrenceId: source.id, entityId: source.entityId },
      target: { id: nodeKey(target.id), occurrenceId: target.id, entityId: target.entityId },
      routingPoints: [],
      position: { clientX: Math.round(window.innerWidth / 3), clientY: 100 },
      version: canvasVersion,
      signal: new AbortController().signal,
    },
    true,
  );
}

async function createPlanningTask(parentId?: string): Promise<void> {
  if (!snapshot || !(await preparePersistentAction())) return;
  if (storageMode.kind !== "dot-local")
    throw new Error("Open a filesystem storage to create canonical queued tasks.");
  const modelId = snapshot.document.id,
    originalViewId = viewId;
  const queues = Object.values(snapshot.document.entities)
    .filter(
      (entity) =>
        entity.properties.sourceType === "task_queue" &&
        entity.properties.sourcePartial === false &&
        entity.properties.status === "active",
    )
    .map((entity) => ({ id: String(entity.properties.sourceId), label: entity.label }))
    .sort((left, right) => left.label.localeCompare(right.label));
  openPlanningTaskDialog({
    modelId,
    queues,
    api,
    openSources: () =>
      storageUI.open(modelId, models.find((item) => item.id === modelId)?.name ?? modelId),
    async submit(request) {
      const base = snapshot,
        profile = activeProfile();
      if (!base || base.document.id !== modelId || !profile)
        throw new Error("Open the original storage before creating this task.");
      const queuedRequest = structuredClone(request),
        preview = planningTaskPreview(queuedRequest, profile);
      // Validate grouping before accepting the native request. The dependent graph edit uses the
      // same reserved source identity and can appear immediately without waiting for source bytes.
      const proposed = {
        ...base.document,
        entities: { ...base.document.entities, [preview.entity.id]: preview.entity },
      };
      const membership = parentId
        ? planningAttachTaskOperations(proposed, profile, {
            taskId: preview.entity.id,
            parentId,
            relationshipId: `plan-link-${createUuid()}`,
            viewId: originalViewId,
          })
        : [];
      const accepted = await enqueueNativeChanges(
        preview.operations,
        base,
        async () => {
          const result = await api<SourceMutationResult>(
            `/api/storages/${encode(modelId)}/planning/tasks`,
            "POST",
            queuedRequest,
          );
          if (!result.snapshot)
            throw new Error(
              `Task ${result.receipt.id} was created. ${result.projection.message} Its projection is unconfirmed; do not create it again.`,
            );
          if (result.source.entityId !== preview.entity.id)
            throw new Error(
              "The task was created with a different source identity. Refresh to reconcile it before continuing.",
            );
          return result.snapshot;
        },
        "create canonical task",
      );
      if (!accepted) throw new Error("The task was not queued. Your draft is retained.");
      if (membership.length && !(await submitChanges(membership, accepted))) {
        // Creation is already accepted. Never keep a create form that could enqueue it twice.
        toast(
          "Task creation is queued. Its planning membership needs review; use Add existing task once the source is available.",
          "WARNING",
        );
        return;
      }
      if (snapshot?.document.id === modelId && viewId === originalViewId) {
        const occurrence = Object.values(activeView()?.nodes ?? {}).find(
          (node) => node.entityId === preview.entity.id,
        );
        if (occurrence)
          await activeCanvas?.select([nodeKey(occurrence.id)], { center: true }).catch(report);
      }
      toast("Task queued for sync. You can continue planning.", "INFO");
    },
  });
}

async function createPlanningNode(input: PlanningCanvasNodeCreateInput): Promise<void> {
  if (!snapshot || !(await preparePersistentAction())) return;
  if (storageMode.kind !== "dot-local")
    throw new Error("Open a filesystem storage to create native planning records.");
  const base = snapshot,
    profile = activeProfile(),
    modelId = base.document.id,
    originalViewId = viewId;
  if (!profile) throw new Error("Open the model before creating a planning record.");
  const request: PlanningNodeCreateRequest = {
    requestId: input.requestId,
    type: PLANNING_SOURCE_TYPES[input.kind] as PlanningNodeCreateRequest["type"],
    name: input.slug,
    title: input.title,
    ...(input.owner === undefined ? {} : { owner: input.owner }),
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.horizonStart === undefined ? {} : { horizonStart: input.horizonStart }),
    ...(input.horizonFinish === undefined ? {} : { horizonFinish: input.horizonFinish }),
    ...(input.statusDate === undefined ? {} : { statusDate: input.statusDate }),
    ...(input.date === undefined ? {} : { date: input.date }),
    ...(input.evidence === undefined ? {} : { evidence: input.evidence }),
    ...(input.policy === undefined ? {} : { policy: input.policy }),
    ...(input.quorum === undefined ? {} : { quorum: input.quorum }),
  };
  const preview = planningNodePreview(request, profile);
  // Validate grouping before accepting the native request (task precedent):
  // the dependent graph edit uses the reserved identity immediately.
  const proposed = {
    ...base.document,
    entities: { ...base.document.entities, [preview.entity.id]: preview.entity },
  };
  const membership =
    input.kind !== "scope" && input.parentId
      ? planningAttachOperations(proposed, profile, {
          entityId: preview.entity.id,
          parentId: input.parentId,
          relationshipId: `plan-link-${createUuid()}`,
          viewId: originalViewId,
        })
      : [];
  const accepted = await enqueueNativeChanges(
    preview.operations,
    base,
    async () => {
      const result = await api<SourceMutationResult>(
        `/api/storages/${encode(modelId)}/planning/nodes`,
        "POST",
        request,
      );
      if (!result.snapshot)
        throw new Error(
          `Planning record ${result.receipt.id} was created. ${result.projection.message} Its projection is unconfirmed; do not create it again.`,
        );
      if (result.source.entityId !== preview.entity.id)
        throw new Error(
          "The planning record was created with a different source identity. Refresh to reconcile it before continuing.",
        );
      return result.snapshot;
    },
    "create native planning record",
  );
  if (!accepted) throw new Error("The planning record was not queued. Your draft is retained.");
  const orphanToast = () =>
    toast(
      `Native ${input.kind} created in Sources. Its placement needs review; attach it with Add existing from the picker once the source is available, or open All model.`,
      "WARNING",
    );
  if (input.kind === "scope") {
    const viewOps = planningCreateScopeViewOperations(accepted.document, profile, {
      scopeId: preview.entity.id,
      viewId: `view-${createUuid().slice(0, 12)}`,
      viewName: input.title,
    });
    if (!(await submitChanges(viewOps, accepted))) {
      orphanToast();
      return;
    }
  } else if (membership.length && !(await submitChanges(membership, accepted))) {
    orphanToast();
    return;
  }
  if (snapshot?.document.id === modelId && viewId === originalViewId) {
    const occurrence = Object.values(activeView()?.nodes ?? {}).find(
      (node) => node.entityId === preview.entity.id,
    );
    if (occurrence)
      await activeCanvas?.select([nodeKey(occurrence.id)], { center: true }).catch(report);
  }
  toast("Planning record queued for sync. You can continue planning.", "INFO");
}

/**
 * Native planning relations write. The optimistic preview is a metadata-only
 * entity update carrying the replacement arrays (the builder synthesizes
 * links/gates from exactly that metadata); the caller awaits the native POST
 * outcome before resolving, so a dialog closes only on a confirmed receipt
 * and conflicts surface as rejections with the dialog draft retained.
 *
 * `enqueueNativeChanges` only admits the optimistic edit and schedules the
 * send closure on the mutation queue — it does not await it. The confirmed
 * seam is therefore: record the send closure's receipt/failure, await
 * `mutationQueue.idle`, then resolve only when a receipt snapshot came back.
 * A closure that never ran (queue preflight conflict/blocked) or ran and
 * failed both reject, never resolve as merely queued.
 */
async function updatePlanningRelations(write: PlanningRelationsWrite): Promise<void> {
  if (!snapshot)
    throw new Error(
      "Open the model before editing planning relations. Your draft is retained in the dialog.",
    );
  if (!(await preparePersistentAction()))
    throw new Error(
      "Pending edits could not be flushed before writing planning relations. Your draft is retained in the dialog; resolve the pending edits and retry.",
    );
  if (storageMode.kind !== "dot-local")
    throw new Error("Open a filesystem storage to write native planning relations.");
  const base = snapshot,
    modelId = base.document.id;
  // The write carries the checksum displayed when its dialog opened. Never
  // substitute the current snapshot's checksum: a changed source must
  // conflict here instead of silently overwriting the newer relations.
  const expectedChecksum = write.expectedChecksum;
  if (typeof expectedChecksum !== "string" || !expectedChecksum)
    throw new Error(
      "This relations write carries no displayed source checksum. Refresh the model and reopen the editor; your draft is retained in the dialog.",
    );
  const entity = Object.values(base.document.entities).find(
    (candidate) =>
      candidate.properties.sourceType === write.sourceType &&
      candidate.properties.sourceId === write.sourceId,
  );
  if (!entity)
    throw new Error(
      "The planning source is not in the current model snapshot. Refresh before editing its relations; your draft is retained in the dialog.",
    );
  const currentChecksum = entity.properties.sourceChecksum;
  if (typeof currentChecksum !== "string" || currentChecksum !== expectedChecksum)
    throw new Error(
      `The planning source ${write.sourceId} changed since this dialog opened. This write is pinned to the checksum shown then, so it cannot be applied to the newer source. Your draft is retained here; close, refresh, and redo the edit against the latest relations.`,
    );
  const request = {
    requestId: `planning-relations-${createUuid()}`,
    sourceType: write.sourceType,
    sourceId: write.sourceId,
    expectedChecksum,
    ...(write.dependencies === undefined ? {} : { dependencies: write.dependencies }),
    ...(write.readinessInputs === undefined ? {} : { readinessInputs: write.readinessInputs }),
  };
  // Snapshot the pending layer ids before admission so an unsent mutation
  // (preflight conflict/blocked) can be told apart from a confirmed one.
  const pendingBefore = new Set(
    optimisticModels.get(modelId)?.state.pending.map((pending) => pending.id) ?? [],
  );
  let receiptSnapshot: ModelSnapshot | undefined;
  let sendFailed = false;
  let sendFailure: unknown;
  const accepted = await enqueueNativeChanges(
    [
      {
        kind: "updateEntity",
        entityId: entity.id,
        metadata: {
          ...entity.metadata,
          ...(write.dependencies === undefined ? {} : { planningDependencies: write.dependencies }),
          ...(write.readinessInputs === undefined
            ? {}
            : { readinessInputs: write.readinessInputs }),
        } as typeof entity.metadata,
      },
    ],
    base,
    async () => {
      try {
        const result = await api<SourceMutationResult>(
          `/api/storages/${encode(modelId)}/planning/relations`,
          "POST",
          request,
        );
        if (!result.snapshot)
          throw new Error(
            `Relations for ${write.sourceId} were written. ${result.projection.message} Their projection is unconfirmed; refresh before editing again.`,
          );
        receiptSnapshot = result.snapshot;
        return result.snapshot;
      } catch (error) {
        sendFailed = true;
        sendFailure = error;
        throw error;
      }
    },
    "update native planning relations",
  );
  if (!accepted)
    throw new Error(
      "The relations write was not queued. Your draft is retained in the dialog; refresh and retry with the current source.",
    );
  // Admission is not confirmation: wait for the queue lane to drain (the
  // send closure runs inside it) before reporting an outcome to the dialog.
  await mutationQueue.idle(modelId);
  if (receiptSnapshot && !sendFailed) return;
  if (sendFailed)
    throw sendFailure instanceof Error
      ? sendFailure
      : new Error(
          "The relations write was rejected. Your draft is retained in the dialog; review the error and retry.",
        );
  const unsent = optimisticModels
    .get(modelId)
    ?.state.pending.find(
      (pending) => !pendingBefore.has(pending.id) && pending.affected.entityIds.includes(entity.id),
    );
  if (unsent?.status === "uncertain")
    throw new Error(
      unsent.error ??
        "The relations write outcome is unconfirmed. Refresh before editing again; your draft is retained in the dialog.",
    );
  throw new Error(
    unsent?.error ??
      "The relations write was not confirmed by the server. Your draft is retained in the dialog; review pending edits, refresh, and retry.",
  );
}

function sourceReference(entity: Entity | undefined) {
  if (!entity || storageMode.kind !== "dot-local") return;
  const { sourceType, sourceId, sourcePath, sourcePartial, sourceChecksum } = entity.properties;
  const type = activeProfile()?.nodeTypes.find((node) => node.id === entity.type);
  if (
    !isDotLocalSourceType(type) ||
    type?.localTypeId !== sourceType ||
    typeof sourceType !== "string" ||
    typeof sourceId !== "string"
  )
    return;
  return {
    type: sourceType,
    id: sourceId,
    path: typeof sourcePath === "string" ? sourcePath : undefined,
    partial: sourcePartial === true,
    checksum: typeof sourceChecksum === "string" ? sourceChecksum : undefined,
  };
}

const markdownBodyCache = new Map<string, string>();
async function readObjectMarkdownBody(
  objectId: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  const model = snapshot?.document,
    entity = model?.entities[objectId],
    source = sourceReference(entity);
  if (!model || !entity || !source) return;
  const checksum = entity.properties.sourceChecksum,
    key = `${model.id}/${objectId}/${checksum}`;
  if (markdownBodyCache.has(key)) return markdownBodyCache.get(key);
  const result = await api<SourceObject>(
    `/api/storages/${encode(model.id)}/sources/${encode(source.type)}/${encode(source.id)}`,
    "GET",
    undefined,
    signal,
  );
  if (
    result.entityId !== objectId ||
    (typeof checksum === "string" && result.checksum !== checksum)
  )
    throw new Error(
      "The source changed while its body was loading. Select the object again to read the current Markdown.",
    );
  markdownBodyCache.set(key, result.body);
  if (markdownBodyCache.size > 40) markdownBodyCache.delete(markdownBodyCache.keys().next().value!);
  return result.body;
}

function sourceEditorAction(objectId: string): (() => Promise<void>) | undefined {
  const model = snapshot?.document;
  const profile = activeProfile();
  if (!model || !profile) return;
  const entity = model.entities[objectId];
  const backingId =
    entity &&
    isRelationObjectType(
      profile.nodeTypes.find((item) => item.id === entity.type),
      profile.id,
    )
      ? relationObjectSourceId(entity)
      : undefined;
  if (backingId) {
    const backing = model.relationships[backingId];
    if (!backing) return;
    const editNative = sourceEditorAction(backingId);
    if (editNative) return editNative;
    if (storageMode.kind !== "dot-local")
      return async () => showObjectAttributes("relationship", backingId);
    return async () => {
      if (!(await preparePersistentAction())) return;
      const type = `edge:${canonicalObjectType("relationship", backing, profile)}`;
      const path = `/api/storages/${encode(model.id)}/sources/${encode(type)}/${encode(backingId)}`;
      try {
        await api<SourceObject>(path);
      } catch (error) {
        // Native generic links use universal notation, so resolve ownership from
        // the canonical source index before falling back to their owning object.
        const owner = sourceReference(model.entities[backing.sourceId]);
        if (!(error instanceof ApiError) || error.status !== 404 || !owner) throw error;
        await storageUI.edit(model.id, owner.type, owner.id);
        return;
      }
      await storageUI.edit(model.id, type, backingId);
    };
  }
  const relationship = model.relationships[objectId];
  const sourceEntity = entity ?? (relationship ? model.entities[relationship.sourceId] : undefined);
  const type = entity
    ? profile.nodeTypes.find((item) => item.id === entity.type)
    : relationship
      ? profile.edgeTypes.find((item) => item.id === relationship.type)
      : undefined;
  const source = isDotLocalSourceType(type) ? sourceReference(sourceEntity) : undefined;
  if (!source) return;
  return async () => {
    if (await preparePersistentAction()) await storageUI.edit(model.id, source.type, source.id);
  };
}

function attributesContext(base: ModelSnapshot, profile: Profile): ObjectAttributesContext {
  return {
    getDocument: () => base.document,
    getProfile: () => profile,
    async apply(operations) {
      const current = () =>
        snapshot?.document.id === base.document.id && snapshot.checksum === base.checksum;
      if (!current())
        throw new Error(
          "The model changed while this dialog was open. Reopen it before saving; your draft has been kept.",
        );
      const saved = await submitChanges(operations, base, undefined, true, undefined, current);
      if (!saved)
        throw new Error(
          "These attributes were not saved. Resolve the reported error or reopen the dialog against the latest model.",
        );
    },
    report: (message) => toast(message),
    async saveNativeAttributes(id, attributes) {
      const entity = base.document.entities[id];
      const type = entity && profile.nodeTypes.find((item) => item.id === entity.type);
      const sourceType = entity?.properties.sourceType,
        sourceId = entity?.properties.sourceId,
        checksum = entity?.properties.sourceChecksum;
      if (
        !isDotLocalSourceType(type) ||
        typeof sourceType !== "string" ||
        typeof sourceId !== "string" ||
        typeof checksum !== "string"
      )
        throw new Error(
          "This object does not have a complete native-source reference. Open it in Sources first.",
        );
      const values = nativeAttributeValues({ ...entity }, attributes);
      const operations = objectAttributeOperations(
        base.document,
        profile,
        { kind: "entity", id },
        values,
      );
      if (!operations.length) return;
      const accepted = await enqueueNativeChanges(
        operations,
        base,
        async (confirmed) => {
          const path = `/api/storages/${encode(base.document.id)}/sources/${encode(sourceType)}/${encode(sourceId)}`;
          const source = await api<SourceObject>(path);
          const expectedChecksum = confirmed.document.entities[id]?.properties.sourceChecksum;
          if (
            source.entityId !== id ||
            typeof expectedChecksum !== "string" ||
            source.checksum !== expectedChecksum
          )
            throw new ApiError(
              "The native source changed. Review the saved values before applying these attributes.",
              [],
              409,
              "SOURCE_CONFLICT",
              { method: "PUT", path },
            );
          const update = nativeAttributeUpdate(source, expectedChecksum, values);
          const result = await api<SourceMutationResult>(path, "PUT", update);
          if (result.snapshot) return result.snapshot;
          throw new Error(
            `Source attributes were saved, but the diagram needs repair: ${result.projection.message}`,
          );
        },
        "Edit source attributes",
      );
      if (!accepted)
        throw new Error("These attributes could not be queued. Your draft has been kept.");
    },
    async openSource(id) {
      if (snapshot?.document.id !== base.document.id)
        throw new Error("Open the original model before editing this source.");
      const edit = sourceEditorAction(id);
      if (!edit) throw new Error("The native source is unavailable.");
      await edit();
    },
  };
}

function showObjectAttributes(kind: "entity" | "relationship", id: string): void {
  const base = snapshot,
    profile = activeProfile();
  if (!base || !profile || isBusy()) return;
  try {
    openObjectAttributes(attributesContext(base, profile), { kind, id });
  } catch (error) {
    report(error);
  }
}

async function sourceChanged(next: ModelSnapshot, placement?: SourcePlacement): Promise<void> {
  reportProjectionWarning(next);
  const id = next.document.id;
  void refreshModels().catch(report);
  if (snapshot?.document.id !== id) {
    const currentModelId = snapshot?.document.id,
      currentViewId = viewId;
    if (currentModelId && placement?.viewReference && placement.viewId === currentViewId) {
      await refreshOpen(currentModelId).catch(report);
      if (snapshot?.document.id === currentModelId && viewId === currentViewId)
        await placeSource(placement);
    }
    return;
  }
  const activeViewId = viewId;
  // Native source changes can share the same model revision. A delayed save
  // receipt must not replace a newer filesystem observation at that revision.
  // The GLSP canvas may already have a newer observation while its REST refresh
  // is still in flight, even if the current form snapshot matches the receipt.
  await refreshOpen(id).catch(report);
  if (snapshot?.document.id !== id) return;
  // Source writes are also broadcast to the current GLSP session. Preserve the
  // live canvas and any newer in-flight read. Re-accepting the current snapshot
  // here would invalidate that read even when it has the same numeric revision.
  if (snapshot.checksum === next.checksum && next.persistence) {
    snapshot = { ...snapshot, persistence: next.persistence };
    renderWorkspace();
  }
  if (next.persistence?.index === "pending") toast("Saved. The search index is updating.", "INFO");
  if (
    placement &&
    placement.viewId === activeViewId &&
    snapshot?.document.id === id &&
    viewId === activeViewId
  ) {
    await placeSource({ ...placement, viewId: activeViewId });
  }
}

async function includeSource(
  storageId: string,
  entityId: string,
  viewReference?: ViewReferenceAddress,
): Promise<void> {
  if (viewReference) {
    await placeSource({ viewId, entityId, viewReference });
    return;
  }
  if (snapshot?.document.id !== storageId)
    throw new Error("Open this storage before adding sources to a view.");
  const profile = activeProfile();
  const view = activeView();
  const entity = profile && sourcePlacementEntity(snapshot.document, profile, entityId);
  const relationship = snapshot.document.relationships[entityId];
  if (profile && view && relationship) {
    if (!allowsEdgeType(profile, view.viewTypeId, relationship.type))
      throw new Error("This view type hides the relationship. Use General or All model to see it.");
    await placeSource({ viewId, entityId });
    return;
  }
  if (!profile || !view || !entity) throw new Error("The source is unavailable in this diagram.");
  if (!allowsNodeType(profile, view.viewTypeId, entity.type))
    throw new Error("This view type hides the source. Use General or All model to see it.");
  await placeSource({ viewId, entityId });
}

async function locateSource(
  storageId: string,
  entityId: string,
  viewReference?: ViewReferenceAddress,
): Promise<void> {
  if (viewReference) {
    await openReferencedModel(viewReference.modelId, viewReference.viewId);
    return;
  }
  if (snapshot?.document.id !== storageId)
    throw new Error("Open this storage before locating its source objects.");
  if (!snapshot.document.entities[entityId] && isRelationObjectId(entityId)) {
    const edge = Object.values(snapshot.document.relationships).find(
      (item) => relationObjectId(item.id) === entityId,
    );
    if (!edge) throw new Error("This relationship source is no longer in the model.");
    if (!Object.values(activeView()?.edges ?? {}).some((item) => item.relationshipId === edge.id))
      await openModel(storageId, ALL_VIEW_ID, snapshot, {
        selection: objectSelection(edge.id, ALL_VIEW_ID),
      });
    const occurrence = Object.values(activeView()?.edges ?? {}).find(
      (item) => item.relationshipId === edge.id,
    );
    if (occurrence) await activeCanvas?.select([edgeKey(occurrence.id)], { center: true });
    return;
  }
  if (!snapshot.document.entities[entityId])
    throw new Error("This source object is no longer in the model.");
  if (!Object.values(activeView()?.nodes ?? {}).some((node) => node.entityId === entityId)) {
    await openModel(storageId, ALL_VIEW_ID, snapshot, {
      selection: objectSelection(entityId, ALL_VIEW_ID),
    });
  }
  const occurrence = Object.values(activeView()?.nodes ?? {}).find(
    (node) => node.entityId === entityId,
  );
  if (occurrence) await activeCanvas?.select([nodeKey(occurrence.id)], { center: true });
}

/** Resolve a first relationship-object placement without authoring another node. */
function sourcePlacementEntity(
  model: ModelSnapshot["document"],
  profile: Profile,
  id: string,
): Entity | undefined {
  if (model.entities[id]) return model.entities[id];
  if (!isRelationObjectId(id)) return;
  const edge = Object.values(model.relationships).find((item) => relationObjectId(item.id) === id);
  if (!edge) return;
  return projectRelationObjects({
    entities: model.entities,
    relationships: model.relationships,
    profile,
    requestedRelationshipIds: [edge.id],
  }).entities.find((entity) => entity.id === id);
}

async function placeSource(placement: SourcePlacement): Promise<void> {
  const base = snapshot;
  const view = activeView();
  const profile = activeProfile();
  if (!base || !view || !profile || placement.viewId !== view.id) return;
  if (placement.viewReference) {
    const type = profile.nodeTypes.find((type) => type.special === "view");
    if (!type || !allowsNodeType(profile, view.viewTypeId, type.id)) {
      toast(
        "This view type hides view references. Use General or All model to include the reference.",
        "INFO",
      );
      return;
    }
    await createNodeAt(
      type.id,
      placement.position ?? activeCanvas?.center() ?? { x: 200, y: 160 },
      { ...placement.viewReference },
    );
    return;
  }
  if (placement.relation) {
    const draft = placement.relation;
    const relation = Object.values(base.document.relationships).find(
      (item) =>
        item.type === draft.typeId &&
        item.sourceId === draft.sourceEntityId &&
        item.targetId === draft.targetEntityId,
    );
    if (!relation) return;
    if (!allowsEdgeType(profile, view.viewTypeId, relation.type)) {
      toast("The source relation is saved. Use General or All model to see it.", "INFO");
      return;
    }
    if (view.all) {
      if (draft.routing || draft.routingPoints?.length)
        await submitChanges(
          [
            {
              kind: "updateEdgeOccurrence",
              viewId: view.id,
              occurrenceId: relation.id,
              routing: draft.routing,
              routingPoints: draft.routingPoints,
            },
          ],
          base,
        );
      return;
    }
    await submitChanges(
      [{ kind: "includeObjects", viewId: view.id, relationshipIds: [relation.id] }],
      base,
    );
    return;
  }
  const relationship = placement.entityId && base.document.relationships[placement.entityId];
  if (relationship) {
    if (!allowsEdgeType(profile, view.viewTypeId, relationship.type)) {
      toast("The relationship is saved. Use General or All model to see it.", "INFO");
      return;
    }
    if (!view.all)
      await submitChanges(
        [{ kind: "includeObjects", viewId: view.id, relationshipIds: [relationship.id] }],
        base,
      );
    return;
  }
  const entity =
    placement.entityId && sourcePlacementEntity(base.document, profile, placement.entityId);
  if (!entity) return;
  if (!allowsNodeType(profile, view.viewTypeId, entity.type)) {
    toast("This view type hides the source. Use General or All model to see it.", "INFO");
    return;
  }
  const existing = Object.values(view.nodes).find((node) => node.entityId === entity.id);
  if (existing && !placement.position) {
    editorUI.selectAfter(base, [nodeKey(existing.id)], { center: true });
    return;
  }
  if (!view.all) {
    await submitChanges(
      [
        {
          kind: "includeObjects",
          viewId: view.id,
          entityIds: [entity.id],
          includeRelations: true,
          position: placement.position ?? activeCanvas?.center(),
        },
      ],
      base,
    );
  } else if (placement.position || !existing) {
    const type = profile.nodeTypes.find((type) => type.id === entity.type)!;
    const { width, height } = existing ?? nodeSize(type.shape, type);
    const position = placement.position ?? activeCanvas?.center() ?? { x: 200, y: 160 };
    await submitChanges(
      [
        {
          kind: "updateNodeOccurrence",
          viewId: view.id,
          occurrenceId: existing?.id ?? entity.id,
          bounds: { x: position.x, y: position.y, width, height },
        },
      ],
      base,
    );
  }
}

function toast(message: string, severity = "ERROR"): void {
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  const element = el("toast");
  element.setAttribute("role", severity === "ERROR" ? "alert" : "status");
  element.dataset.severity = severity.toLowerCase();
  el("toast-message").textContent = message;
  element.hidden = false;
  if (severity !== "ERROR")
    toastTimer = window.setTimeout(() => {
      element.hidden = true;
    }, 4500);
}

function report(error: unknown): void {
  logClientError(error);
  if (error instanceof ApiError && error.details.length) {
    diagnostics = error.details;
    renderDiagnostics();
  }
  const owner =
    error instanceof ApiError
      ? error.details.find((detail) => detail.code === "SOURCE_LOCK_OWNER")?.message
      : undefined;
  toast([describeError(error), owner].filter(Boolean).join("\n"));
}

function setText(tag: keyof HTMLElementTagNameMap, text: string, className?: string): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text: string, className: string, run: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = text;
  element.addEventListener("click", run);
  return element;
}

function renderModels(): void {
  const list = el("models");
  list.replaceChildren();
  if (!models.length)
    list.append(
      setText(
        "p",
        storageMode.kind === "dot-local" ? "No storages yet" : "No models yet",
        "sidebar-empty",
      ),
    );
  for (const model of models) {
    const profile = profiles.find(
      (item) => item.id === model.profile.id && item.version === model.profile.version,
    );
    const item = button("", "nav-item model-item", () => void openModel(model.id));
    const active = model.id === snapshot?.document.id;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    const mark = setText("span", "", "model-mark");
    mark.textContent = (profile?.label ?? "M").slice(0, 1).toUpperCase();
    const content = setText("span", "", "model-item-text");
    content.append(
      setText("strong", model.name),
      setText("small", model.storagePath ?? `Mixed · ${profile?.label ?? model.profile.id}`),
    );
    if (model.storagePath) item.title = model.storagePath;
    item.append(mark, content);
    list.append(item);
  }
}

const viewTreeNavigation = new ViewTreeNavigation();

function scrollViewTreeRow(scroller: HTMLElement, row: Element): void {
  const viewport = scroller.getBoundingClientRect(),
    target = row.getBoundingClientRect();
  const top = viewport.top + scroller.clientTop,
    left = viewport.left + scroller.clientLeft;
  scroller.scrollTop = viewTreeScrollOffset({
    position: scroller.scrollTop,
    scrollSize: scroller.scrollHeight,
    clientSize: scroller.clientHeight,
    targetStart: target.top - top,
    targetEnd: target.bottom - top,
  });
  scroller.scrollLeft = viewTreeScrollOffset({
    position: scroller.scrollLeft,
    scrollSize: scroller.scrollWidth,
    clientSize: scroller.clientWidth,
    targetStart: target.left - left,
    targetEnd: target.right - left,
  });
}

function renderViews(locate = false): void {
  const list = el("views");
  const scroller = el("views-section-content");
  const scrollTop = scroller.scrollTop,
    scrollLeft = scroller.scrollLeft;
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && list.contains(active) ? active : undefined;
  const focusedId = focused?.closest<HTMLElement>("[data-tree-view-id]")?.dataset.treeViewId;
  const profile = activeProfile();
  if (!snapshot || !profile) {
    list.replaceChildren(setText("p", "Open a model", "sidebar-empty"));
    return;
  }
  const rows = hierarchyManagedViews(managedViews(snapshot, profile)).rows;
  const expansion = viewTreeState(snapshot.document.id, "sidebar");
  const locatedId = viewTreeNavigation.reveal(rows, expansion, locate);
  const visible = new Set(
    visibleViewTreeRows(rows, expansion.collapsedIds).map((row) => row.view.id),
  );
  const focusId = locatedId ?? viewTreeFocusId(rows, visible, { currentId: viewId, focusedId });
  const ancestors = new Set(viewTreeAncestors(rows, viewId));
  const toolbar = setText("div", "", "view-tree-toolbar");
  for (const [label, expanded] of [
    ["Expand all", true],
    ["Collapse all", false],
  ] as const) {
    const control = button(label, "view-tree-control", () => {
      if (expanded) expansion.expandAll();
      else expansion.collapseAll(rows);
      renderViews();
      list
        .querySelector<HTMLButtonElement>(
          `[data-tree-action="${expanded ? "expand" : "collapse"}"]`,
        )
        ?.focus({ preventScroll: true });
    });
    control.dataset.treeAction = expanded ? "expand" : "collapse";
    control.disabled = !rows.some((row) => row.hasChildren);
    toolbar.append(control);
  }
  const tree = document.createElement("ul");
  tree.className = "view-tree";
  tree.setAttribute("role", "tree");
  tree.setAttribute("aria-label", "Views");
  const groups = new Map<string, HTMLUListElement>(),
    branches = new Map<string, HTMLLIElement>();
  const focusView = (id: string, scroll = false): void => {
    const branch = branches.get(id);
    branch?.focus({ preventScroll: true });
    const line = scroll && branch?.querySelector(":scope > .view-tree-row");
    if (line) scrollViewTreeRow(scroller, line);
  };
  for (const row of rows) {
    if (!visible.has(row.view.id)) continue;
    const view = row.view,
      expanded = expansion.isExpanded(view.id);
    const branch = document.createElement("li");
    branch.className = "view-tree-node";
    branch.dataset.treeViewId = view.id;
    branch.setAttribute("role", "treeitem");
    branch.setAttribute("aria-level", String(row.depth + 1));
    branch.setAttribute("aria-label", viewAccessibleLabel(view.name, view.dynamic));
    branch.setAttribute("aria-selected", String(view.id === viewId));
    branch.tabIndex = view.id === focusId ? 0 : -1;
    if (row.hasChildren) branch.setAttribute("aria-expanded", String(expanded));
    branch.classList.toggle("has-current-descendant", ancestors.has(view.id));
    branches.set(view.id, branch);
    branch.addEventListener("focus", () => {
      for (const node of branches.values()) node.tabIndex = node === branch ? 0 : -1;
    });
    const line = setText("div", "", "view-tree-row");
    if (row.hasChildren) {
      const toggle = button(expanded ? "⌄" : "›", "view-tree-toggle", () => {
        branch.focus({ preventScroll: true });
        expansion.setExpanded(view.id, !expanded);
        renderViews();
      });
      toggle.tabIndex = -1;
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute(
        "aria-label",
        `${expanded ? "Collapse" : "Expand"} subviews of ${view.name}`,
      );
      toggle.title = `${expanded ? "Collapse" : "Expand"} subviews`;
      line.append(toggle);
    } else {
      const spacer = setText("span", "", "view-tree-spacer");
      spacer.setAttribute("aria-hidden", "true");
      line.append(spacer);
    }
    const item = button("", "nav-item view-item", () => {
      branch.focus({ preventScroll: true });
      if (snapshot && view.id !== viewId) void openModel(snapshot.document.id, view.id, snapshot);
    });
    item.tabIndex = -1;
    item.classList.toggle("active", view.id === viewId);
    item.classList.toggle("all-view", view.all);
    item.dataset.viewId = view.id;
    item.draggable = true;
    item.addEventListener("dragstart", (event) => {
      if (!event.dataTransfer || !snapshot || !canvasVersion) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.setData(
        "application/x-glsp-view-reference",
        JSON.stringify({ modelId: snapshot.document.id, viewId: view.id }),
      );
      event.dataTransfer.effectAllowed = "copy";
    });
    const dynamic = !!snapshot && isDynamicView(snapshot.document, view.id);
    item.classList.toggle("is-dynamic-view", dynamic);
    item.setAttribute("aria-label", viewAccessibleLabel(view.name, dynamic));
    item.title =
      (view.all
        ? "Every node and relationship, automatically included"
        : hasDynamicPresentation(view.id)
          ? "Dynamic view · membership follows its sources and filters"
          : `${view.nodeCount} nodes · ${view.edgeCount} relationships${view.hiddenNodeCount + view.hiddenEdgeCount ? " · some members hidden by view type" : ""}`) +
      " · Drag onto the canvas to reference this view";
    if (view.id === viewId) item.setAttribute("aria-current", "page");
    if (!expanded && ancestors.has(view.id)) item.title += " · Current view is inside this branch";
    item.append(
      setText("span", view.all ? "∞" : "", view.all ? "all-view-mark" : "view-mark"),
      setText("span", view.name, "view-tree-label"),
    );
    if (dynamic) item.append(dynamicViewMarker());
    line.append(item);
    branch.append(line);
    viewUI.decorateTreeItem(branch);
    (row.parentId ? (groups.get(row.parentId) ?? tree) : tree).append(branch);
    if (row.hasChildren) {
      const group = document.createElement("ul");
      group.setAttribute("role", "group");
      group.hidden = !expanded;
      group.className = "view-tree-children";
      groups.set(view.id, group);
      branch.append(group);
    }
    branch.addEventListener("keydown", (event) => {
      if (event.target !== branch || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        item.click();
        return;
      }
      const action = navigateViewTree(rows, expansion.collapsedIds, view.id, event.key);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action.expanded !== undefined) {
        expansion.setExpanded(view.id, action.expanded);
        renderViews();
      } else if (action.focusId) focusView(action.focusId, true);
    });
  }
  list.replaceChildren(toolbar, tree);
  scroller.scrollTop = clampScrollPosition(scrollTop, scroller.scrollHeight, scroller.clientHeight);
  scroller.scrollLeft = clampScrollPosition(scrollLeft, scroller.scrollWidth, scroller.clientWidth);
  if (locatedId) focusView(locatedId, true);
  else if (focusedId && focusId) focusView(focusId);
  else if (focused?.dataset.treeAction) {
    [...toolbar.querySelectorAll("button")]
      .find((control) => control.dataset.treeAction === focused.dataset.treeAction)
      ?.focus({ preventScroll: true });
  }
}

/** Explicitly reveal and scroll to the open view; ordinary re-renders keep the tree position. */
function locateCurrentView(): void {
  if (!snapshot || !activeProfile()) return;
  const toggle = el<HTMLButtonElement>("toggle-views-section");
  if (toggle.getAttribute("aria-expanded") === "false") toggle.click();
  renderViews(true);
}
el("locate-current-view").addEventListener("click", locateCurrentView);

let paletteInputs: { profile: Profile; key: string } | undefined;
let existingPaletteInputs = "";

function renderPalette(): void {
  const palette = el("palette");
  const profile = activeProfile();
  const projected = activeView();
  const previousEntity = document.querySelector<HTMLSelectElement>("#existing-entity")?.value;
  if (!profile) {
    paletteInputs = undefined;
    existingPaletteInputs = "";
    palette.replaceChildren();
    palette.append(setText("p", "Tools appear here when a model is open.", "sidebar-empty"));
    return;
  }
  const connectionType = editorUI.connectionType();
  const key = JSON.stringify([
    projected?.viewTypeId,
    !!canvasVersion && !exclusiveAction,
    storageMode.kind,
    activeTool,
    connectionType,
  ]);
  if (paletteInputs?.profile !== profile || paletteInputs.key !== key) {
    palette.replaceChildren();
    renderTypePalette(palette, {
      profile,
      viewTypeId: projected?.viewTypeId,
      enabled: !!canvasVersion && !exclusiveAction,
      supportsSourceObjects: storageMode.kind === "dot-local",
      activeTool,
      connectionType,
      state: paletteState,
      activate: (kind, type) => void activateTool(kind, type),
      auto: () => void startAutoEdge(),
    });
    paletteInputs = { profile, key };
    existingPaletteInputs = "";
  }
  const view = projected;
  const model = snapshot;
  const existing = palette.querySelector("[data-existing-entities]");
  if (!view || !model || view.all) {
    existing?.remove();
    existingPaletteInputs = "";
    return;
  }
  const visible = new Set(Object.values(view.nodes).map((node) => node.entityId));
  const available = Object.values(model.document.entities)
    .filter(
      (entity) => !visible.has(entity.id) && allowsNodeType(profile, view.viewTypeId, entity.type),
    )
    .sort((a, b) => a.label.localeCompare(b.label));
  const existingKey = JSON.stringify([
    view.id,
    !!canvasVersion,
    available.map((entity) => [entity.id, entity.label]),
  ]);
  if (existingKey === existingPaletteInputs) return;
  existingPaletteInputs = existingKey;
  existing?.remove();
  if (!available.length) return;
  const form = setText("div", "", "existing-entity-form");
  const select = document.createElement("select");
  select.id = "existing-entity";
  select.setAttribute("aria-label", "Existing entity");
  for (const entity of available) select.append(new Option(entity.label, entity.id));
  if (previousEntity && available.some((entity) => entity.id === previousEntity))
    select.value = previousEntity;
  const add = button("Add to this view", "button secondary full-width", () => {
    const displayed = snapshot;
    const target = activeView();
    if (displayed && target && select.value)
      void addExistingEntity(select.value, target, displayed);
  });
  add.disabled = !canvasVersion;
  form.append(select, add);
  const disclosure = document.createElement("details");
  disclosure.open = true;
  disclosure.className = "palette-disclosure";
  disclosure.dataset.existingEntities = "";
  disclosure.append(setText("summary", "Existing entities"), form);
  palette.append(disclosure);
}

async function addExistingEntity(
  entityId: string,
  view: ViewProjection,
  displayed: ModelSnapshot,
): Promise<void> {
  const entity = displayed.document.entities[entityId];
  const profile = profileOf(displayed);
  // The optional palette can still show an earlier snapshot during activity.
  if (
    !entity ||
    !profile ||
    !allowsNodeType(profile, view.viewTypeId, entity.type) ||
    Object.values(view.nodes).some((node) => node.entityId === entityId)
  ) {
    renderPalette();
    return;
  }
  const type = profile.nodeTypes.find((type) => type.id === entity.type);
  // includeObjects creates canonical source geometry, independent of display mode.
  const appearance = type && nodeTypeForView(type, {}, entity);
  const size = nodeSize(
    appearance?.shape ?? "rect",
    appearance && { ...appearance, systemId: appearance.systemId ?? profile.id },
  );
  const center = activeCanvas?.center() ?? { x: 160, y: 120 };
  const origin = {
    x: Math.round(center.x - size.width / 2),
    y: Math.round(center.y - size.height / 2),
  };
  const nodes = Object.values(view.nodes);
  const positions = [
    origin,
    ...[1, -1, 2, -2].flatMap((offset) => [
      { x: origin.x + offset * (size.width + 24), y: origin.y },
      { x: origin.x, y: origin.y + offset * (size.height + 24) },
    ]),
  ];
  const candidates = positions.map((position) => snapNodePosition(position, size, editorUI.grid()));
  const point =
    candidates.find(({ x, y }) =>
      nodes.every(
        (node) =>
          x + size.width + 8 <= node.x ||
          x >= node.x + node.width + 8 ||
          y + size.height + 8 <= node.y ||
          y >= node.y + node.height + 8,
      ),
    ) ?? candidates[0];
  await submitChanges(
    [{ kind: "includeObjects", viewId: view.id, entityIds: [entityId], position: point }],
    displayed,
  );
}

let fullChromePending = false;

/** Canonical edits are already visible. Batch only the surrounding derived controls. */
function renderEditorChrome(full = false): void {
  // History boundaries affect Undo/Redo and must follow the authoritative
  // snapshot immediately, even when their surrounding panels are deferred.
  if (snapshot) editorUI.history.observe(snapshot);
  fullChromePending ||= full;
  markInspectorPending();
  // Retain the cursor when input interrupts a slice; a new render request
  // replaces this job and rebuilds its stage list against the latest snapshot.
  const stages: (() => void)[] = [
    ...(fullChromePending ? [renderModels, renderViews] : []),
    renderPalette,
    () => {
      backgroundWork.cancel("inspector");
      renderInspectorNow();
    },
    () => editorUI.render(),
    () => {
      if (fullChromePending) viewUI.render();
      else viewUI.rendered();
    },
    () => existingLinksUI.render(),
  ];
  let cursor = 0;
  backgroundWork.schedule("workspace-panels", async (task) => {
    while (cursor < stages.length) {
      if (!task.isCurrent()) return;
      stages[cursor++]();
      await task.checkpoint();
    }
    if (task.isCurrent()) fullChromePending = false;
  });
}

function hasDynamicPresentation(targetViewId = viewId): boolean {
  return (
    !!snapshot &&
    (isDynamicView(snapshot.document, targetViewId) ||
      (viewFilter?.mode === "visible" &&
        viewFilter.modelId === snapshot.document.id &&
        viewFilter.viewId === targetViewId))
  );
}

function renderWorkspace(): void {
  const view = activeView();
  const profile = activeProfile();
  const estimation = !!profile && !!view && estimationPresentation(profile, view);
  const planning = !!profile && !!view && planningPresentation(profile, view);
  const specialized =
    !!profile && !!view && (modelingPresentation(profile, view) || lensPresentation(profile, view));
  el("workspace").classList.toggle("estimation-mode", estimation);
  el("workspace").classList.toggle("planning-mode", planning);
  // The tree owns its cross-link overlay. The GLSP-only route preview cannot
  // attach to this renderer and need not scan or route the same relationships.
  el("show-existing-links").hidden = estimation || planning || specialized;
  el("existing-links-status").hidden = estimation || planning || specialized;
  const model = snapshot?.document;
  const isStorage = storageMode.kind === "dot-local";
  const referenceFailure = !model && initialReferenceFailure;
  const path = model ? models.find((entry) => entry.id === model.id)?.storagePath : undefined;
  el("top-model").textContent = model?.name ?? "Workspace";
  el("top-model").title = [model?.name, path].filter(Boolean).join("\n");
  el("storage-open").hidden = !isStorage || !model;
  el<HTMLButtonElement>("semantic-workspace-open").disabled = !model;
  semanticWorkspace.refresh();
  el<HTMLButtonElement>("export-mermaid").disabled = !model;
  el<HTMLButtonElement>("export-svg").disabled = !model || !view;
  el<HTMLButtonElement>("link-context").disabled = !model;
  el<HTMLButtonElement>("explore-context").disabled = !model;
  renderExploreContext();
  el("workspace-list-label").textContent = isStorage ? "Storages" : "Models";
  const newLabel = isStorage ? "New storage" : "New model";
  el("new-model").setAttribute("aria-label", newLabel);
  el("new-model").title = newLabel;
  el("empty-create").textContent = newLabel;
  const profileChip = el("top-profile");
  profileChip.textContent = profile
    ? `${new Set(profile.nodeTypes.map((type) => type.systemId ?? profile.id)).size} systems`
    : "";
  profileChip.hidden = !profile;
  el("safe-copy").hidden =
    !model || ![model.profile, ...(model.systems ?? [])].some((pin) => isLegacySafeSystem(pin.id));
  el<HTMLButtonElement>("safe-copy").disabled = isBusy();
  el("view-title").textContent = view?.name ?? (isStorage ? "Your storages" : "Your models");
  el("view-title").title = view?.name ?? "";
  if (view && model && isDynamicView(model, view.id)) el("view-title").append(dynamicViewMarker());
  el("top-view-controls").hidden = !view;
  el("view-subtitle").replaceChildren();
  if (view?.parentViewId && snapshot && profile) {
    const parent = listViews(snapshot.document, profile).find(
      (item) => item.id === view.parentViewId,
    );
    if (parent) {
      const link = button(parent.name, "parent-view-link", () => {
        if (snapshot) void openModel(snapshot.document.id, parent.id, snapshot);
      });
      const dynamic = isDynamicView(snapshot.document, parent.id);
      link.setAttribute("aria-label", viewAccessibleLabel(parent.name, dynamic));
      link.title = parent.name;
      if (dynamic) link.append(dynamicViewMarker());
      el("view-subtitle").append(link, setText("span", " / "));
    }
  }
  const count = el("view-count");
  const n = Object.keys(view?.nodes ?? {}).length;
  const m = Object.keys(view?.edges ?? {}).length;
  const showCounts = !!view && !hasDynamicPresentation(view.id);
  count.textContent = showCounts
    ? `${n} ${n === 1 ? "node" : "nodes"} · ${m} ${m === 1 ? "link" : "links"}`
    : "";
  count.hidden = !showCounts;
  el("canvas-tools").hidden = !view;
  el("revision").textContent = model ? `Revision ${model.revision}` : "";
  el("rename-view").hidden = !view || view.all;
  el<HTMLButtonElement>("validate").disabled = !model;
  el<HTMLButtonElement>("new-view").disabled = !model;
  el<HTMLButtonElement>("locate-current-view").disabled = !model;
  el<HTMLButtonElement>("schema-overview").disabled = !model;
  el<HTMLButtonElement>("flex-card-types").disabled = !model || isBusy();
  const overlay = el("canvas-overlay");
  overlay.hidden = estimation || planning || specialized || (!!view && n > 0) || !!activeTool;
  el("empty-title").textContent = referenceFailure
    ? "Referenced view could not be opened"
    : view
      ? view.hiddenNodeCount
        ? "No objects match this view type"
        : view.all
          ? "This model has no objects yet"
          : "This view is empty"
      : isStorage
        ? "Create your first storage"
        : "Create your first model";
  el("empty-description").textContent = referenceFailure
    ? `${referenceFailure} Choose a ${isStorage ? "storage" : "model"} from the sidebar to continue.`
    : view
      ? view.hiddenNodeCount
        ? "The view’s objects and layout are retained. Choose General above to reveal them."
        : "Choose a node under Create, or use Model objects to add existing objects and connections."
      : isStorage
        ? "Open a storage to diagram and edit its source files."
        : "Start a model and combine architecture, delivery, knowledge, and custom types. Each system keeps its own rules.";
  el("empty-create").hidden = !!view || !!referenceFailure;
  el("empty-sample").hidden = !!view || !!referenceFailure;
  renderPresentationControl();
  renderViewUpdateStatus();
  refreshSaveState();
  renderEditorChrome(true);
}

syncStatus = createSyncStatus(el("save-state"), {
  state: pendingEdits,
  confirmed: () => snapshot && confirmedSnapshot(snapshot.document.id),
  cancel(id) {
    const edits = snapshot && optimisticModels.get(snapshot.document.id);
    if (!edits?.cancel(id)) return;
    editorUI.history.reject(id);
    editCallbacks.delete(id);
    publishWorkingModel(edits);
    scheduleQueuedEdits(edits);
  },
  dismiss(id) {
    const edits = snapshot && optimisticModels.get(snapshot.document.id);
    if (edits?.dismiss(id)) {
      editCallbacks.delete(id);
      publishWorkingModel(edits);
    }
  },
  applyToLatest(id) {
    const edits = snapshot && optimisticModels.get(snapshot.document.id);
    if (!edits) return;
    edits.rebase(id);
    publishWorkingModel(edits);
    scheduleQueuedEdits(edits);
  },
  async refresh() {
    if (snapshot) await refreshOpen(snapshot.document.id);
  },
  report,
});
window.addEventListener("beforeunload", (event) => {
  if (
    !inspectorAutosave.hasUnsettled() &&
    !editorUI.hasUnsettledConnectionSettings() &&
    ![...optimisticModels.values()].some((edits) =>
      edits.state.pending.some((edit) => edit.status !== "failed"),
    )
  )
    return;
  event.preventDefault();
  event.returnValue = "";
});
window.addEventListener("pagehide", () => {
  void inspectorAutosave.flushAll();
  void editorUI.flushConnectionSettings();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    void inspectorAutosave.flushAll();
    void editorUI.flushConnectionSettings();
  }
});

function refreshSaveState(): void {
  const state = el("save-state");
  const pending = pendingEdits()?.pending ?? [];
  const awaiting = pending.filter(
    (edit) => edit.status === "queued" || edit.status === "sending",
  ).length;
  const issues = pending.filter((edit) => !["queued", "sending"].includes(edit.status));
  state.dataset.saving = String(
    awaiting > 0 || pendingGeometry > 0 || creationCounts.saving > 0 || deletionCounts.saving > 0,
  );
  state.lastChild!.textContent = snapshot
    ? issues.length
      ? ` ${issues.length} ${issues.length === 1 ? "change needs" : "changes need"} attention${awaiting ? ` · ${awaiting} syncing` : ""}`
      : awaiting
        ? ` ${awaiting} ${awaiting === 1 ? "change" : "changes"} waiting for sync`
        : deletionCounts.uncertain
          ? " Deletion not confirmed · check status"
          : deletionCounts.saving
            ? " Deleting…"
            : creationCounts.uncertain
              ? " Creation not confirmed · check status"
              : creationCounts.failed
                ? " Creation not saved · preview only"
                : creationCounts.saving
                  ? " Saving node…"
                  : isBusy()
                    ? " Saving…"
                    : pendingGeometry
                      ? " Saving layout…"
                      : dynamicLayout.active()
                        ? " Live layout · memory buffer"
                        : snapshot.persistence?.index === "pending"
                          ? " Saved · index updating"
                          : " Saved locally"
    : " Local workspace";
  syncStatus?.render();
}

function refreshStatus(): void {
  const indicator = el("canvas-status");
  const gesture = activeCanvas?.gestureState();
  if (!snapshot)
    indicator.textContent =
      initialReferenceFailure ??
      (storageMode.kind === "dot-local"
        ? "Choose or create a storage to start."
        : "Choose or create a model to start.");
  else if (!canvasVersion) indicator.textContent = "Connecting diagram editor…";
  else if (gesture === "auto-source")
    indicator.textContent = "Auto edge · Click the first node or port · Esc cancels";
  else if (gesture === "auto-choice")
    indicator.textContent = "Choose a relationship and direction · Nothing is saved yet";
  else if (gesture === "edge-draft")
    indicator.textContent =
      "Click a target to connect · Click blank space for bends · Right-click steps back · Esc cancels";
  else if (gesture === "reconnect") indicator.textContent = "Choose a new endpoint · Esc cancels";
  else if (activeTool)
    indicator.textContent =
      activeTool.kind === "node"
        ? "Click the canvas to place the node · Esc to cancel"
        : "Click the source, then the target · Esc to cancel";
  else if (viewFilter?.mode === "visible")
    indicator.textContent =
      "Filtered view · Showing matches and their relationship endpoints · Clear filter to restore the full view";
  else if (isModelingCanvas(activeCanvas))
    indicator.textContent =
      "Typed model view · Select a canonical object · Edit fields and members through the view toolbar";
  else if (isLensCanvas(activeCanvas))
    indicator.textContent =
      "Canonical view · Filters change display only · Enter opens the source · All model returns to the graph";
  else if (isPlanningCanvas(activeCanvas))
    indicator.textContent =
      "Planning · Arrow keys navigate · Enter or F2 edits · Shift+click opens details · Insert adds";
  else if (isEstimationCanvas(activeCanvas))
    indicator.textContent =
      "Estimation tree · Insert adds child · Enter adds sibling · F2 edits · Drag onto a node to reparent";
  else indicator.textContent = "Drag to move · Right-drag to pan · ? for shortcuts";
  const activeView = snapshot?.document.views[viewId];
  if (activeView) {
    const nodeCount = Object.keys(activeView.nodes).length,
      edgeCount = Object.keys(activeView.edges).length;
    if (nodeCount > 8000 || edgeCount > 16000)
      indicator.textContent +=
        " · Very large view: layout and rendering may be slow; consider splitting into subviews";
    else if (nodeCount > 2000 || edgeCount > 4000)
      indicator.textContent +=
        " · Large view: layout applies to smaller scopes; consider subviews for faster arrangement";
  }
}

async function refreshStorageIssues(task?: IdleWorkTask): Promise<void> {
  const issues = await api<{ message: string }[]>(
    "/api/storage-issues",
    "GET",
    undefined,
    task?.signal,
  );
  if (task && !task.isCurrent()) return;
  const panel = el("storage-issues");
  panel.replaceChildren();
  panel.hidden = !issues.length;
  if (!issues.length) return;
  const details = document.createElement("details");
  details.append(
    setText(
      "summary",
      `${issues.length} ${issues.length === 1 ? "model file could" : "model files could"} not be read`,
    ),
  );
  const messages = document.createElement("ul");
  for (const issue of issues) messages.append(setText("li", issue.message));
  details.append(messages);
  panel.append(details);
}

function observeModelSummary(next: ModelSnapshot): void {
  const model = next.document;
  const entry = models.find((item) => item.id === model.id);
  if (entry)
    Object.assign(entry, {
      name: model.name,
      profile: model.profile,
      systems: model.systems,
      revision: model.revision,
      entityCount: Object.keys(model.entities).length,
      relationshipCount: Object.keys(model.relationships).length,
    });
}

async function refreshModels(task?: IdleWorkTask): Promise<void> {
  const next = await api<ModelSummary[]>(
    storageMode.kind === "dot-local" ? "/api/storages" : "/api/models",
    "GET",
    undefined,
    task?.signal,
  );
  if (task && !task.isCurrent()) return;
  models = next;
  if (snapshot) observeModelSummary(snapshot);
  renderModels();
  if (task) {
    await task.checkpoint();
    await refreshStorageIssues(task);
  } else void refreshStorageIssues().catch(() => undefined);
}

function scheduleModelListRefresh(): void {
  backgroundWork.schedule("model-list", (task) => refreshModels(task));
}

function scheduleModelRefresh(modelId: string, checksum?: string, versionedEvent = false): void {
  backgroundWork.schedule("open-model", async (task) => {
    if (
      snapshot?.document.id !== modelId ||
      (checksum === snapshot.checksum &&
        (versionedEvent || snapshot.persistence?.index !== "pending"))
    )
      return;
    // A server event can arrive before its own save response. Let that response
    // publish first, then discard the redundant read by checksum.
    if (
      exclusiveAction ||
      optimisticModels.get(modelId)?.state.pending.some((edit) => edit.status === "sending")
    ) {
      scheduleModelRefresh(modelId, checksum, versionedEvent);
      return;
    }
    await refreshOpen(modelId, undefined, task);
  });
}

function readMountedModel(modelId: string, signal?: AbortSignal) {
  const path = `/api/models/${encode(modelId)}`;
  return api<{ snapshot: ModelSnapshot; profile: Profile }>(
    `${path}/profile?includeSnapshot=1`,
    "GET",
    undefined,
    signal,
  );
}

async function refreshOpen(
  modelId: string,
  receipt?: ModelSnapshot,
  task?: IdleWorkTask,
): Promise<ModelSnapshot | undefined> {
  const sequence = ++refreshSequence;
  if (mountedProfile?.modelId === modelId) {
    // One atomic profile + snapshot observation replaces the former model read
    // followed by a second full observation of the same mounted storage.
    const mounted = await readMountedModel(modelId, task?.signal);
    if (
      (task && !task.isCurrent()) ||
      sequence !== refreshSequence ||
      snapshot?.document.id !== modelId ||
      isOlderSnapshot(mounted.snapshot, snapshot)
    )
      return;
    acceptModelObservation(mounted);
    return snapshot;
  }
  const next =
    receipt && snapshot?.document.id === modelId && hasComparableProjectionOrder(receipt, snapshot)
      ? receipt
      : await api<ModelSnapshot>(`/api/models/${encode(modelId)}`, "GET", undefined, task?.signal);
  if (
    (task && !task.isCurrent()) ||
    sequence !== refreshSequence ||
    snapshot?.document.id !== modelId ||
    isOlderSnapshot(next, snapshot)
  )
    return;
  acceptSnapshot(next);
  return snapshot;
}

function acceptModelObservation(observation: ModelObservation): void {
  if (observation.profile)
    mountedProfile = { modelId: observation.snapshot.document.id, profile: observation.profile };
  acceptSnapshot(observation.snapshot);
}

interface ReceiptContext {
  generation: number;
  sequence: number;
}
const receiptContextCurrent = (context?: ReceiptContext) =>
  !!context && context.generation === openGeneration && context.sequence === refreshSequence;
function canAssociateReceipt(receipt: ModelSnapshot, context?: ReceiptContext): boolean {
  if (snapshot?.document.id !== receipt.document.id) return receiptContextCurrent(context);
  if (isOlderSnapshot(receipt, snapshot)) return false;
  return (
    receiptContextCurrent(context) ||
    snapshot.checksum === receipt.checksum ||
    (receipt.projectionGeneration !== undefined &&
      hasComparableProjectionOrder(receipt, snapshot) &&
      isOlderSnapshot(snapshot, receipt))
  );
}
function acceptCommittedSnapshot(
  beforeChecksum: string,
  receipt: ModelSnapshot,
  context?: ReceiptContext,
): void {
  reportProjectionWarning(receipt);
  const modelId = receipt.document.id;
  if (snapshot?.document.id !== modelId) return;
  if (isOlderSnapshot(receipt, snapshot)) return;
  if (
    snapshot.checksum === receipt.checksum &&
    snapshot.persistence?.index !== "pending" &&
    receipt.persistence?.index === "pending"
  )
    return; // A fresh publication already overtook this receipt.
  if (
    mountedProfile?.modelId === modelId &&
    !sameDiagramProfileInputs(snapshot.document, receipt.document, mountedProfile.profile)
  ) {
    // A durable receipt can still change the composed profile. Load that pair
    // atomically before installing either a pending or indexed document.
    void refreshOpen(modelId, receipt).catch(report);
    return;
  }
  if (isMatchedPendingReceipt(snapshot, beforeChecksum, receipt, receiptContextCurrent(context))) {
    acceptSnapshot(receipt);
    return;
  }
  if (
    receipt.persistence?.index === "pending" &&
    receipt.projectionGeneration === undefined &&
    !receiptContextCurrent(context)
  ) {
    void refreshOpen(modelId).catch(report);
    return;
  }
  // An old-cache or pending-index receipt cannot order the serving projection.
  // A fresh sequenced read establishes which database observation is current.
  if (!hasComparableProjectionOrder(receipt, snapshot)) {
    void refreshOpen(modelId).catch(report);
    return;
  }
  if (snapshot.checksum === receipt.checksum) {
    acceptSnapshot(receipt);
    return;
  }
  if (snapshot.checksum !== beforeChecksum) {
    void refreshOpen(modelId).catch(report);
    return;
  }
  acceptSnapshot(receipt);
}

function reportProjectionWarning(next: ModelSnapshot): void {
  const persistence = next.persistence;
  if (persistence?.index === "fresh") {
    projectionWarnings.delete(next.document.id);
    return;
  }
  if (persistence?.index !== "pending" || !persistence.error) return;
  const key = JSON.stringify([next.checksum, persistence.error]);
  if (projectionWarnings.get(next.document.id) === key) return;
  projectionWarnings.set(next.document.id, key);
  console.warn(
    formatLogMessage("[Model Studio] Source saved; database reconciliation is pending."),
    {
      modelId: next.document.id,
      revision: next.document.revision,
      checksum: next.checksum,
      source: persistence.source,
      error: persistence.error,
    },
  );
}

function acceptSnapshot(next: ModelSnapshot): void {
  const edits = optimisticModels.get(next.document.id);
  const previous =
    edits?.confirmed ?? (snapshot?.document.id === next.document.id ? snapshot : undefined);
  if (previous && isOlderSnapshot(next, previous)) return;
  // Local projection snapshots have truthful server metadata, but their document
  // is not an authoritative observation. Navigation may pass one back to us.
  if (edits && next === edits.state.snapshot) {
    publishWorkingModel(edits);
    return;
  }
  if (previous?.checksum === next.checksum) next = { ...next, document: previous.document };
  reportProjectionWarning(next);
  if (
    next.projectionEpoch !== undefined &&
    next.projectionGeneration !== undefined &&
    next.persistence?.index !== "pending"
  )
    lastIndexedPublication = { modelId: next.document.id, version: snapshotVersion(next) };
  if (
    !previous ||
    previous.checksum !== next.checksum ||
    snapshotPublicationKey(previous) !== snapshotPublicationKey(next)
  )
    ++refreshSequence;
  if (edits) {
    edits.observe(
      next,
      mountedProfile?.modelId === next.document.id ? mountedProfile.profile : profileOf(next),
    );
    publishWorkingModel(edits);
    scheduleQueuedEdits(edits);
  } else renderWorkingSnapshot(next);
}

function publishWorkingModel(edits: OptimisticEdits): void {
  const state = edits.state;
  if (snapshot?.document.id !== state.snapshot.document.id) return;
  activeCanvas?.setPendingEdits?.(state);
  renderWorkingSnapshot(state.snapshot);
}

function renderWorkingSnapshot(next: ModelSnapshot): void {
  reportProjectionWarning(next);
  if (snapshot?.document.id === next.document.id && isOlderSnapshot(next, snapshot)) return;
  viewUpdateReview?.observe(next);
  objectMergeDialog?.observe(next);
  objectConversionDialog?.observe(next);
  if (
    next.projectionEpoch !== undefined &&
    next.projectionGeneration !== undefined &&
    next.persistence?.index !== "pending"
  )
    lastIndexedPublication = { modelId: next.document.id, version: snapshotVersion(next) };
  // SSE may already have installed the exact snapshot before its own operation
  // acknowledgement arrives. Preserve the durable receipt without rebuilding
  // every inspector, palette and preview for the same source checksum twice.
  if (snapshot?.document.id === next.document.id && snapshot.document === next.document) {
    const publicationChanged =
      (next.projectionGeneration !== undefined &&
        next.projectionGeneration !== snapshot.projectionGeneration) ||
      (next.projectionEpoch !== undefined && next.projectionEpoch !== snapshot.projectionEpoch);
    if (next.persistence || publicationChanged)
      snapshot = {
        ...snapshot,
        ...(next.projectionGeneration === undefined
          ? {}
          : { projectionGeneration: next.projectionGeneration }),
        ...(next.projectionEpoch === undefined ? {} : { projectionEpoch: next.projectionEpoch }),
        ...(next.persistence ? { persistence: next.persistence } : {}),
      };
    if (publicationChanged) editorUI.history.observe(snapshot);
    // The queue can publish a sending receipt while navigation away from a
    // locally deleted view is yielding. Never send that document to its old
    // canvas: the projection no longer exists, even though the canvas does.
    if (viewId === ALL_VIEW_ID || Object.hasOwn(snapshot.document.views, viewId)) {
      if (activeProfile()) activeCanvas?.update?.(snapshot, activeProfile()!);
      activeCanvas?.observeCreations?.(snapshot);
      activeCanvas?.observeDeletions?.(snapshot);
    }
    refreshSaveState();
    return;
  }
  if (finiteLayout?.phase === "planning")
    cancelFiniteLayout("Layout cancelled because the diagram changed.", true);
  // A duplicate receipt must not invalidate a read already observing a newer
  // filesystem generation than the snapshot currently displayed here.
  rebaseInspectorDrafts(next);
  const previousViewParent =
    snapshot?.document.id === next.document.id
      ? snapshot.document.views[viewId]?.parentViewId
      : undefined;
  const previousProfile = snapshot && profileOf(snapshot);
  if (
    !mountedProfile &&
    snapshot?.document.id === next.document.id &&
    previousProfile &&
    sameDiagramProfileInputs(snapshot.document, next.document, previousProfile)
  )
    profileCache.set(next, previousProfile);
  snapshot = next;
  viewUI.refreshManager();
  observeModelSummary(next);
  storageUI.observe(next);
  if (viewId !== ALL_VIEW_ID && !Object.hasOwn(next.document.views, viewId)) {
    // A receipt may replace the working document before navigation has retired
    // the old canvas. Keep the original parent and one navigation in flight.
    if (
      removedViewNavigation?.modelId === next.document.id &&
      removedViewNavigation.viewId === viewId
    )
      return;
    const fallback =
      previousViewParent &&
      (previousViewParent === ALL_VIEW_ID || Object.hasOwn(next.document.views, previousViewParent))
        ? previousViewParent
        : ALL_VIEW_ID;
    const navigation = { modelId: next.document.id, viewId, targetViewId: fallback };
    removedViewNavigation = navigation;
    void openModel(next.document.id, navigation.targetViewId, next, {
      settleInline: false,
      refreshSources: false,
      history: "replace",
    })
      .catch(report)
      .finally(() => {
        if (removedViewNavigation === navigation) removedViewNavigation = undefined;
      });
    return;
  }
  dynamicLayout.observe(next);
  const nextProfile = activeProfile();
  const nextView = activeView();
  if (
    activeCanvas &&
    nextProfile &&
    nextView &&
    (isEstimationCanvas(activeCanvas) !== estimationPresentation(nextProfile, nextView) ||
      isPlanningCanvas(activeCanvas) !== planningPresentation(nextProfile, nextView) ||
      isModelingCanvas(activeCanvas) !== modelingPresentation(nextProfile, nextView) ||
      isLensCanvas(activeCanvas) !== lensPresentation(nextProfile, nextView))
  ) {
    // The outgoing GLSP canvas must render the new pending-edit generation
    // before navigation waits for its geometry/render drain.
    if (!isSpecialCanvas(activeCanvas)) activeCanvas.update?.(next, nextProfile);
    void openModel(next.document.id, viewId, next, {
      settleInline: false,
      refreshSources: false,
      history: "replace",
    });
    return;
  }
  if (nextProfile) activeCanvas?.update?.(next, nextProfile);
  activeCanvas?.observeCreations?.(next);
  activeCanvas?.observeDeletions?.(next);
  diagnostics = undefined;
  renderDiagnostics();
  renderWorkspace();
  refreshStatus();
}

function rememberRoute(mode: RouteHistoryMode = "push"): void {
  rememberEditorRoute(
    window,
    { modelId: snapshot?.document.id, viewId, selection: selected },
    mode,
  );
}

function openViewInNewWindow(targetViewId: string, modelId = snapshot?.document.id): void {
  if (!modelId) return;
  const url = editorRouteUrl(location.href, {
    modelId,
    viewId: targetViewId,
    selection: [],
    intent: "reference",
  });
  window.open(url.href, "_blank", "noopener,noreferrer");
}

function availableSelection(ids: readonly string[], view = activeView()): string[] {
  return navigationSelection(ids).filter((key) =>
    key.startsWith("node:") ? !!view?.nodes[key.slice(5)] : !!view?.edges[key.slice(5)],
  );
}

function objectSelection(objectId: string, targetViewId: string): string[] {
  const profile = activeProfile();
  if (!snapshot || !profile) return [];
  const view = projectView(snapshot.document, profile, targetViewId);
  return [
    ...Object.values(view.nodes)
      .filter((node) => node.entityId === objectId)
      .map((node) => nodeKey(node.id)),
    ...Object.values(view.edges)
      .filter((edge) => edge.relationshipId === objectId)
      .map((edge) => edgeKey(edge.id)),
  ];
}

/** Replay the address without appending entries or refreshing authored view sources. */
async function restoreBrowserRoute(): Promise<void> {
  agentProposalOverlay?.clear();
  const requestedLocation = location.href;
  const route = readEditorRoute(requestedLocation);
  if (route.intent === "reference") {
    await openReferencedModel(route.modelId, route.viewId, {
      history: "replace",
      selection: route.selection,
      refreshSources: false,
    });
    return;
  }
  const chosen = models.find((model) => model.id === route.modelId) ?? models[0];
  if (!chosen) return;
  const selection = chosen.id === route.modelId ? route.selection : [];
  const targetView = route.viewId;
  if (
    snapshot?.document.id === chosen.id &&
    targetView === viewId &&
    activeCanvas &&
    routeReadyGeneration === openGeneration
  ) {
    const request = ++routeRequest,
      canvas = activeCanvas;
    navigationRequest?.abort();
    referenceNavigationRequest?.abort();
    restoringContext++;
    try {
      const ids = availableSelection(selection);
      if (viewFilter?.mode === "visible") {
        const visible = new Set(
          [...viewFilter.nodeIds, ...viewFilter.contextNodeIds]
            .map(nodeKey)
            .concat([...viewFilter.edgeIds, ...(viewFilter.contextEdgeIds ?? [])].map(edgeKey)),
        );
        if (ids.some((id) => !visible.has(id))) {
          await viewUI.clearFilterForNavigation();
          if (request !== routeRequest || canvas !== activeCanvas) return;
        }
      }
      // Finish replay before the next gesture; a pan animation would otherwise
      // keep suppressing an immediately following user selection.
      await canvas.select(ids, { center: true, animate: false });
    } finally {
      restoringContext--;
      if (
        request === routeRequest &&
        canvas === activeCanvas &&
        location.href === requestedLocation
      ) {
        routeReadyGeneration = openGeneration;
        rememberContext();
        rememberRoute("replace");
      }
    }
    return;
  }
  await openModel(chosen.id, targetView, undefined, {
    history: "replace",
    selection,
    refreshSources: false,
  });
}

window.addEventListener("popstate", () => void restoreBrowserRoute().catch(report), {
  signal: pageLifetime.signal,
});

interface OpenModelOptions {
  settleInline?: boolean;
  refreshSources?: boolean;
  /** Source links must not silently substitute another view or selection. */
  strictReference?: boolean;
  history?: RouteHistoryMode;
  selection?: string[];
  expectedLocation?: string;
  referenceTarget?: ViewReferenceAddress;
}

async function openReferencedModel(
  modelId?: string,
  requestedView?: string,
  options: Omit<OpenModelOptions, "referenceTarget"> = {},
): Promise<void> {
  const address = referenceNavigationAddress(modelId, requestedView);
  await openModel(address.modelId, address.viewId, undefined, {
    ...options,
    referenceTarget: address,
  });
}

function assertOriginalReference(
  source: ModelSnapshot,
  profile: Profile,
  targetViewId: string,
  selection: readonly string[],
): void {
  if (targetViewId !== ALL_VIEW_ID && !Object.hasOwn(source.document.views, targetViewId))
    throw new Error(
      "The original view no longer exists. Its captured prompt or diagram excerpt remains available.",
    );
  const view = projectView(source.document, profile, targetViewId);
  if (
    selection.some((key) =>
      key.startsWith("node:")
        ? !Object.hasOwn(view.nodes, key.slice(5))
        : key.startsWith("edge:")
          ? !Object.hasOwn(view.edges, key.slice(5))
          : true,
    )
  )
    throw new Error(
      "A selected occurrence is no longer available in the original view. The captured excerpt remains available; open the view separately to inspect its current contents.",
    );
}

async function openModel(
  modelId: string,
  requestedView?: string,
  preloaded?: ModelSnapshot,
  options: OpenModelOptions = {},
): Promise<void> {
  agentProposalOverlay?.clear();
  referenceNavigationRequest?.abort();
  const request = ++routeRequest,
    previousCanvas = activeCanvas,
    previousGeneration = openGeneration;
  const expectedLocation = location.href;
  let referenceObservation: ModelObservation | undefined;
  if (options.referenceTarget) {
    navigationRequest?.abort();
    const controller = new AbortController();
    referenceNavigationRequest = controller;
    const signal = AbortSignal.any([controller.signal, pageLifetime.signal]);
    const isCurrent = () =>
      !signal.aborted && request === routeRequest && location.href === expectedLocation;
    try {
      referenceObservation = await readReferencedModel(
        options.referenceTarget,
        (id) =>
          options.strictReference || storageMode.kind === "dot-local"
            ? readMountedModel(id, signal)
            : api<ModelSnapshot>(`/api/models/${encode(id)}`, "GET", undefined, signal).then(
                (snapshot) => ({ snapshot }),
              ),
        isCurrent,
      );
      if (!referenceObservation || !isCurrent()) return;
      // Rebase pending local edits without replacing the mounted canvas. A
      // pending deletion must not reopen an object that only exists on disk.
      const cached = optimisticModels.get(modelId);
      if (cached) cached.observe(referenceObservation.snapshot, referenceObservation.profile);
      const observed = cached?.state.snapshot ?? referenceObservation.snapshot;
      assertReferencedView(observed.document, options.referenceTarget);
      if (options.strictReference) {
        const profile = referenceObservation.profile ?? profileOf(observed);
        if (!profile)
          throw new Error(
            "The original model profile is unavailable. Its captured prompt or diagram excerpt remains available.",
          );
        assertOriginalReference(
          observed,
          profile,
          options.referenceTarget.viewId,
          options.selection ?? [],
        );
      }
    } finally {
      if (referenceNavigationRequest === controller) referenceNavigationRequest = undefined;
    }
  }
  const previousReady = routeReadyGeneration;
  const selection =
    options.selection ??
    (snapshot?.document.id === modelId && requestedView === viewId ? [...selected] : undefined);
  routeReadyGeneration = 0;
  try {
    await loadModel(modelId, requestedView, preloaded, {
      ...options,
      selection,
      expectedLocation,
      referenceObservation,
    });
  } finally {
    if (
      request === routeRequest &&
      !routeReadyGeneration &&
      previousCanvas === activeCanvas &&
      previousGeneration === openGeneration
    ) {
      routeReadyGeneration = previousReady;
      if (
        !options.referenceTarget &&
        !options.strictReference &&
        options.history === "replace" &&
        location.href === expectedLocation
      )
        rememberRoute("replace");
    }
  }
}

async function loadModel(
  modelId: string,
  requestedView?: string,
  preloaded?: ModelSnapshot,
  options: OpenModelOptions & { referenceObservation?: ModelObservation } = {},
): Promise<void> {
  if (pageLifetime.signal.aborted) return;
  agentProposalOverlay?.clear();
  navigationRequest?.abort();
  sourceRefreshRequest?.abort();
  viewUpdateReview?.close();
  modelEvolutionDialog?.close();
  objectMergeDialog?.close();
  objectConversionDialog?.close();
  viewExpansionDialog?.close();
  const controller = new AbortController();
  navigationRequest = controller;
  const signal = AbortSignal.any([controller.signal, pageLifetime.signal]);
  const navigationBase = snapshot;
  // Retain invalid drafts per object, but flush valid outgoing edits before navigation.
  await inspectorAutosave.flush(visibleDraftKey);
  await editorUI.flushConnectionSettings();
  // An explicit navigation must not dispose a quick-create editor while its
  // already-submitted title/SP update is waiting for the creation receipt.
  try {
    if (
      options.settleInline !== false &&
      isSpecialCanvas(activeCanvas) &&
      !(await activeCanvas.finishEditing())
    )
      return;
  } catch (error) {
    if (!signal.aborted) report(error);
    return;
  }
  if (signal.aborted) return;
  const navigation = ++layoutNavigationSequence;
  cancelFiniteLayout("Layout cancelled because the view changed.");
  finiteLayoutIndicator?.dispose();
  const previousViewExists =
    !snapshot || viewId === ALL_VIEW_ID || Object.hasOwn(snapshot.document.views, viewId);
  try {
    // A removed view has no geometry left to flush. Stop its simulation and
    // retire its canvas without queuing writes against a missing projection.
    await dynamicLayout.stop(previousViewExists);
    if (signal.aborted || navigation !== layoutNavigationSequence) return;
    if (previousViewExists && activeCanvas && !(await activeCanvas.flushGeometry())) return;
  } catch (error) {
    if (!signal.aborted) report(error);
    return;
  }
  if (signal.aborted || navigation !== layoutNavigationSequence) return;
  if (
    preloaded &&
    snapshot?.document.id === preloaded.document.id &&
    (preloaded === navigationBase ||
      isOlderSnapshot(preloaded, snapshot) ||
      activeCanvas?.geometryVersion(snapshotVersion(preloaded)).checksum === snapshot.checksum)
  )
    preloaded = snapshot;
  if (options.referenceTarget && options.referenceObservation) {
    assertReferencedView(
      optimisticModels.get(modelId)?.state.snapshot.document ??
        options.referenceObservation.snapshot.document,
      options.referenceTarget,
    );
  }
  // Keep the existing canvas callbacks alive while validating a strict target,
  // including pending edits and any source refresh. Retire them only on success.
  const strictTarget = !!options.referenceTarget || options.strictReference === true;
  let generation = strictTarget ? openGeneration : ++openGeneration;
  let previousMountedProfile = mountedProfile;
  let openingProfileInstalled = false;
  let previousCanvasRetired = false;
  ++refreshSequence;
  backgroundWork.clear();
  backgroundWork.activity();
  fullChromePending = false;
  el("inspector-content").inert = false;
  el("inspector-content").removeAttribute("aria-busy");
  let openingCanvas: DiagramCanvas | undefined;
  el("canvas-status").textContent = "Loading diagram…";
  const loading = createLayoutProgress(el("canvas-wrap"), {
    label: requestedView ? "Loading view…" : "Loading model…",
    appearance: "plain",
    delayMs: 0,
    signal,
  });
  loading.update({ cancellable: false });
  try {
    const cached = optimisticModels.get(modelId);
    // Agent source links re-read after outgoing saves. That fresh observation
    // must take precedence over the earlier reference preflight.
    let mounted = options.strictReference
      ? await readMountedModel(modelId, signal)
      : options.referenceObservation?.profile
        ? {
            snapshot: options.referenceObservation.snapshot,
            profile: options.referenceObservation.profile,
          }
        : storageMode.kind === "dot-local"
          ? cached && mountedProfile?.modelId === modelId
            ? { snapshot: cached.confirmed, profile: mountedProfile.profile }
            : await readMountedModel(modelId, signal)
          : undefined;
    let next =
      (options.strictReference ? mounted?.snapshot : options.referenceObservation?.snapshot) ??
      mounted?.snapshot ??
      (cached && preloaded === cached.state.snapshot ? cached.confirmed : preloaded) ??
      cached?.confirmed ??
      (await api<ModelSnapshot>(`/api/models/${encode(modelId)}`, "GET", undefined, signal));
    if (cached) {
      cached.observe(next, mounted?.profile);
      next = cached.state.snapshot;
    }
    if (signal.aborted || navigation !== layoutNavigationSequence || generation !== openGeneration)
      return;
    if (
      options.strictReference &&
      requestedView &&
      requestedView !== ALL_VIEW_ID &&
      !Object.hasOwn(next.document.views, requestedView)
    )
      throw new Error(
        "The original view no longer exists. Its captured prompt or diagram excerpt remains available.",
      );
    const resolvedView =
      options.referenceTarget?.viewId ??
      (requestedView
        ? requestedView === ALL_VIEW_ID || Object.hasOwn(next.document.views, requestedView)
          ? requestedView
          : ALL_VIEW_ID
        : (Object.keys(next.document.views)[0] ?? ALL_VIEW_ID));
    // Passive receipts may remount a renderer or choose a deleted view's fallback;
    // only an explicit open evaluates the selected view's source expressions.
    let openingUpdate: ViewReconciliationApplied | undefined;
    const openingView = next.document.views[resolvedView];
    const openingPolicy = openingView && resolveViewGeneration(openingView);
    if (
      options.refreshSources !== false &&
      openingView?.sources?.length &&
      !cached?.state.pending.length &&
      openingPolicy?.policy === "legacy-on-open" &&
      !openingPolicy.paused
    ) {
      try {
        const plan = await api<ViewReconciliationPlan>(
          `/api/models/${encode(modelId)}/view-updates/preview`,
          "POST",
          {
            viewIds: [resolvedView],
            expectedRevision: next.document.revision,
            expectedChecksum: next.checksum,
            placement: "place-new",
          },
          signal,
        );
        const proposed = plan.views[0];
        if (proposed?.status === "blocked")
          throw new Error(proposed.error?.message ?? "The source query could not complete.");
        if (plan.operations.length) {
          openingUpdate = await api<ViewReconciliationApplied>(
            `/api/models/${encode(modelId)}/view-updates/apply`,
            "POST",
            { planId: plan.id, requestId: createUuid(), viewIds: [resolvedView] },
            signal,
          );
          next = openingUpdate.snapshot;
        }
        sourceOpenFailures.delete(`${modelId}/${resolvedView}`);
      } catch (error) {
        if (signal.aborted) throw error;
        // A failed query is never an empty result. Keep the saved projection usable.
        sourceOpenFailures.set(`${modelId}/${resolvedView}`, describeError(error));
      }
      if (
        signal.aborted ||
        navigation !== layoutNavigationSequence ||
        generation !== openGeneration
      )
        return;
      if (
        mounted &&
        !sameDiagramProfileInputs(mounted.snapshot.document, next.document, mounted.profile)
      ) {
        mounted = await readMountedModel(modelId, signal);
        next = mounted.snapshot;
        if (
          signal.aborted ||
          navigation !== layoutNavigationSequence ||
          generation !== openGeneration
        )
          return;
      }
    }
    previousMountedProfile = mountedProfile;
    mountedProfile = mounted ? { modelId, profile: mounted.profile } : undefined;
    openingProfileInstalled = true;
    const profile = profileOf(next);
    if (!profile || !resolvedView) throw new Error("The model profile or view is unavailable.");
    loading.update(`Loading ${next.document.views[resolvedView]?.name ?? "All model"}…`);
    let edits = optimisticModels.get(modelId);
    if (!edits) {
      edits = new OptimisticEdits({ snapshot: next, profile });
      optimisticModels.set(modelId, edits);
    } else if (next !== edits.state.snapshot) edits.observe(next, profile);
    next = edits.state.snapshot;
    if (options.referenceTarget) assertReferencedView(next.document, options.referenceTarget);
    if (options.strictReference)
      assertOriginalReference(next, profile, resolvedView, options.selection ?? []);
    if (strictTarget) generation = ++openGeneration;
    previousCanvasRetired = true;
    if (activeCanvas)
      void activeCanvas
        .dispose()
        .catch((error) => logClientError(error, "Closing the previous diagram"));
    editorUI.viewChanging(modelId);
    viewUI.viewChanging();
    existingLinksUI.viewChanging();
    if (nodeDialog.open) nodeDialog.close();
    if (snapshot?.document.id !== next.document.id) {
      paletteState.query = "";
      paletteState.group = "";
      paletteState.system = next.document.profile.id;
    }
    rebaseInspectorDrafts(next);
    snapshot = next;
    initialReferenceFailure = undefined;
    if (openingUpdate?.receipt.changed)
      editorUI.history.committed(
        openingUpdate.receipt.before,
        openingUpdate.receipt.after,
        "source refresh on open",
      );
    editorActivity.setModel(next.document.id);
    lastIndexedPublication =
      next.projectionEpoch !== undefined &&
      next.projectionGeneration !== undefined &&
      next.persistence?.index !== "pending"
        ? { modelId: next.document.id, version: snapshotVersion(next) }
        : undefined;
    storageUI.observe(next);
    viewId = resolvedView;
    viewTreeNavigation.open({ modelId: next.document.id, viewId });
    viewUI.refreshManager();
    selected = [];
    selectionToken = "";
    visibleDraftKey = "";
    canvasVersion = undefined;
    pendingGeometry = 0;
    creationCounts = { saving: 0, failed: 0, uncertain: 0 };
    deletionCounts = { saving: 0, failed: 0, uncertain: 0 };
    rejectedLiveGeometry = false;
    activeTool = undefined;
    nativeAutoType = undefined;
    diagnostics = undefined;
    renderDiagnostics();
    const wrapper = document.createElement("div");
    wrapper.className = "diagram-mount";
    wrapper.id = `diagram-${++canvasSerial}`;
    canvasHost.replaceChildren(wrapper);
    el("zoom-label").textContent = "100%";
    renderWorkspace();
    refreshStatus();
    const glspReceipts = new Map<string, ReceiptContext>();
    const callbacks: CanvasCallbacks = {
      async readEmbeddedContent(objectId, version, signal) {
        if (generation !== openGeneration || snapshot?.document.id !== modelId) return;
        return api<EmbeddedContent>(
          `/api/models/${encodeURIComponent(modelId)}/embedded-content?entityId=${encodeURIComponent(objectId)}&version=${encodeURIComponent(version)}`,
          "GET",
          undefined,
          signal,
        );
      },
      async readMarkdownBody(objectId, checksum, signal) {
        const current = snapshot?.document,
          entity = current?.entities[objectId];
        const currentChecksum =
          typeof entity?.properties.sourceChecksum === "string"
            ? entity.properties.sourceChecksum
            : "";
        if (
          generation !== openGeneration ||
          current?.id !== modelId ||
          currentChecksum !== checksum
        )
          return;
        return readObjectMarkdownBody(objectId, signal);
      },
      selection(ids) {
        if (generation !== openGeneration) return;
        void inspectorAutosave.flush(visibleDraftKey);
        selected = ids.filter((id) => id.startsWith("node:") || id.startsWith("edge:"));
        agentWorkspace?.contextChanged();
        agentSelectionDrag?.refresh();
        if (!restoringContext) rememberContext();
        if (!restoringContext && routeReadyGeneration === generation) rememberRoute();
        renderInspector();
        if (isSpecialCanvas(activeCanvas)) renderEditorChrome();
        else {
          viewUI.selectionChanged();
          editorUI.render();
        }
      },
      rendered(revision, checksum, projectionGeneration, projectionEpoch) {
        if (generation !== openGeneration) return;
        const changed = canvasVersion?.checksum !== checksum;
        if (changed && checksum !== snapshot?.checksum && finiteLayout?.phase === "planning")
          cancelFiniteLayout("Layout cancelled because the diagram changed.", true);
        canvasVersion = { revision, checksum, projectionGeneration, projectionEpoch };
        renderPresentationControl();
        if (checksum !== snapshot?.checksum) {
          // Graph publication can precede its HTTP/GLSP receipt. Reconcile only
          // after quiet, when that receipt can already have advanced the cache.
          scheduleModelRefresh(modelId, checksum, true);
        }
        renderEditorChrome();
        editorUI.rendered(checksum);
        refreshStatus();
      },
      message(text, severity) {
        if (severity === "ERROR" || severity === "FATAL")
          console.error(formatLogMessage(`[Model Studio] ${text}`));
        else if (severity === "WARNING") console.warn(formatLogMessage(`[Model Studio] ${text}`));
        if (generation === openGeneration) {
          if (severity === "ERROR" || severity === "FATAL") loading.dispose();
          toast(text, severity);
        }
      },
      zoom(value) {
        if (generation === openGeneration)
          el("zoom-label").textContent =
            `${value < 0.01 ? Number((value * 100).toFixed(2)) : Math.round(value * 100)}%`;
      },
      toolReset() {
        if (generation === openGeneration && activeTool) void deactivateTool(false);
      },
      openReference(key) {
        if (generation === openGeneration) void editorUI.openReferencedView(key);
      },
      contextMenu(event, target) {
        if (generation === openGeneration) void editorUI.contextMenu(event, target).catch(report);
      },
      connectionType: () => {
        const chosen = editorUI.connectionType();
        return storageMode.kind === "dot-local" &&
          isDotLocalSourceType(profile.edgeTypes.find((item) => item.id === chosen))
          ? AUTO_CONNECTION_TYPE
          : chosen;
      },
      orthogonal: () => editorUI.orthogonal(),
      connectionShape: () => effectiveEdgeRouting({}, activeView()?.layout),
      grid: () => editorUI.grid(),
      toggleSlots: (occurrenceId, display) => {
        if (generation === openGeneration)
          void changeNodeSlots(occurrenceId, display).catch(report);
      },
      autoConnection: createAutoConnection,
      connectionProperties: async (type) => {
        const properties = await requestProperties("edge", type);
        return properties === undefined ? undefined : { properties: JSON.stringify(properties) };
      },
      createConnectedNode,
      gestureChanged(state) {
        if (generation !== openGeneration) return;
        if (!["idle", "pan", "marquee"].includes(state))
          cancelFiniteLayout("Layout cancelled because you started editing the diagram.", true);
        dynamicLayout.gestureChanged(state);
        if (state === "auto-source")
          el("canvas-status").textContent =
            "Click a source node, port, or relationship label · Esc cancels";
        else if (state === "auto-choice")
          el("canvas-status").textContent =
            "Choose a relationship and direction · Nothing is saved yet";
        else if (state === "edge-draft")
          el("canvas-status").textContent =
            "Click a target to connect · Click blank space for bends · Right-click steps back · Esc cancels";
        else if (state === "idle") {
          editorUI.resetConnectionType();
          if (activeTool?.kind === "edge" || nativeAutoType) {
            activeTool = undefined;
            nativeAutoType = undefined;
            el("tool-hint").hidden = true;
            el("select-tool").setAttribute("aria-pressed", "true");
            renderPalette();
          }
          renderPalette();
          refreshStatus();
        }
      },
      operationStarted(id, version) {
        if (generation === openGeneration && finiteLayout?.phase === "planning")
          cancelFiniteLayout("Layout cancelled because another edit started.", true);
        if (generation === openGeneration && snapshot?.checksum === version.checksum) {
          glspReceipts.set(id, { generation, sequence: refreshSequence });
          editorUI.history.begin(id, snapshot);
        }
      },
      operationApplied(id, beforeChecksum, next) {
        const context = glspReceipts.get(id);
        glspReceipts.delete(id);
        if (canAssociateReceipt(next, context)) editorUI.history.accept(id, beforeChecksum, next);
        else editorUI.history.reject(id);
        if (generation === openGeneration) acceptCommittedSnapshot(beforeChecksum, next, context);
      },
      operationRejected(id) {
        glspReceipts.delete(id);
        editorUI.history.reject(id);
      },
      getSnapshot: () => (generation === openGeneration ? snapshot : undefined),
      submit: (operations, base) =>
        generation === openGeneration
          ? submitChanges(operations, base)
          : Promise.resolve(undefined),
      remoteChanged: (checksum) => {
        if (generation === openGeneration) scheduleModelRefresh(modelId, checksum, true);
      },
      async beforeMutation() {
        return generation === openGeneration;
      },
      deletionChanged(counts) {
        if (generation !== openGeneration) return;
        deletionCounts = counts;
        refreshSaveState();
      },
      creationChanged(counts) {
        if (generation !== openGeneration) return;
        creationCounts = counts;
        refreshSaveState();
      },
      async refreshRequested() {
        if (generation === openGeneration) await refreshOpen(modelId);
      },
      geometryEdited(operation) {
        if (generation !== openGeneration) return;
        geometryEditSequence++;
        cancelFiniteLayout("Layout cancelled because you changed the diagram.", true);
        dynamicLayout.geometryEdited(operation);
      },
      geometryRejected() {
        if (generation !== openGeneration) return;
        rejectedLiveGeometry = true;
        dynamicLayout.pause();
      },
      geometryPending(count) {
        if (generation !== openGeneration) return;
        if (count && finiteLayout?.phase === "planning")
          cancelFiniteLayout("Layout cancelled because the diagram is being edited.", true);
        pendingGeometry = count;
        if (!count && rejectedLiveGeometry) {
          rejectedLiveGeometry = false;
          void dynamicLayout.stop(false).catch(report);
        }
        refreshSaveState();
      },
      disconnected() {
        if (generation !== openGeneration) return;
        loading.dispose();
        glspReceipts.clear();
        cancelFiniteLayout("Layout cancelled because the editor disconnected.");
        finiteLayoutIndicator?.dispose();
        void dynamicLayout.stop(false).catch(report);
        canvasVersion = undefined;
        existingLinksUI.render();
        void deactivateTool(false);
        renderPalette();
        el("canvas-status").textContent = "Editor disconnected. Reopen the model to reconnect.";
      },
    };
    const openedView = projectView(next.document, profile, resolvedView);
    const canvas = estimationPresentation(profile, openedView)
      ? createEstimationCanvas(wrapper.id, modelId, resolvedView, profile, callbacks, {
          snapshot: next,
          submit: submitChanges,
          report,
          idle: backgroundWork.scope(`estimation:${generation}`),
          async refresh() {
            if (generation !== openGeneration) return;
            await refreshOpen(modelId);
            return generation === openGeneration ? snapshot : undefined;
          },
          openGraph(entityId) {
            void openGraphObject(modelId, entityId).catch(report);
          },
        })
      : planningPresentation(profile, openedView)
        ? createPlanningCanvas(wrapper.id, modelId, resolvedView, profile, callbacks, {
            snapshot: next,
            submit: submitChanges,
            deleteEverywhere,
            report,
            idle: backgroundWork.scope(`planning:${generation}`),
            openGraph(entityId) {
              void openGraphObject(modelId, entityId).catch(report);
            },
            editTask(entityId) {
              const edit = sourceEditorAction(entityId);
              if (edit) void edit().catch(report);
              else report(new Error("Open the native task storage to edit its source."));
            },
            nativePlanningCreation: storageMode.kind === "dot-local",
            createPlanningNode(input) {
              return createPlanningNode(input);
            },
            updatePlanningRelations(write) {
              return updatePlanningRelations(write);
            },
            editNative(entityId) {
              const edit = sourceEditorAction(entityId);
              if (edit) void edit().catch(report);
              else report(new Error("Open the native planning storage to edit its source."));
            },
            createTask(parentId) {
              void createPlanningTask(parentId).catch(report);
            },
          })
        : modelingPresentation(profile, openedView)
          ? createModelingCanvas(wrapper.id, modelId, resolvedView, profile, callbacks, {
              snapshot: next,
              submit: submitChanges,
              report,
              idle: backgroundWork.scope(`modeling:${generation}`),
              openGraph(entityId) {
                void openGraphObject(modelId, entityId).catch(report);
              },
            })
          : lensPresentation(profile, openedView)
            ? createLensCanvas(wrapper.id, modelId, resolvedView, profile, callbacks, {
                snapshot: next,
                report,
                openGraph(entityId) {
                  void openGraphObject(modelId, entityId).catch(report);
                },
                edit(entityId) {
                  const edit = sourceEditorAction(entityId);
                  if (edit) void edit().catch(report);
                  else void openGraphObject(modelId, entityId, true).catch(report);
                },
                createNode(typeId) {
                  void openGraphObject(modelId)
                    .then(() => {
                      if (typeId)
                        void createNodeAt(typeId, activeCanvas?.center() ?? { x: 200, y: 160 });
                    })
                    .catch(report);
                },
                createRelationship(typeId) {
                  void openGraphObject(modelId)
                    .then(() => {
                      if (typeId) void activateTool("edge", typeId);
                    })
                    .catch(report);
                },
                async readSource(entityId) {
                  const entity = snapshot?.document.entities[entityId],
                    source = sourceReference(entity);
                  if (
                    !entity ||
                    !source ||
                    snapshot?.document.id !== modelId ||
                    storageMode.kind !== "dot-local"
                  )
                    return;
                  return api<SourceObject>(
                    `/api/storages/${encode(modelId)}/sources/${encode(source.type)}/${encode(source.id)}`,
                  );
                },
              })
            : createCanvas(wrapper.id, modelId, resolvedView, profile, callbacks);
    openingCanvas = canvas;
    activeCanvas = canvas;
    canvas.setPendingEdits?.(edits.state);
    canvas.update?.(next, profile);
    await canvas.load();
    if (signal.aborted || generation !== openGeneration) return;
    if (options.selection !== undefined) {
      restoringContext++;
      try {
        await canvas.select(availableSelection(options.selection, openedView));
      } finally {
        restoringContext--;
      }
    } else if (
      !selected.length &&
      retainedContext.length &&
      retainedContextModelId === next.document.id
    ) {
      const matching = Object.values(openedView.nodes).filter((node) =>
        retainedContext.some(
          (item) =>
            item.reference ===
            semanticEntityReference(next.document.entities[node.entityId], profile, next.document),
        ),
      );
      if (matching.length) {
        restoringContext++;
        try {
          await canvas.select(matching.map((node) => nodeKey(node.id)));
        } finally {
          restoringContext--;
        }
      }
    }
    if (signal.aborted || generation !== openGeneration) {
      void canvas.dispose().catch((error) => logClientError(error, "Closing an obsolete diagram"));
      return;
    }
    // Opening a large model should require one fitted render, not a sequence
    // of expensive intermediate zooms. The user's Fit button stays animated.
    if (
      !isSpecialCanvas(canvas) &&
      Object.keys(projectView(next.document, profile, resolvedView).nodes).length
    )
      canvas.fit(false);
    routeReadyGeneration = generation;
    rememberContext();
    // Traversal updates the address before its popstate handler runs. An older
    // load must not rewrite that newer destination or erase its Forward entry.
    if (location.href === options.expectedLocation) rememberRoute(options.history ?? "push");
    viewUI.rendered();
    agentWorkspace?.contextChanged();
    agentSelectionDrag?.refresh();
    const sourceFailure = sourceOpenFailures.get(`${modelId}/${resolvedView}`);
    if (sourceFailure)
      toast(`Showing saved view. Source check failed: ${sourceFailure}`, "WARNING");
  } catch (error) {
    loading.dispose();
    if (
      strictTarget &&
      openingProfileInstalled &&
      !previousCanvasRetired &&
      generation === openGeneration
    )
      mountedProfile = previousMountedProfile;
    if (!signal.aborted && !options.strictReference)
      logClientError(error, `Loading diagram ${modelId}`);
    if (openingCanvas) {
      if (activeCanvas === openingCanvas) {
        activeCanvas = undefined;
        canvasVersion = undefined;
      }
      await openingCanvas
        .dispose()
        .catch((disposeError) => logClientError(disposeError, "Closing a failed diagram"));
    }
    if (!signal.aborted && generation === openGeneration) {
      el("canvas-status").textContent = `Diagram could not load: ${describeError(error)}`;
      if (!options.strictReference) report(error);
    }
    if (!signal.aborted && options.strictReference) throw error;
  } finally {
    loading.dispose();
    if (navigationRequest === controller) navigationRequest = undefined;
  }
}

function selectedCanonicalIds(): string[] {
  const view = activeView();
  return [
    ...new Set(
      selected.flatMap((key) =>
        key.startsWith("node:") && view?.nodes[key.slice(5)]
          ? [view.nodes[key.slice(5)].entityId]
          : [],
      ),
    ),
  ];
}
function renderExploreContext(): void {
  const label = retainedContext.length
    ? `Explore context (${retainedContext.length})…`
    : "Explore views…";
  el("explore-context").setAttribute("aria-label", label);
  el("explore-context").title = label;
}
function rememberContext(): void {
  const profile = activeProfile();
  if (!profile || !snapshot) return;
  const ids = selectedCanonicalIds();
  if (!ids.length) return;
  retainedContext = ids.map((id) => ({
    reference: semanticEntityReference(
      snapshot!.document.entities[id],
      profile,
      snapshot!.document,
    ),
    label: snapshot!.document.entities[id].label,
  }));
  retainedContextModelId = snapshot.document.id;
  renderExploreContext();
}
function showCrossContext(): void {
  openCrossContext({
    snapshot: () => snapshot,
    profile: activeProfile,
    selected: selectedCanonicalIds,
    submit: submitChanges,
    api,
    changed: sourceChanged,
    report,
  });
}
function exportProjection(): ViewProjection | undefined {
  const view = activeView();
  if (!view || viewFilter?.mode !== "visible") return view;
  return filteredProjection(view, viewFilter);
}
function exportSync() {
  const edits = snapshot && optimisticModels.get(snapshot.document.id);
  return edits
    ? withExportSync(
        {
          model: {
            revision: edits.confirmed.document.revision,
            checksum: edits.confirmed.checksum,
          },
        },
        edits.state,
      ).sync
    : undefined;
}
function voiceNameScore(candidate: string, wanted: string): number {
  if (candidate === wanted) return 0;
  const lower = candidate.toLowerCase(),
    needle = wanted.toLowerCase();
  if (lower === needle) return 1;
  return lower.startsWith(needle) ? 2 : -1;
}

function voiceBestNameMatches<T>(
  items: readonly T[],
  name: string,
  label: (item: T) => string,
): T[] {
  let best = Infinity;
  const matches: T[] = [];
  for (const item of items) {
    const score = voiceNameScore(label(item), name);
    if (score < 0 || score > best) continue;
    if (score < best) {
      matches.length = 0;
      best = score;
    }
    matches.push(item);
  }
  return matches;
}

async function navigateToNamedView(
  modelName: string | undefined,
  viewName: string | undefined,
): Promise<boolean> {
  let targetModelId = snapshot?.document.id;
  if (modelName) {
    const matches = voiceBestNameMatches(models, modelName, (model) => model.name);
    if (matches.length !== 1) return false;
    targetModelId = matches[0]?.id;
  }
  if (!targetModelId) return false;
  // Resolve the full target before navigating anywhere: an ambiguous or
  // missing view must leave the editor exactly as it was.
  let targetSnapshot = snapshot;
  if (targetModelId !== snapshot?.document.id)
    targetSnapshot = await api<ModelSnapshot>(`/api/models/${encode(targetModelId)}`, "GET");
  if (!targetSnapshot) return false;
  let targetViewId: string | undefined;
  if (viewName) {
    const views = Object.values(targetSnapshot.document.views);
    const matches = voiceBestNameMatches(views, viewName, (view) => view.name ?? view.id);
    if (matches.length !== 1) return false;
    targetViewId = matches[0]?.id;
  }
  if (targetModelId !== snapshot?.document.id || (targetViewId && targetViewId !== viewId))
    await openModel(targetModelId, targetViewId, targetSnapshot);
  return snapshot?.document.id === targetModelId && (!targetViewId || viewId === targetViewId);
}

async function findVoiceView(args: {
  elementName?: string;
  modelName?: string;
  viewName?: string;
}): Promise<boolean> {
  const { elementName, modelName, viewName } = args;
  if (!elementName && !modelName && !viewName) return false;
  const candidates = modelName
    ? voiceBestNameMatches(models, modelName, (model) => model.name)
    : models;
  if (modelName && candidates.length !== 1) return false;
  const current = snapshot;
  const request = routeRequest;
  const ids = new Set(candidates.map((model) => model.id));
  const currentId = current?.document.id;
  const modelIds = currentId && ids.delete(currentId) ? [currentId, ...ids] : ids;
  let match: { snapshot: ModelSnapshot; viewId: string } | undefined;
  for (const modelId of modelIds) {
    const target =
      current?.document.id === modelId
        ? current
        : await api<ModelSnapshot>(`/api/models/${encode(modelId)}`, "GET");
    if (routeRequest !== request || snapshot?.document !== current?.document) return false;
    const { views, entities, relationships } = target.document;
    const savedViews = Object.values(views);
    const namedViews = viewName
      ? voiceBestNameMatches(savedViews, viewName, (view) => view.name ?? view.id)
      : savedViews;
    for (const view of namedViews) {
      if (elementName) {
        const matchesLabel = (label: string | undefined) =>
          label !== undefined && voiceNameScore(label, elementName) >= 0;
        const containsElement =
          Object.values(view.nodes).some((node) => matchesLabel(entities[node.entityId]?.label)) ||
          Object.values(view.edges).some((edge) =>
            matchesLabel(relationships[edge.relationshipId]?.label),
          );
        if (!containsElement) continue;
      }
      if (match) return false;
      match = { snapshot: target, viewId: view.id };
    }
  }
  if (!match) return false;
  const modelId = match.snapshot.document.id;
  if (modelId !== snapshot?.document.id || match.viewId !== viewId)
    await openModel(modelId, match.viewId, match.snapshot);
  return snapshot?.document.id === modelId && viewId === match.viewId;
}

function voiceNodeTypeId(profile: Profile, type: string): string | undefined {
  const wanted = type.toLowerCase();
  const ids = profile.nodeTypes.filter((nodeType) => nodeType.id.toLowerCase() === wanted);
  const matches = ids.length
    ? ids
    : profile.nodeTypes.filter(
        (nodeType) =>
          nodeType.label.toLowerCase() === wanted ||
          nodeType.localTypeId?.toLowerCase() === wanted ||
          ("name" in nodeType &&
            typeof nodeType.name === "string" &&
            nodeType.name.toLowerCase() === wanted),
      );
  return matches.length === 1 ? matches[0]?.id : undefined;
}

async function selectVoiceNodes(
  name: string | undefined,
  type: string | undefined,
): Promise<boolean> {
  const canvas = activeCanvas;
  const profile = activeProfile();
  const view = activeView();
  if (!canvas || !snapshot || !profile || !view || (!name && !type)) return false;
  const typeId = type ? voiceNodeTypeId(profile, type) : undefined;
  if (type && !typeId) return false;
  const visible =
    viewFilter?.mode === "visible"
      ? new Set([...viewFilter.nodeIds, ...viewFilter.contextNodeIds])
      : undefined;
  const entities = snapshot.document.entities;
  const candidates = Object.values(view.nodes).flatMap((node) => {
    const entity = entities[node.entityId];
    return entity && (!typeId || entity.type === typeId) && (!visible || visible.has(node.id))
      ? [{ id: node.id, label: entity.label }]
      : [];
  });
  const matches = name ? voiceBestNameMatches(candidates, name, (node) => node.label) : candidates;
  if (!matches.length) return false;
  await canvas.select(
    matches.map((node) => nodeKey(node.id)),
    { center: true },
  );
  return true;
}

function clickVoiceButton(id: string): boolean {
  const button = document.getElementById(id);
  if (!(button instanceof HTMLButtonElement) || button.disabled) return false;
  button.click();
  return true;
}

function openVoicePanel(panel: string | undefined): boolean {
  if (panel === "agent") {
    if (!agentWorkspace) return false;
    agentWorkspace.open("conversation");
    return true;
  }
  if (panel !== "inspector" && panel !== "sidebar") return false;
  const aside = document.getElementById(panel);
  if (panel === "sidebar") {
    // Voice "open sidebar" means the Models section open in the opened
    // panel, in every state: expand it from its rail entry when collapsed
    // (the click works even inside the open compact drawer, where the
    // rail is hidden); when it is already open but the panel itself is
    // shut (compact drawer), the first rail entry opens the drawer.
    const modelsOpen =
      document.getElementById("toggle-models-section")?.getAttribute("aria-expanded") === "true";
    if (!modelsOpen || aside?.dataset.collapsed === "true")
      return clickVoiceButton("toggle-models-section-rail");
    return !!aside;
  }
  if (aside?.dataset.collapsed !== "true") return !!aside;
  // In common-rail mode the inspector aside (and its heading toggle) is
  // display:none; the rail toggle is the visible expand control.
  if (panel === "inspector") {
    const workspace = document.getElementById("workspace");
    const inRail = (workspace?.dataset.rightRail ?? "").split(/\s+/).includes("inspector");
    return clickVoiceButton(inRail ? "toggle-inspector-rail" : "toggle-inspector");
  }
  return false;
}

async function applyVoiceLayout(direction?: LayoutDirection): Promise<boolean> {
  const modelId = snapshot?.document.id;
  const canvas = activeCanvas;
  const targetView = viewId;
  const navigation = layoutNavigationSequence;
  const request = routeRequest;
  const isCurrent = () =>
    request === routeRequest &&
    navigation === layoutNavigationSequence &&
    activeCanvas === canvas &&
    snapshot?.document.id === modelId &&
    viewId === targetView;
  if (
    !modelId ||
    !activeProfile() ||
    !canvas ||
    isBusy() ||
    finiteLayout?.phase === "saving" ||
    isPlanningCanvas(canvas) ||
    isEstimationCanvas(canvas)
  )
    return false;
  await deactivateTool();
  if (!isCurrent() || isBusy() || !(await preparePersistentAction()) || !isCurrent()) return false;
  const base = snapshot;
  const profile = activeProfile();
  if (!base || !profile || canvasVersion?.checksum !== base.checksum) return false;
  const options = layoutActionOptions(base.document, profile, targetView, {
    preset: "hierarchy",
    direction,
  });
  return (await applyLayout(options, modelId, targetView)) !== undefined;
}

/** Executes a validated voice-command intent through the normal UI paths. */
async function executeVoiceAction(action: {
  name: string;
  args: Record<string, string>;
}): Promise<boolean> {
  try {
    if (action.name === "export_svg") {
      if (action.args.viewName && !(await navigateToNamedView(undefined, action.args.viewName)))
        return false;
      if (!snapshot) return false;
      return showSvgExport();
    }
    if (action.name === "navigate")
      return navigateToNamedView(action.args.modelName, action.args.viewName);
    if (action.name === "search") {
      const query = action.args.query;
      if (!query) return false;
      const menu = document.getElementById("find-menu") as HTMLDetailsElement | null;
      if (menu) menu.open = true;
      const input = el<HTMLInputElement>("find-query");
      input.value = query;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
      return true;
    }
    if (action.name === "export_mermaid") {
      if (action.args.viewName && !(await navigateToNamedView(undefined, action.args.viewName)))
        return false;
      if (!snapshot || !activeProfile() || !exportProjection()) return false;
      // The UI promise settles when the modal closes, not when it opens.
      void showMermaidExport().catch(report);
      return true;
    }
    if (action.name === "zoom_in" || action.name === "zoom_out") {
      if (!activeCanvas?.zoom) return false;
      activeCanvas.zoom(action.name === "zoom_in" ? 1.2 : 1 / 1.2);
      return true;
    }
    if (action.name === "zoom_fit") {
      if (!activeCanvas?.fit) return false;
      activeCanvas.fit();
      return true;
    }
    if (action.name === "open_panel") return openVoicePanel(action.args.panel);
    if (action.name === "layout_view") return await applyVoiceLayout();
    if (action.name === "set_layout_direction") {
      const direction = LAYOUT_DIRECTIONS.find((direction) => direction === action.args.direction);
      return direction ? await applyVoiceLayout(direction) : false;
    }
    if (["find_next", "find_previous", "find_clear"].includes(action.name))
      return clickVoiceButton(action.name.replace("_", "-"));
    if (action.name === "select") return await selectVoiceNodes(action.args.name, action.args.type);
    if (action.name === "find_view") return await findVoiceView(action.args);
    return false;
  } catch {
    return false;
  }
}

async function showSvgExport(): Promise<boolean> {
  const base = snapshot,
    profile = activeProfile(),
    projection = exportProjection();
  if (!base || !profile || !projection) return false;
  const sync = exportSync(),
    canvas = activeCanvas,
    display = getDisplayOptions(base.document.id);
  const filter = viewFilter;
  const filename = await downloadSvgExport(
    base,
    profile,
    {
      viewId: projection.id,
      snapshot: sync ? "working" : "confirmed",
      display,
      ...(canvas?.captureSvg ? { limits: { bytes: 4_194_304 } } : {}),
    },
    {
      projection,
      ...(sync ? { sync } : {}),
      isCurrent: () =>
        snapshot === base &&
        activeCanvas === canvas &&
        viewId === projection.id &&
        viewFilter === filter &&
        getDisplayOptions(base.document.id) === display,
      ...(canvas?.captureSvg
        ? {
            rendered: () =>
              canvas.captureSvg!({
                nodeIds: Object.keys(projection.nodes),
                edgeIds: Object.keys(projection.edges),
              }),
          }
        : {}),
    },
  );
  toast(
    `Downloaded ${filename}.${sync ? " Includes working content with pending changes." : ""}`,
    "INFO",
  );
  return true;
}
function showMermaidExport(): Promise<void> {
  return openMermaidExport({
    snapshot: () => snapshot,
    profile: activeProfile,
    projection: exportProjection,
    selection: () => selected,
    report,
    sync: exportSync,
  });
}
function showPurposeNavigator(): void {
  const base = snapshot,
    profile = activeProfile();
  if (!base || !profile) return;
  const ids =
    retainedContextModelId === base.document.id
      ? Object.values(base.document.entities)
          .filter((entity) =>
            retainedContext.some(
              (item) => item.reference === semanticEntityReference(entity, profile, base.document),
            ),
          )
          .map((entity) => entity.id)
      : [];
  const dialog = document.createElement("dialog");
  dialog.className = "context-navigation-dialog";
  dialog.style.cssText = "max-width:680px;width:90vw;padding:24px";
  const title = setText("h2", "Explore the same context");
  const info = setText(
    "p",
    retainedContext.length
      ? retainedContext.map((item) => item.label).join(" · ")
      : "Select objects to carry their context between architecture, work, estimates, planning and verification.",
  );
  const list = setText("div", "");
  list.style.cssText = "display:grid;gap:8px;max-height:55vh;overflow:auto";
  const views = Object.values(base.document.views)
    .map((view) => ({
      view,
      count: new Set(
        Object.values(view.nodes)
          .filter((node) => ids.includes(node.entityId))
          .map((node) => node.entityId),
      ).size,
    }))
    .sort((a, b) => b.count - a.count || a.view.name.localeCompare(b.view.name));
  for (const { view, count } of views) {
    const type = profile.viewTypes?.find((type) => type.id === view.viewTypeId);
    const open = button(
      `${view.name} · ${type?.label ?? "General"}${ids.length ? ` · ${count}/${ids.length} context objects` : ""}`,
      "button secondary",
      () => {
        dialog.close();
        void openModel(base.document.id, view.id).catch(report);
      },
    );
    open.title =
      count < ids.length
        ? "Context is retained even when this view cannot display all selected objects."
        : "Reuse the existing objects in this view.";
    list.append(open);
  }
  const footer = setText("div", "");
  footer.style.cssText = "display:flex;gap:8px;margin-top:16px;flex-wrap:wrap";
  footer.append(
    button("All model", "button secondary", () => {
      dialog.close();
      void openModel(base.document.id, ALL_VIEW_ID).catch(report);
    }),
    button("Generate purpose view…", "button primary", () => {
      dialog.close();
      if (ids.length) void showGeneratedView(ids).catch(report);
      else el<HTMLButtonElement>("new-view").click();
    }),
    button("Clear context", "button secondary", () => {
      retainedContext = [];
      renderExploreContext();
      dialog.close();
    }),
    button("Close", "button secondary", () => dialog.close()),
  );
  dialog.append(title, info, list, footer);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.showModal();
}
el("export-mermaid").addEventListener("click", () => void showMermaidExport().catch(report));
el("export-svg").addEventListener("click", () => void showSvgExport().catch(report));
el("link-context").addEventListener("click", showCrossContext);
el("explore-context").addEventListener("click", showPurposeNavigator);

async function openGraphObject(modelId: string, objectId?: string, inspect = false): Promise<void> {
  const keys = objectId ? objectSelection(objectId, ALL_VIEW_ID) : [];
  await openModel(modelId, ALL_VIEW_ID, undefined, { selection: keys });
  if (!objectId || snapshot?.document.id !== modelId || viewId !== ALL_VIEW_ID) return;
  const view = activeView();
  const node = Object.values(view?.nodes ?? {}).find((node) => node.entityId === objectId);
  const edge = Object.values(view?.edges ?? {}).find((edge) => edge.relationshipId === objectId);
  if (node || edge)
    await activeCanvas?.select([node ? nodeKey(node.id) : edgeKey(edge!.id)], { center: true });
  if (inspect) {
    renderInspector(true);
    workspaceLayout.revealInspector();
  }
}

async function startAutoEdge(sourceType?: EdgeType): Promise<void> {
  if (!(await preparePersistentAction())) return;
  if (!activeCanvas || !canvasVersion || isBusy()) return;
  await deactivateTool();
  editorUI.rememberType("edge", AUTO_CONNECTION_TYPE);
  if (!activeCanvas.startAutoConnect()) return;
  nativeAutoType = sourceType?.id;
  activeTool = { kind: "edge", type: sourceType?.id ?? AUTO_CONNECTION_TYPE };
  el("tool-hint").textContent = sourceType
    ? `${sourceType.label} · source, then target`
    : "Auto edge · choose two nodes or relationship labels";
  el("tool-hint").hidden = false;
  el("select-tool").setAttribute("aria-pressed", "false");
  renderPalette();
}

async function createAutoConnection(
  request: AutoConnectionRequest,
  allPredicates = false,
): Promise<boolean> {
  const base = snapshot;
  const profile = activeProfile();
  const view = activeView();
  const requestedType = allPredicates
    ? AUTO_CONNECTION_TYPE
    : (nativeAutoType ?? editorUI.connectionType());
  const sourceEdgeType =
    storageMode.kind === "dot-local" &&
    isDotLocalSourceType(profile?.edgeTypes.find((type) => type.id === requestedType))
      ? requestedType
      : undefined;
  if (!base || !profile || !view || request.signal?.aborted) return false;
  try {
    const endpoints = createEdgeEndpointResolver(base.document, profile, view);
    const first = endpoints.resolve(request.source.id),
      second = endpoints.resolve(request.target.id);
    if (
      first.entity.id !== request.source.entityId ||
      second.entity.id !== request.target.entityId ||
      first.port?.id !== request.source.portId ||
      second.port?.id !== request.target.portId
    )
      return false;
    const current = () => {
      if (
        request.signal?.aborted ||
        snapshot?.document.id !== base.document.id ||
        viewId !== view.id
      )
        return false;
      try {
        const latest = createEdgeEndpointResolver(
          snapshot.document,
          profile,
          projectView(snapshot.document, profile, view.id),
        );
        const a = latest.resolve(request.source.id),
          b = latest.resolve(request.target.id);
        return (
          a.entity.id === first.entity.id &&
          a.entity.type === first.entity.type &&
          a.port?.id === first.port?.id &&
          b.entity.id === second.entity.id &&
          b.entity.type === second.entity.type &&
          b.port?.id === second.port?.id
        );
      } catch {
        return false;
      }
    };
    if (!current()) return false;
    const document = {
      ...base.document,
      entities: {
        ...base.document.entities,
        [first.entity.id]: first.entity,
        [second.entity.id]: second.entity,
      },
    };
    const availableOptions = relationshipOptions(
      document,
      profile,
      first.entity.id,
      second.entity.id,
      { sourcePortId: request.source.portId, targetPortId: request.target.portId },
    ).filter(
      (option) =>
        allowsEdgeType(profile, view.viewTypeId, option.typeId) &&
        (storageMode.kind === "dot-local" ||
          !isDotLocalSourceType(profile.edgeTypes.find((type) => type.id === option.typeId))),
    );
    const choice = await chooseAutoEdge(
      request,
      profile,
      sourceEdgeType
        ? availableOptions.filter((option) => option.typeId === sourceEdgeType)
        : availableOptions,
      first.entity.label,
      second.entity.label,
      {
        sourceType: profile.nodeTypes.find((type) => type.id === first.entity.type),
        targetType: profile.nodeTypes.find((type) => type.id === second.entity.type),
      },
    );
    if (!choice || !current()) return false;
    const type = profile.edgeTypes.find((type) => type.id === choice.option.typeId);
    if (!type || !allowsEdgeType(profile, view.viewTypeId, type.id)) return false;
    const reverse = choice.option.direction === "reverse";
    const source = reverse ? second : first;
    const target = reverse ? first : second;
    const points = reverse ? [...request.routingPoints].reverse() : request.routingPoints;
    if (storageMode.kind === "dot-local" && isDotLocalSourceType(type)) {
      const owner = sourceReference(source.entity);
      const linked = sourceReference(target.entity);
      const ownerType = profile.nodeTypes.find((node) => node.id === source.entity.type);
      const port = ownerType?.ports?.find((item) => item.edgeTypes?.includes(type.id));
      const path = port?.property?.startsWith("relations.")
        ? port.property.slice("relations.".length)
        : undefined;
      if (!owner || !linked || !path)
        throw new Error("Choose source records that match this relation field.");
      await storageUI.edit(base.document.id, owner.type, owner.id, {
        relation: {
          path,
          cardinality: type.maxOutgoing === 1 ? "one" : "many",
          targetId: linked.id,
          typeId: type.id,
          sourceEntityId: source.entity.id,
          targetEntityId: target.entity.id,
          routing: request.routing,
          routingPoints: points,
        },
      });
      return false;
    }
    const supplied = await requestProperties("edge", type, request.signal);
    if (!supplied || !current()) return false;
    const properties = { ...supplied, ...choice.properties };
    const relationshipId = `relationship-${createUuid()}`;
    const occurrenceId = view.all ? relationshipId : `edge-${createUuid()}`;
    const geometry = {
      ...(request.routing ? { routing: request.routing } : {}),
      routeMode: request.routeMode ?? (points.length ? ("manual" as const) : ("auto" as const)),
      ...(points.length ? { routingPoints: points } : {}),
    };
    const next = await submitChanges(
      [
        ...endpoints.operations(),
        {
          kind: "createRelationship",
          relationship: {
            id: relationshipId,
            type: type.id,
            sourceId: source.entity.id,
            targetId: target.entity.id,
            ...(source.port ? { sourcePortId: source.port.id } : {}),
            ...(target.port ? { targetPortId: target.port.id } : {}),
            properties,
          },
        },
        view.all
          ? { kind: "updateEdgeOccurrence", viewId: view.id, occurrenceId, ...geometry }
          : {
              kind: "addEdgeOccurrence",
              viewId: view.id,
              occurrence: {
                id: occurrenceId,
                relationshipId,
                sourceOccurrenceId: source.occurrence.id,
                targetOccurrenceId: target.occurrence.id,
                ...geometry,
              },
            },
      ],
      base,
    );
    if (next) editorUI.selectAfter(next, [edgeKey(occurrenceId)]);
    return !!next;
  } catch (error) {
    if (!request.signal?.aborted) report(error);
    return false;
  }
}

async function activateTool(
  kind: "node" | "edge",
  type: string,
  nodeArgs?: { properties: string },
): Promise<void> {
  cancelFiniteLayout("Layout cancelled because you selected another tool.", true);
  dynamicLayout.pause();
  if (!activeCanvas || !canvasVersion) return;
  const profile = activeProfile();
  const nodeSpec =
    kind === "node" ? profile?.nodeTypes.find((item) => item.id === type) : undefined;
  const spec =
    nodeSpec ?? (kind === "edge" ? profile?.edgeTypes.find((item) => item.id === type) : undefined);
  if (!spec) return;
  if (kind === "node" && isRelationObjectType(spec, profile?.id))
    return report(new Error("Place an existing relationship from Sources to use it as an object."));
  if (isLegacyStructreeType(spec))
    return report(
      new Error(
        "Use the native Structree source types in the palette. Historical diagram types are retained for existing objects.",
      ),
    );
  if (isRetiredDotLocalType(spec))
    return report(
      new Error(
        "Choose the existing SAFe subsystem for new objects and relationships. This dot-local type is retained for existing source records.",
      ),
    );
  if (isDotLocalSourceType(spec) && storageMode.kind !== "dot-local")
    return report(new Error("Open a filesystem storage to create native source objects."));
  const view = activeView();
  if (
    !profile ||
    !view ||
    !(kind === "node" ? allowsNodeType : allowsEdgeType)(profile, view.viewTypeId, type)
  )
    return;
  if (isSpecialCanvas(activeCanvas)) {
    if (kind === "node") activeCanvas.createNode(type);
    else activeCanvas.createRelationship(type);
    return;
  }
  if (storageMode.kind === "dot-local" && isDotLocalSourceType(spec) && snapshot) {
    if (kind === "edge") {
      await startAutoEdge(spec as EdgeType);
      return;
    }
    const id = snapshot.document.id;
    await deactivateTool();
    await storageUI.create(id, spec.localTypeId ?? spec.id, { place: true });
    return;
  }
  if (!nodeArgs && showRequiredFields(kind, spec)) return;
  try {
    await activeCanvas.dispatch(
      kind === "node" ? canvasActions.node(type, nodeArgs) : canvasActions.edge(type, nodeArgs),
    );
    editorUI.rememberType(kind, type);
    activeTool = { kind, type };
    const hint = el("tool-hint");
    hint.textContent =
      kind === "node" ? `Place ${spec.label}` : `Connect ${spec.label} · source, then target`;
    hint.hidden = false;
    el("select-tool").setAttribute("aria-pressed", "false");
    renderWorkspace();
    refreshStatus();
    canvasHost.querySelector<SVGElement>("svg")?.focus();
  } catch (error) {
    report(error);
  }
}

interface PropertyField {
  label: HTMLLabelElement;
  control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  read(): [key: string, value: Scalar | undefined, invalidDateInput?: string];
}

function readInspectorProperties(
  base: Properties,
  fields: readonly PropertyField[],
): Pick<InspectorFormValues, "properties" | "invalidDateInputs"> {
  const properties = { ...base };
  const invalidDateInputs = new Map<string, string>();
  for (const field of fields) {
    const [key, value, invalidInput] = field.read();
    if (value === undefined) delete properties[key];
    else properties[key] = value;
    if (invalidInput !== undefined) invalidDateInputs.set(key, invalidInput);
  }
  return { properties, invalidDateInputs };
}

function propertyField(
  key: string,
  property: PropertySpec,
  currentValue: Scalar | undefined,
  {
    prefix,
    viewReference = false,
    type,
    invalidDateInput,
  }: {
    readonly prefix: string;
    readonly viewReference?: boolean;
    readonly type?: NodeType | EdgeType;
    readonly invalidDateInput?: string;
  },
): PropertyField {
  const label = setText("label", property.label) as HTMLLabelElement;
  label.htmlFor = `${prefix}-${key}`;
  const dateFormat = propertyDialogDateKind(property);
  let control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  if (viewReference && snapshot && activeProfile()) {
    const select = document.createElement("select");
    select.append(
      new Option("Choose a view…", ""),
      ...listViews(snapshot.document, activeProfile()!).map((view) => {
        const dynamic = isDynamicView(snapshot!.document, view.id);
        const option = new Option(
          `${view.name}${dynamic ? ` ${DYNAMIC_VIEW_MARKER}` : ""}`,
          view.id,
        );
        option.setAttribute("aria-label", viewAccessibleLabel(view.name, dynamic));
        return option;
      }),
    );
    control = select;
  } else if (property.type === "enum" || property.type === "boolean") {
    const select = document.createElement("select");
    const options = property.type === "boolean" ? ["true", "false"] : (property.options ?? []);
    select.append(
      new Option("—", ""),
      ...options.map(
        (option) => new Option(dateFormat ? formatDialogDate(option) : option, option),
      ),
    );
    control = select;
  } else if (
    !dateFormat &&
    property.type === "string" &&
    (key === "text" ||
      isMarkdownProperty(key, currentValue) ||
      /description|documentation|notes|body|content|summary/i.test(key))
  ) {
    const textarea = document.createElement("textarea");
    textarea.rows = 10;
    textarea.maxLength = 4096;
    control = textarea;
  } else {
    const input = document.createElement("input");
    input.type = property.type === "number" ? "number" : "text";
    if (property.type === "number") input.step = "any";
    else {
      const dataCaption =
        key === "data" && isDfdDataFlow(type, type?.systemId ?? activeProfile()?.id);
      input.maxLength = key === "verb" || dataCaption ? 256 : 4096;
      if (key === "verb" || dataCaption) {
        input.pattern = ".*\\S.*";
        input.title = dataCaption
          ? "Name the data carried by this flow."
          : "Enter a verb with at least one non-space character.";
      }
    }
    control = input;
  }
  control.value = String(currentValue ?? "");
  control.id = label.htmlFor;
  control.required = property.required ?? false;
  control.dataset.propertyKey = key;
  if (type) control.dataset.helpType = type.id;
  const dateKind =
    property.type === "string" && control instanceof HTMLInputElement ? dateFormat : undefined;
  let readDate: ReturnType<typeof bindPropertyDialogDate> | undefined;
  if (dateKind && control instanceof HTMLInputElement) {
    configureDialogDate(control, dateKind, "");
    readDate = bindPropertyDialogDate(control, {
      kind: dateKind,
      value: currentValue,
      invalidInput: invalidDateInput,
    });
    control.setAttribute("aria-label", property.label);
  }
  const constraints = applyPropertyConstraints(control, property, dateKind);
  if (constraints) {
    const hint = setText("small", constraints, "property-constraints");
    if (dateKind) {
      hint.id = `${control.id}-hint`;
      control.setAttribute("aria-describedby", hint.id);
    }
    label.append(hint);
  }
  return {
    label,
    control,
    read: () => {
      if (readDate) {
        const date = readDate();
        return [key, date.value, date.invalidInput];
      }
      const value =
        control.value === ""
          ? undefined
          : property.type === "number"
            ? Number(control.value)
            : property.type === "boolean"
              ? control.value === "true"
              : control.value;
      return [key, value];
    },
  };
}

function fieldGroup(label: HTMLElement, control: HTMLElement): HTMLElement {
  const group = setText("div", "", "field-group");
  group.append(label, control);
  return group;
}

function fieldRow(...fields: HTMLElement[]): HTMLElement {
  const row = setText("div", "", "field-row");
  row.append(...fields);
  return row;
}

function propertyGroup({ label, control }: PropertyField): HTMLElement {
  const group = fieldGroup(label, withDialogDatePicker(control));
  if (
    (control instanceof HTMLInputElement && control.type === "number") ||
    control.dataset.propertyKey === "sourceMultiplicity" ||
    control.dataset.propertyKey === "targetMultiplicity" ||
    (control instanceof HTMLSelectElement &&
      [...control.options].every((option) => option.label.length <= 12))
  )
    group.classList.add("short-field");
  return group;
}

function fieldAction(label: string, icon: SVGElement, run: () => void): HTMLButtonElement {
  return iconButton(button("", "", run), label, icon);
}

function portsEditor(
  initial: PortDefinition[],
  profile: Profile,
  form: HTMLFormElement,
  initialHints: Record<string, PortLayoutHint> = {},
  readOnly = false,
): {
  element: HTMLElement;
  read(): PortDefinition[];
  readHints(): Record<string, PortLayoutHint> | undefined;
} {
  const section = inspectorDisclosure("node", "ports");
  section.className = "ports-editor";
  const summary = setText("summary", `Ports (${initial.length})`);
  const help = {
    title: "Ports",
    summary:
      "Port names, directions and allowed relationships belong to the shared object. Side and position are saved only in this view.",
    details: [],
    links: [],
  };
  const group = setText("div", "", "port-group");
  const tools = setText("div", "", "port-tools");
  tools.append(informationButton(help, { label: "About ports" }));
  attachInformation(summary, help);
  section.append(summary);
  group.append(section, tools);
  const list = setText("div", "", "port-list");
  section.append(list);
  const entries: {
    card: HTMLElement;
    read(): PortDefinition;
    readHint(): [string, PortLayoutHint];
  }[] = [];
  const dirty = () => {
    summary.textContent = `Ports (${entries.length})`;
    form.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const sourceField = (control: HTMLInputElement | HTMLSelectElement) => {
    control.disabled = readOnly;
    if (readOnly) control.dataset.inspectorReadonly = "true";
  };
  function add(port: PortDefinition, open = false): void {
    const hint = initialHints[port.id];
    const card = document.createElement("details");
    card.className = "port-card";
    card.open = open;
    const title = setText("summary", port.label);
    const fields = setText("div", "", "port-fields");
    card.append(title, fields);
    const captions: Record<string, string> = {
      "Side in this view": "Side",
      "Position on side in this view (0–1)": "Order",
      "Logical property (optional)": "Property",
    };
    const field = (name: string, control: HTMLInputElement | HTMLSelectElement) => {
      control.setAttribute("aria-label", name);
      const label = document.createElement("label");
      label.append(setText("span", captions[name] ?? name), control);
      const group = setText("div", "", "field-group");
      group.append(label);
      fields.append(group);
      return group;
    };
    const text = (name: string, value: string, required = false) => {
      const input = document.createElement("input");
      input.value = value;
      input.required = required;
      input.maxLength = name === "Label" ? 256 : 96;
      field(name, input);
      return input;
    };
    const id = text("Port ID", port.id, true);
    id.pattern = "[A-Za-z][A-Za-z0-9_.:\\-]*";
    sourceField(id);
    const label = text("Label", port.label, true);
    label.addEventListener("input", () => {
      title.textContent = label.value || "Port";
    });
    sourceField(label);
    const select = (name: string, choices: [string, string][], value: string) => {
      const control = document.createElement("select");
      control.append(...choices.map(([id, label]) => new Option(label, id)));
      control.value = value;
      field(name, control);
      return control;
    };
    const direction = select(
      "Direction",
      [
        ["both", "Both"],
        ["in", "In"],
        ["out", "Out"],
      ],
      port.direction,
    );
    sourceField(direction);
    const property = text("Logical property (optional)", port.property ?? "");
    sourceField(property);
    const side = select(
      "Side in this view",
      [
        ["auto", "Auto"],
        ["left", "Left"],
        ["right", "Right"],
        ["top", "Top"],
        ["bottom", "Bottom"],
      ],
      hint?.side ?? "auto",
    );
    const offset = document.createElement("input");
    offset.type = "number";
    offset.min = "0";
    offset.max = "1";
    offset.step = "any";
    offset.placeholder = "Auto";
    offset.value = hint?.offset === undefined ? "" : String(hint.offset);
    field("Position on side in this view (0–1)", offset);
    const restrict = document.createElement("input");
    restrict.type = "checkbox";
    restrict.checked = port.edgeTypes !== undefined;
    sourceField(restrict);
    field("Restrict relationship types", restrict);
    const allowed = document.createElement("select");
    allowed.multiple = true;
    allowed.size = 4;
    sourceField(allowed);
    allowed.append(
      ...profile.edgeTypes.map((type) => {
        const option = new Option(type.label, type.id);
        option.selected = port.edgeTypes?.includes(type.id) ?? false;
        return option;
      }),
    );
    const allowedField = field("Allowed relationships", allowed);
    allowedField.hidden = !restrict.checked;
    restrict.addEventListener("change", () => {
      allowedField.hidden = !restrict.checked;
    });
    const entry = {
      card,
      read: (): PortDefinition => {
        const edgeTypes = [...allowed.selectedOptions].map((option) => option.value);
        const sameRestrictions =
          restrict.checked === (port.edgeTypes !== undefined) &&
          (!restrict.checked ||
            (edgeTypes.length === port.edgeTypes?.length &&
              edgeTypes.every((type) => port.edgeTypes?.includes(type))));
        if (
          readOnly ||
          (id.value === port.id &&
            label.value === port.label &&
            direction.value === port.direction &&
            property.value === (port.property ?? "") &&
            sameRestrictions)
        )
          return structuredClone(port);
        return {
          id: id.value.trim(),
          label: label.value.trim(),
          direction: direction.value as PortDefinition["direction"],
          side: port.side,
          ...(property.value.trim() ? { property: property.value.trim() } : {}),
          ...(port.offset === undefined ? {} : { offset: port.offset }),
          ...(restrict.checked ? { edgeTypes } : {}),
        };
      },
      readHint: (): [string, PortLayoutHint] => [
        id.value.trim(),
        {
          ...(side.value !== "auto"
            ? { side: side.value as PortDefinition["side"] }
            : hint?.side === "auto"
              ? { side: "auto" as const }
              : {}),
          ...(offset.value === "" ? {} : { offset: Number(offset.value) }),
        },
      ],
    };
    if (!readOnly)
      card.append(
        fieldAction("Remove port", trashIcon(), () => {
          entries.splice(entries.indexOf(entry), 1);
          card.remove();
          dirty();
        }),
      );
    entries.push(entry);
    list.append(card);
  }
  for (const port of initial) add(port);
  if (!readOnly)
    tools.append(
      fieldAction("Add port", plusIcon(), () => {
        if (entries.length >= 64) return report(new Error("A node can have at most 64 ports."));
        section.open = true;
        add(
          {
            id: `port-${createUuid().slice(0, 8)}`,
            label: "New port",
            direction: "both",
            side: "right",
          },
          true,
        );
        dirty();
      }),
    );
  return {
    element: group,
    read: () => entries.map((entry) => entry.read()),
    readHints: () => {
      const shown = new Set(initial.map((port) => port.id));
      const values = Object.fromEntries([
        ...Object.entries(initialHints).filter(([id]) => !shown.has(id)),
        ...entries.map((entry) => entry.readHint()).filter(([, hint]) => Object.keys(hint).length),
      ]);
      return Object.keys(values).length ? values : undefined;
    },
  };
}

function routeEditor(
  initial: Point[],
  form: HTMLFormElement,
  actions: { edited(): void; reset(): void },
): { element: HTMLElement; read(): Point[] } {
  const section = setText("div", "", "route-editor");
  const heading = setText("div", "", "route-heading");
  const count = setText("span", "");
  const axes = [setText("span", "X"), setText("span", "Y")];
  const list = setText("div", "", "route-points");
  section.append(heading, list);
  const points = structuredClone(initial);
  const dirty = () => form.dispatchEvent(new Event("input", { bubbles: true }));
  function render(): void {
    count.textContent = points.length
      ? `${points.length} ${points.length === 1 ? "joint" : "joints"}`
      : "No joints";
    for (const axis of axes) axis.hidden = !points.length;
    list.replaceChildren();
    points.forEach((point, index) => {
      const row = setText("div", "", "route-point");
      row.append(setText("span", `#${index + 1}`));
      for (const axis of ["x", "y"] as const) {
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.required = true;
        input.min = "-1000000";
        input.max = "1000000";
        input.value = String(point[axis]);
        input.setAttribute("aria-label", `Joint ${index + 1} ${axis}`);
        input.addEventListener("input", () => {
          point[axis] = Number(input.value);
          actions.edited();
        });
        row.append(input);
      }
      const remove = fieldAction(`Remove joint ${index + 1}`, trashIcon(), () => {
        points.splice(index, 1);
        actions.edited();
        render();
        list
          .querySelectorAll<HTMLButtonElement>("button")
          [Math.min(index, points.length - 1)]?.focus();
        if (!points.length) clear.focus();
        dirty();
      });
      remove.id = `edge-route-remove-${index}`;
      row.append(remove);
      list.append(row);
    });
  }
  const clear = fieldAction("Clear bends & reset", svgIcon(["M3 11a9 9 0 1 1 3 8M3 4v7h7"]), () => {
    points.splice(0);
    actions.reset();
    render();
    dirty();
  });
  clear.id = "edge-route-reset";
  heading.append(count, ...axes, clear);
  render();
  return { element: section, read: () => structuredClone(points) };
}

function showRequiredFields(kind: "node" | "edge", type: NodeType | EdgeType): boolean {
  const required = Object.entries(type.properties ?? {}).filter(
    ([, property]) => property.required && property.default === undefined,
  );
  if (!required.length) return false;
  const fields = required.map(([key, property]) =>
    propertyField(key, property, undefined, {
      prefix: "new-node-property",
      viewReference: "special" in type && type.special === "view" && key === "viewId",
      type,
    }),
  );
  el("node-dialog-title").textContent = `${kind === "node" ? "Add" : "Connect"} ${type.label}`;
  nodeForm.querySelector('button[type="submit"]')!.textContent =
    kind === "node" ? "Place node" : "Choose endpoints";
  el("node-fields").replaceChildren(...fields.map(propertyGroup));
  pendingNode = { kind, type: type.id, fields };
  nodeDialog.showModal();
  return true;
}

async function requestProperties(
  kind: "node" | "edge",
  type: NodeType | EdgeType,
  signal?: AbortSignal,
): Promise<Properties | undefined> {
  if (nodeDialog.open || signal?.aborted) return undefined;
  const properties = Object.fromEntries(
    Object.entries(type.properties ?? {})
      .filter(([, spec]) => spec.default !== undefined)
      .map(([key, spec]) => [key, spec.default!]),
  ) as Properties;
  if (!showRequiredFields(kind, type)) return properties;
  nodeForm.querySelector('button[type="submit"]')!.textContent =
    kind === "edge" ? "Create relationship" : "Create node";
  const cancel = () => {
    if (nodeDialog.open) nodeDialog.close();
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const supplied = await new Promise<Properties | undefined>((resolve) => {
      pendingNode!.resolve = resolve;
    });
    return signal?.aborted || supplied === undefined ? undefined : { ...properties, ...supplied };
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

async function createNodeAt(
  typeId: string | undefined,
  center: Point,
  suppliedProperties?: Properties,
): Promise<void> {
  const base = snapshot;
  const profile = activeProfile();
  const view = activeView();
  if (
    !base ||
    !profile ||
    !view ||
    !typeId ||
    !canvasVersion ||
    canvasVersion.checksum !== base.checksum
  )
    return;
  if (isSpecialCanvas(activeCanvas)) {
    activeCanvas.createNode(typeId);
    return;
  }
  const type = profile.nodeTypes.find((type) => type.id === typeId);
  if (!type || !allowsNodeType(profile, view.viewTypeId, type.id))
    return report(new Error("This node type is not allowed in the active view."));
  if (isRelationObjectType(type, profile.id))
    return report(new Error("Place an existing relationship from Sources to use it as an object."));
  if (isLegacyStructreeType(type))
    return report(
      new Error("Choose a native Structree type from the palette to create a source object."),
    );
  if (isRetiredDotLocalType(type))
    return report(new Error("Choose a SAFe type from the existing SAFe subsystem."));
  if (isDotLocalSourceType(type) && storageMode.kind !== "dot-local")
    return report(new Error("Open a filesystem storage to create native source objects."));
  await deactivateTool();
  if (storageMode.kind === "dot-local" && isDotLocalSourceType(type)) {
    const size = nodeSize(type.shape, type);
    await storageUI.create(base.document.id, type.localTypeId ?? type.id, {
      place: true,
      position: { x: center.x - size.width / 2, y: center.y - size.height / 2 },
    });
    return;
  }
  let properties = suppliedProperties ?? (await requestProperties("node", type));
  if (!properties) return;
  const reference =
    type.special === "view" ? prepareViewReference(base.document, profile, properties) : undefined;
  if (reference) properties = { ...reference.address };
  if (snapshot?.document.id !== base.document.id || viewId !== view.id) return;
  const reused = reference?.existing;
  const existing = reused && Object.values(view.nodes).find((node) => node.entityId === reused.id);
  if (existing) {
    await activeCanvas?.select([nodeKey(existing.id)], { center: true });
    return;
  }
  const entityId = reference?.id ?? `entity-${createUuid()}`;
  const occurrenceId = view.all ? entityId : `node-${createUuid()}`;
  const appearance = nodeTypeForView(type, getDisplayOptions(base.document.id), { properties });
  const size = nodeSize(appearance.shape, appearance);
  const unsnapped = { x: center.x - size.width / 2, y: center.y - size.height / 2 };
  const position = editorUI.grid().enabled
    ? snapNodePosition(unsnapped, size, editorUI.grid())
    : { x: Math.round(unsnapped.x), y: Math.round(unsnapped.y) };
  const bounds = { ...size, ...position };
  const operations: Operation[] = reused
    ? []
    : [
        {
          kind: "createEntity",
          entity: {
            id: entityId,
            type: type.id,
            label: type.label,
            properties,
            ...(type.ports ? { ports: structuredClone(type.ports) } : {}),
          },
        },
      ];
  operations.push(
    view.all
      ? { kind: "updateNodeOccurrence", viewId: view.id, occurrenceId, bounds }
      : {
          kind: "addNodeOccurrence",
          viewId: view.id,
          occurrence: { id: occurrenceId, entityId, ...bounds },
        },
  );
  const selectionAtSend = selected.join("\0");
  const next = await submitChanges(operations, base);
  if (next) {
    editorUI.rememberType("node", type.id);
    if (selected.join("\0") === selectionAtSend)
      editorUI.selectAfter(next, [nodeKey(occurrenceId)]);
  }
}

async function createConnectedNode(request: ConnectedNodeRequest): Promise<boolean> {
  const base = snapshot;
  const profile = activeProfile();
  const view = activeView();
  if (!base || !profile || !view) {
    report(new Error("The model changed while drawing. Start the connection again."));
    return false;
  }
  const endpoints = createEdgeEndpointResolver(base.document, profile, view);
  const endpoint = endpoints.resolve(request.sourceId);
  const source = endpoint.occurrence;
  const sourceEntity = endpoint.entity;
  const typeId = request.cloneSourceType ? sourceEntity.type : editorUI.defaultNodeType();
  const type = profile.nodeTypes.find((type) => type.id === typeId);
  const edgeType = profile.edgeTypes.find((type) => type.id === request.edgeType);
  if (
    !type ||
    !edgeType ||
    !allowsNodeType(profile, view.viewTypeId, type.id) ||
    !allowsEdgeType(profile, view.viewTypeId, edgeType.id)
  )
    return false;
  if (isRelationObjectType(type, profile.id)) {
    report(new Error("Place an existing relationship from Sources to use it as an object."));
    return false;
  }
  if (isLegacyStructreeType(type) || isLegacyStructreeType(edgeType)) {
    report(new Error("Choose a native Structree source type for new objects and relationships."));
    return false;
  }
  if (isRetiredDotLocalType(type) || isRetiredDotLocalType(edgeType)) {
    report(new Error("Choose the existing SAFe subsystem for new objects and relationships."));
    return false;
  }
  if (
    (isDotLocalSourceType(type) || isDotLocalSourceType(edgeType)) &&
    storageMode.kind !== "dot-local"
  ) {
    report(new Error("Open a filesystem storage to create native source objects."));
    return false;
  }
  if (storageMode.kind === "dot-local" && isDotLocalSourceType(type)) {
    await storageUI.create(base.document.id, type.localTypeId ?? type.id, {
      place: true,
      position: request.position,
    });
    return false;
  }
  let properties = await requestProperties("node", type);
  if (!properties || snapshot?.document.id !== base.document.id || viewId !== view.id) return false;
  const reference =
    type.special === "view" ? prepareViewReference(base.document, profile, properties) : undefined;
  if (reference) properties = { ...reference.address };
  const entityId = reference?.id ?? `entity-${createUuid()}`;
  const relationshipId = `relationship-${createUuid()}`;
  const occurrenceId = view.all ? entityId : `node-${createUuid()}`;
  const appearance = nodeTypeForView(type, getDisplayOptions(base.document.id), { properties });
  const size = nodeSize(appearance.shape, appearance);
  const unsnapped = {
    x: request.position.x - size.width / 2,
    y: request.position.y - size.height / 2,
  };
  const bounds = {
    ...size,
    ...(editorUI.grid().enabled
      ? snapNodePosition(unsnapped, size, editorUI.grid())
      : { x: Math.round(unsnapped.x), y: Math.round(unsnapped.y) }),
  };
  const edgeProperties =
    typeof request.args?.properties === "string"
      ? (JSON.parse(request.args.properties) as Properties)
      : {};
  const routing: EdgeRouting | undefined =
    request.args?.routing === "smooth" ||
    request.args?.routing === "polyline" ||
    request.args?.routing === "orthogonal-rounded"
      ? request.args.routing
      : undefined;
  const routingPoints =
    request.routingAnchor && request.waypoints
      ? orthogonalPoints([
          request.routingAnchor,
          ...request.waypoints,
          { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
        ]).slice(1, -1)
      : request.routingPoints;
  const geometry = {
    ...(routing ? { routing } : {}),
    routeMode:
      request.args?.routeMode === "manual" || routingPoints.length
        ? ("manual" as const)
        : ("auto" as const),
    ...(routingPoints.length ? { routingPoints } : {}),
  };
  const operations: Operation[] = [
    ...endpoints.operations(),
    ...(reference?.existing
      ? []
      : [
          {
            kind: "createEntity" as const,
            entity: {
              id: entityId,
              type: type.id,
              label: type.label,
              properties,
              ...(type.ports ? { ports: structuredClone(type.ports) } : {}),
            },
          },
        ]),
  ];
  operations.push(
    view.all
      ? { kind: "updateNodeOccurrence", viewId: view.id, occurrenceId, bounds }
      : {
          kind: "addNodeOccurrence",
          viewId: view.id,
          occurrence: { id: occurrenceId, entityId, ...bounds },
        },
    {
      kind: "createRelationship",
      relationship: {
        id: relationshipId,
        type: edgeType.id,
        sourceId: source.entityId,
        targetId: entityId,
        ...(endpoint.port ? { sourcePortId: endpoint.port.id } : {}),
        properties: edgeProperties,
      },
    },
    view.all
      ? { kind: "updateEdgeOccurrence", viewId: view.id, occurrenceId: relationshipId, ...geometry }
      : {
          kind: "addEdgeOccurrence",
          viewId: view.id,
          occurrence: {
            id: `edge-${createUuid()}`,
            relationshipId,
            sourceOccurrenceId: source.id,
            targetOccurrenceId: occurrenceId,
            ...geometry,
          },
        },
  );
  const selectionAtSend = selected.join("\0");
  const next = await submitChanges(operations, base);
  if (next && selected.join("\0") === selectionAtSend)
    editorUI.selectAfter(next, [nodeKey(occurrenceId)]);
  return !!next;
}

async function deactivateTool(update = true): Promise<void> {
  const cancelled = activeCanvas?.cancelGesture();
  const wasActive = !!activeTool;
  editorUI.resetConnectionType();
  activeTool = undefined;
  nativeAutoType = undefined;
  el("select-tool").setAttribute("aria-pressed", "true");
  el("tool-hint").hidden = true;
  if (update || wasActive) {
    renderWorkspace();
    refreshStatus();
  }
  if (update && activeCanvas && (wasActive || cancelled))
    await activeCanvas.dispatch(canvasActions.select()).catch(report);
}

function inspectorObject(base: ModelSnapshot, currentViewId: string, key: string) {
  const profile = profileOf(base);
  if (
    !profile ||
    (currentViewId !== ALL_VIEW_ID && !Object.hasOwn(base.document.views, currentViewId))
  )
    return;
  const view = projectView(base.document, profile, currentViewId);
  const node = key.startsWith("node:") ? view.nodes[key.slice(5)] : undefined;
  const edge = key.startsWith("edge:") ? view.edges[key.slice(5)] : undefined;
  return node
    ? base.document.entities[node.entityId]
    : edge
      ? base.document.relationships[edge.relationshipId]
      : undefined;
}

function sameInspectorObject(
  before: ModelSnapshot,
  latest: ModelSnapshot,
  currentViewId: string,
  key: string,
): boolean {
  const original = inspectorObject(before, currentViewId, key);
  const current = inspectorObject(latest, currentViewId, key);
  return !!original && !!current && original.id === current.id && original.type === current.type;
}

function inspectorValues(
  base: ModelSnapshot,
  currentViewId: string,
  key: string,
): InspectorValues | undefined {
  const profile = profileOf(base);
  if (
    !profile ||
    (currentViewId !== ALL_VIEW_ID && !Object.hasOwn(base.document.views, currentViewId))
  )
    return;
  const view = projectView(base.document, profile, currentViewId);
  const node = key.startsWith("node:") ? view.nodes[key.slice(5)] : undefined;
  if (node) {
    const entity = base.document.entities[node.entityId];
    return {
      label: entity.label,
      properties: entity.properties,
      ports: entity.ports ?? [],
      layoutHint: view.nodeHints?.[node.id] ?? {},
      bounds: { x: node.x, y: node.y, width: node.width, height: node.height },
    };
  }
  const edge = key.startsWith("edge:") ? view.edges[key.slice(5)] : undefined;
  if (edge) {
    const relation = base.document.relationships[edge.relationshipId];
    return {
      label: relation.label ?? "",
      properties: relation.properties,
      sourceOccurrenceId: edge.sourceOccurrenceId,
      targetOccurrenceId: edge.targetOccurrenceId,
      sourcePortId: relation.sourcePortId,
      targetPortId: relation.targetPortId,
      routing: edge.routing,
      routingPoints: edge.routingPoints ?? [],
      routeMode: edge.routeMode ?? (edge.routingPoints?.length ? "manual" : "auto"),
      labelPlacement: edge.labelPlacement ?? null,
      labelAppearance: edge.labelAppearance ?? {},
    };
  }
}

function rebaseInspectorDrafts(next: ModelSnapshot): void {
  for (const [key, draft] of inspectorDrafts) {
    const [modelId, currentViewId, objectKey] = JSON.parse(key) as [string, string, string];
    if (modelId !== next.document.id || draft.base.checksum === next.checksum) continue;
    const before = inspectorValues(draft.base, currentViewId, objectKey);
    const latest = inspectorValues(next, currentViewId, objectKey);
    if (!before || !latest || !sameInspectorObject(draft.base, next, currentViewId, objectKey)) {
      inspectorDrafts.delete(key);
      inspectorAutosave.forget(key);
      continue;
    }
    // Keep the original edit base until its receipt. An optimistic echo followed
    // by rejection must not turn the user's unsaved values into untouched fields.
    if (savingInspectorKeys.has(key)) continue;
    const { base: _base, invalidDateInputs: _invalidDateInputs, ...values } = draft;
    Object.assign(draft, rebaseDraftValue(before, values, latest), { base: next });
  }
}

/** Build field edits against the latest committed object, preserving remote fields. */
function inspectorOperations(
  base: ModelSnapshot,
  currentViewId: string,
  key: string,
  values: InspectorValues,
): Operation[] | undefined {
  const profile = profileOf(base);
  if (!profile || !inspectorValues(base, currentViewId, key)) return;
  const view = projectView(base.document, profile, currentViewId);
  const operations: Operation[] = [];
  const propertyChanges = (before: Properties) => ({
    properties: Object.fromEntries(
      Object.entries(values.properties).filter(
        ([key, value]) => !equalDraftValue(value, before[key]),
      ),
    ),
    unsetProperties: Object.keys(before).filter((key) => !Object.hasOwn(values.properties, key)),
  });
  const node = key.startsWith("node:") ? view.nodes[key.slice(5)] : undefined;
  if (node) {
    const entity = base.document.entities[node.entityId];
    const type = profile.nodeTypes.find((type) => type.id === entity.type);
    const native = isDotLocalSourceType(type) || isRelationObjectType(type, profile.id);
    if (!native) {
      const changes = propertyChanges(entity.properties);
      const label = values.label.trim();
      if (
        label !== entity.label ||
        Object.keys(changes.properties).length ||
        changes.unsetProperties.length
      ) {
        operations.push({
          kind: "updateEntity",
          entityId: entity.id,
          ...(label !== entity.label ? { label } : {}),
          ...changes,
        });
      }
      if (values.ports && !equalDraftValue(values.ports, entity.ports ?? []))
        operations.push({ kind: "setEntityPorts", entityId: entity.id, ports: values.ports });
    }
    const bounds = { x: node.x, y: node.y, width: node.width, height: node.height };
    if (values.bounds && !equalDraftValue(bounds, values.bounds))
      operations.push({
        kind: "updateNodeOccurrence",
        viewId: view.id,
        occurrenceId: node.id,
        bounds: values.bounds,
      });
    if (values.layoutHint && !equalDraftValue(view.nodeHints?.[node.id] ?? {}, values.layoutHint)) {
      operations.push({
        kind: "updateViewLayout",
        viewId: view.id,
        nodeHints: { [node.id]: Object.keys(values.layoutHint).length ? values.layoutHint : null },
      });
    }
    return operations;
  }
  const edge = view.edges[key.slice(5)];
  const relation = base.document.relationships[edge.relationshipId];
  const native = isDotLocalSourceType(profile.edgeTypes.find((type) => type.id === relation.type));
  const appearance = values.labelAppearance ?? {};
  const appearanceChanged = !equalDraftValue(appearance, edge.labelAppearance ?? {});
  const labelAppearance = Object.keys(appearance).length ? appearance : null;
  if (!native) {
    const source = values.sourceOccurrenceId && view.nodes[values.sourceOccurrenceId];
    const target = values.targetOccurrenceId && view.nodes[values.targetOccurrenceId];
    if (!source || !target) return;
    const changes = propertyChanges(relation.properties);
    const change: Extract<Operation, { kind: "updateRelationship" }> = {
      kind: "updateRelationship",
      relationshipId: relation.id,
    };
    if (values.label !== (relation.label ?? "")) change.label = values.label || null;
    if (source.entityId !== relation.sourceId) change.sourceId = source.entityId;
    if (target.entityId !== relation.targetId) change.targetId = target.entityId;
    if (values.sourcePortId !== relation.sourcePortId)
      change.sourcePortId = values.sourcePortId ?? null;
    if (values.targetPortId !== relation.targetPortId)
      change.targetPortId = values.targetPortId ?? null;
    if (Object.keys(changes.properties).length) change.properties = changes.properties;
    if (changes.unsetProperties.length) change.unsetProperties = changes.unsetProperties;
    if (Object.keys(change).length > 2) operations.push(change);
    if (
      !view.all &&
      (source.id !== edge.sourceOccurrenceId || target.id !== edge.targetOccurrenceId)
    ) {
      operations.push(
        { kind: "removeOccurrence", viewId: view.id, occurrenceId: edge.id },
        {
          kind: "addEdgeOccurrence",
          viewId: view.id,
          occurrence: {
            ...edge,
            sourceOccurrenceId: source.id,
            targetOccurrenceId: target.id,
            routing: values.routing,
            routingPoints: values.routingPoints,
            routeMode: values.routeMode,
            labelPlacement: values.labelPlacement,
            ...(appearanceChanged ? { labelAppearance: labelAppearance ?? undefined } : {}),
          },
        },
      );
      return operations;
    }
  }
  const bendsChanged = !equalDraftValue(values.routingPoints ?? [], edge.routingPoints ?? []);
  const routeChanged = values.routing !== edge.routing || bendsChanged;
  const labelChanged = !equalDraftValue(values.labelPlacement ?? null, edge.labelPlacement ?? null);
  const shape = effectiveEdgeRouting(
    values.routing ? { routing: values.routing } : {},
    view.layout,
  );
  const modeChanged =
    values.routeMode !== (edge.routeMode ?? (edge.routingPoints?.length ? "manual" : "auto"));
  if (routeChanged || labelChanged || modeChanged || appearanceChanged) {
    operations.push({
      kind: "updateEdgeOccurrence",
      viewId: view.id,
      occurrenceId: edge.id,
      ...(values.routing !== edge.routing ? { routing: values.routing ?? null } : {}),
      ...(bendsChanged ? { routingPoints: values.routingPoints } : {}),
      ...(modeChanged || bendsChanged || labelChanged
        ? { routeMode: values.routeMode ?? "manual" }
        : {}),
      ...(appearanceChanged ? { labelAppearance } : {}),
      ...(labelChanged
        ? { labelPlacement: values.labelPlacement ?? null }
        : bendsChanged && shape !== "smooth"
          ? { labelPlacement: null }
          : {}),
    });
  }
  return operations;
}

function submitInspectorValues(
  draftKey: string,
  base: ModelSnapshot,
  values: InspectorValues,
): Promise<ModelSnapshot | undefined> {
  const [modelId, currentViewId, objectKey] = JSON.parse(draftKey) as [string, string, string];
  const before = inspectorValues(base, currentViewId, objectKey);
  const operations = inspectorOperations(base, currentViewId, objectKey, values);
  if (!before || !operations) return Promise.resolve(undefined);
  const local = structuredClone(values);
  return submitChanges(operations, base, undefined, true, (latest) => {
    if (
      latest.document.id !== modelId ||
      !sameInspectorObject(base, latest, currentViewId, objectKey)
    )
      return;
    const remote = inspectorValues(latest, currentViewId, objectKey);
    return (
      remote &&
      inspectorOperations(latest, currentViewId, objectKey, rebaseDraftValue(before, local, remote))
    );
  });
}

async function saveInspectorDraft(key: string): Promise<void> {
  const draft = inspectorDrafts.get(key);
  if (!draft) return;
  const [modelId, currentViewId, objectKey] = JSON.parse(key) as [string, string, string];
  const edits = optimisticModels.get(modelId);
  if (!edits) throw new Error("Reopen this model to save the retained draft.");
  for (const id of inspectorSubmissionIds.get(key) ?? []) {
    const previous = edits.get(id);
    if (!previous) continue;
    if (previous.status === "failed") edits.dismiss(id);
    else
      throw new Error(
        "The previous save needs attention. Resolve it in Sync status before retrying; your draft is retained.",
      );
  }
  const prior = new Set(edits.state.pending.map((edit) => edit.id));
  const { base, invalidDateInputs: _invalidDateInputs, ...fields } = draft;
  const values = structuredClone(fields);
  savingInspectorKeys.add(key);
  syncNodeInspectorControls(key);
  let committed = false;
  try {
    // Admission is synchronous. Capture this form's IDs before yielding to a
    // second object's save, so its rejection cannot be attributed to this one.
    const submission = submitInspectorValues(key, base, values);
    const ids = edits.state.pending.filter((edit) => !prior.has(edit.id)).map((edit) => edit.id);
    inspectorSubmissionIds.set(key, ids);
    const accepted = await submission;
    if (!accepted)
      throw new Error(
        "Changes were not saved. Review the reported issue or correct the retained draft.",
      );
    await mutationQueue.idle(modelId);
    const unresolved = ids.map((id) => edits.get(id)).find(Boolean);
    if (unresolved)
      throw new Error(
        unresolved.error ?? "The save is not confirmed. Check Sync status; your draft is retained.",
      );
    inspectorSubmissionIds.delete(key);
    committed = true;
    if (inspectorDrafts.get(key) === draft) inspectorDrafts.delete(key);
    else {
      const newer = inspectorDrafts.get(key),
        latest = inspectorValues(edits.state.snapshot, currentViewId, objectKey);
      if (
        newer &&
        latest &&
        sameInspectorObject(base, edits.state.snapshot, currentViewId, objectKey)
      ) {
        const { base: _newerBase, invalidDateInputs, ...newerValues } = newer;
        // A later input can intentionally restore the value from before this
        // write. Compare it with the values just saved, so A → B → A remains
        // a new edit instead of being mistaken for an untouched old value.
        inspectorDrafts.set(key, {
          base: edits.state.snapshot,
          invalidDateInputs,
          ...rebaseDraftValue(values, newerValues, latest),
        });
      }
    }
  } finally {
    savingInspectorKeys.delete(key);
    rebaseInspectorDrafts(edits.state.snapshot);
    if (visibleDraftKey === key) {
      if (committed && !inspectorDrafts.has(key)) renderInspector();
      else syncNodeInspectorControls(key);
    }
  }
}

function installInspectorAutosave(
  form: HTMLFormElement,
  key: string,
  base: ModelSnapshot,
  read: () => InspectorFormValues,
): void {
  const status = setText("p", "", "inspector-autosave-status");
  status.id = "inspector-autosave-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const retry = button("Retry", "button secondary compact", () => {
    void inspectorAutosave.flush(key);
  });
  retry.id = "inspector-autosave-retry";
  retry.hidden = true;
  form.prepend(status, retry);
  let composing = false;
  const { invalidDateInputs: _initialInvalidDates, ...initial } = read();
  let displayed = initial;
  const capture = (immediate = false, control?: EventTarget | null) => {
    const previous = inspectorDrafts.get(key);
    const { invalidDateInputs, ...current } = read();
    // The DOM may deliberately retain an incomplete focused field while a
    // remote snapshot rebases untouched draft values. Only this input's local
    // differences may replace those newer values; stale controls are not edits.
    let editBase = previous?.base ?? base;
    let values = current;
    if (previous) {
      const {
        base: _previousBase,
        invalidDateInputs: _previousInvalidDates,
        ...rebased
      } = previous;
      values = rebaseDraftValue(displayed, current, rebased);
    } else {
      // A focused rich editor survives acknowledgements. Compare each new edit
      // with the values it displayed, then apply only that difference to the
      // current object: A → B → A must remain two saves, and remote fields win
      // over untouched controls that are waiting for focus to leave the editor.
      const [modelId, currentViewId, objectKey] = JSON.parse(key) as [string, string, string];
      const latest = optimisticModels.get(modelId)?.state.snapshot;
      const remote =
        latest && sameInspectorObject(base, latest, currentViewId, objectKey)
          ? inspectorValues(latest, currentViewId, objectKey)
          : undefined;
      if (latest && remote) {
        editBase = latest;
        values = rebaseDraftValue(displayed, current, remote);
      }
    }
    // An explicit repair can equal what the stale form last displayed. It is
    // still an edit, unlike the unresolved text that carries no date delta.
    const dateKey = control instanceof HTMLInputElement ? control.dataset.propertyKey : undefined;
    if (dateKey && previous?.invalidDateInputs.has(dateKey) && !invalidDateInputs.has(dateKey)) {
      const value = current.properties[dateKey];
      if (value === undefined) delete values.properties[dateKey];
      else values.properties[dateKey] = value;
    }
    inspectorDrafts.set(key, { base: editBase, ...values, invalidDateInputs });
    displayed = structuredClone(current);
    cancelFiniteLayout("Layout cancelled because inspector values changed.", true);
    inspectorAutosave.changed(key, form.checkValidity(), immediate, composing);
  };
  form.addEventListener("compositionstart", () => {
    composing = true;
  });
  form.addEventListener("compositionend", (event) => {
    composing = false;
    capture(false, event.target);
  });
  form.addEventListener("input", (event) => {
    const control = event.target;
    // Rich edits update the authoritative textarea and emit their own input.
    // Its native contenteditable event can arrive before that serialization.
    if (control instanceof HTMLElement && control.isContentEditable) return;
    capture(
      control instanceof HTMLSelectElement ||
        (control instanceof HTMLInputElement && ["checkbox", "radio"].includes(control.type)),
      control,
    );
  });
  form.addEventListener("change", (event) => capture(true, event.target));
  form.addEventListener("focusout", (event) => {
    if (!form.contains(event.relatedTarget as Node | null)) void inspectorAutosave.flush(key);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    capture(true);
    void inspectorAutosave.flush(key);
  });
}

function markInspectorPending(): void {
  const panel = el("inspector-content");
  if (panel.contains(document.activeElement)) return;
  // Background reconciliation of the same object must not disable its form.
  // A different selection is rendered synchronously by renderInspector below.
  const target =
    snapshot && selected.length === 1
      ? JSON.stringify([snapshot.document.id, viewId, selected[0]])
      : "";
  panel.inert = !!target && visibleDraftKey !== target;
  panel.setAttribute("aria-busy", "true");
}

function renderInspector(force = false): void {
  const panel = el("inspector-content");
  const target =
    snapshot && selected.length === 1
      ? JSON.stringify([snapshot.document.id, viewId, selected[0]])
      : "";
  if (!force && target === visibleDraftKey && !panel.contains(document.activeElement)) {
    markInspectorPending();
    backgroundWork.schedule("inspector", () => renderInspectorNow());
    return;
  }
  backgroundWork.cancel("inspector");
  renderInspectorNow(force);
}

function renderInspectorNow(force = false): void {
  if (snapshot) rebaseInspectorDrafts(snapshot);
  const panel = el("inspector-content");
  panel.inert = false;
  panel.removeAttribute("aria-busy");
  const active =
    document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)
      ? document.activeElement
      : undefined;
  const focusId = active?.id;
  const controlSelector = "input, textarea, select, button, summary";
  const controls = [...panel.querySelectorAll<HTMLElement>(controlSelector)];
  const focusIndex = active ? controls.indexOf(active) : -1;
  const range =
    active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
      ? {
          start: active.selectionStart,
          end: active.selectionEnd,
          direction: active.selectionDirection,
        }
      : undefined;
  const details = [...panel.querySelectorAll("details")];
  const detailsById = new Map(
    details.filter((item) => item.id).map((item) => [item.id, item.open]),
  );
  const unnamedDetails = details.filter((item) => !item.id).map((item) => item.open);
  const scroll = panel.scrollTop;
  const actionScroll = panel.querySelector<HTMLElement>(".inspector-actions")?.scrollLeft ?? 0;
  const body = el("inspector-body");
  const bodyScroll = body.scrollTop;
  const oldKey = visibleDraftKey;
  renderInspectorContent(force);
  if (oldKey === visibleDraftKey) {
    let unnamedIndex = 0;
    for (const item of panel.querySelectorAll("details")) {
      const open = item.id ? detailsById.get(item.id) : unnamedDetails[unnamedIndex++];
      if (open !== undefined) item.open = open;
    }
    panel.scrollTop = scroll;
    const actionRow = panel.querySelector<HTMLElement>(".inspector-actions");
    if (actionRow) actionRow.scrollLeft = actionScroll;
    body.scrollTop = bodyScroll;
  }
  if (oldKey === visibleDraftKey && active && !active.isConnected) {
    const target = focusId
      ? document.getElementById(focusId)
      : panel.querySelectorAll<HTMLElement>(controlSelector)[focusIndex];
    target?.focus({ preventScroll: true });
    if (
      range?.start !== null &&
      range?.end !== null &&
      range &&
      (target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement && target.type === "text"))
    ) {
      target.setSelectionRange(range.start, range.end, range.direction ?? undefined);
    }
    panel.scrollTop = scroll;
    body.scrollTop = bodyScroll;
  }
}

function renderInspectorContent(force = false): void {
  const content = el("inspector-content");
  const badge = el("inspector-badge");
  const model = snapshot?.document;
  const view = activeView();
  const profile = activeProfile();
  const node =
    selected.length === 1 && selected[0].startsWith("node:")
      ? view?.nodes[selected[0].slice(5)]
      : undefined;
  const edge =
    selected.length === 1 && selected[0].startsWith("edge:")
      ? view?.edges[selected[0].slice(5)]
      : undefined;
  const entity = model && node ? model.entities[node.entityId] : undefined;
  const relation = model && edge ? model.relationships[edge.relationshipId] : undefined;
  const draftKey =
    selected.length === 1 && model && (entity || relation)
      ? JSON.stringify([model.id, viewId, selected[0]])
      : "";
  if (captionPositionPreview?.key !== draftKey) captionPositionPreview = undefined;
  const savedDraft = inspectorDrafts.get(draftKey);
  const {
    base: _draftBase,
    invalidDateInputs,
    ...draftValues
  } = savedDraft ?? {
    base: undefined,
    invalidDateInputs: undefined,
  };
  const token = JSON.stringify([
    model?.id,
    viewId,
    getPresentationMode(),
    selected,
    selected.length > 1 && hasDynamicPresentation(),
    entity,
    relation,
    node,
    edge,
    node && view?.nodeHints?.[node.id],
    edge && view?.layout?.connectionRouting,
    edge && view?.layout?.caption,
    edge && view?.layout?.labelPosition,
    edge && view?.layout?.labelAlignment,
    edge && view?.layout?.labelBackground,
    draftValues,
    invalidDateInputs && [...invalidDateInputs],
    relation && model && view
      ? Object.values(view.nodes).map((node) => [
          node.id,
          model.entities[node.entityId]?.label,
          model.entities[node.entityId]?.ports,
        ])
      : undefined,
  ]);
  const sameObject =
    inspectorDisplayedSnapshot &&
    snapshot &&
    selected.length === 1 &&
    sameInspectorObject(inspectorDisplayedSnapshot, snapshot, viewId, selected[0]);
  // A clean panel can adopt a new revision when its displayed values still match.
  inspectorDisplayedSnapshot = snapshot;
  if (
    !force &&
    draftKey === visibleDraftKey &&
    savedDraft &&
    content.querySelector(".inspector-form")
  ) {
    syncNodeInspectorControls(draftKey);
    return;
  }
  if (
    !force &&
    draftKey === visibleDraftKey &&
    sameObject &&
    document.activeElement instanceof HTMLElement &&
    content.contains(document.activeElement.closest(".inspector-markdown-editor"))
  ) {
    // Recreating ProseMirror after an autosave loses its caret and undo stack.
    // Keep its mounted form through receipts; reconcile when editing loses focus.
    syncNodeInspectorControls(draftKey);
    return;
  }
  if (!force && selectionToken === token) return;
  selectionToken = token;
  inspectorMarkdownRequest?.abort();
  inspectorMarkdownRequest = undefined;
  visibleDraftKey = draftKey;
  badge.hidden = true;
  badge.replaceChildren();
  destroyInspectorMarkdownEditors();
  content.replaceChildren();
  const actions = inspectorActionRow();
  const showType = (
    spec: NodeType | EdgeType,
    kind: "node" | "edge",
    preview: () => HTMLElement | SVGElement,
  ) => {
    const type = setText("span", spec.label, "profile-chip");
    type.title = `${spec.systemLabel ?? "Model"} · ${spec.label}`;
    const help = typeHelp(spec, kind);
    attachInformation(type, help, { preview });
    badge.append(type, informationButton(help, { preview, label: `About ${spec.label}` }));
    badge.hidden = false;
    content.append(actions);
  };
  const usageAction = (id: string) => {
    const info = inspectorActionButton("info", () => viewUI.showUsage(id, info));
    info.setAttribute("aria-haspopup", "dialog");
    return info;
  };
  if (entity && profile) {
    const spec = profile.nodeTypes.find((item) => item.id === entity.type);
    if (!spec) return;
    showType(spec, "node", () => nodePreview(spec));
    const selectedSnapshot = snapshot!;
    actions.append(
      inspectorActionButton(
        "generate-concept",
        () => void showObjectConversion([entity.id], "equivalent-concept").catch(report),
      ),
    );
    if (isConceptType(profile, entity.type))
      actions.append(
        inspectorActionButton(
          "convert-concept",
          () => void showObjectConversion([entity.id], "in-place").catch(report),
        ),
      );
    const native = isDotLocalSourceType(spec) ? sourceReference(entity) : undefined;
    const backingId = isRelationObjectType(spec, profile.id)
      ? relationObjectSourceId(entity)
      : undefined;
    const projectionOnly = !!native || !!backingId;
    const edit = projectionOnly && sourceEditorAction(entity.id);
    if (native && edit) {
      const summary = setText("section", "", "inspector-source");
      summary.append(setText("strong", entity.label));
      if (native.path) summary.append(setText("p", native.path, "source-record-path"));
      if (native.partial) summary.append(setText("p", "Partial source", "form-help"));
      actions.append(
        inspectorActionButton(
          native.partial ? "inspect-source" : "edit-source",
          () => void edit().catch(report),
        ),
      );
      content.append(summary);
      const markdown = setText("section", "", "inspector-markdown");
      markdown.dataset.testid = "inspector-markdown-body";
      markdown.append(
        setText("h3", "Markdown body"),
        setText("p", "Loading source content…", "studio-markdown-note"),
      );
      content.append(markdown);
      const request = new AbortController();
      inspectorMarkdownRequest = request;
      void readObjectMarkdownBody(entity.id, request.signal)
        .then((body) => {
          if (!markdown.isConnected || visibleDraftKey !== draftKey) return;
          if (!body?.trim()) {
            markdown.remove();
            return;
          }
          markdown.replaceChildren(
            setText("h3", "Markdown body"),
            markdownElement(body, "Selected object Markdown body"),
          );
        })
        .catch((error) => {
          if (markdown.isConnected)
            markdown.replaceChildren(
              setText(
                "p",
                error instanceof Error ? error.message : "The source body could not be read.",
                "studio-markdown-note",
              ),
            );
        });
    }
    for (const [key, value] of Object.entries(entity.properties))
      if (
        isMarkdownProperty(key, value) &&
        !(spec.special === "annotation" && key === "text" && !projectionOnly)
      ) {
        const markdown = setText("section", "", "inspector-markdown");
        markdown.append(
          setText("h3", spec.properties?.[key]?.label ?? key),
          markdownElement(value, key),
        );
        content.append(markdown);
      }
    if (backingId) {
      const backing = model?.relationships[backingId];
      const summary = setText("section", "", "inspector-source");
      summary.append(
        setText("strong", entity.label),
        setText("p", backingId, "source-record-path"),
      );
      if (backing)
        summary.append(
          setText(
            "p",
            `${model?.entities[backing.sourceId]?.label ?? backing.sourceId} → ${model?.entities[backing.targetId]?.label ?? backing.targetId}`,
            "form-help",
          ),
        );
      if (edit)
        actions.append(
          inspectorActionButton("edit-relationship-source", () => void edit().catch(report)),
        );
      content.append(summary);
    }
    const form = document.createElement("form");
    form.className = "inspector-form";
    const shared = inspectorSection(
      "Object",
      backingId
        ? "This object represents its shared relationship source. Its identity and label follow that source."
        : projectionOnly
          ? "Shared source identity. Edit its owning source to change semantic fields."
          : "Shared across every view that uses this object.",
      entity.id,
    );
    const local = inspectorSection(
      "In this view",
      "Placement, size and layout belong only to this occurrence. X and Y are its top-left corner in diagram units. Width and height must be positive. Typed values do not snap to the grid.",
      node!.id,
    );
    const label = setText("label", "Label") as HTMLLabelElement;
    label.htmlFor = "entity-label";
    const input = document.createElement("textarea");
    input.id = "entity-label";
    input.value = savedDraft?.label ?? entity.label;
    input.maxLength = 256;
    input.rows = 2;
    const fields: PropertyField[] = [];
    const notice = setText("div", "", "inspector-draft-notice");
    notice.id = "inspector-draft-notice";
    notice.setAttribute("role", "status");
    notice.hidden = true;
    const noticeText = setText("p", "");
    notice.append(
      noticeText,
      button("Reload values", "button secondary full-width", () => {
        inspectorDrafts.delete(draftKey);
        inspectorAutosave.forget(draftKey);
        renderInspector(true);
      }),
    );
    form.append(notice);
    form.append(local, shared);
    if (!projectionOnly) shared.append(label, input);
    const propertyList = setText("div", "", "property-fields");
    for (const [key, property] of Object.entries(projectionOnly ? {} : (spec.properties ?? {}))) {
      const currentValue = savedDraft ? savedDraft.properties[key] : entity.properties[key];
      const localReference =
        (savedDraft?.properties.modelId ??
          entity.properties.modelId ??
          selectedSnapshot.document.id) === selectedSnapshot.document.id;
      const field = propertyField(key, property, currentValue, {
        prefix: "entity-property",
        viewReference: spec.special === "view" && key === "viewId" && localReference,
        type: spec,
        invalidDateInput: invalidDateInputs?.get(key),
      });
      if (
        spec.special === "view" &&
        isCanonicalViewReferenceId(entity.id) &&
        (key === "viewId" || key === "modelId")
      ) {
        field.control.disabled = true;
        field.control.dataset.inspectorReadonly = "true";
        field.control.title =
          "This reference target is fixed. Add another view reference to point elsewhere.";
      }
      fields.push(field);
      if (
        spec.special === "annotation" &&
        key === "text" &&
        field.control instanceof HTMLTextAreaElement
      ) {
        const editor = markdownEditor(field.control, property.label);
        editor.element.classList.add("inspector-markdown-editor");
        inspectorMarkdownEditors.push(editor);
        field.label.addEventListener("click", (event) => {
          if (!field.control.hidden) return;
          const target = editor.element.querySelector<HTMLElement>(
            '.studio-markdown-visual:not([hidden]) [contenteditable="true"], .studio-markdown-preview:not([hidden])',
          );
          if (target) {
            event.preventDefault();
            target.focus();
          }
        });
        editor.element.addEventListener("focusout", () => {
          queueMicrotask(() => {
            if (
              editor.element.isConnected &&
              visibleDraftKey === draftKey &&
              !editor.element.contains(document.activeElement)
            )
              renderInspector();
          });
        });
        propertyList.append(fieldGroup(field.label, editor.element));
      } else propertyList.append(propertyGroup(field));
    }
    if (fields.length) shared.append(propertyList);
    if (spec.special === "view" && typeof entity.properties.viewId === "string") {
      const destination = viewReferenceAddress(entity, selectedSnapshot.document.id);
      actions.append(
        inspectorActionButton("open-reference", () => {
          if (snapshot && destination)
            void openReferencedModel(destination.modelId, destination.viewId).catch(report);
        }),
      );
      const newWindow = inspectorActionButton("open-reference-new-window", () => {
        if (destination) openViewInNewWindow(destination.viewId, destination.modelId);
      });
      newWindow.disabled = !destination;
      actions.append(newWindow);
    }
    const hints = savedDraft?.layoutHint ?? view?.nodeHints?.[node!.id] ?? {};
    const ports =
      !projectionOnly || entity.ports?.length
        ? portsEditor(
            savedDraft?.ports ?? entity.ports ?? [],
            profile,
            form,
            hints.ports,
            projectionOnly,
          )
        : undefined;
    if (ports) shared.append(ports.element);
    const geometry = document.createElement("fieldset");
    geometry.className = "node-geometry inspector-geometry-group";
    geometry.append(setText("legend", "Position and size"));
    const geometryFields = setText("div", "", "geometry-fields");
    const geometryInputs = (["x", "y", "width", "height"] as const).map((key) => {
      const label = setText(
        "label",
        key === "x" ? "X" : key === "y" ? "Y" : key === "width" ? "Width" : "Height",
      ) as HTMLLabelElement;
      const input = document.createElement("input");
      input.type = "number";
      input.step = "any";
      input.id = `node-${key}`;
      input.setAttribute("aria-label", `Node ${key}`);
      input.value = String(savedDraft?.bounds?.[key] ?? node![key]);
      input.min = key === "width" || key === "height" ? "1" : "-1000000";
      input.max = "1000000";
      input.required = true;
      label.append(input);
      geometryFields.append(label);
      return [key, input] as const;
    });
    const formBounds = () =>
      Object.fromEntries(geometryInputs.map(([key, input]) => [key, Number(input.value)])) as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
    geometry.append(geometryFields);
    local.append(geometry);
    const layoutSection = inspectorDisclosure("node", "layout");
    layoutSection.className = "node-layout-hints";
    layoutSection.append(setText("summary", "Schematic layout"));
    const pin = document.createElement("input");
    pin.type = "checkbox";
    pin.id = "node-layout-pinned";
    pin.checked = hints.pinned ?? false;
    const pinLabel = setText("label", "Pin position") as HTMLLabelElement;
    pinLabel.prepend(pin);
    pinLabel.className = "check-label";
    const band = document.createElement("input");
    band.id = "node-layout-band";
    band.maxLength = 128;
    band.value = hints.band ?? "";
    band.placeholder = "Automatic";
    const bandLabel = setText("label", "Band") as HTMLLabelElement;
    bandLabel.htmlFor = band.id;
    const order = document.createElement("input");
    order.id = "node-layout-order";
    order.type = "number";
    order.step = "any";
    order.min = "-1000000";
    order.max = "1000000";
    order.value = hints.order === undefined ? "" : String(hints.order);
    order.placeholder = "Automatic";
    const orderLabel = setText("label", "Order") as HTMLLabelElement;
    order.setAttribute("aria-label", "Order within band");
    orderLabel.htmlFor = order.id;
    const formHint = (): NodeLayoutHint => {
      const { pinned: _pinned, band: _band, order: _order, ports: _ports, ...retained } = hints;
      const portHints = ports ? ports.readHints() : hints.ports;
      return {
        ...retained,
        ...(pin.checked ? { pinned: true } : {}),
        ...(band.value.trim() ? { band: band.value.trim() } : {}),
        ...(order.value ? { order: Number(order.value) } : {}),
        ...(portHints ? { ports: portHints } : {}),
      };
    };
    layoutSection.append(
      pinLabel,
      fieldRow(fieldGroup(bandLabel, band), fieldGroup(orderLabel, order)),
    );
    actions.append(
      inspectorActionButton(
        "route-connected-edges",
        () =>
          void showLayout({
            algorithm: "schematic",
            operation: "route-only",
            scope: "selection",
          }).catch(report),
      ),
    );
    local.append(layoutSection);
    installInspectorAutosave(form, draftKey, selectedSnapshot, () => ({
      label: input.value,
      ...readInspectorProperties(entity.properties, fields),
      ports: ports?.read(),
      bounds: formBounds(),
      layoutHint: formHint(),
    }));
    const evidence = inspectorSection(
      "Evidence & history",
      "Inspect the facts attached to this shared identity and the sources that support them.",
    );
    if (backingId) evidence.append(assertionDetails(model?.relationships[backingId]?.assertion));
    if (native?.checksum)
      evidence.append(
        setText("code", `Observed source checksum: ${native.checksum}`, "inspector-identity"),
      );
    evidence.append(viewUI.usageSection(entity.id));
    actions.append(
      usageAction(entity.id),
      inspectorActionButton("facts", () => semanticWorkspace.open("facts", entity.id)),
      inspectorActionButton("attributes", () =>
        showObjectAttributes(backingId ? "relationship" : "entity", backingId ?? entity.id),
      ),
      occurrenceActions(
        nodeKey(node!.id),
        projectionOnly
          ? undefined
          : async (displayed) => {
              if (
                await confirmAction({
                  title: "Delete entity",
                  message: `Delete “${entity.label}” from the model and all views?`,
                  confirmLabel: "Delete entity",
                  danger: true,
                })
              ) {
                // DIA-05: the async confirm may span changes. Proceed only if the
                // confirmed entity and its cascade closure are unchanged.
                const latest = snapshot;
                const cascadeOf = (doc: typeof displayed.document) =>
                  Object.values(doc.relationships)
                    .filter(
                      (relation) =>
                        relation.sourceId === entity.id || relation.targetId === entity.id,
                    )
                    .map((relation) => relation.id)
                    .sort()
                    .join("\0");
                if (
                  !latest ||
                  latest.document.id !== displayed.document.id ||
                  !latest.document.entities[entity.id] ||
                  cascadeOf(latest.document) !== cascadeOf(displayed.document)
                ) {
                  report(
                    new Error(
                      "The entity changed while confirmation was open. Review it again before deleting.",
                    ),
                  );
                  return;
                }
                void submitChanges(
                  [{ kind: "deleteEntity", entityId: entity.id, cascade: true }],
                  displayed,
                ).then((next) => {
                  if (next) inspectorDrafts.delete(draftKey);
                });
              }
            },
      ),
    );
    content.append(form, evidence);
    syncNodeInspectorControls(draftKey);
    return;
  }
  if (relation && model && edge && view) {
    const selectedSnapshot = snapshot!;
    const spec = profile?.edgeTypes.find((item) => item.id === relation.type);
    if (!spec) return;
    const preview = () =>
      relationshipPreview(
        spec,
        {
          label: model.entities[relation.sourceId].label,
          type: profile?.nodeTypes.find(
            (type) => type.id === model.entities[relation.sourceId].type,
          ),
          properties: model.entities[relation.sourceId].properties,
        },
        {
          label: model.entities[relation.targetId].label,
          type: profile?.nodeTypes.find(
            (type) => type.id === model.entities[relation.targetId].type,
          ),
          properties: model.entities[relation.targetId].properties,
        },
        relation.properties,
      );
    showType(spec, "edge", preview);
    const edit = sourceEditorAction(relation.id);
    const projectionOnly = !!edit || isDotLocalSourceType(spec);
    const form = document.createElement("form");
    form.className = "inspector-form";
    const shared = inspectorSection(
      "Caption",
      projectionOnly
        ? "The source controls the label. Display changes apply only to this edge."
        : "The label is shared across views. Display changes apply only to this edge.",
      relation.id,
    );
    const local = inspectorSection(
      "In this view",
      "Shape, joints and route protection apply only to this occurrence. Drag an edge to add a joint, or drag a joint to move it. Enter exact X and Y coordinates in diagram units to bypass snapping.",
    );
    const notice = setText("div", "", "inspector-draft-notice");
    notice.id = "inspector-draft-notice";
    notice.setAttribute("role", "status");
    notice.hidden = true;
    notice.append(
      setText("p", ""),
      button("Reload values", "button secondary full-width", () => {
        inspectorDrafts.delete(draftKey);
        inspectorAutosave.forget(draftKey);
        renderInspector(true);
      }),
    );
    form.append(notice);
    const endpoints = inspectorDisclosure("edge", "endpoints");
    endpoints.className = "inspector-endpoints";
    const endpointHeading = setText("summary", "Source & target");
    endpointHeading.id = "relationship-endpoints-summary";
    endpoints.append(endpointHeading);
    const endpointShared = inspectorSection(
      "Shared endpoints",
      projectionOnly
        ? "The owning source controls these objects and ports."
        : "Changing an object or port here changes the relationship in every view.",
    );
    const endpointLocal = inspectorSection(
      "Attachments in this view",
      "Attach to another occurrence of the same object without changing the shared relationship.",
    );
    endpoints.append(endpointShared);
    if (!projectionOnly) endpoints.append(endpointLocal);
    form.append(shared, local, endpoints);
    const captionMode = document.createElement("select");
    captionMode.id = "edge-caption-mode";
    captionMode.append(...edgeCaptionOptions(view.layout?.caption));
    captionMode.value =
      (savedDraft ? savedDraft.labelAppearance : edge.labelAppearance)?.mode ?? "";
    const captionModeLabel = document.createElement("label");
    captionModeLabel.htmlFor = captionMode.id;
    captionModeLabel.textContent = "Show in this view";
    shared.append(captionModeLabel, captionMode);
    const captionLabel = setText("label", "Label (optional)") as HTMLLabelElement;
    captionLabel.htmlFor = "relationship-label";
    const caption = document.createElement("textarea");
    caption.id = "relationship-label";
    caption.maxLength = 256;
    caption.rows = 2;
    caption.value = savedDraft?.label ?? relation.label ?? "";
    caption.placeholder = spec.label;
    const captionKey =
      spec.universalKind === "custom"
        ? "verb"
        : isDfdDataFlow(spec, profile?.id)
          ? "data"
          : undefined;
    if (projectionOnly) {
      captionLabel.textContent = "Label";
      caption.value =
        viewRelationshipCaption(relation, spec, profile?.id, "label") ||
        relation.label ||
        spec.label;
      caption.readOnly = true;
      shared.append(captionLabel, caption);
    } else if (!captionKey) shared.append(captionLabel, caption);
    const endpoint = (role: "Source" | "Target", occurrenceId: string, allowedTypes: string[]) => {
      const label = setText("label", role) as HTMLLabelElement;
      const select = document.createElement("select");
      select.id = `relationship-${role.toLowerCase()}`;
      label.htmlFor = select.id;
      const candidates = new Map<string, IdentityChoice>();
      for (const occurrence of Object.values(view.nodes)) {
        const candidate = model.entities[occurrence.entityId];
        if (!candidate || !allowedTypes.includes(candidate.type)) continue;
        if (candidates.has(candidate.id) && occurrence.id !== occurrenceId) continue;
        const type = profile?.nodeTypes.find((type) => type.id === candidate.type);
        candidates.set(candidate.id, {
          id: occurrence.id,
          label: candidate.label,
          identity: candidate.id,
          type: type?.label ?? candidate.type,
          owner: type?.systemLabel ?? type?.systemId,
        });
      }
      for (const candidate of candidates.values()) {
        const option = new Option(
          `${candidate.label} · ${identityDescription(candidate)}`,
          candidate.id,
        );
        option.dataset.optionTitle = candidate.label;
        option.dataset.optionDetail = identityDescription(candidate);
        option.dataset.objectId = candidate.identity;
        select.append(option);
      }
      select.value = occurrenceId;
      const bindings = savedDraft ?? relation;
      const port = portSelect(
        role,
        select,
        role === "Source" ? bindings.sourcePortId : bindings.targetPortId,
      );
      if (!projectionOnly) {
        const browse = fieldAction(`Choose ${role.toLowerCase()} object…`, searchIcon(), () => {
          const choices = [...candidates.values()].map((choice) => ({
            ...choice,
            id:
              [...select.options].find((option) => option.dataset.objectId === choice.identity)
                ?.value ?? choice.id,
          }));
          const current = choices.find((choice) => choice.id === select.value);
          void pickIdentity({
            title: `${role} object`,
            provider: localIdentityProvider(choices),
            selected: current ? [current] : [],
            trigger: browse,
            description: "Choosing a different object changes this shared statement in every view.",
          }).then((choices) => {
            if (!choices?.[0] || !select.isConnected) return;
            select.value = choices[0].id;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          });
        });
        browse.classList.add("identity-browse");
        const row = fieldRow(
          fieldGroup(label, select),
          browse,
          fieldGroup(port.label, port.select),
        );
        row.classList.add("endpoint-row");
        endpointShared.append(row);
      }
      return { select, port: port.select };
    };
    const portSelect = (
      role: "Source" | "Target",
      endpoint: HTMLSelectElement,
      initial?: string,
    ) => {
      const label = setText("label", "Port") as HTMLLabelElement;
      const select = document.createElement("select");
      select.id = `relationship-${role.toLowerCase()}-port`;
      select.setAttribute("aria-label", `${role} port`);
      label.htmlFor = select.id;
      const fill = (selected = "") => {
        const entity = model.entities[view.nodes[endpoint.value]?.entityId];
        select.replaceChildren(
          new Option("Body", ""),
          ...(entity?.ports ?? [])
            .filter(
              (port) =>
                port.direction !== (role === "Source" ? "in" : "out") &&
                (port.edgeTypes === undefined || port.edgeTypes.includes(relation.type)),
            )
            .map(
              (port) =>
                new Option(
                  port.property ? `${port.label} · ${port.property}` : port.label,
                  port.id,
                ),
            ),
        );
        select.value = [...select.options].some((option) => option.value === selected)
          ? selected
          : "";
      };
      fill(initial);
      endpoint.addEventListener("change", () => {
        fill(select.value);
        form.dispatchEvent(new Event("input", { bubbles: true }));
      });
      return { label, select };
    };
    const { select: source, port: sourcePort } = endpoint(
      "Source",
      savedDraft?.sourceOccurrenceId ?? edge.sourceOccurrenceId,
      spec.sources,
    );
    const { select: target, port: targetPort } = endpoint(
      "Target",
      savedDraft?.targetOccurrenceId ?? edge.targetOccurrenceId,
      spec.targets,
    );
    if (projectionOnly) {
      const summary = setText("dl", "", "inspector-endpoint-values");
      for (const [role, id, portId] of [
        ["Source", relation.sourceId, relation.sourcePortId],
        ["Target", relation.targetId, relation.targetPortId],
      ] as const) {
        const object = model.entities[id];
        const port = object?.ports?.find((candidate) => candidate.id === portId);
        const name = setText("dd", object?.label || id);
        name.title = id;
        summary.append(
          setText("dt", role),
          name,
          setText("dt", `${role} port`),
          setText("dd", port?.label ?? portId ?? "Node body"),
        );
      }
      endpointShared.append(summary);
    } else {
      const scope = setText("p", "", "endpoint-scope-notice");
      scope.setAttribute("role", "status");
      const describeScope = () => {
        const changed =
          view.nodes[source.value]?.entityId !== relation.sourceId ||
          view.nodes[target.value]?.entityId !== relation.targetId ||
          (sourcePort.value || undefined) !== relation.sourcePortId ||
          (targetPort.value || undefined) !== relation.targetPortId;
        scope.hidden = !changed;
        scope.textContent = changed ? "This endpoint change applies to every view." : "";
      };
      source.addEventListener("change", describeScope);
      target.addEventListener("change", describeScope);
      sourcePort.addEventListener("change", describeScope);
      targetPort.addEventListener("change", describeScope);
      describeScope();
      endpointShared.append(scope);
      for (const [role, control] of [
        ["Source", source],
        ["Target", target],
      ] as const) {
        const row = setText("div", "", "endpoint-occurrence"),
          status = setText("small", "");
        const describe = () => {
          control.title = control.selectedOptions[0]?.text ?? "";
          const occurrence = view.nodes[control.value];
          const name = (occurrence && model.entities[occurrence.entityId]?.label) ?? role;
          status.replaceChildren(
            setText("strong", `${role}: ${name}`),
            " ",
            setText("code", control.value, "inspector-identity"),
          );
        };
        describe();
        control.addEventListener("change", describe);
        const attach = fieldAction(
          `Attach ${role.toLowerCase()} to another occurrence…`,
          svgIcon(["M9 15l6-6m-5-3 2-2a4 4 0 0 1 6 6l-2 2M8 12l-2 2a4 4 0 0 0 6 6l2-2"]),
          () => {
            const entityId = view.nodes[control.value]?.entityId;
            const choices = Object.values(view.nodes)
              .filter((node) => node.entityId === entityId)
              .map((node) => ({
                id: node.id,
                label: model.entities[node.entityId]?.label ?? node.entityId,
                identity: node.entityId,
                detail: `Occurrence ${node.id} · ${node.x}, ${node.y}`,
              }));
            void pickIdentity({
              title: `${role} occurrence`,
              provider: localIdentityProvider(choices),
              selected: choices.filter((choice) => choice.id === control.value),
              trigger: attach,
              description:
                "Choose another appearance of the same object. Only this view attachment changes.",
            }).then((result) => {
              const choice = result?.[0];
              if (!choice || !control.isConnected) return;
              const option = control.selectedOptions[0];
              if (option) option.value = choice.id;
              control.value = choice.id;
              control.dispatchEvent(new Event("change", { bubbles: true }));
            });
          },
        );
        attach.disabled = view.all;
        row.append(status, attach);
        endpointLocal.append(row);
      }
    }
    const fields = Object.entries(projectionOnly ? {} : (spec.properties ?? {})).map(
      ([key, property]) =>
        propertyField(
          key,
          property,
          savedDraft ? savedDraft.properties[key] : relation.properties[key],
          {
            prefix: "relationship-property",
            type: spec,
            invalidDateInput: invalidDateInputs?.get(key),
          },
        ),
    );
    const captionField =
      captionKey &&
      fields.find(({ control }) => control.id === `relationship-property-${captionKey}`);
    if (captionField) shared.append(captionField.label, withDialogDatePicker(captionField.control));
    else if (captionKey && !projectionOnly) shared.append(captionLabel, caption);
    const secondaryFields = fields.filter((field) => field !== captionField);
    if (secondaryFields.length) {
      const properties = inspectorSection("Relationship properties", "Shared across all views.");
      const list = setText("div", "", "property-fields");
      list.append(...secondaryFields.map(propertyGroup));
      properties.append(list);
      form.append(properties);
    }
    const edgeShapeName = (shape: EdgeRouting) =>
      shape === "smooth"
        ? "Smooth curve"
        : shape === "polyline"
          ? "Straight segments"
          : "Rounded orthogonal";
    const routingLabel = setText("label", "Shape") as HTMLLabelElement;
    routingLabel.htmlFor = "edge-routing";
    const routing = document.createElement("select");
    routing.id = "edge-routing";
    routing.setAttribute("aria-label", "Edge shape");
    const viewShape = edgeShapeName(effectiveEdgeRouting({}, view.layout));
    const inherited = new Option("Default", "");
    inherited.dataset.optionDetail = `View default (${viewShape})`;
    routing.append(
      inherited,
      new Option("Smooth", "smooth"),
      new Option("Straight", "polyline"),
      new Option("Orthogonal", "orthogonal-rounded"),
    );
    routing.title = `View default: ${viewShape}`;
    routing.value = (savedDraft ? savedDraft.routing : edge.routing) ?? "";
    const route = routeEditor(savedDraft?.routingPoints ?? edge.routingPoints ?? [], form, {
      edited: () => {
        mode.value = "manual";
      },
      reset: () => {
        routing.value = "";
        mode.value = "auto";
        resetCaptionPosition();
      },
    });
    const mode = document.createElement("select");
    mode.id = "edge-route-mode";
    mode.setAttribute("aria-label", "Route protection");
    mode.append(new Option("Automatic", "auto"), new Option("Manual", "manual"));
    mode.value =
      savedDraft?.routeMode ?? edge.routeMode ?? (edge.routingPoints?.length ? "manual" : "auto");
    const modeLabel = setText("label", "Protection") as HTMLLabelElement;
    modeLabel.htmlFor = mode.id;
    local.append(
      fieldRow(fieldGroup(routingLabel, routing), fieldGroup(modeLabel, mode)),
      route.element,
    );
    const captionPlacement = document.createElement("fieldset");
    captionPlacement.className = "inspector-geometry-group edge-caption-inspector";
    const position = new CaptionPositionDraft(
      savedDraft ? savedDraft.labelPlacement : edge.labelPlacement,
      captionPositionPreview,
    );
    const currentAppearance = savedDraft?.labelAppearance ?? edge.labelAppearance;
    const viewAppearance = effectiveLabelAppearance(undefined, view.layout);
    let automaticPosition = currentAppearance?.position;
    const selectedPreset = captionPreset(automaticPosition);
    const captionAppearanceFields = setText("div", "", "geometry-fields");
    const captionSetting = (field: {
      name: string;
      id: string;
      options: HTMLOptionElement[];
      value: string;
    }) => {
      const { name, id, options, value } = field;
      const control = document.createElement("select");
      control.id = id;
      control.append(...options);
      control.value = value;
      const label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = name;
      label.append(control);
      captionAppearanceFields.append(label);
      return control;
    };
    const alignment = captionSetting({
      name: "Alignment",
      id: "edge-caption-alignment",
      options: [
        new Option(
          `View default (${viewAppearance.alignment === "tangent" ? "Follow edge" : "Horizontal"})`,
          "",
        ),
        new Option("Horizontal", "horizontal"),
        new Option("Follow edge", "tangent"),
      ],
      value: currentAppearance?.alignment ?? selectedPreset?.alignment ?? "",
    });
    const background = captionSetting({
      name: "Background",
      id: "edge-caption-background",
      options: [
        new Option(
          `View default (${viewAppearance.background === "box" ? "White box" : "None"})`,
          "",
        ),
        new Option("None", "none"),
        new Option("White box", "box"),
      ],
      value: currentAppearance?.background ?? selectedPreset?.background ?? "",
    });
    const positionMode = document.createElement("select");
    positionMode.id = "edge-caption-position-mode";
    positionMode.setAttribute("data-native-select", "");
    positionMode.append(
      new Option(`View default (${captionPositionNames[viewAppearance.position ?? "auto"]})`, ""),
      ...Object.entries(captionPositionNames).map(([value, label]) => new Option(label, value)),
      new Option("Custom", "custom"),
    );
    const positionModeLabel = setText("label", "Position") as HTMLLabelElement;
    positionModeLabel.htmlFor = positionMode.id;
    const positionControls = document.createElement("fieldset");
    positionControls.className = "edge-caption-position-fields";
    const positionHelp = setText("p", "", "form-help");
    positionHelp.id = "edge-caption-position-help";
    captionPlacement.append(positionModeLabel, positionMode, positionControls);
    const effectiveShape = () =>
      effectiveEdgeRouting(
        routing.value ? { routing: routing.value as EdgeRouting } : {},
        activeView()?.layout ?? view.layout,
      );
    const positionField = (key: "segment" | "ratio" | "offset", text: string) => {
      const group = setText("div", "", "edge-caption-position-field");
      const label = setText("label", text) as HTMLLabelElement;
      const input = document.createElement("input");
      input.type = "number";
      input.step = key === "segment" ? "1" : "any";
      input.id = `edge-caption-${key}`;
      input.min = key === "offset" ? "-1000000" : "0";
      input.max = key === "segment" ? "128" : key === "ratio" ? "100" : "1000000";
      input.setAttribute("aria-describedby", positionHelp.id);
      label.htmlFor = input.id;
      group.append(label, input);
      positionControls.append(group);
      return { input, label };
    };
    const segment = positionField("segment", "Segment");
    const percent = positionField("ratio", "Along segment (%)");
    const offset = positionField("offset", "Offset from segment");
    const inputs = [segment.input, percent.input, offset.input];
    positionControls.append(positionHelp, captionAppearanceFields);
    const describePlacement = () => {
      const smooth = effectiveShape() === "smooth";
      const curve = position.basis === "curve" || (smooth && !position.fields);
      offset.label.textContent =
        curve && smooth ? "Curve offset" : curve ? "Offset from edge" : "Offset from segment";
      positionHelp.textContent = !position.fields
        ? "No visible caption to start from. Enter a segment, percentage and offset."
        : curve && smooth
          ? "Segments start at 0. Offset 0 centers the caption on the curve."
          : smooth
            ? "This saved position uses the straight segment. Editing it switches to the curve."
            : "Segments start at 0. Offset is in diagram units.";
    };
    const showPosition = () => {
      positionMode.value = position.custom ? "custom" : (automaticPosition ?? "");
      positionControls.hidden = !position.custom;
      // Disable the fieldset itself so inspector status refreshes cannot re-enable its fields.
      positionControls.disabled = !position.custom;
      const fields = position.fields;
      [fields?.segment, fields?.percent, fields?.offset].forEach((value, index) => {
        const input = inputs[index];
        if (!input) return;
        input.required = position.custom && !!fields;
        input.value = value === undefined ? "" : String(value);
      });
      describePlacement();
    };
    const resetCaptionPosition = () => {
      captionPositionPreview = undefined;
      const changed = position.auto();
      showPosition();
      return changed;
    };
    const seedFromCanvas = () => {
      const currentView = activeView();
      const currentModel = snapshot?.document;
      const currentProfile = activeProfile();
      const renderedEdge = currentView?.edges[edge.id];
      if (
        !currentModel ||
        currentModel.id !== model.id ||
        !currentView ||
        currentView.id !== view.id ||
        !currentProfile ||
        !renderedEdge
      )
        return;
      const geometry = resolveEdgeLabelGeometry(
        currentModel,
        currentProfile,
        currentView,
        getDisplayOptions(model.id),
      );
      const points = geometry.routes.get(edge.id);
      const renderedLabel = geometry.captions.get(edge.id);
      if (points && renderedLabel)
        return seedCaptionPosition(renderedLabel, points, {
          routing: effectiveEdgeRouting(renderedEdge, currentView.layout),
          placement: renderedEdge.labelPlacement,
          appearance: effectiveLabelAppearance(renderedEdge.labelAppearance, currentView.layout),
        });
    };
    const dragHelp =
      "Drag the caption to move it freely, or hold Ctrl (Command on Mac) while starting a drag to slide it along the edge.";
    captionPlacement.prepend(sectionHeading("Caption position and appearance", dragHelp, "legend"));
    shared.append(captionPlacement);
    bindCaptionPositionMode(positionMode, {
      open() {
        if (position.custom) return;
        const seed = seedFromCanvas();
        captionPositionPreview = { key: draftKey, seed };
        position.open(seed);
        showPosition();
      },
      reset(value) {
        const next = isCaptionPosition(value) ? value : undefined;
        const changed = next !== automaticPosition;
        const preset = captionPreset(next);
        if (preset || captionPreset(automaticPosition)) {
          alignment.value = preset?.alignment ?? "";
          background.value = preset?.background ?? "";
        }
        automaticPosition = next;
        return resetCaptionPosition() || changed;
      },
    });
    const exitPreset = () => {
      if (!captionPreset(automaticPosition)) return;
      automaticPosition = "auto";
      if (!position.custom) positionMode.value = automaticPosition;
    };
    for (const control of [alignment, background]) {
      control.addEventListener("input", exitPreset);
      control.addEventListener("change", exitPreset);
    }
    const readAppearance = (): EdgeLabelAppearance => {
      const result: EdgeLabelAppearance = {};
      const mode = captionMode.value;
      if (mode === "hidden" || mode === "label" || mode === "type") result.mode = mode;
      if (automaticPosition) result.position = automaticPosition;
      const preset = captionPreset(automaticPosition);
      if (
        (alignment.value === "horizontal" || alignment.value === "tangent") &&
        alignment.value !== preset?.alignment
      )
        result.alignment = alignment.value;
      if (
        (background.value === "none" || background.value === "box") &&
        background.value !== preset?.background
      )
        result.background = background.value;
      return result;
    };
    bindCaptionPositionFields(
      { segment: segment.input, percent: percent.input, offset: offset.input },
      (fields) => {
        const changed = position.edit(fields, effectiveShape());
        if (changed && position.placement && position.basis !== "curve") mode.value = "manual";
        describePlacement();
      },
    );
    routing.addEventListener("change", describePlacement);
    showPosition();
    installInspectorAutosave(form, draftKey, selectedSnapshot, () => ({
      label: projectionOnly ? (savedDraft?.label ?? relation.label ?? "") : caption.value,
      ...readInspectorProperties(relation.properties, fields),
      sourceOccurrenceId: source.value,
      targetOccurrenceId: target.value,
      sourcePortId: sourcePort.value || undefined,
      targetPortId: targetPort.value || undefined,
      routing: routing.value ? (routing.value as EdgeRouting) : undefined,
      routingPoints: route.read(),
      routeMode: mode.value as "auto" | "manual",
      labelPlacement: position.placement,
      labelAppearance: readAppearance(),
    }));
    const evidence = inspectorSection(
      "Evidence & history",
      "Conditions, provenance and review state belong to this shared statement. They do not change its view geometry.",
    );
    evidence.append(assertionDetails(relation.assertion), viewUI.usageSection(relation.id));
    actions.append(
      usageAction(relation.id),
      inspectorActionButton(
        edit ? "edit-source" : "edit-evidence",
        () => void showStatementMetadata(relation.id).catch(report),
      ),
      inspectorActionButton("explore-statements", () =>
        semanticWorkspace.open("facts", relation.id),
      ),
      inspectorActionButton("attributes", () => showObjectAttributes("relationship", relation.id)),
      occurrenceActions(
        edgeKey(edge.id),
        edit
          ? undefined
          : async (displayed) => {
              if (
                await confirmAction({
                  title: "Delete relationship",
                  message: "Delete this relationship from the model and all views?",
                  confirmLabel: "Delete relationship",
                  danger: true,
                })
              ) {
                // DIA-05: abort if the confirmed relationship endpoint changed
                // while the async confirm was open.
                const latest = snapshot;
                const current = latest?.document.relationships[relation.id];
                if (
                  !latest ||
                  latest.document.id !== displayed.document.id ||
                  !current ||
                  current.sourceId !== relation.sourceId ||
                  current.targetId !== relation.targetId
                ) {
                  report(
                    new Error(
                      "The relationship changed while confirmation was open. Review it again before deleting.",
                    ),
                  );
                  return;
                }
                void submitChanges(
                  [{ kind: "deleteRelationship", relationshipId: relation.id }],
                  displayed,
                );
              }
            },
      ),
    );
    content.append(form, evidence);
    syncNodeInspectorControls(draftKey);
    return;
  }
  const empty = setText("div", "", "inspector-empty");
  empty.append(setText("span", "◇", "inspector-empty-icon"));
  empty.append(
    setText(
      "strong",
      selected.length > 1
        ? hasDynamicPresentation()
          ? "Objects selected"
          : `${selected.length} selected`
        : "Nothing selected",
    ),
  );
  empty.append(
    setText(
      "p",
      selected.length > 1
        ? "Create a subview to work with this selection independently."
        : "Select a node or relationship to see its details, connections, and other views.",
    ),
  );
  if (selected.length > 1) {
    const keys = [...selected];
    const mergeable = selectedMergeObjectIds(view, keys).length;
    if (!view?.all && mergeable)
      actions.append(
        inspectorActionButton("expand-view", () => void showViewExpansion().catch(report)),
      );
    actions.append(
      inspectorActionButton("generate-view", () => void showGeneratedView().catch(report)),
      inspectorActionButton("new-subview", () => viewUI.showDialog("selection")),
    );
    if (mergeable > 1)
      actions.append(
        inspectorActionButton("merge-selection", () => void showObjectMerge().catch(report)),
      );
    if (!view?.all)
      actions.append(inspectorActionButton("remove-from-view", () => removeFromView(keys)));
    content.append(actions);
  }
  content.append(empty);
}

function inspectorMutationBase(): ModelSnapshot | undefined {
  if (savingInspectorKeys.has(visibleDraftKey)) return;
  return inspectorDisplayedSnapshot;
}

function removeFromView(keys: string[]): void {
  if (viewId === ALL_VIEW_ID) return;
  const displayed = inspectorMutationBase();
  if (!displayed) return;
  const args = {
    expectedRevision: displayed.document.revision,
    expectedChecksum: displayed.checksum,
  };
  void activeCanvas?.dispatch(DeleteElementOperation.create(keys, { args })).catch(report);
}

/** The caller confirms global scope before admission. Native records retain
 * their source workflow and ownership rules; never partially remove their uses. */
async function deleteEverywhere(
  entityIds: string[],
  relationshipIds: string[],
  base: ModelSnapshot,
): Promise<ModelSnapshot | undefined> {
  const profile = profileOf(base);
  if (!profile) throw new Error("Open the model before deleting its objects.");
  const entities = [...new Set(entityIds)],
    relationships = [...new Set(relationshipIds)];
  const native =
    entities.some((id) => {
      const type = profile.nodeTypes.find((type) => type.id === base.document.entities[id]?.type);
      return isDotLocalSourceType(type) || isRelationObjectType(type, profile.id);
    }) ||
    relationships.some((id) =>
      isDotLocalSourceType(
        profile.edgeTypes.find((type) => type.id === base.document.relationships[id]?.type),
      ),
    );
  if (native)
    throw new Error(
      "Native source records and source-field relationships must be deleted through their source editor. No objects or placements were removed.",
    );
  const operations: Operation[] = relationships.map((relationshipId) => ({
    kind: "deleteRelationship",
    relationshipId,
  }));
  operations.push(
    ...entities.map((entityId) => ({ kind: "deleteEntity" as const, entityId, cascade: true })),
  );
  return submitChanges(operations, base);
}

function occurrenceActions(
  key: string,
  removeFromModel?: (displayed: ModelSnapshot) => void | Promise<void>,
): HTMLElement {
  const actions = setText("div", "", "occurrence-actions");
  if (viewId !== ALL_VIEW_ID)
    actions.append(inspectorActionButton("remove-from-view", () => removeFromView([key])));
  if (removeFromModel)
    actions.append(
      inspectorActionButton("delete-everywhere", () => {
        const displayed = inspectorMutationBase();
        if (displayed) void removeFromModel(displayed);
      }),
    );
  return actions;
}

function syncNodeInspectorControls(key: string): void {
  if (key !== visibleDraftKey) return;
  const panel = el("inspector-content");
  const notice = panel.querySelector<HTMLElement>("#inspector-draft-notice");
  if (!notice) return;
  const saving = savingInspectorKeys.has(key);
  const status = inspectorAutosave.status(key);
  const label = panel.querySelector<HTMLElement>("#inspector-autosave-status");
  if (label) {
    label.dataset.state = status.state;
    label.textContent =
      status.state === "saving"
        ? "Saving…"
        : status.state === "pending"
          ? "Changes pending…"
          : status.state === "invalid"
            ? "Check the highlighted fields. Changes are not saved yet."
            : status.state === "error"
              ? "Changes not saved. Your draft is retained."
              : status.state === "saved"
                ? "Saved"
                : "Changes save automatically";
  }
  const form = panel.querySelector<HTMLElement>(".inspector-form");
  if (form) form.dataset.autosaveState = status.state;
  const retry = panel.querySelector<HTMLButtonElement>("#inspector-autosave-retry");
  if (retry) {
    retry.hidden = status.state !== "error";
    retry.disabled = saving;
  }
  notice.hidden = status.state !== "error";
  notice.querySelector("p")!.textContent = status.message ?? "";
  notice.querySelector("button")!.disabled = saving;
  panel
    .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      ".inspector-form input, .inspector-form select, .inspector-form textarea",
    )
    .forEach((input) => {
      input.disabled = input.dataset.inspectorReadonly === "true";
    });
  panel.querySelectorAll<HTMLButtonElement>(".occurrence-actions button").forEach((button) => {
    button.disabled = saving;
  });
}

/** Admit an edit into the working model before starting any network work. */
async function submitChanges(
  operations: Operation[],
  displayed: ModelSnapshot,
  onConflict?: () => void,
  trackHistory = true,
  rebase?: (latest: ModelSnapshot) => Operation[] | undefined,
  isCurrent?: () => boolean,
  native?: { send: NativeEditTransport; label?: string },
): Promise<ModelSnapshot | undefined> {
  if ((isCurrent && !isCurrent()) || !operations.length)
    return operations.length ? undefined : displayed;
  const modelId = displayed.document.id;
  const edits = optimisticModels.get(modelId);
  if (!edits) {
    report(new Error("Open the model before editing it."));
    return;
  }
  const before = edits.state.snapshot;
  try {
    if (displayed.document !== before.document) {
      const revised = rebase?.(before);
      if (revised) operations = revised;
      else if (
        !canRebaseOptimisticOperations(
          displayed.document,
          before.document,
          operations,
          profileOf(before),
        )
      ) {
        onConflict?.();
        throw new Error(
          "The values you edited changed. Your draft is retained; review it before saving again.",
        );
      }
    }
    if (!operations.length) return before;
    const mutationId = `http-${createUuid()}`;
    edits.enqueue(mutationId, operations);
    if (trackHistory)
      editorUI.history.local(
        mutationId,
        before,
        edits.state.snapshot,
        operations,
        operations.length === 1
          ? operations[0].kind.replace(/([A-Z])/g, " $1").toLowerCase()
          : "diagram edit",
      );
    else editorUI.history.replayAccepted(mutationId);
    editCallbacks.set(mutationId, {
      trackHistory,
      onConflict,
      ...(native ? { send: native.send } : {}),
    });
    backgroundWork.activity();
    publishWorkingModel(edits);
    scheduleQueuedEdits(edits);
    refreshSaveState();
    return edits.state.snapshot;
  } catch (error) {
    report(error);
    return;
  }
}

/** Native-source writes share ordering/pending projection, but keep their own
 * canonical storage endpoint and source-checksum contract. */
async function enqueueNativeChanges(
  operations: Operation[],
  base: ModelSnapshot,
  send: NativeEditTransport,
  label?: string,
): Promise<ModelSnapshot | undefined> {
  return submitChanges(operations, base, undefined, false, undefined, undefined, { send, label });
}

/** Reconsider only unsent eligible intent after every receipt/read. Unknown or
 * rejected outcomes never enter this pump; independent edits can pass them. */
function scheduleQueuedEdits(edits: OptimisticEdits): void {
  const beforeGeneration = edits.state.generation;
  for (const edit of edits.state.pending) {
    if (edit.status !== "queued" || scheduledEdits.has(edit.id) || !edits.prepare(edit.id))
      continue;
    scheduledEdits.add(edit.id);
    const options = editCallbacks.get(edit.id) ?? { trackHistory: true };
    void mutationQueue
      .enqueue(edits.confirmed.document.id, () =>
        sendQueuedEdit(edits, edit.id, options.trackHistory, options.onConflict, options.send),
      )
      .catch((error) => {
        edits.reject(edit.id, describeError(error));
        editorUI.history.reject(edit.id);
        publishWorkingModel(edits);
        report(error);
      })
      .finally(() => {
        scheduledEdits.delete(edit.id);
        if (!edits.get(edit.id)) editCallbacks.delete(edit.id);
        scheduleQueuedEdits(edits);
      });
  }
  if (beforeGeneration !== edits.state.generation) publishWorkingModel(edits);
  backgroundWork.schedule("edit-bookkeeping", async () => {
    const retained = new Set(
      [...optimisticModels.values()].flatMap((model) => model.state.pending.map((edit) => edit.id)),
    );
    for (const id of editCallbacks.keys())
      if (!retained.has(id) && !scheduledEdits.has(id)) editCallbacks.delete(id);
    for (const [id, model] of optimisticModels) {
      if (optimisticModels.size <= 16) break;
      if (id !== snapshot?.document.id && !model.state.pending.length) optimisticModels.delete(id);
    }
  });
}

async function sendQueuedEdit(
  edits: OptimisticEdits,
  mutationId: string,
  _trackHistory: boolean,
  onConflict?: () => void,
  nativeSend?: NativeEditTransport,
): Promise<void> {
  const prepared = edits.prepare(mutationId);
  if (!prepared) {
    publishWorkingModel(edits);
    return;
  }
  const { snapshot: base, operations } = prepared;
  const modelId = base.document.id;
  const change: ChangeSet = {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations,
  };
  edits.sending(mutationId);
  publishWorkingModel(edits);
  try {
    // Only a confirmed snapshot is a valid delta baseline. The visible working
    // document contains later local intent and must never be used here.
    const receipt = nativeSend
      ? await nativeSend(base)
      : applySnapshotDelta(
          base,
          await api<SnapshotReceipt>(
            `/api/models/${encode(modelId)}/changes`,
            "POST",
            change,
            undefined,
            { "X-Diagram-Delta": "1", "X-Diagram-Delta-Base": snapshotPublicationKey(base) },
          ),
        );
    if (!receipt) {
      edits.uncertain(mutationId, "The save succeeded, but its response needs reconciliation.");
      await reconcileQueuedModel(edits);
      return;
    }
    const beforeConfirmation = edits.confirmed;
    edits.confirm(mutationId, receipt);
    if (
      snapshot?.document.id === modelId &&
      (edits.confirmed.checksum !== beforeConfirmation.checksum ||
        snapshotPublicationKey(edits.confirmed) !== snapshotPublicationKey(beforeConfirmation))
    )
      ++refreshSequence;
    editorUI.history.accept(mutationId, base.checksum, receipt, base);
    reportProjectionWarning(receipt);
    if (
      snapshot?.document.id === modelId &&
      receipt.projectionEpoch !== undefined &&
      receipt.projectionGeneration !== undefined &&
      receipt.persistence?.index !== "pending"
    )
      lastIndexedPublication = { modelId, version: snapshotVersion(receipt) };
    publishWorkingModel(edits);
    if (
      (mountedProfile?.modelId === modelId &&
        !sameDiagramProfileInputs(base.document, receipt.document, mountedProfile.profile)) ||
      (edits.confirmed.checksum !== receipt.checksum &&
        !hasComparableProjectionOrder(receipt, edits.confirmed))
    )
      await reconcileQueuedModel(edits);
  } catch (error) {
    // A received validation/conflict response is a known rejection. A timeout,
    // lost connection or unreadable success response has an unknown outcome:
    // retain its visible intent, reconcile by reading, and never replay it.
    const rejected =
      error instanceof ApiError &&
      error.status >= 400 &&
      error.status < 500 &&
      error.code !== "INVALID_RESPONSE";
    if (rejected) {
      edits.reject(mutationId, describeError(error));
      editorUI.history.reject(mutationId);
    } else edits.uncertain(mutationId, describeError(error));
    if (isVersionConflict(error)) onConflict?.();
    publishWorkingModel(edits);
    report(error);
    await reconcileQueuedModel(edits);
  } finally {
    publishWorkingModel(edits);
    refreshSaveState();
  }
}

async function reconcileQueuedModel(edits: OptimisticEdits): Promise<void> {
  const modelId = edits.confirmed.document.id;
  try {
    if (mountedProfile?.modelId === modelId) {
      const observed = await readMountedModel(modelId);
      if (snapshot?.document.id === modelId) acceptModelObservation(observed);
      else edits.observe(observed.snapshot);
    } else {
      const observed = await api<ModelSnapshot>(`/api/models/${encode(modelId)}`);
      if (snapshot?.document.id === modelId) acceptSnapshot(observed);
      else edits.observe(observed);
    }
  } catch (error) {
    logClientError(error, "Reconciling background edits");
    if (snapshot?.document.id === modelId) scheduleModelRefresh(modelId);
  }
}

function renderDiagnostics(): void {
  const panel = el("diagnostics");
  const expanded = panel.querySelector("details")?.open ?? true;
  if (readability?.document !== snapshot?.document || readability?.viewId !== viewId)
    readability = undefined;
  panel.hidden = !diagnostics && !readability;
  panel.replaceChildren();
  if (diagnostics) {
    const disclosure = document.createElement("details");
    disclosure.open = expanded;
    disclosure.append(
      setText(
        "summary",
        diagnostics.length
          ? `Problems · ${diagnostics.length} ${diagnostics.length === 1 ? "issue" : "issues"}`
          : "Validation",
      ),
    );
    if (!diagnostics.length) disclosure.append(setText("p", "No issues found.", "validation-ok"));
    const model = snapshot?.document,
      view = activeView();
    const priority = { error: 0, warning: 1, info: 2 };
    for (const item of [...diagnostics].sort(
      (a, b) => priority[a.severity] - priority[b.severity],
    )) {
      const row = setText("article", "", `diagnostic-row ${item.severity}`);
      row.append(
        setText(
          "strong",
          item.severity === "error"
            ? "Error"
            : item.severity === "warning"
              ? "Warning"
              : "Information",
        ),
        setText("p", item.message, "diagnostic-message"),
        setText("code", item.code),
      );
      const actions = setText("div", "", "diagnostic-actions");
      const objects = new Set<string>();
      for (const elementId of item.elementIds) {
        const key = elementId.replace(/^(node|edge):/, "");
        const id =
          model?.entities[elementId] || model?.relationships[elementId]
            ? elementId
            : (view?.nodes[key]?.entityId ??
              view?.edges[key]?.relationshipId ??
              (model?.entities[key] || model?.relationships[key] ? key : undefined));
        if (id && !objects.has(id)) {
          objects.add(id);
          const label = model?.entities[id]?.label ?? model?.relationships[id]?.label ?? id;
          const present =
            !!view &&
            (Object.values(view.nodes).some((node) => node.entityId === id) ||
              Object.values(view.edges).some((edge) => edge.relationshipId === id));
          actions.append(
            button(
              `Locate ${label}`,
              "button secondary",
              () => void viewUI.reveal(id, present ? viewId : ALL_VIEW_ID).catch(report),
            ),
          );
          const edit = sourceEditorAction(id);
          if (edit)
            actions.append(
              button("Open source", "button secondary", () => void edit().catch(report)),
            );
        } else if (model?.views[elementId]) {
          actions.append(
            button(
              `Open ${model.views[elementId].name}`,
              "button secondary",
              () => void openModel(model.id, elementId, snapshot).catch(report),
            ),
          );
        }
      }
      if (actions.childElementCount) row.append(actions);
      else if (item.elementIds.length)
        row.append(setText("small", item.elementIds.join(" · "), "inspector-identity"));
      disclosure.append(row);
    }
    panel.append(disclosure);
  }
  if (readability) {
    const reviewed = readability;
    const { findings, metrics, omitted, complete } = readability.report;
    const section = document.createElement("details");
    section.open = true;
    section.append(
      setText("summary", `Layout review · ${findings.length + omitted} findings`),
      setText(
        "p",
        complete
          ? `Readability only · ${metrics.nodes} nodes · ${metrics.crossings} crossings · ${metrics.bends} bends`
          : "Partial review. Geometry metrics are incomplete.",
      ),
    );
    for (const finding of findings) {
      const row = setText("article", "", `diagnostic-row ${finding.severity}`);
      row.append(
        setText("strong", finding.protected ? `${finding.severity} · protected` : finding.severity),
        setText("p", finding.message, "diagnostic-message"),
      );
      if (finding.targets.length)
        row.append(
          button("Locate", "button secondary", () => {
            const canvas = activeCanvas;
            if (!canvas) return;
            void canvas.select(finding.targets, { center: true, animate: false }).catch(report);
          }),
        );
      const fix = finding.fix;
      if (fix)
        row.append(
          button("Preview fix…", "button secondary", () => {
            void editorUI
              .previewFix(fix.action, "Review layout fix", {
                document: reviewed.document,
                viewId: reviewed.viewId,
                nodeIds: fix.nodeIds,
              })
              .catch(report);
          }),
        );
      section.append(row);
    }
    if (omitted) section.append(setText("p", `${omitted} more findings omitted.`));
    section.append(
      button("Dismiss review", "button secondary", () => {
        readability = undefined;
        renderDiagnostics();
      }),
    );
    panel.prepend(section);
  }
}

function profileHelp() {
  const selected = profiles.find((item) => `${item.id}@${item.version}` === modelProfile.value);
  return {
    title: selected?.label ?? "Starting palette",
    summary:
      "Every model can combine all systems. This choice sets the initial palette; it does not restrict the model.",
    details: selected?.description ? [selected.description] : [],
    links: [],
  };
}
function showModelDialog(): void {
  if (!profiles.length || modelDialog.open) return;
  modelForm.reset();
  const isStorage = storageMode.kind === "dot-local";
  const initial = profiles.find(
    (profile) => profile.id === (isStorage ? "structree" : "universal"),
  );
  if (initial) modelProfile.value = `${initial.id}@${initial.version}`;
  el("model-dialog-title").textContent = isStorage ? "New storage" : "New model";
  el("model-name-label").textContent = isStorage ? "Storage name" : "Model name";
  el("create-model-submit").textContent = isStorage ? "Create storage" : "Create model";
  const parent = el("storage-parent");
  parent.hidden = !isStorage || !storageMode.storageParent;
  parent.textContent = storageMode.storageParent
    ? `Storage parent directory: ${storageMode.storageParent}`
    : "";
  modelDialog.showModal();
}

el("new-model").addEventListener("click", showModelDialog);
el("semantic-workspace-open").addEventListener("click", () => {
  el<HTMLDetailsElement>("workspace-menu").open = false;
  semanticWorkspace.open();
});
el("storage-open").addEventListener(
  "click",
  () =>
    void (async () => {
      if (!(await preparePersistentAction())) return;
      const model = snapshot?.document;
      if (model && storageMode.kind === "dot-local") storageUI.open(model.id, model.name);
    })().catch(report),
);
el("safe-copy").addEventListener("click", () => {
  if (isBusy()) return;
  void (async () => {
    if (!(await preparePersistentAction())) return;
    const base = snapshot;
    const previousView = viewId;
    if (!base) return;
    await deactivateTool();
    await openSafeCopyDialog({
      snapshot: base,
      isCurrent: () =>
        !isBusy() &&
        snapshot?.document.id === base.document.id &&
        snapshot.checksum === base.checksum,
      submit: async (request) => {
        exclusiveAction = true;
        renderWorkspace();
        try {
          return await api<SafeCopyResult>(
            `/api/models/${encode(base.document.id)}/safe-copy`,
            "POST",
            request,
          );
        } finally {
          exclusiveAction = false;
          renderWorkspace();
          editorUI.render();
          renderPalette();
          existingLinksUI.render();
        }
      },
      open: async (result) => {
        await refreshModels();
        await openModel(result.snapshot.document.id, previousView, result.snapshot);
      },
    });
  })().catch(report);
});
el("empty-create").addEventListener("click", showModelDialog);
el("empty-sample").addEventListener("click", () => void loadSampleModel().catch(report));

async function loadSampleModel(): Promise<void> {
  if (!profiles.length || isBusy()) return;
  const isStorage = storageMode.kind === "dot-local";
  const initial =
    profiles.find((profile) => profile.id === (isStorage ? "structree" : "universal")) ??
    profiles[0];
  if (!initial) return;
  cancelFiniteLayout("Layout cancelled because a sample model is being created.", true);
  const button = el<HTMLButtonElement>("empty-sample");
  exclusiveAction = true;
  button.disabled = true;
  try {
    const failures: string[] = [];
    // Resume rather than duplicate: reuse the exact model this flow created
    // (retained ID, or the generated id pattern for samples created before
    // retention existed) so a retry after partial seeding finishes the same
    // model — never a user model that merely shares the display name.
    const sampleStorageKey = "model-studio.sample-model.v1";
    let storedSampleId: string | undefined;
    try {
      storedSampleId = localStorage.getItem(sampleStorageKey) ?? undefined;
    } catch {
      storedSampleId = undefined;
    }
    const existingSample =
      (storedSampleId ? models.find((model) => model.id === storedSampleId) : undefined) ??
      models.find(
        (model) => model.name === "Sample model" && /^model-sample-[0-9a-f-]{8,}$/.test(model.id),
      );
    let id = existingSample?.id;
    let createdSnapshot: ModelSnapshot | undefined;
    if (!id) {
      id = `model-sample-${createUuid().slice(0, 8)}`;
      const created = await api<ModelSnapshot | CommittedModelProjectionBlock>(
        "/api/models",
        "POST",
        { id, name: "Sample model", profileId: initial.id, profileVersion: initial.version },
      );
      if ("committed" in created) {
        try {
          localStorage.setItem(sampleStorageKey, id);
        } catch {
          // Retention is a resume convenience; the id pattern still applies.
        }
        toast(`${created.receipt.modelId}: ${created.projection.message}`, "INFO");
        await refreshModels();
        return;
      }
      createdSnapshot = created;
      try {
        localStorage.setItem(sampleStorageKey, id);
      } catch {
        // Retention is a resume convenience; the id pattern still applies.
      }
    }
    await refreshModels();
    await openModel(id, undefined, createdSnapshot);
    // DIA-07: never seed whichever model happens to be mounted.
    if (snapshot?.document.id !== id) {
      toast(
        `Sample model ${id} exists but could not be opened for seeding. Open it and click Load sample model again.`,
        "ERROR",
      );
      return;
    }
    const active = activeProfile();
    if (!active) {
      toast("Sample model exists, but no active profile is available for seeding.", "ERROR");
      return;
    }
    const nodeType = active.nodeTypes.find((type) => !type.special) ?? active.nodeTypes[0];
    if (!nodeType) {
      toast("Sample model exists, but the profile has no node type for seeding.", "ERROR");
      return;
    }
    const samples = [
      { id: "sample-research", label: "Research" },
      { id: "sample-plan", label: "Plan" },
      { id: "sample-deliver", label: "Deliver" },
    ];
    let current: ModelSnapshot | undefined = snapshot;
    const missingSamples = samples.filter((sample) => !current?.document.entities[sample.id]);
    if (missingSamples.length) {
      const next = await submitChanges(
        missingSamples.map((sample) => ({
          kind: "createEntity" as const,
          entity: { id: sample.id, type: nodeType.id, label: sample.label, properties: {} },
        })),
        current,
      );
      if (next) current = next;
      else failures.push("sample objects");
    }
    if (current) {
      const positions = [
        { x: 120, y: 180 },
        { x: 460, y: 180 },
        { x: 800, y: 180 },
      ];
      for (const [index, sample] of samples.entries()) {
        const placed = await submitChanges(
          [
            {
              kind: "includeObjects",
              viewId: ALL_VIEW_ID,
              entityIds: [sample.id],
              includeRelations: false,
              position: positions[index],
            },
          ],
          current,
        );
        if (placed) current = placed;
        else failures.push(`placement for ${sample.label}`);
      }
    }
    const edgeType = active.edgeTypes.find(
      (edge) =>
        (!edge.sources?.length || edge.sources.includes(nodeType.id)) &&
        (!edge.targets?.length || edge.targets.includes(nodeType.id)) &&
        (!edge.connections?.length ||
          edge.connections.some(
            (connection) => connection.source === nodeType.id && connection.target === nodeType.id,
          )),
    );
    if (edgeType && current) {
      const relationships = [
        {
          id: "sample-research-plan",
          type: edgeType.id,
          sourceId: "sample-research",
          targetId: "sample-plan",
          properties: {},
        },
        {
          id: "sample-plan-deliver",
          type: edgeType.id,
          sourceId: "sample-plan",
          targetId: "sample-deliver",
          properties: {},
        },
      ].filter((relationship) => !current!.document.relationships[relationship.id]);
      if (relationships.length) {
        const withEdges = await submitChanges(
          relationships.map((relationship) => ({
            kind: "createRelationship" as const,
            relationship,
          })),
          current,
        );
        if (withEdges) {
          current = withEdges;
          const included = await submitChanges(
            [
              {
                kind: "includeObjects",
                viewId: ALL_VIEW_ID,
                includeRelations: false,
                relationshipIds: relationships.map((relationship) => relationship.id),
              },
            ],
            current,
          );
          if (included) current = included;
          else failures.push("relationship placements");
        } else failures.push("sample relationships");
      }
    }
    if (failures.length)
      toast(
        `Sample model is ready with incomplete seeding (${failures.join(", ")}). Click Load sample model again to finish.`,
        "ERROR",
      );
    else
      toast("Sample model created — its objects are saving. Rename or delete them freely.", "INFO");
  } finally {
    exclusiveAction = false;
    button.disabled = false;
    editorUI.render();
    renderPalette();
    existingLinksUI.render();
  }
}
el("cancel-model").addEventListener("click", () => modelDialog.close());
el("cancel-node").addEventListener("click", () => nodeDialog.close());
nodeDialog.addEventListener("close", () => {
  const pending = pendingNode;
  pendingNode = undefined;
  pending?.resolve?.(undefined);
});
nodeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!pendingNode) return;
  const { kind, type, fields, resolve } = pendingNode;
  const properties: Properties = {};
  for (const field of fields) {
    const [key, value] = field.read();
    if (value === undefined) return;
    properties[key] = value;
  }
  pendingNode = undefined;
  nodeDialog.close();
  if (resolve) resolve(properties);
  else void activateTool(kind, type, { properties: JSON.stringify(properties) });
});
el("toast-close").addEventListener("click", () => {
  el("toast").hidden = true;
});
attachInformation(el("model-profile-label"), profileHelp);
el("model-profile-caption").append(
  informationButton(profileHelp, { label: "About starting palette" }),
);
modelDialog.addEventListener("close", () => disposeInformation(modelDialog));
modelForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const profile = profiles.find((item) => `${item.id}@${item.version}` === modelProfile.value);
  const name = el<HTMLInputElement>("model-name").value.trim();
  if (!profile || !name || isBusy()) return;
  cancelFiniteLayout("Layout cancelled because a new model is being created.", true);
  const submit = modelForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  exclusiveAction = true;
  submit.disabled = true;
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const id = `model-${slug ? `${slug}-` : ""}${createUuid().slice(0, 8)}`;
  void api<ModelSnapshot | CommittedModelProjectionBlock>("/api/models", "POST", {
    id,
    name,
    profileId: profile.id,
    profileVersion: profile.version,
  })
    .then(async (next) => {
      modelDialog.close();
      if ("committed" in next) {
        toast(`${next.receipt.modelId}: ${next.projection.message}`);
        await refreshModels();
        return;
      }
      await refreshModels();
      await openModel(id, undefined, next);
    })
    .catch(report)
    .finally(() => {
      exclusiveAction = false;
      submit.disabled = false;
      editorUI.render();
      renderPalette();
      existingLinksUI.render();
    });
});
el("select-tool").addEventListener("click", () => void deactivateTool());
el("auto-edge").addEventListener("click", () => void startAutoEdge());

function applyLayout(
  options: FiniteLayoutOptions,
  modelId: string,
  targetViewId: string,
  beforePlan?: (
    base: ModelSnapshot,
    profile: Profile,
  ) => { operations: Operation[]; preserveLayoutSettings?: boolean },
  behavior?: {
    quiet?: boolean;
    expectedPreview?: ModelSnapshot;
    submit?: LayoutTaskContext["submit"];
    failed?(error: unknown): void;
  },
): Promise<ModelSnapshot | undefined> {
  options = { ...options, display: getDisplayOptions(modelId) };
  if (snapshot?.document.id !== modelId || viewId !== targetViewId || !activeCanvas)
    throw new Error("The view changed. Open Auto layout in the view you want to arrange.");
  if (isBusy() || finiteLayout?.phase === "saving")
    throw new Error("The current edit is still saving. Apply the layout after it finishes.");
  cancelFiniteLayout("The previous layout was replaced by a new layout.");
  const canvas = activeCanvas;
  const generation = openGeneration;
  const navigation = layoutNavigationSequence;
  const runner = createLayoutRunner();
  const started = performance.now();
  const jobId = createUuid();
  const details = {
    jobId,
    modelId,
    viewId: targetViewId,
    algorithm: options.algorithm ?? "schematic",
  };
  let edits = geometryEditSequence;
  let task: LayoutTask;
  const indicator = behavior?.quiet
    ? undefined
    : createLayoutProgress(el("canvas-wrap"), {
        label: "Preparing layout…",
        onCancel: () => {
          if (finiteLayout === task) cancelFiniteLayout("Layout cancelled.", true);
        },
      });
  finiteLayoutIndicator = indicator;
  const sameView = () =>
    navigation === layoutNavigationSequence &&
    generation === openGeneration &&
    activeCanvas === canvas &&
    snapshot?.document.id === modelId &&
    viewId === targetViewId;
  const stale = () => {
    console.info(
      formatLogMessage("[Model Studio] Layout result discarded because the diagram changed."),
      details,
    );
    if (sameView() && !behavior?.quiet)
      toast(
        behavior?.expectedPreview
          ? "Layout stopped because the diagram changed. Reopen Layout to review a current preview before applying."
          : "Layout stopped because the diagram changed. Apply again to use the current diagram.",
        "INFO",
      );
  };
  task = startLayoutTask(options, {
    ...(behavior?.expectedPreview ? { expectedPreview: behavior.expectedPreview } : {}),
    async prepare(signal) {
      if (!(await preparePersistentAction(false)) || signal.aborted || !sameView()) return;
      if (isBusy())
        throw new Error("The current edit is still saving. Apply the layout after it finishes.");
      const base = snapshot;
      const profile = activeProfile();
      if (!base || !profile || !canvasVersion)
        throw new Error("The diagram is disconnected. Reopen it before applying a layout.");
      if (!["idle", "pan", "marquee"].includes(canvas.gestureState())) return;
      edits = geometryEditSequence;
      console.info(formatLogMessage("[Model Studio] Layout started."), {
        ...details,
        revision: base.document.revision,
        checksum: base.checksum,
      });
      return { snapshot: base, profile, viewId: targetViewId };
    },
    isCurrent: (input) =>
      finiteLayout === task &&
      sameView() &&
      !!canvasVersion &&
      snapshot?.document === input.snapshot.document &&
      snapshot.checksum === input.snapshot.checksum &&
      geometryEditSequence === edits &&
      pendingGeometry === 0 &&
      ["idle", "pan", "marquee"].includes(canvas.gestureState()),
    plan: async (input, configuration, controls) => {
      if (!beforePlan)
        return completedLayoutPlans.plan(
          input,
          configuration,
          () =>
            runner.plan(
              input.snapshot.document,
              input.profile,
              input.viewId,
              configuration,
              controls,
            ),
          controls,
        );
      const { operations, preserveLayoutSettings } = beforePlan(input.snapshot, input.profile);
      const temporary = applyOperations(input.snapshot.document, input.profile, operations);
      const plan = await runner.plan(
        temporary,
        input.profile,
        input.viewId,
        configuration,
        controls,
      );
      const planned = preserveLayoutSettings
        ? plan.operations.flatMap<Operation>((operation) => {
            if (operation.kind !== "updateViewLayout" || operation.viewId !== input.viewId)
              return [operation];
            const { settings: _settings, ...geometry } = operation;
            return Object.keys(geometry).length > 2 ? [geometry] : [];
          })
        : plan.operations;
      return { ...plan, operations: [...operations, ...planned] };
    },
    submit:
      behavior?.submit ??
      ((operations, input, current) =>
        submitChanges(operations, input.snapshot, undefined, true, undefined, current)),
    progress: (value) =>
      indicator?.update(
        layoutProgressState(
          hasDynamicPresentation(targetViewId)
            ? { stage: value.stage, cancellable: value.cancellable }
            : value,
        ),
      ),
    complete(plan, saved) {
      const durationMs = Math.round(performance.now() - started);
      console.info(formatLogMessage("[Model Studio] Layout completed."), {
        ...details,
        durationMs,
        revision: saved.document.revision,
        nodeCount: plan.nodeCount,
        edgeCount: plan.edgeCount,
        operations: plan.operations.length,
        ...("stats" in plan ? { stats: plan.stats } : {}),
      });
      for (const warning of plan.warnings)
        console.warn(formatLogMessage(`[Model Studio] Layout: ${warning}`), details);
      if (!sameView() || behavior?.quiet) return;
      const message = plan.operations.length
        ? hasDynamicPresentation(targetViewId)
          ? "Layout applied."
          : `Layout applied: ${plan.nodeCount} nodes, ${plan.edgeCount} routes.`
        : "The view already matches this layout.";
      const warnings = layoutWarningsForView(
        saved.document,
        targetViewId,
        plan.warnings,
        viewFilter?.mode === "visible",
      );
      toast([message, ...warnings].join("\n"), warnings.length ? "WARNING" : "INFO");
    },
    stale,
    report(error) {
      logClientError(error, `Layout ${jobId} for ${modelId}/${targetViewId}`);
      if (behavior?.failed) behavior.failed(error);
      else report(error);
    },
    finish() {
      runner.dispose();
      indicator?.finish();
      if (finiteLayout === task) finiteLayout = undefined;
      if (finiteLayoutIndicator === indicator) finiteLayoutIndicator = undefined;
    },
  });
  finiteLayout = task;
  return task.done;
}

const connectionSubmissionIds = new Map<string, string[]>();
async function applyConnectionSettings(
  draft: ConnectionSettingsDraft,
  target: ConnectionSettingsTarget,
  action?: ConnectionSettingsAction,
): Promise<boolean> {
  const { modelId, viewId: targetViewId } = target;
  const key = JSON.stringify([modelId, targetViewId]);
  if (snapshot?.document.id !== modelId || viewId !== targetViewId || isBusy()) return false;
  const edits = optimisticModels.get(modelId);
  if (!edits) throw new Error("Reopen this view to save its retained settings.");
  for (const id of connectionSubmissionIds.get(key) ?? []) {
    const previous = edits.get(id);
    if (!previous) continue;
    if (previous.status === "failed") edits.dismiss(id);
    else
      throw Object.assign(
        new Error(
          "The previous save needs attention. Resolve it in Sync status before retrying; your settings are retained.",
        ),
        { retryable: false },
      );
  }
  if (!(await preparePersistentAction())) return false;
  await mutationQueue.idle(modelId);
  await deactivateTool();
  const base = snapshot,
    profile = activeProfile();
  if (
    !base ||
    !profile ||
    base.document.id !== modelId ||
    viewId !== targetViewId ||
    canvasVersion?.checksum !== base.checksum
  )
    return false;
  const view = projectView(base.document, profile, targetViewId);
  const savedPreferences = resolveConnectionPreferences(view.layout);
  const preferences = resolveConnectionPreferences(view.layout, draft);
  const settingsOperations = (input: ModelSnapshot, currentProfile: Profile): Operation[] => {
    const saved = projectView(input.document, currentProfile, targetViewId).layout;
    const settings = { ...saved, ...draft };
    if (settings.caption === undefined) delete settings.caption;
    if (Object.hasOwn(draft, "labelPosition")) {
      // Keep older independent styles until the user chooses a replacement preset.
      delete settings.labelAlignment;
      delete settings.labelBackground;
      if (settings.labelPosition === undefined) delete settings.labelPosition;
    }
    return equalDraftValue(saved ?? {}, settings)
      ? []
      : [{ kind: "updateViewLayout", viewId: targetViewId, settings }];
  };
  const submitConfirmed = async (
    operations: Operation[],
    input: ModelSnapshot,
    current?: () => boolean,
  ): Promise<ModelSnapshot | undefined> => {
    const prior = new Set(edits.state.pending.map((edit) => edit.id));
    const submission = submitChanges(operations, input, undefined, true, undefined, current);
    // Admission is synchronous; another inspector or view must not claim these IDs.
    const ids = edits.state.pending.filter((edit) => !prior.has(edit.id)).map((edit) => edit.id);
    connectionSubmissionIds.set(key, ids);
    const accepted = await submission;
    if (!accepted) return;
    await mutationQueue.idle(modelId);
    const unresolved = ids.map((id) => edits.get(id)).find(Boolean);
    if (unresolved)
      throw Object.assign(
        new Error(
          unresolved.error ??
            "The save is not confirmed. Review Sync status; your settings are retained.",
        ),
        { retryable: unresolved.status === "failed" },
      );
    connectionSubmissionIds.delete(key);
    return edits.confirmed;
  };
  const reroute =
    action === "clear" ||
    (!action &&
      (preferences.connectionRouting !== savedPreferences.connectionRouting ||
        preferences.minimumNodeEdgeDistance !== savedPreferences.minimumNodeEdgeDistance ||
        preferences.minimumEdgeDistance !== savedPreferences.minimumEdgeDistance ||
        preferences.edgeOverlap !== savedPreferences.edgeOverlap));
  if (!reroute) {
    const operations = settingsOperations(base, profile);
    if (action === "all")
      operations.push(...resetAllEdgeDefaults(base.document, profile, targetViewId));
    if (action === "reset")
      operations.push(...resetViewEdgeStyles(base.document, profile, targetViewId, false));
    if (action === "labels")
      operations.push(...resetViewEdgeLabels(base.document, profile, targetViewId));
    const saved = await submitConfirmed(operations, base);
    if (saved && action === "all") toast("All edges now use the view defaults.", "INFO");
    if (saved && action === "labels") toast("All edge labels now use the view default.", "INFO");
    if (saved && action === "reset")
      toast("All edge shapes now use the view default. Middle points are retained.", "INFO");
    return !!saved;
  }
  const { labelPosition, structreeMarkdown: _structreeMarkdown, ...routingDraft } = draft;
  const options: FiniteLayoutOptions = {
    algorithm: "schematic",
    operation: "route-only",
    arrangement: view.layout?.arrangement ?? "staggered",
    direction: view.layout?.direction ?? "down",
    spacing: view.layout?.spacing ?? 72,
    preserveManualRoutes: true,
    respectPins: true,
    ...routingDraft,
    caption: (Object.hasOwn(draft, "caption") ? draft.caption : view.layout?.caption) ?? "label",
    ...(!action
      ? {
          inheritedOnly: true,
          includeExplicitPerpendicular:
            preferences.minimumNodeEdgeDistance !== savedPreferences.minimumNodeEdgeDistance ||
            preferences.minimumEdgeDistance !== savedPreferences.minimumEdgeDistance ||
            preferences.edgeOverlap !== savedPreferences.edgeOverlap,
        }
      : {}),
  };
  let failure: unknown;
  const saved = await applyLayout(
    options,
    modelId,
    targetViewId,
    (input, currentProfile) => ({
      preserveLayoutSettings: true,
      operations: [
        ...settingsOperations(input, currentProfile),
        ...(action === "clear"
          ? resetViewEdgeStyles(input.document, currentProfile, targetViewId, true)
          : []),
      ],
    }),
    {
      quiet: true,
      submit: (operations, input, current) => submitConfirmed(operations, input.snapshot, current),
      failed: (error) => {
        failure = error;
      },
    },
  );
  if (failure) throw failure;
  if (saved && action === "clear")
    toast("All edge shapes now use the view default. Custom middle points are removed.", "INFO");
  return !!saved;
}

async function showLayout(
  initial?: Parameters<typeof openLayoutDialog>[0]["initial"],
  launch?: LayoutDialogLaunch,
): Promise<void> {
  const requestedModel = snapshot?.document.id,
    requestedView = viewId;
  const navigation = layoutNavigationSequence,
    request = routeRequest;
  const currentLaunch = () =>
    (launch?.isCurrent() ?? true) &&
    request === routeRequest &&
    navigation === layoutNavigationSequence &&
    snapshot?.document.id === requestedModel &&
    viewId === requestedView;
  if (isBusy() || !currentLaunch()) return;
  if (isPlanningCanvas(activeCanvas)) {
    activeCanvas.fit();
    toast(
      "The Gantt timeline follows authored dates. Edit a date window to reschedule an item.",
      "INFO",
    );
    return;
  }
  if (isEstimationCanvas(activeCanvas)) {
    activeCanvas.fit();
    toast(
      "Estimation branches are arranged automatically. Use sibling order and branch side to control the tree.",
      "INFO",
    );
    return;
  }
  const settingsSaved = await editorUI.flushConnectionSettings();
  if (!currentLaunch()) return;
  if (!settingsSaved) {
    toast(
      "View settings need attention. Correct the retained input or retry its save before opening Layout.",
      "WARNING",
    );
    return;
  }
  if (!(await preparePersistentAction()) || !currentLaunch()) return;
  const base = snapshot;
  const profile = activeProfile();
  const targetViewId = viewId;
  if (!base || !profile || canvasVersion?.checksum !== base.checksum) return;
  await deactivateTool();
  if (!currentLaunch()) return;
  const visibleScope = () =>
    viewFilter?.mode === "visible"
      ? [...new Set([...viewFilter.nodeIds, ...viewFilter.contextNodeIds])].sort()
      : undefined;
  const visibleNodeIds = visibleScope();
  const sameFilterScope = () => JSON.stringify(visibleScope()) === JSON.stringify(visibleNodeIds);
  launch?.beforeOpen?.();
  if (!currentLaunch()) return;
  await openLayoutDialog({
    snapshot: base,
    profile,
    viewId: targetViewId,
    selection: [...selected],
    filtered: viewFilter?.mode === "visible",
    visibleNodeIds,
    initial,
    isCurrent: () =>
      currentLaunch() &&
      !isBusy() &&
      snapshot?.document === base.document &&
      snapshot.checksum === base.checksum &&
      viewId === targetViewId &&
      canvasVersion?.checksum === base.checksum &&
      sameFilterScope(),
    apply: (options) => {
      if (!sameFilterScope())
        throw new Error("The visible filter changed. Reopen Layout to review its current scope.");
      applyLayout(
        options,
        base.document.id,
        targetViewId,
        undefined,
        isBalancedRouting(options) ? { expectedPreview: base } : undefined,
      );
    },
    startLive: (options) => {
      cancelFiniteLayout("Layout cancelled because live layout started.");
      return dynamicLayout.start(options);
    },
    report,
  });
}
el("schema-overview").addEventListener("click", () => {
  const profile = activeProfile();
  if (profile && snapshot)
    openSchemaOverview(profile, snapshot.document.profile.id, () =>
      semanticWorkspace.open("vocabulary"),
    );
});
el("flex-card-types").addEventListener("click", () => {
  const base = snapshot,
    profile = activeProfile();
  if (!base || !profile || isBusy()) return;
  el<HTMLDetailsElement>("view-menu").open = false;
  try {
    openFlexCardTypes(attributesContext(base, profile));
  } catch (error) {
    report(error);
  }
});

el("zoom-in").addEventListener("click", () => activeCanvas?.zoom(1.2));
el("zoom-out").addEventListener("click", () => activeCanvas?.zoom(1 / 1.2));
el("zoom-fit").addEventListener("click", () => activeCanvas?.fit());
const alwaysShowLabels = el<HTMLInputElement>("always-show-labels");
alwaysShowLabels.checked = diagramLabelMode() === "all";
alwaysShowLabels.addEventListener("change", () => {
  setDiagramLabelMode(alwaysShowLabels.checked ? "all" : "auto");
  void activeCanvas?.refreshDetails().catch(report);
});
el("validate").addEventListener("click", () => {
  const modelId = snapshot?.document.id;
  if (!modelId) return;
  void api<Diagnostic[]>(`/api/models/${encode(modelId)}/validate`)
    .then((result) => {
      if (snapshot?.document.id !== modelId) return;
      diagnostics = result;
      renderDiagnostics();
      workspaceLayout.revealInspector();
    })
    .catch(report);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && activeTool && !document.querySelector("dialog[open]"))
    void deactivateTool();
});
canvasHost.addEventListener("dragover", (event) => {
  if (
    event.dataTransfer?.types.some(
      (type) =>
        type === "application/x-glsp-node-type" || type === "application/x-glsp-view-reference",
    ) &&
    canvasVersion
  ) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    canvasHost.classList.add("palette-drop-target");
  }
});
canvasHost.addEventListener("dragleave", () => canvasHost.classList.remove("palette-drop-target"));
canvasHost.addEventListener("drop", (event) => {
  canvasHost.classList.remove("palette-drop-target");
  const type = event.dataTransfer?.getData("application/x-glsp-node-type");
  const position = activeCanvas?.position(event);
  if (type && position) {
    event.preventDefault();
    void createNodeAt(type, position).catch(report);
  }
  const reference = event.dataTransfer?.getData("application/x-glsp-view-reference");
  if (reference && position && snapshot) {
    event.preventDefault();
    try {
      const payload = viewReferenceAddressSchema.parse(JSON.parse(reference));
      if (
        payload.modelId === snapshot.document.id &&
        payload.viewId !== ALL_VIEW_ID &&
        !Object.hasOwn(snapshot.document.views, payload.viewId)
      )
        throw new Error("The referenced view no longer exists.");
      const type = activeProfile()?.nodeTypes.find((type) => type.special === "view");
      if (type) void createNodeAt(type.id, position, { ...payload }).catch(report);
    } catch (error) {
      report(error);
    }
  }
});

agentProposalOverlay = createAgentProposalOverlay({ host: el("canvas-wrap"), report });
agentWorkspace = createAgentWorkspace({
  onVoiceAction: executeVoiceAction,
  openContextMenu: (items, options) => editorUI.openExternalMenu(items, options),
  showProposalOverlay: (value) => agentProposalOverlay?.show(value),
  proposalOverlayGeneration: () => agentProposalOverlay?.generation ?? 0,
  canCaptureViewport: () => !!activeCanvas?.viewport?.(),
  async getContext(
    flush = false,
    target?: AgentContextReference,
    scopeMode: "view" | "viewport" = "view",
  ): Promise<AgentContext | undefined> {
    // Freeze the intended target before any save can yield to navigation.
    const original = snapshot;
    const originalCanvas = activeCanvas;
    const originalDraftKey = visibleDraftKey;
    const targetViewId = target?.viewId ?? viewId;
    const modelId = target?.modelId ?? original?.document.id;
    const targetSelection = target
      ? [
          ...(target.nodeIds ?? []).map((id) => `node:${id}`),
          ...(target.edgeIds ?? []).map((id) => `edge:${id}`),
        ]
      : [...selected];
    // Camera and filter identities belong to this action, before any save yields.
    let captureScope = target?.scope ? structuredClone(target.scope) : undefined;
    if (!captureScope && scopeMode === "viewport") {
      const viewport = originalCanvas?.viewport?.();
      if (
        !viewport ||
        (target && (target.modelId !== original?.document.id || target.viewId !== viewId))
      )
        throw new Error(
          "Visible-region capture is available on graph canvases. Open the graph view or use the saved-view scope.",
        );
      const filter =
        viewFilter?.mode === "visible" &&
        viewFilter.modelId === modelId &&
        viewFilter.viewId === targetViewId
          ? viewFilter
          : undefined;
      captureScope = {
        kind: "viewport",
        ...structuredClone(viewport),
        ...(filter
          ? {
              filter: {
                nodeIds: [...new Set([...filter.nodeIds, ...filter.contextNodeIds])],
                edgeIds: [...new Set([...filter.edgeIds, ...(filter.contextEdgeIds ?? [])])],
                label: "Visible diagram filter",
              },
            }
          : {}),
      };
    }
    if (!modelId || !targetViewId) return;
    const visibleTarget = original?.document.id === modelId && viewId === targetViewId;
    const stillOriginalCanvas = () =>
      activeCanvas === originalCanvas &&
      snapshot?.document.id === modelId &&
      viewId === targetViewId;
    if (flush) {
      if (visibleTarget) {
        // This call captures the settings entry synchronously. Never flush a
        // different view's current settings after an earlier save has yielded.
        if (!(await editorUI.flushConnectionSettings()))
          throw new Error(
            "Waiting for save. Resolve the retained editor input before sending this prompt.",
          );
        if (
          stillOriginalCanvas() &&
          isSpecialCanvas(originalCanvas) &&
          !(await originalCanvas.finishEditing())
        )
          throw new Error(
            "Waiting for save. Finish or resolve the open diagram editor before sending this prompt.",
          );
        if (!(await inspectorAutosave.flush(originalDraftKey)))
          throw new Error(
            "Waiting for save. Resolve the retained editor input before sending this prompt.",
          );
        if (stillOriginalCanvas()) {
          const saved = await dynamicLayout.pauseAndFlush();
          if (!saved && stillOriginalCanvas()) {
            // Navigation may already own the outgoing layout drain. Join that
            // drain instead of writing through a canvas that it is retiring.
            if (navigationRequest) await dynamicLayout.stop(true);
            else
              throw new Error(
                "Waiting for save. Resolve the current layout before sending this prompt.",
              );
          }
        }
        // A completed navigation already flushed its outgoing canvas. Keep the
        // captured identities, and never ask the new canvas to save for them.
        if (stillOriginalCanvas() && originalCanvas && !(await originalCanvas.flushGeometry()))
          throw new Error(
            "Waiting for save. Resolve the captured diagram geometry before sending this prompt.",
          );
      } else {
        for (const key of inspectorDrafts.keys()) {
          const [owner, ownerView] = JSON.parse(key) as [string, string];
          if (
            owner === modelId &&
            ownerView === targetViewId &&
            !(await inspectorAutosave.flush(key))
          )
            throw new Error(
              "Waiting for save in the prompt’s working view. Open that view to resolve its retained input.",
            );
        }
      }
      await mutationQueue.idle(modelId);
      if (optimisticModels.get(modelId)?.state.pending.length)
        throw new Error(
          "Waiting for save. Pending or uncertain model edits need attention before this prompt can be submitted.",
        );
    }
    const source =
      flush || !visibleTarget
        ? await api<ModelSnapshot>(`/api/models/${encode(modelId)}`)
        : original;
    if (!source) return;
    if (targetViewId !== ALL_VIEW_ID && !Object.hasOwn(source.document.views, targetViewId))
      throw new Error("The original view no longer exists. Choose a new prompt context.");
    return {
      modelId,
      viewId: targetViewId,
      viewName:
        targetViewId === ALL_VIEW_ID ? "All model" : source.document.views[targetViewId].name,
      revision: source.document.revision,
      checksum: source.checksum,
      nodeIds: targetSelection.filter((key) => key.startsWith("node:")).map((key) => key.slice(5)),
      edgeIds: targetSelection.filter((key) => key.startsWith("edge:")).map((key) => key.slice(5)),
      capturedAt: new Date().toISOString(),
      freshness: target?.freshness ?? "latest",
      ...(captureScope ? { scope: captureScope } : {}),
    };
  },
  navigateOrigin: async (context) => {
    const selection = [
      ...(context.nodeIds ?? []).map((id) => `node:${id}`),
      ...(context.edgeIds ?? []).map((id) => `edge:${id}`),
    ];
    // Share cancellable reference preflight and deferred canvas retirement,
    // retaining exact occurrence checks and the post-save canonical reread.
    await openReferencedModel(context.modelId, context.viewId, {
      selection,
      strictReference: true,
      refreshSources: false,
    });
  },
  revealInspector: () => workspaceLayout.revealInspector(),
  onError: (message) => toast(message, "WARNING"),
});
agentSelectionDrag = createAgentSelectionDrag({
  anchor: el("selected-actions"),
  enabled: () => !!agentWorkspace?.actions().length,
  reference: () =>
    snapshot && viewId
      ? {
          modelId: snapshot.document.id,
          viewId,
          nodeIds: selected.filter((key) => key.startsWith("node:")).map((key) => key.slice(5)),
          edgeIds: selected.filter((key) => key.startsWith("edge:")).map((key) => key.slice(5)),
          freshness: "latest",
        }
      : undefined,
  attach: async (reference) => {
    await agentWorkspace?.attachSelection(reference);
  },
  reveal: () => agentWorkspace?.open("conversation"),
});
void agentWorkspace.ready.then(() => agentSelectionDrag?.refresh());
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    agentSelectionDrag?.dispose();
    agentProposalOverlay?.dispose();
    agentWorkspace?.dispose();
  }
});

renderWorkspace();
refreshStatus();
void Promise.all([
  api<Profile[]>("/api/profiles"),
  api<typeof storageMode>("/api/storage-mode").catch(() => ({ kind: "legacy" as const })),
])
  .then(async ([types, mode]) => {
    if (pageLifetime.signal.aborted) return;
    profiles = types;
    storageMode = mode;
    models = await api<ModelSummary[]>(
      storageMode.kind === "dot-local" ? "/api/storages" : "/api/models",
    );
    if (pageLifetime.signal.aborted) return;
    modelProfile.replaceChildren(
      ...profiles
        .filter(
          (profile) =>
            !isLegacySafeSystem(profile.id) &&
            (!isDotLocalSourceSystem(profile.id, profile.version) ||
              storageMode.kind === "dot-local"),
        )
        .map((profile) => new Option(profile.label, `${profile.id}@${profile.version}`)),
    );
    renderWorkspace();
    refreshStatus();
    void refreshStorageIssues().catch(() => undefined);
    const route = readEditorRoute(location.href);
    if (route.intent === "reference") {
      // Explicit references must not inherit the first model or All model.
      // Keep the workspace usable if the requested model/view was removed.
      await openReferencedModel(route.modelId, route.viewId, {
        history: "replace",
        selection: route.selection,
      }).catch((error) => {
        if (!snapshot && !activeCanvas) {
          initialReferenceFailure = describeError(error);
          renderWorkspace();
          refreshStatus();
        }
        report(error);
      });
    } else {
      const chosen = models.find((model) => model.id === route.modelId) ?? models[0];
      if (chosen)
        await openModel(chosen.id, route.viewId, undefined, {
          history: "replace",
          selection: chosen.id === route.modelId ? route.selection : [],
        });
    }
    if (pageLifetime.signal.aborted) return;
    const events = new EventSource("/api/events");
    events.addEventListener("modelChanged", (event) => {
      let notice: ReturnType<typeof parseModelNotice>;
      try {
        notice = parseModelNotice(JSON.parse((event as MessageEvent<string>).data));
      } catch {
        /* Reconcile an unversioned notice conservatively. */
      }
      if (!notice) {
        scheduleModelListRefresh();
        if (snapshot) scheduleModelRefresh(snapshot.document.id);
      } else if (snapshot?.document.id === notice.modelId) {
        const next = snapshotFromNotice(
          confirmedSnapshot(notice.modelId) ?? snapshot,
          notice,
          lastIndexedPublication?.modelId === notice.modelId
            ? lastIndexedPublication.version
            : undefined,
        );
        if (next) acceptSnapshot(next);
        else
          scheduleModelRefresh(
            notice.modelId,
            notice.projectionEpoch === undefined ||
              notice.projectionEpoch === snapshot.projectionEpoch
              ? notice.checksum
              : undefined,
            !!notice.persistence,
          );
      } else scheduleModelListRefresh();
    });
    events.addEventListener("open", () => {
      scheduleModelListRefresh();
      if (snapshot) scheduleModelRefresh(snapshot.document.id);
    });
    window.addEventListener("pagehide", (event) => {
      if (!event.persisted) events.close();
    });
  })
  .catch(report);
