import { createHash } from "node:crypto";
import { Schema } from "effect";
import { CreationNameSchema } from "../../creation-name.ts";
import type { PlanningNodeCreateRequest, PlanningRelationsUpdateRequest } from "./requests.ts";

export const sha256Hex = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export interface DiagramConversionSourceRecord {
  readonly object: Record<string, unknown>;
  readonly body: string;
  readonly checksum: string;
  readonly partial: boolean;
}
export interface DiagramConversionCreatedSource {
  readonly type: string;
  readonly id: string;
  readonly checksum: string;
  readonly body: string;
  readonly object: Record<string, unknown>;
}
/** Narrow host surface the engine needs; the MCP diagram host adapts the storage backend to it. */
export interface DiagramConversionHost {
  getSource(type: string, id: string): Promise<DiagramConversionSourceRecord | null>;
  listSources(type: string): Promise<readonly DiagramConversionSourceRecord[]>;
  createPlanningNode(
    request: PlanningNodeCreateRequest,
  ): Promise<{ readonly source: DiagramConversionCreatedSource }>;
  updatePlanningRelations(
    request: PlanningRelationsUpdateRequest,
  ): Promise<{ readonly source: DiagramConversionCreatedSource }>;
  createSource(
    type: string,
    object: Record<string, unknown>,
    body: string,
  ): Promise<{ readonly source: DiagramConversionCreatedSource }>;
  updateSource(
    type: string,
    id: string,
    object: Record<string, unknown>,
    body: string,
    expectedChecksum: string,
  ): Promise<{ readonly source: DiagramConversionCreatedSource }>;
}

export type DiagramLegacyNodeKind = "task" | "scope" | "phase" | "milestone" | "syncpoint";
export const diagramNodeSourceType: Readonly<Record<DiagramLegacyNodeKind, string>> = {
  task: "work_item",
  scope: "planning_scope",
  phase: "planning_phase",
  milestone: "planning_milestone",
  syncpoint: "planning_sync_point",
};

export type DiagramLegacyEdgeKind =
  | "dependsOn"
  | "precedes"
  | "requires"
  | "contains"
  | "schedules"
  | "relates";

export interface DiagramNodeConversionCandidate {
  readonly id: string;
  readonly kind: "diagram-node";
  readonly entityId: string;
  readonly sourceType: string;
  readonly sourceId: string;
  readonly existing: boolean;
  /** Content hash of the previewed entity; apply aborts when it diverges. */
  readonly preimage: string;
}
export interface DiagramEdgeConversionCandidate {
  readonly id: string;
  readonly kind: "diagram-edge";
  readonly relationshipId: string;
  readonly edgeKind: "dependsOn" | "precedes" | "requires";
  readonly dependentEntityId: string;
  readonly predecessorEntityId: string;
  readonly dependencyType: string;
  readonly lagDays: number;
  readonly required: boolean;
  readonly decision: string;
  /** Decision decided at preview when the target already exists; apply resolves the rest. */
  readonly effectiveDecision?: string;
  /** Content hash of the previewed relationship; apply aborts when it diverges. */
  readonly preimage: string;
}
export type DiagramConversionCandidate =
  | DiagramNodeConversionCandidate
  | DiagramEdgeConversionCandidate;
export interface DiagramConversionInvalid {
  readonly elementId: string;
  readonly reason: string;
}
export interface DiagramKeptEdge {
  readonly relationshipId: string;
  readonly kind: "contains" | "schedules" | "relates" | "other";
  readonly rawType?: string;
  readonly fromEntityId: string;
  readonly toEntityId: string;
  readonly properties: Record<string, unknown>;
}
export interface DiagramIncidentEdge {
  readonly relationshipId: string;
  readonly disposition: "converted" | "kept" | "unconvertible";
  readonly edgeKind?: string;
  readonly rawType?: string;
  readonly fromEntityId: string;
  readonly toEntityId: string;
}
export interface DiagramIncidentMapping {
  readonly entityId: string;
  readonly relationships: readonly DiagramIncidentEdge[];
}
export interface DiagramConversionPlan {
  readonly schema: "progress-diagram-conversion-plan/v1";
  readonly candidates: readonly DiagramConversionCandidate[];
  readonly invalid: readonly DiagramConversionInvalid[];
  readonly keptEdges: readonly DiagramKeptEdge[];
  readonly incidents: readonly DiagramIncidentMapping[];
  readonly preimage: string;
}

