import {
  DomainError,
  type ModelRepository,
  type ModelSnapshot,
  type Profile,
} from "./contracts.js";
import { DotLocalRepository } from "./dot-local/repository.js";
import type { SourceObject } from "./dot-local/storage-contracts.js";
import { edgeLabelBindings } from "./edge-label-geometry.js";
import {
  embeddedContentDescriptor,
  isStructreeMarkdownSource,
  structreeMarkdownOverride,
} from "./embedded-content/catalog.js";
import { embeddedNodeAppearance } from "./embedded-node-appearance.js";
import { isEstimationView } from "./packs/estimation.js";
import { isPlanningView } from "./packs/planning.js";
import { ALL_VIEW_ID, projectView } from "./projections.js";
import { structreeStatus } from "./structree-appearance.js";
import { viewTypeFor } from "./view-eligibility.js";
import { nodeTypeForView } from "./view-representation.js";

// Matches the authored bounds dimension cap in domain.ts.
export const MAX_STRUCTREE_CARD_DIMENSION = 1_000_000;
const MAX_BODY_CODE_UNITS = 16_384;
// The header band and horizontal shell insets settle by this height.
const MIN_PREFERRED_HEIGHT = 160;
// See client/embedded-memory.css. Native Structree uses the content embed, not the memory panel.
const HORIZONTAL_PADDING = 24;
const VERTICAL_PADDING = 20;
const LINE_HEIGHT = 12 * 1.6;
const CHARACTER_WIDTH = 6;
const checksumPattern = /^[0-9a-f]{64}$/;

type BodyBox = { bodyWidth: number; availableBodyHeight: number };
type Fit = "overflow" | "fits" | "indeterminate";
type UnavailableReason =
  | "unsupported-view"
  | "occurrence-not-visible"
  | "unsupported-source"
  | "markdown-hidden"
  | "unsupported-storage"
  | "unsupported-geometry"
  | "candidate-too-narrow"
  | "source-not-found"
  | "source-denied"
  | "source-read-unavailable"
  | "source-identity-mismatch"
  | "source-version-unverified"
  | "source-stale"
  | "source-partial";

function readFailure(error: unknown): UnavailableReason {
  if (error instanceof DomainError) {
    if (error.status === 401 || error.status === 403) return "source-denied";
    if (error.code === "NOT_FOUND") return "source-not-found";
  }
  return "source-read-unavailable";
}

function characterUnits(character: string): number {
  if (character === "\t") return 4;
  if (/^[\p{Mark}\u200d]$/u.test(character)) return 0;
  if (
    /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]$/u.test(
      character,
    )
  )
    return 2;
  return 1;
}

function wrappedRows(line: string, capacity: number, code: boolean): number {
  let rows = 1;
  let used = 0;
  for (const token of line.match(/\s+|\S+/gu) ?? []) {
    const whitespace = /^\s/u.test(token);
    if (whitespace && !code) {
      if (used > 0) used++;
      continue;
    }
    let units = 0;
    for (const character of token) units += characterUnits(character);
    if (!code && used > 0 && used + units > capacity) {
      rows++;
      used = 0;
    }
    // Long words/code can wrap anywhere; no unbounded loop per glyph or width.
    if (used + units > capacity) {
      const extraRows = Math.floor((used + units - 1) / capacity);
      rows += extraRows;
      used += units - extraRows * capacity;
    } else used += units;
  }
  return rows;
}

function estimateText(lines: readonly string[], width: number) {
  let needed = 0;
  let estimatedHorizontalOverflow = false;
  let fence: string | undefined;
  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (marker) {
      const run = marker[1];
      if (!fence) {
        fence = run;
        needed += 18; // Preview code padding and border.
        continue;
      }
      if (run[0] === fence[0] && run.length >= fence.length && !marker[2].trim()) {
        fence = undefined;
        continue;
      }
    }
    const item = !fence ? /^\s*(?:[-*+]|\d+[.)])\s+/u.exec(line) : null;
    const inset = fence ? 18 : item ? 24 : 0;
    const usableWidth = width - inset;
    const capacity = Math.max(1, Math.floor(usableWidth / CHARACTER_WIDTH));
    const text = item ? line.slice(item[0].length) : line;
    if (
      usableWidth < CHARACTER_WIDTH * 2 &&
      [...text.trim()].some(
        (character) => characterUnits(character) * CHARACTER_WIDTH > usableWidth,
      )
    )
      estimatedHorizontalOverflow = true;
    needed += wrappedRows(text, capacity, !!fence) * LINE_HEIGHT;
  }
  return { estimatedBodyHeight: Math.ceil(needed), estimatedHorizontalOverflow };
}

function fit(box: BodyBox, estimate: ReturnType<typeof estimateText>, truncated: boolean): Fit {
  if (
    estimate.estimatedBodyHeight > box.availableBodyHeight ||
    estimate.estimatedHorizontalOverflow
  )
    return "overflow";
  return truncated ? "indeterminate" : "fits";
}

