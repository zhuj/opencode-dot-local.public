import type { NodeShape, SlotDisplay } from "../contracts.js";

/** Keep the control inside shaped node bodies as well as rectangular cards. */
export function slotToggleBounds(
  width: number,
  height: number,
  shape: NodeShape,
): { x: number; y: number; size: number } {
  const shaped = shape === "diamond" || shape === "ellipse" || shape === "junction";
  const size = Math.min(
    18,
    width / 3,
    height / 3,
    ...(shaped ? [Math.min(width, height) * 0.22] : []),
  );
  if (shape === "diamond") return { x: width * 0.6 - size / 2, y: height * 0.4 - size / 2, size };
  if (shape === "junction") {
    const radius = Math.min(width, height) / 2;
    return {
      x: width / 2 + radius * 0.44 - size / 2,
      y: height / 2 - radius * 0.44 - size / 2,
      size,
    };
  }
  if (shape === "ellipse") return { x: width * 0.72 - size / 2, y: height * 0.28 - size / 2, size };
  return { x: Math.max(2, width - size - 5), y: Math.min(5, (height - size) / 2), size };
}

/** Own toggle events before GLSP selection, gestures, or label editing see them. */
export function installSlotToggles(
  mount: HTMLElement,
  options: {
    enabled(): boolean;
    toggle(occurrenceId: string, display: SlotDisplay): void;
  },
): () => void {
  const lifetime = new AbortController();
  const own = (event: Event): SVGElement | undefined => {
    const target =
      event.target instanceof Element
        ? event.target.closest<SVGElement>("[data-slot-toggle]")
        : null;
    if (!target || !mount.contains(target)) return undefined;
    event.preventDefault();
    event.stopImmediatePropagation();
    return target;
  };
  const activate = (target: SVGElement): void => {
    const occurrenceId = target.dataset.slotToggle;
    if (!options.enabled() || !occurrenceId) return;
    options.toggle(
      occurrenceId,
      target.getAttribute("aria-expanded") === "true" ? "collapsed" : "expanded",
    );
  };
  const captured = { capture: true, signal: lifetime.signal };
  for (const kind of [
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "dblclick",
    "contextmenu",
  ]) {
    mount.addEventListener(
      kind,
      (event) => {
        const target = own(event);
        if (target && event.type === "pointerdown") target.focus({ preventScroll: true });
      },
      captured,
    );
  }
  mount.addEventListener(
    "click",
    (event) => {
      const target = own(event);
      if (target && event.detail < 2) activate(target);
    },
    captured,
  );
  mount.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = own(event);
      if (target && !event.repeat) activate(target);
    },
    captured,
  );
  mount.addEventListener(
    "keyup",
    (event) => {
      if (event.key === "Enter" || event.key === " ") own(event);
    },
    captured,
  );
  return () => lifetime.abort();
}
