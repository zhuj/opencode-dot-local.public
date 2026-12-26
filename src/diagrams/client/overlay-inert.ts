/**
 * Single authority for `inert` claims over shared shell elements.
 *
 * Workspace drawers and the agent dock independently inert overlapping
 * background siblings. Snapshot-and-restore per module composes wrongly
 * under interleaving (one module can restore a stored `true` after the
 * other overlay closed, leaving the workspace inert forever). Claims are
 * therefore refcounted here: the first claim records the element's prior
 * inert state, and it is restored only when the last claim releases.
 */
const claims = new Map<HTMLElement, number>();
const previousInert = new Map<HTMLElement, boolean>();

export function claimInert(element: HTMLElement): void {
  const count = (claims.get(element) ?? 0) + 1;
  claims.set(element, count);
  if (count === 1) {
    previousInert.set(element, element.inert);
    element.inert = true;
  }
}

export function releaseInert(element: HTMLElement): void {
  const count = claims.get(element) ?? 0;
  if (count <= 0) return;
  if (count > 1) {
    claims.set(element, count - 1);
    return;
  }
  claims.delete(element);
  if (previousInert.has(element)) {
    element.inert = previousInert.get(element)!;
    previousInert.delete(element);
  }
}
