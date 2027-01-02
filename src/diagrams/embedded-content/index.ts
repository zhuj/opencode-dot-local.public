import type { EmbeddedContent, EmbeddedContentContext, EmbeddedSection } from "./contracts.js";
import { deliveryEmbeddedContent } from "./delivery.js";
import { modelingEmbeddedContent } from "./modeling.js";
import { nativeEmbeddedContent } from "./native.js";
import { universalEmbeddedContent } from "./universal.js";

export function buildEmbeddedContent(context: EmbeddedContentContext) {
  const content =
    nativeEmbeddedContent(context) ??
    universalEmbeddedContent(context) ??
    modelingEmbeddedContent(context) ??
    deliveryEmbeddedContent(context);
  return content && boundEmbeddedContent(content);
}

/** Bound one transport even when several individually valid narrative fields are very large. */
export function boundEmbeddedContent(content: EmbeddedContent): EmbeddedContent {
  const maximum = 128 * 1024,
    sectionLimit = 40,
    encoder = new TextEncoder();
  const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;
  if (content.sections.length <= sectionLimit && bytes(content) <= maximum)
    return { sections: [...content.sections] };

  const omitted: EmbeddedSection = {
    kind: "notice",
    text: "This preview is shortened. Open the source for all content.",
  };
  const sections: EmbeddedSection[] = [];
  // Reserve the complete envelope and final notice. Each retained section adds its JSON and one comma.
  let used = bytes({ sections: [omitted] });
  const prefix = (length: number, fits: (length: number) => boolean): number => {
    let low = 0,
      high = length;
    while (low < high) {
      const middle = Math.floor((low + high + 1) / 2);
      if (fits(middle)) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  const textPrefix = (value: string, length: number): string => {
    // Keep an existing surrogate pair together; JSON escapes a split surrogate differently from its code point.
    if (
      length > 0 &&
      length < value.length &&
      /[\uD800-\uDBFF]/.test(value[length - 1]!) &&
      /[\uDC00-\uDFFF]/.test(value[length]!)
    )
      length--;
    return value.slice(0, length);
  };
  for (const original of content.sections) {
    if (sections.length >= sectionLimit) break;
    const remaining = maximum - used;
    let section = original;
    if (bytes(section) + 1 > remaining) {
      if (original.kind === "table") {
        const total = Math.max(original.total ?? original.rows.length, original.rows.length);
        const take = (length: number): EmbeddedSection => ({
          ...original,
          total,
          rows: original.rows.slice(0, length),
        });
        const length = prefix(
          original.rows.length,
          (length) => bytes(take(length)) + 1 <= remaining,
        );
        if (!length) continue;
        section = take(length);
      } else if (original.kind === "facts") {
        const take = (length: number): EmbeddedSection => ({
          ...original,
          rows: original.rows.slice(0, length),
        });
        const length = prefix(
          original.rows.length,
          (length) => bytes(take(length)) + 1 <= remaining,
        );
        if (!length) continue;
        section = take(length);
      } else if (original.kind === "markdown") {
        const take = (length: number): EmbeddedSection => ({
          ...original,
          body: textPrefix(original.body, length),
        });
        const length = prefix(
          original.body.length,
          (length) => bytes(take(length)) + 1 <= remaining,
        );
        const body = textPrefix(original.body, length);
        if (!body) continue;
        section = { ...original, body };
      } else if (original.kind === "notice") {
        const take = (length: number): EmbeddedSection => ({
          ...original,
          text: textPrefix(original.text, length),
        });
        const length = prefix(
          original.text.length,
          (length) => bytes(take(length)) + 1 <= remaining,
        );
        const text = textPrefix(original.text, length);
        if (!text) continue;
        section = { ...original, text };
      }
    }
    const cost = bytes(section) + 1;
    if (cost > remaining) continue;
    used += cost;
    sections.push(section);
  }
  sections.push(omitted);
  return { sections };
}
