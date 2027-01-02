/**
 * Referenced-view previews are not count-capped at the top level: every authored
 * embed occurrence renders. Occurrences are already bounded by the document
 * entity limit, each target scene keeps its own node/edge/byte limits, and
 * callers memoize repeated occurrences of one entity within a single
 * projection/render. A preview scene is always terminal: it cannot allocate
 * previews of its own.
 */
export function embeddedViewPreviewBudget(embedded = false): number {
  return embedded ? 0 : Infinity;
}
