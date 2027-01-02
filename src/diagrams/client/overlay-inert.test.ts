import { describe, expect, test } from "bun:test";
import { claimInert, releaseInert } from "./overlay-inert.js";

const fake = (inert = false) => ({ inert }) as unknown as HTMLElement;

describe("overlay inert claims", () => {
  test("interleaved claims restore only after the last release", () => {
    const el = fake();
    claimInert(el); // drawer claims
    claimInert(el); // agent full claims
    expect(el.inert).toBe(true);
    releaseInert(el); // drawer closes first
    expect(el.inert).toBe(true);
    releaseInert(el); // agent closes
    expect(el.inert).toBe(false);
  });

  test("a previously inert element stays inert after all releases", () => {
    const el = fake(true);
    claimInert(el);
    releaseInert(el);
    expect(el.inert).toBe(true);
    releaseInert(el); // unmatched release is a no-op
    expect(el.inert).toBe(true);
  });

  test("claims on distinct elements are independent", () => {
    const a = fake(),
      b = fake();
    claimInert(a);
    claimInert(b);
    releaseInert(a);
    expect(a.inert).toBe(false);
    expect(b.inert).toBe(true);
    releaseInert(b);
    expect(b.inert).toBe(false);
  });
});
