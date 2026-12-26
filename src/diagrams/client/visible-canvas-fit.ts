interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface FitViewport {
  scroll: { x: number; y: number };
  zoom: number;
}

/** Choose the unobscured rectangle that gives this diagram the largest readable scale. */
export function visibleCanvasFit(
  bounds: Rectangle,
  canvas: Rectangle,
  obstruction: Rectangle,
  padding = 52,
  maxZoom = 1,
): FitViewport | undefined {
  if (
    ![
      ...Object.values(bounds),
      ...Object.values(canvas),
      ...Object.values(obstruction),
      padding,
      maxZoom,
    ].every(Number.isFinite) ||
    canvas.width <= 0 ||
    canvas.height <= 0 ||
    bounds.width < 0 ||
    bounds.height < 0 ||
    padding < 0 ||
    maxZoom <= 0
  )
    return;
  const left = Math.max(0, obstruction.x),
    top = Math.max(0, obstruction.y);
  const right = Math.min(canvas.width, obstruction.x + obstruction.width),
    bottom = Math.min(canvas.height, obstruction.y + obstruction.height);
  const full = { x: 0, y: 0, width: canvas.width, height: canvas.height };
  const candidates =
    right <= left || bottom <= top
      ? [full]
      : [
          { ...full, width: left - 12 },
          { ...full, x: right + 12, width: canvas.width - right - 12 },
          { ...full, height: top - 12 },
          { ...full, y: bottom + 12, height: canvas.height - bottom - 12 },
        ];
  let best: { area: Rectangle; zoom: number } | undefined;
  for (const area of candidates) {
    if (area.width < 96 || area.height < 96) continue;
    const zoom = Math.min(
      area.width / (bounds.width + padding * 2),
      area.height / (bounds.height + padding * 2),
      maxZoom,
    );
    if (!Number.isFinite(zoom) || zoom <= 0) continue;
    if (
      !best ||
      zoom > best.zoom ||
      (zoom === best.zoom && area.width * area.height > best.area.width * best.area.height)
    )
      best = { area, zoom };
  }
  if (!best) return;
  return {
    zoom: best.zoom,
    scroll: {
      x: bounds.x + bounds.width / 2 - (best.area.x + best.area.width / 2) / best.zoom,
      y: bounds.y + bounds.height / 2 - (best.area.y + best.area.height / 2) / best.zoom,
    },
  };
}
