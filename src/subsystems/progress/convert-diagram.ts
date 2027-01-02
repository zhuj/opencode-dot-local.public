/**
 * Diagram-artifact conversion engine barrel. Implementation lives in
 * sibling modules (W2 split): convert-diagram-types.ts (host/types),
 * convert-diagram-classify.ts (classification + decision binding),
 * convert-diagram-preview.ts, convert-diagram-incidents.ts,
 * convert-diagram-create.ts and convert-diagram-apply*.ts. This barrel
 * preserves the public import surface.
 */

export { applyDiagramConversions } from "./convert-diagram-apply.ts";
export {
  classifyLegacyDiagramEdge,
  classifyLegacyDiagramEntity,
  diagramArtifactPreimage,
  diagramPrimarySystemId,
} from "./convert-diagram-classify.ts";
export { previewDiagramConversions } from "./convert-diagram-preview.ts";
export {
  type DiagramConversionApplyOptions,
  type DiagramConversionApplyResult,
  type DiagramConversionCandidate,
  type DiagramConversionCreatedSource,
  type DiagramConversionHost,
  type DiagramConversionInvalid,
  type DiagramConversionPlan,
  type DiagramConversionSourceRecord,
  type DiagramEdgeConversionCandidate,
  type DiagramIncidentEdge,
  type DiagramIncidentMapping,
  type DiagramKeptEdge,
  type DiagramKeptEdgeRepoint,
  type DiagramLegacyEdgeKind,
  type DiagramLegacyNodeKind,
  type DiagramNodeConversionCandidate,
  diagramNodeSourceType,
} from "./convert-diagram-types.ts";
