/** Incremental UTF-8 JSON size accounting for immutable, JSON-safe model data.
 * No document-sized string or encoded buffer is allocated. A step has bounded
 * work even when a single property contains a very long string. */
export class JsonByteCount {
  private bytes = 0;
  private stack: Frame[];
  constructor(
    value: unknown,
    private readonly limit = Infinity,
  ) {
    this.stack = [{ kind: "value", value }];
  }
  get done(): boolean {
    return !this.stack.length || this.bytes > this.limit;
  }
  get size(): number {
    return this.bytes;
  }

  step(work = 4096): void {
    while (work-- > 0 && !this.done) {
      const frame = this.stack[this.stack.length - 1];
      if (frame.kind === "string") {
        if (frame.index === frame.value.length) {
          this.stack.pop();
          continue;
        }
        const code = frame.value.charCodeAt(frame.index++);
        if (code === 34 || code === 92) this.bytes += 2;
        else if (code < 32)
          this.bytes +=
            code === 8 || code === 9 || code === 10 || code === 12 || code === 13 ? 2 : 6;
        else if (code < 0x80) this.bytes++;
        else if (code < 0x800) this.bytes += 2;
        else if (
          code >= 0xd800 &&
          code <= 0xdbff &&
          frame.value.charCodeAt(frame.index) >= 0xdc00 &&
          frame.value.charCodeAt(frame.index) <= 0xdfff
        ) {
          this.bytes += 4;
          frame.index++;
        } else this.bytes += code >= 0xd800 && code <= 0xdfff ? 6 : 3;
      } else if (frame.kind === "array") {
        if (frame.index === frame.value.length) {
          this.stack.pop();
          continue;
        }
        if (frame.index) this.bytes++;
        const value = frame.value[frame.index++];
        this.stack.push({ kind: "value", value: omitted(value) ? null : value });
      } else if (frame.kind === "object") {
        const next = frame.keys.next();
        if (next.done) {
          this.stack.pop();
          continue;
        }
        const value = frame.value[next.value];
        if (omitted(value)) continue;
        this.bytes += frame.first ? 1 : 2; // Colon, then commas between members.
        frame.first = false;
        this.stack.push({ kind: "value", value }, { kind: "value", value: next.value });
      } else {
        this.stack.pop();
        const value = frame.value;
        if (value === null) this.bytes += 4;
        else if (typeof value === "string") {
          this.bytes += 2;
          this.stack.push({ kind: "string", value, index: 0 });
        } else if (typeof value === "boolean") this.bytes += value ? 4 : 5;
        else if (typeof value === "number")
          this.bytes += Number.isFinite(value) ? String(value).length : 4;
        else if (Array.isArray(value)) {
          this.bytes += 2;
          this.stack.push({ kind: "array", value, index: 0 });
        } else if (typeof value === "object") {
          this.bytes += 2;
          this.stack.push({
            kind: "object",
            value: value as Record<string, unknown>,
            keys: ownKeys(value),
            first: true,
          });
        }
      }
    }
  }
}

function omitted(value: unknown): boolean {
  return value === undefined || typeof value === "function" || typeof value === "symbol";
}
function* ownKeys(value: object): Generator<string> {
  for (const key in value) if (Object.hasOwn(value, key)) yield key;
}
type Frame =
  | { kind: "value"; value: unknown }
  | { kind: "string"; value: string; index: number }
  | { kind: "array"; value: unknown[]; index: number }
  | { kind: "object"; value: Record<string, unknown>; keys: Generator<string>; first: boolean };
