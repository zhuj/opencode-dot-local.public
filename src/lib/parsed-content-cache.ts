/** A bounded cache of derived, cloneable values. Callers must read fresh content first. */
export class ParsedContentCache<Value> {
  private readonly entries = new Map<string, { contents: string; value: Value; weight: number }>();
  private weight = 0;

  constructor(
    readonly maxEntries: number,
    readonly maxWeight: number,
  ) {
    if (
      !Number.isSafeInteger(maxEntries) ||
      maxEntries < 1 ||
      !Number.isSafeInteger(maxWeight) ||
      maxWeight < 1
    )
      throw new TypeError("Parsed-content cache limits must be positive safe integers.");
  }

  /** Exact string comparison also protects against a caller's colliding lookup key. */
  get(key: string, contents: string): Value | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.remove(key, entry.weight);
    if (entry.contents !== contents) return;
    this.entries.set(key, entry);
    this.weight += entry.weight;
    return structuredClone(entry.value);
  }

  set(key: string, contents: string, value: Value): void {
    const previous = this.entries.get(key);
    if (previous) this.remove(key, previous.weight);
    const textWeight = 2 * (key.length + contents.length);
    if (textWeight >= this.maxWeight) return;
    // Count the owned object graph as well as text. Oversized/unsupported derived
    // values are simply not retained; alias expansion cannot bypass the budget.
    const weight = textWeight + retainedWeight(value, this.maxWeight - textWeight);
    if (weight > this.maxWeight) return;
    const owned = structuredClone(value);
    while (this.entries.size >= this.maxEntries || this.weight + weight > this.maxWeight) {
      const oldest = this.entries.entries().next().value;
      if (!oldest) break;
      this.remove(oldest[0], oldest[1].weight);
    }
    this.entries.set(key, { contents, value: owned, weight });
    this.weight += weight;
  }

  clear(): void {
    this.entries.clear();
    this.weight = 0;
  }

  get retained(): Readonly<{ entries: number; weight: number }> {
    return { entries: this.entries.size, weight: this.weight };
  }

  private remove(key: string, weight: number): void {
    this.entries.delete(key);
    this.weight -= weight;
  }
}

/** Conservative accounting units, not a claim about a runtime's measured heap. */
function retainedWeight(value: unknown, maximum: number): number {
  const pending: unknown[] = [value];
  const visited = new Set<object>();
  let weight = 0;
  while (pending.length) {
    const item = pending.pop();
    if (typeof item === "string") weight += 32 + 2 * item.length;
    else if (
      item === null ||
      item === undefined ||
      typeof item === "number" ||
      typeof item === "boolean" ||
      typeof item === "bigint"
    )
      weight += 32;
    else if (typeof item === "object") {
      if (visited.has(item)) continue;
      visited.add(item);
      weight += 64;
      if (item instanceof Date) weight += 32;
      else if (
        Array.isArray(item) ||
        Object.getPrototypeOf(item) === Object.prototype ||
        Object.getPrototypeOf(item) === null
      ) {
        for (const key of Object.keys(item)) {
          weight += 64 + 2 * key.length;
          if (weight > maximum) return Infinity;
          pending.push(Reflect.get(item, key));
        }
      } else return Infinity;
    } else return Infinity;
    if (weight > maximum) return Infinity;
  }
  return weight;
}