export const conversionSourceTypes = [
  "work_item",
  "planning_scope",
  "planning_phase",
  "planning_milestone",
  "planning_sync_point",
] as const;

export function legacySlug(label: string): string | undefined {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .replace(/-{2,}/gu, "-")
    .slice(0, 200);
  if (!slug) return undefined;
  try {
    Schema.decodeUnknownSync(CreationNameSchema)(slug);
    return slug;
  } catch {
    return undefined;
  }
}

export function stampOf(record: Record<string, unknown>): Record<string, unknown> | undefined {
  const metadata = record.metadata;
  if (!isRecord(metadata)) return undefined;
  const stamp = metadata.legacyDiagram;
  return isRecord(stamp) ? stamp : undefined;
}

export interface ResolvedDiagramSource {
  readonly sourceType: string;
  readonly sourceId: string;
  readonly existing: boolean;
}

export interface DiagramKeptEdgeRepoint {
  readonly relationshipId: string;
  readonly kind: "contains" | "schedules" | "relates" | "other";
  readonly rawType?: string;
  readonly properties: Record<string, unknown>;
  readonly fromSource?: { readonly sourceType: string; readonly sourceId: string };
  readonly toSource?: { readonly sourceType: string; readonly sourceId: string };
  readonly fromEntityId?: string;
  readonly toEntityId?: string;
}
export interface DiagramConversionApplyResult {
  readonly schema: "progress-diagram-conversion-result/v1";
  readonly results: readonly {
    readonly id: string;
    readonly kind: DiagramConversionCandidate["kind"];
    readonly state: "applied" | "already-applied" | "failed";
    readonly reason?: string;
  }[];
  readonly createdSourceIds: readonly string[];
  readonly updatedSourceIds: readonly string[];
  readonly removedEntityIds: readonly string[];
  readonly removedRelationshipIds: readonly string[];
  readonly remaining: readonly DiagramConversionCandidate[];
}

export interface DiagramConversionApplyOptions {
  /** Previewed candidate preimages keyed by candidate id; divergence aborts that candidate. */
  readonly expectedPreimages?: Readonly<Record<string, string>>;
  /** Manifest primary pin for bare local type ids (retired-primary raw reads). */
  readonly primarySystemId?: string;
  readonly deleteDiagramArtifacts?: (plan: {
    readonly entityIds: readonly string[];
    readonly relationshipIds: readonly string[];
    readonly deletedRelationshipIds: readonly string[];
    readonly keptEdges: readonly DiagramKeptEdgeRepoint[];
    /** Converted edges removed by this apply, for presentation preservation. */
    readonly convertedEdges: readonly {
      readonly relationshipId: string;
      readonly edgeKind: string;
      readonly dependentSource: { readonly sourceType: string; readonly sourceId: string };
      readonly predecessorSource: { readonly sourceType: string; readonly sourceId: string };
      readonly dependencyType: string;
      readonly lagDays: number;
    }[];
    /** Replacement native source per deleted entity, for placement preservation. */
    readonly entityReplacements: readonly {
      readonly entityId: string;
      readonly sourceType: string;
      readonly sourceId: string;
    }[];
    readonly preimages: {
      readonly entities: Readonly<Record<string, string>>;
      readonly relationships: Readonly<Record<string, string>>;
    };
  }) => Promise<void>;
  /** Test seam: simulate a crash after native writes, before diagram deletion. */
  readonly failBeforeDelete?: boolean;
}
