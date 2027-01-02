/** Inline stroke icons in the same 24x24 style as the panel toggles in index.html. */

export function svgIcon(paths: readonly string[]): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export const plusIcon = (): SVGElement => svgIcon(["M12 5v14M5 12h14"]);

export const searchIcon = (): SVGElement =>
  svgIcon(["M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6"]);

export const newWindowIcon = (): SVGElement => svgIcon(["M11 5H5v14h14v-6M14 4h6v6m-8 2 8-8"]);

export const trashIcon = (): SVGElement =>
  svgIcon([
    "M4 7h16",
    "M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2",
    "M6 7l1 12.5A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.5L18 7",
    "M10 11v6M14 11v6",
  ]);

/** Turn an existing button into an icon-only button with a matching label and title. */
export function iconButton(
  target: HTMLButtonElement,
  label: string,
  icon: SVGElement,
  className = "icon-button",
): HTMLButtonElement {
  target.className = className;
  target.replaceChildren(icon);
  target.setAttribute("aria-label", label);
  target.title = label;
  return target;
}
