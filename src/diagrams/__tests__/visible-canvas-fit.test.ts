import { describe, expect, test } from "bun:test";
import { visibleCanvasFit } from "../client/visible-canvas-fit.js";

const canvas = { x: 0, y: 0, width: 1000, height: 680 };
const project = (
  bounds: typeof canvas,
  viewport: NonNullable<ReturnType<typeof visibleCanvasFit>>,
) => ({
  left: (bounds.x - viewport.scroll.x) * viewport.zoom,
  top: (bounds.y - viewport.scroll.y) * viewport.zoom,
  right: (bounds.x + bounds.width - viewport.scroll.x) * viewport.zoom,
  bottom: (bounds.y + bounds.height - viewport.scroll.y) * viewport.zoom,
});

describe("Fit diagram around live controls", () => {
  test("keeps a tall diagram and its margins left of a right-hand panel", () => {
    const bounds = { x: -600, y: 400, width: 460, height: 720 };
    const viewport = visibleCanvasFit(bounds, canvas, { x: 682, y: 12, width: 306, height: 580 })!;
    const screen = project(bounds, viewport);
    expect(viewport.zoom).toBeGreaterThan(0);
    expect(screen.left).toBeGreaterThan(0);
    expect(screen.top).toBeGreaterThan(0);
    expect(screen.right).toBeLessThan(670);
    expect(screen.bottom).toBeLessThan(canvas.height);
  });

  test("uses space below collapsed controls on a narrow canvas", () => {
    const bounds = { x: -200, y: -100, width: 800, height: 300 };
    const viewport = visibleCanvasFit(
      bounds,
      { ...canvas, width: 330 },
      { x: 78, y: 8, width: 244, height: 170 },
    )!;
    const screen = project(bounds, viewport);
    expect(screen.left).toBeGreaterThan(0);
    expect(screen.right).toBeLessThan(330);
    expect(screen.top).toBeGreaterThan(190);
    expect(screen.bottom).toBeLessThan(canvas.height);
  });

  test("chooses scale for the diagram aspect ratio instead of the largest empty area", () => {
    const bounds = { x: 50, y: 60, width: 1500, height: 100 };
    const panel = { x: 680, y: 0, width: 320, height: 420 };
    const viewport = visibleCanvasFit(bounds, canvas, panel)!;
    const screen = project(bounds, viewport);
    expect(screen.top).toBeGreaterThan(432);
    expect(viewport.zoom).toBeCloseTo(1000 / 1604, 6);
  });

  test("offscreen panels do not reduce the fit; invalid or fully blocked canvases keep the viewport", () => {
    const bounds = { x: 0, y: 0, width: 500, height: 250 };
    expect(visibleCanvasFit(bounds, canvas, { x: 1500, y: 0, width: 300, height: 400 })?.zoom).toBe(
      1,
    );
    expect(visibleCanvasFit(bounds, canvas, { ...canvas })).toBeUndefined();
    expect(
      visibleCanvasFit(bounds, { ...canvas, width: 0 }, { x: 0, y: 0, width: 20, height: 20 }),
    ).toBeUndefined();
    expect(
      visibleCanvasFit({ ...bounds, x: Number.NaN }, canvas, { x: 0, y: 0, width: 20, height: 20 }),
    ).toBeUndefined();
  });
});