/** Estimate only the authored Content section against a single node's embed box. */
export async function measureStructreeCard(
  repository: ModelRepository,
  modelId: string,
  snapshot: ModelSnapshot,
  profile: Profile,
  viewId: string,
  { occurrenceId, width }: { occurrenceId: string; width: number },
  signal?: AbortSignal,
) {
  const { document } = snapshot;
  let current: { width: number; height: number } | undefined;
  const unavailable = (
    reason: UnavailableReason,
    source?: { checksum: string; projectedChecksum: string },
  ) => ({
    status: "unavailable" as const,
    reason,
    occurrenceId,
    ...(current ? { current } : {}),
    candidate: { width },
    ...(source ? { source } : {}),
  });
  if (viewId === ALL_VIEW_ID || !Object.hasOwn(document.views, viewId))
    return unavailable("unsupported-view");
  const view = projectView(document, profile, viewId);
  const renderer = viewTypeFor(profile, view.viewTypeId)?.renderer;
  if (
    (renderer && renderer !== "graph") ||
    isEstimationView(profile, view.viewTypeId) ||
    isPlanningView(profile, view.viewTypeId)
  )
    return unavailable("unsupported-view");
  if (!Object.hasOwn(view.nodes, occurrenceId)) return unavailable("occurrence-not-visible");
  const node = view.nodes[occurrenceId];
  current = { width: node.width, height: node.height };
  const entity = document.entities[node.entityId];
  const nativeType = profile.nodeTypes.find((type) => type.id === entity.type);
  const descriptor = embeddedContentDescriptor(entity, nativeType, profile.id);
  if (!nativeType || !descriptor?.source || !isStructreeMarkdownSource(descriptor))
    return unavailable("unsupported-source");
  if (edgeLabelBindings(document, view).has(occurrenceId))
    return unavailable("occurrence-not-visible");
  if (
    (structreeMarkdownOverride(descriptor, view.layout?.structreeMarkdown) ??
      view.nodeHints?.[occurrenceId]?.viewReferenceDisplay) !== "embed"
  )
    return unavailable("markdown-hidden");
  if (!(repository instanceof DotLocalRepository)) return unavailable("unsupported-storage");
  if (descriptor.source.partial) return unavailable("source-partial");
  if (!checksumPattern.test(descriptor.source.checksum))
    return unavailable("source-version-unverified");

  const type = nodeTypeForView(nativeType, {}, entity);
  const status =
    structreeStatus(type, entity.properties) ??
    (typeof entity.properties.status === "string" ? entity.properties.status : "");
  const options = { status: status.trim(), fallbackSystemId: profile.id };
  const box = (w: number, h: number): BodyBox | undefined => {
    const appearance = embeddedNodeAppearance(type, w, h, entity.properties, options);
    if (!appearance) return;
    return {
      bodyWidth: Math.max(0, Math.floor(appearance.content.width - HORIZONTAL_PADDING)),
      availableBodyHeight: Math.max(0, Math.floor(appearance.content.height - VERTICAL_PADDING)),
    };
  };
  const currentBox = box(node.width, node.height);
  const maxCandidateBox = box(width, MAX_STRUCTREE_CARD_DIMENSION);
  if (!currentBox || !maxCandidateBox) return unavailable("unsupported-geometry");
  if (maxCandidateBox.bodyWidth < CHARACTER_WIDTH * 2) return unavailable("candidate-too-narrow");

  let bodySource: SourceObject;
  try {
    signal?.throwIfAborted();
    // Same selected-mount projection read as the embedded-content endpoint. No live scan.
    bodySource = await repository.getSource(modelId, descriptor.source.type, descriptor.source.id);
    signal?.throwIfAborted();
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof Error && error.name === "AbortError") throw error;
    // Never forward source paths, raw error messages, or Markdown to the tool logger.
    return unavailable(readFailure(error));
  }
  if (
    bodySource.type !== descriptor.source.type ||
    bodySource.id !== descriptor.source.id ||
    bodySource.entityId !== entity.id
  )
    return unavailable("source-identity-mismatch");
  if (!checksumPattern.test(bodySource.checksum)) return unavailable("source-version-unverified");
  const source = { checksum: bodySource.checksum, projectedChecksum: descriptor.source.checksum };
  if (source.checksum !== source.projectedChecksum) return unavailable("source-stale", source);
  if (bodySource.partial) return unavailable("source-partial", source);

  const truncated = bodySource.body.length > MAX_BODY_CODE_UNITS;
  const prefix = bodySource.body.slice(0, MAX_BODY_CODE_UNITS).trim();
  const lines = prefix ? prefix.split(/\r\n?|\n/u) : [];
  const currentEstimate = estimateText(lines, currentBox.bodyWidth);
  const candidateEstimate = estimateText(lines, maxCandidateBox.bodyWidth);
  let low = MIN_PREFERRED_HEIGHT;
  let high = MAX_STRUCTREE_CARD_DIMENSION;
  while (low < high) {
    const midpoint = Math.floor((low + high) / 2);
    if ((box(width, midpoint)?.availableBodyHeight ?? 0) >= candidateEstimate.estimatedBodyHeight)
      high = midpoint;
    else low = midpoint + 1;
  }
  const candidateBox = box(width, low) ?? maxCandidateBox;
  return {
    status: "estimated" as const,
    occurrenceId,
    source: { ...source, basis: "matched-saved-projection" },
    current: {
      ...current,
      ...currentBox,
      ...currentEstimate,
      fit: fit(currentBox, currentEstimate, truncated),
    },
    candidate: {
      width,
      preferredHeight: low,
      ...candidateBox,
      ...candidateEstimate,
      fit: fit(candidateBox, candidateEstimate, truncated),
    },
    basis: {
      units: "diagram-units",
      geometry: "default graph embed box with notation, header, status, footer and preview padding",
      text: "12px system font assumed; 19.2-unit lines, approximate word/Unicode widths, explicit newlines, list and code insets; no font metrics or Markdown rendering",
      truncated,
      maxBodyCodeUnits: MAX_BODY_CODE_UNITS,
      minPreferredHeight: MIN_PREFERRED_HEIGHT,
      maxDimension: MAX_STRUCTREE_CARD_DIMENSION,
      ...(truncated ? { limitation: "Heights estimate the measured prefix only." } : {}),
      excluded: [
        "description, generated sections and section headings",
        "rich Markdown layout and glyph shaping",
        "group contents, slots, ports and edge attachment clearance",
      ],
    },
  };
}
