import { FrameworkError } from "./errors.ts";

export interface Utf8Excerpt {
  readonly text: string;
  readonly byteLength: number;
  readonly truncated: boolean;
}

/** Bound emitted UTF-8 bytes without splitting characters or stripping authored U+FFFD. */
export function utf8Excerpt(source: Uint8Array, maxBytes: number): Utf8Excerpt {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0)
    throw new FrameworkError(
      "INVALID_INPUT",
      "A UTF-8 byte budget must be a nonnegative safe integer.",
    );

  const decodePrefix = (bytes: Uint8Array, end: number): string =>
    new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes.subarray(0, end), {
      // A clipped suffix is incomplete input, not an authored replacement character.
      stream: end < bytes.byteLength,
    });
  const end = Math.min(source.byteLength, maxBytes);
  let text = decodePrefix(source, end);
  let byteLength = Buffer.byteLength(text, "utf8");
  let truncated = end < source.byteLength;
  if (byteLength > maxBytes) {
    // Malformed source bytes can expand to three-byte replacement characters.
    text = decodePrefix(Buffer.from(text, "utf8"), maxBytes);
    byteLength = Buffer.byteLength(text, "utf8");
    truncated = true;
  }
  return { text, byteLength, truncated };
}
