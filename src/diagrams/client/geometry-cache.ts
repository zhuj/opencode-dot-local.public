/** Compare captured values, including in-place edits to mutable GLSP models. */
export function sameGeometryInputs(
  previous: readonly unknown[],
  next: readonly unknown[],
): boolean {
  return (
    previous.length === next.length &&
    previous.every((value, index) => Object.is(value, next[index]))
  );
}
