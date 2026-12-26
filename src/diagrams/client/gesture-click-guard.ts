/** Keep native click activation separate from the lifetime of a pointer gesture. */
export class GestureClickGuard {
  private invalidClick = false;
  private invalidSequence = false;

  pointerDown(): void {
    // A new press can still be the second click in a sequence started by a drag.
    this.invalidClick = false;
  }

  invalidate(): void {
    this.invalidClick = true;
    this.invalidSequence = true;
  }

  suppressClick(detail: number): boolean {
    // Keyboard and programmatic clicks do not belong to a pointer click sequence.
    if (detail === 0) return false;
    if (!this.invalidClick && detail === 1) this.invalidSequence = false;
    return this.invalidClick || this.invalidSequence;
  }

  suppressDoubleClick(detail: number): boolean {
    return detail !== 0 && this.invalidSequence;
  }
}
