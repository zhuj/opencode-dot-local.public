import type { ModelDocument, Profile } from "../contracts.js";
import { viewPreview } from "./diagram-preview.js";

/** Historical rendering resolves everything from the captured payload. No live lookup or source evaluation. */
export function historicalCanvas(
  model: ModelDocument,
  profile: Profile,
  preferredViewId?: string,
): HTMLElement {
  const container = document.createElement("section");
  container.className = "evolution-history-canvas";
  container.setAttribute("aria-label", "Captured diagram");
  const views = Object.values(model.views).map((view) => ({ id: view.id, name: view.name }));
  if (model.allLayout) views.push({ id: "@all", name: "All model (captured layout)" });
  if (!views.length) {
    container.textContent = "This capture contains no saved view geometry.";
    return container;
  }
  const controls = document.createElement("div");
  controls.className = "evolution-inline-controls";
  const label = document.createElement("label");
  label.textContent = "Captured view";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Captured view");
  for (const view of views) select.add(new Option(view.name, view.id));
  select.value =
    preferredViewId && views.some((view) => view.id === preferredViewId)
      ? preferredViewId
      : views[0].id;
  label.append(select);
  const surface = document.createElement("div");
  surface.className = "evolution-history-surface";
  surface.tabIndex = 0;
  surface.setAttribute("aria-label", "Read-only captured diagram; scroll to pan when zoomed");
  let zoom = 1;
  const paint = () => {
    surface.replaceChildren(
      viewPreview(model, profile, select.value, undefined, { nodeLimit: 2000, edgeLimit: 4000 }),
    );
    const picture = surface.querySelector<SVGSVGElement>("svg");
    if (picture) {
      picture.style.width = `${zoom * 100}%`;
      picture.style.minHeight = `${260 * zoom}px`;
    }
  };
  for (const [name, step] of [
    ["Zoom out", -0.25],
    ["Zoom in", 0.25],
  ] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button secondary";
    button.textContent = name;
    button.addEventListener("click", () => {
      zoom = Math.max(1, Math.min(4, zoom + step));
      paint();
    });
    controls.append(button);
  }
  controls.prepend(label);
  select.addEventListener("change", () => {
    zoom = 1;
    paint();
  });
  container.append(controls, surface);
  paint();
  return container;
}
