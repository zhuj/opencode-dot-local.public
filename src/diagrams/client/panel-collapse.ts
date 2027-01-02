/**
 * Shared collapse/expand chrome for a collapsible panel.
 *
 * The inspector, the agent panel, and each left-sidebar section render the
 * same affordance: a chevron header toggle at the very left of the panel
 * header (before the title) and, while collapsed in a rail, a clickable
 * rail toggle made of the same chevron plus the panel's vertical text
 * label. This class owns only that button chrome and its aria sync; layout
 * state, persistence, sizing, and rail relocation stay with the panel
 * owners.
 */

/** Which of the two toggles a click came from. */
export type PanelToggleSource = "header" | "rail";
export interface PanelCollapseControlOptions {
  /** Display name shown in the rail, e.g. "Inspector" or "Agent". */
  readonly label: string;
  /** Id of the controlled body element (`aria-controls`). */
  readonly controlsId: string;
  /** Invoked exactly once per click on either toggle, with its source. */
  readonly onToggle: (source: PanelToggleSource) => void;
  /**
   * `data-right-rail-toggle` key for the rail toggle. Defaults to the
   * lowercased label; sections pass their stable section key so a dynamic
   * display label does not change the rail identity.
   */
  readonly railKey?: string;
  /** Adopt an existing header toggle element instead of creating one. */
  readonly headerToggle?: HTMLButtonElement;
  /** Adopt an existing rail toggle element instead of creating one. */
  readonly railToggle?: HTMLButtonElement;
}

function chevronIcon(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "m10 6 6 6-6 6");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function ensureIcon(button: HTMLButtonElement): void {
  if (!button.querySelector("svg")) button.prepend(chevronIcon());
}

function ensureRailLabel(button: HTMLButtonElement, label: string): HTMLSpanElement {
  const existing = button.querySelector<HTMLSpanElement>(".panel-rail-label");
  if (existing) {
    existing.textContent = label;
    return existing;
  }
  const span = document.createElement("span");
  span.className = "panel-rail-label right-panel-rail-label";
  span.textContent = label;
  span.setAttribute("aria-hidden", "true");
  button.append(span);
  return span;
}

function createToggle(className: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.append(chevronIcon());
  return button;
}

export class PanelCollapseControl {
  readonly headerToggle: HTMLButtonElement;
  readonly railToggle: HTMLButtonElement;
  #label: string;
  readonly #events = new AbortController();

  constructor(options: PanelCollapseControlOptions) {
    this.#label = options.label;
    this.headerToggle = options.headerToggle ?? createToggle("icon-button panel-toggle");
    this.railToggle =
      options.railToggle ?? createToggle("icon-button panel-toggle panel-rail-toggle");

    this.headerToggle.classList.add("icon-button", "panel-toggle");
    ensureIcon(this.headerToggle);
    this.railToggle.classList.add("icon-button", "panel-toggle", "panel-rail-toggle");
    ensureIcon(this.railToggle);
    ensureRailLabel(this.railToggle, options.label);
    this.railToggle.dataset.rightRailToggle = (options.railKey ?? options.label)
      .trim()
      .toLowerCase();

    this.headerToggle.setAttribute("aria-controls", options.controlsId);
    this.headerToggle.addEventListener("click", () => options.onToggle("header"), {
      signal: this.#events.signal,
    });
    this.railToggle.setAttribute("aria-controls", options.controlsId);
    this.railToggle.addEventListener("click", () => options.onToggle("rail"), {
      signal: this.#events.signal,
    });
  }

  /** Sync `aria-expanded`, label, and title on both toggles for a collapsed panel. */
  sync(collapsed: boolean): void {
    const name = `${collapsed ? "Expand" : "Collapse"} ${this.#label.trim().toLowerCase()} panel`;
    this.headerToggle.setAttribute("aria-expanded", String(!collapsed));
    this.headerToggle.setAttribute("aria-label", name);
    this.headerToggle.title = name;
    this.railToggle.setAttribute("aria-expanded", String(!collapsed));
    this.railToggle.setAttribute("aria-label", name);
    this.railToggle.title = name;
  }

  /**
   * Replace the display label (rail text and the name used by `sync`) for
   * panels whose title is dynamic, e.g. Models/Storages. The rail key set
   * at construction is intentionally left unchanged.
   */
  setLabel(label: string): void {
    this.#label = label;
    ensureRailLabel(this.railToggle, label);
  }

  /** Detach the click handlers owned by this control. */
  dispose(): void {
    this.#events.abort();
  }
}
