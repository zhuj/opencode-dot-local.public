export type DiagramLabelMode = "auto" | "all";

export const DIAGRAM_LABEL_MODE_KEY = "object-mcp:diagram-labels";

type LabelStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): LabelStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function readDiagramLabelMode(storage = browserStorage()): DiagramLabelMode {
  try {
    return storage?.getItem(DIAGRAM_LABEL_MODE_KEY) === "all" ? "all" : "auto";
  } catch {
    return "auto";
  }
}

let labelMode = readDiagramLabelMode();

export function diagramLabelMode(): DiagramLabelMode {
  return labelMode;
}

/** A browser preference, independent of the shared model and its revision. */
export function setDiagramLabelMode(mode: DiagramLabelMode, storage = browserStorage()): void {
  labelMode = mode;
  try {
    storage?.setItem(DIAGRAM_LABEL_MODE_KEY, mode);
  } catch {
    // Restricted/private storage must not prevent changing the current view.
  }
}

/** Hysteresis prevents tiny wheel/fit changes from repeatedly toggling labels. */
export function simplifyDiagramLabels(
  zoom: number,
  simplified: boolean,
  mode: DiagramLabelMode,
): boolean {
  if (mode === "all" || !Number.isFinite(zoom) || zoom <= 0) return false;
  return zoom < (simplified ? 0.3 : 0.25);
}

/**
 * Keep unreadable text out of SVG layout without recreating it when zooming in.
 * The parent may itself be retained by viewport culling, so a live placeholder
 * in that parent (not global isConnected) establishes ownership. Always restore
 * before the complete renderer patches the original VDOM child sequence.
 */
export class RetainedSvgLabel {
  private placeholder?: Comment;
  constructor(readonly element: Element) {}

  contains(element: Element): boolean {
    return !!this.placeholder?.parentNode && this.element.contains(element);
  }

  show(visible: boolean): void {
    if (visible) {
      if (this.placeholder) {
        this.placeholder.replaceWith(this.element);
        this.placeholder = undefined;
      }
    } else if (!this.placeholder && this.element.parentNode) {
      this.placeholder = this.element.ownerDocument.createComment("diagram label at overview zoom");
      this.element.replaceWith(this.placeholder);
    }
  }
}
