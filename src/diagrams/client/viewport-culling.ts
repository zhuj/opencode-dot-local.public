import type { Bounds, GGraph } from "@eclipse-glsp/client";

type Viewport = Pick<GGraph, "zoom" | "scroll" | "canvasBounds">;

/** Generous screen overscan also covers non-scaling hit strokes and feedback. */
export function intersectsViewport(
  bounds: Bounds | undefined,
  viewport: Viewport,
  x = 0,
  y = 0,
): boolean {
  if (
    !bounds ||
    !(viewport.zoom > 0) ||
    !(viewport.canvasBounds.width > 0) ||
    !(viewport.canvasBounds.height > 0)
  )
    return true;
  const values = [
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
    viewport.zoom,
    viewport.scroll.x,
    viewport.scroll.y,
    viewport.canvasBounds.width,
    viewport.canvasBounds.height,
    x,
    y,
  ];
  if (!values.every(Number.isFinite) || bounds.width < 0 || bounds.height < 0) return true;
  const padding = Math.max(192 / viewport.zoom, 16);
  const left = viewport.scroll.x - padding,
    top = viewport.scroll.y - padding;
  const right = viewport.scroll.x + viewport.canvasBounds.width / viewport.zoom + padding;
  const bottom = viewport.scroll.y + viewport.canvasBounds.height / viewport.zoom + padding;
  return (
    bounds.x + x + bounds.width >= left &&
    bounds.y + y + bounds.height >= top &&
    bounds.x + x <= right &&
    bounds.y + y <= bottom
  );
}

/** Read once after the complete render: includes external captions, tabs, markers and curves. */
export function renderedBounds(element: Element): Bounds | undefined {
  const graphics = element as SVGGraphicsElement;
  if (typeof graphics.getBBox !== "function") return undefined;
  try {
    const { x, y, width, height } = graphics.getBBox();
    return [x, y, width, height].every(Number.isFinite) &&
      width >= 0 &&
      height >= 0 &&
      (width > 0 || height > 0)
      ? { x, y, width, height }
      : undefined;
  } catch {
    // Unmeasurable/unsupported SVG remains rendered.
    return undefined;
  }
}

/**
 * SVG display:none still lays out descendants in Chromium. Keep the complete
 * VDOM/DOM subtree but detach it behind a comment while wholly offscreen.
 * Restore before every ordinary VDOM patch, bounds/export request or release.
 */
export class ViewportCullEntry {
  private placeholder?: Comment;
  constructor(readonly element: Element) {}

  contains(element: Element): boolean {
    return !!this.placeholder?.isConnected && this.element.contains(element);
  }

  show(visible: boolean): void {
    if (visible) {
      if (this.placeholder) {
        this.placeholder.replaceWith(this.element);
        this.placeholder = undefined;
      }
    } else if (!this.placeholder && this.element.isConnected) {
      this.placeholder = this.element.ownerDocument.createComment("offscreen diagram element");
      this.element.replaceWith(this.placeholder);
    }
  }
}

let fontEpoch = 0;
const observedFonts = new WeakSet<FontFaceSet>();
const fontsChanged = () => {
  fontEpoch++;
};

/** No model/view references are retained by these document-lifetime listeners. */
export function sceneFontEpoch(): number | undefined {
  const fonts = typeof document === "undefined" ? undefined : document.fonts;
  if (fonts && !observedFonts.has(fonts)) {
    observedFonts.add(fonts);
    fontEpoch++;
    fonts.addEventListener("loading", fontsChanged);
    fonts.addEventListener("loadingdone", fontsChanged);
    fonts.addEventListener("loadingerror", fontsChanged);
  }
  return fonts?.status === "loading" ? undefined : fontEpoch;
}
