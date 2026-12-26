import { describe, expect, test } from "bun:test";
import { utf8Excerpt } from "../utf8-excerpt.ts";

describe("UTF-8 excerpt budgets", () => {
  test("every byte boundary preserves complete code points, BOM and authored replacement characters", () => {
    const text = "\uFEFFAé界😀�";
    const bytes = Buffer.from(text);
    for (let budget = 0; budget <= bytes.length + 1; budget += 1) {
      const excerpt = utf8Excerpt(bytes, budget);
      expect(excerpt.byteLength).toBe(Buffer.byteLength(excerpt.text));
      expect(excerpt.byteLength).toBeLessThanOrEqual(budget);
      expect(text.startsWith(excerpt.text)).toBe(true);
      expect(excerpt.truncated).toBe(budget < bytes.length);
    }
    expect(utf8Excerpt(bytes, bytes.length).text).toBe(text);
  });

  test("malformed bytes cannot expand past the returned-text budget", () => {
    const bytes = Uint8Array.of(0xff, 0xff, 0x61, 0xc3);
    for (let budget = 0; budget <= 12; budget += 1) {
      const excerpt = utf8Excerpt(bytes, budget);
      expect(Buffer.byteLength(excerpt.text)).toBeLessThanOrEqual(budget);
      expect(excerpt.byteLength).toBe(Buffer.byteLength(excerpt.text));
    }
  });

  test("rejects invalid budgets", () => {
    for (const budget of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => utf8Excerpt(new Uint8Array(), budget)).toThrow(/budget/);
  });
});
