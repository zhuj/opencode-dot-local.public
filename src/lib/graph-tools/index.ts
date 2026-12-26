export type { MermaidOptions } from "./diagram.ts";
export { renderMermaid } from "./diagram.ts";
export type {
  AffectedFile,
  ImpactEntry,
  ImpactOptions,
  ImpactReport,
  ImpactStep,
} from "./impact.ts";
export { IMPACT_KINDS, impactReport } from "./impact.ts";
export type { FileMatch, LookupOptions } from "./lookup.ts";
export { lookupByFile } from "./lookup.ts";
export type {
  BoundedTrace,
  BoundedTraceOptions,
  DirectionTrace,
  TraceBoundary,
  TraceDirection,
  TraceIndex,
  TraceLink,
  TracePath,
} from "./trace.ts";
export { boundedTrace, createTraceIndex } from "./trace.ts";
export type { TraceabilityOptions, TraceabilityRow } from "./traceability.ts";
export { traceability } from "./traceability.ts";
