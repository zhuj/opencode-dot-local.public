import "./information-ui.css";
import { isDocumentationUrl } from "../contracts.js";
import type { HelpContent } from "../type-help.js";

type Content = HelpContent | (() => HelpContent);
interface InformationOptions {
  preview?: () => HTMLElement | SVGElement;
  container?: HTMLElement;
}
interface Panel {
  anchor: HTMLElement;
  container: HTMLElement;
  close(restoreFocus?: boolean): void;
}

let transient: Panel | undefined;
let pending: { anchor: HTMLElement; container: HTMLElement; timer: number } | undefined;
let restoringFocus: HTMLElement | undefined;
let nextId = 0;
const pinned = new Map<HTMLElement, Panel>();

function containerFor(anchor: HTMLElement, options?: InformationOptions): HTMLElement {
  return options?.container ?? anchor.closest("dialog") ?? document.body;
}

function cancelPending(anchor?: HTMLElement): void {
  if (!pending || (anchor && pending.anchor !== anchor)) return;
  window.clearTimeout(pending.timer);
  pending = undefined;
}

export function closeTransientInformation(): void {
  cancelPending();
  transient?.close();
}

export function hasPinnedInformation(container: HTMLElement = document.body): boolean {
  return pinned.has(container);
}

/** Call when a modal owner is explicitly closed or its original request is canceled. */
export function disposeInformation(container: HTMLElement): void {
  if (pending?.container === container) cancelPending();
  if (transient?.container === container) transient.close();
  pinned.get(container)?.close();
}

function helpLink(candidate: string): string | undefined {
  const builtInRoute =
    /^\/assets\/modeling-guide\.html#(?:palette|universal|structree|mindmap|dependencies|properties|views|layout)$/;
  if (builtInRoute.test(candidate)) return candidate;
  if (isDocumentationUrl(candidate)) return new URL(candidate).href;
}

function makePanel(
  content: HelpContent,
  options: InformationOptions | undefined,
  persistent: boolean,
): HTMLElement {
  const pane = document.createElement("section");
  pane.id = `information-panel-${++nextId}`;
  pane.className = "information-popover information-panel";
  pane.dataset.pinned = String(persistent);
  pane.setAttribute("role", "dialog");
  const header = document.createElement("header");
  const title = document.createElement("h3");
  title.id = `${pane.id}-title`;
  title.textContent = content.title;
  pane.setAttribute("aria-labelledby", title.id);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "information-close";
  close.setAttribute("aria-label", "Close information");
  close.textContent = "×";
  header.append(title, close);
  pane.append(header);
  if (content.badge) {
    const badge = document.createElement("small");
    badge.className = "information-badge";
    badge.textContent = content.badge;
    pane.append(badge);
  }
  if (content.summary) {
    const summary = document.createElement("p");
    summary.className = "information-summary";
    summary.textContent = content.summary;
    pane.append(summary);
  }
  if (options?.preview) {
    const preview = document.createElement("div");
    preview.className = "information-preview";
    preview.append(options.preview());
    pane.append(preview);
  }
  for (const detail of content.details) {
    const paragraph = document.createElement("p");
    paragraph.textContent = detail;
    pane.append(paragraph);
  }
  const links = document.createElement("ul");
  links.className = "information-links";
  for (const { label, url } of content.links) {
    const href = helpLink(url);
    if (!href) continue;
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link);
    links.append(item);
  }
  if (links.childElementCount > 0) pane.append(links);
  return pane;
}

function anchorBounds(anchor: HTMLElement): DOMRect {
  const box = anchor.getBoundingClientRect();
  const toggle = anchor.nextElementSibling;
  if (!toggle?.classList.contains("information-button")) return box;
  const button = toggle.getBoundingClientRect();
  if (!button.width || !button.height) return box;
  // Leave the neighboring toggle available while the transient panel is open.
  const left = Math.min(box.left, button.left);
  const top = Math.min(box.top, button.top);
  return new DOMRect(
    left,
    top,
    Math.max(box.right, button.right) - left,
    Math.max(box.bottom, button.bottom) - top,
  );
}

function positionPanel(pane: HTMLElement, anchor: DOMRect): void {
  const margin = 8;
  const gap = 7;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const clamp = (value: number, limit: number) => Math.max(margin, Math.min(value, limit - margin));
  pane.style.maxHeight = "";
  const { width, height } = pane.getBoundingClientRect();
  let left = anchor.right + gap;
  let top = anchor.top;
  if (left + width > viewportWidth - margin) {
    left = anchor.left - width - gap;
    if (left < margin) {
      left = anchor.left;
      const below = Math.max(0, viewportHeight - margin - anchor.bottom - gap);
      const above = Math.max(0, anchor.top - gap - margin);
      const openBelow = height <= below || below >= above;
      const available = openBelow ? below : above;
      if (available >= 104 && height > available) pane.style.maxHeight = `${available}px`;
      top = openBelow
        ? anchor.bottom + gap
        : anchor.top - gap - Math.min(height, pane.getBoundingClientRect().height);
    }
  }
  pane.style.left = `${clamp(left, viewportWidth - width)}px`;
  pane.style.top = `${clamp(top, viewportHeight - pane.getBoundingClientRect().height)}px`;
}

function openPanel(
  anchor: HTMLElement,
  content: Content,
  options: InformationOptions | undefined,
  persistent: boolean,
): void {
  const container = containerFor(anchor, options);
  const ownerDialog = container.closest("dialog");
  if (!anchor.isConnected || !container.isConnected || ownerDialog?.open === false) return;
  closeTransientInformation();
  if (persistent) {
    const current = pinned.get(container);
    current?.close();
    if (current?.anchor === anchor) return;
  } else if (pinned.has(container)) return;

  const pane = makePanel(typeof content === "function" ? content() : content, options, persistent);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let anchorBox = anchorBounds(anchor);
  let hideTimer: number | undefined;
  const closeButton = pane.querySelector<HTMLButtonElement>(".information-close")!;
  const focusOwner = () => {
    restoringFocus = anchor;
    anchor.focus({ preventScroll: true });
    restoringFocus = undefined;
  };
  const cancelHide = () => window.clearTimeout(hideTimer);
  const close = (restoreFocus = false) => {
    lifetime.abort();
    observer.disconnect();
    cancelHide();
    if (persistent) {
      pinned.delete(container);
      anchor.setAttribute("aria-expanded", "false");
      anchor.removeAttribute("aria-controls");
    } else transient = undefined;
    pane.remove();
    if (restoreFocus && anchor.isConnected) focusOwner();
  };
  const panel = { anchor, container, close };
  const update = () => {
    if (
      !container.isConnected ||
      ownerDialog?.open === false ||
      (!persistent && !anchor.isConnected)
    ) {
      close();
      return;
    }
    const box = anchorBounds(anchor);
    if (box.width && box.height) anchorBox = box;
    positionPanel(pane, anchorBox);
  };
  // A pinned panel remains readable when a filter or editor redraw replaces its trigger.
  const observer = new MutationObserver(() => {
    if (!container.isConnected || (!persistent && !anchor.isConnected)) close();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  ownerDialog?.addEventListener("close", () => close(), { signal });

  closeButton.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
      close(true);
    },
    { signal },
  );
  if (!persistent) {
    const scheduleHide = () => {
      cancelHide();
      hideTimer = window.setTimeout(() => {
        if (!anchor.matches(":hover, :focus-within") && !pane.matches(":hover, :focus-within"))
          close();
      }, 390);
    };
    pane.addEventListener("pointerenter", cancelHide, { signal });
    pane.addEventListener("focusin", cancelHide, { signal });
    pane.addEventListener("pointerleave", scheduleHide, { signal });
    pane.addEventListener("focusout", scheduleHide, { signal });
    anchor.addEventListener("pointerenter", cancelHide, { signal });
    anchor.addEventListener("pointerleave", scheduleHide, { signal });
    anchor.addEventListener("focusout", scheduleHide, { signal });
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        if (pane.contains(document.activeElement)) {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        } else close();
      },
      { capture: true, signal },
    );
  }
  window.addEventListener("resize", update, { signal });
  window.addEventListener(
    "scroll",
    (event) => {
      if (!(event.target instanceof Node && pane.contains(event.target))) update();
    },
    { capture: true, signal },
  );

  // Manual popovers sit above their own native dialog and have no light-dismiss behavior.
  if (typeof pane.showPopover === "function") pane.setAttribute("popover", "manual");
  container.append(pane);
  if (persistent) {
    pinned.set(container, panel);
    ownerDialog?.addEventListener("cancel", (event) => event.preventDefault(), { signal });
    anchor.setAttribute("aria-expanded", "true");
    anchor.setAttribute("aria-controls", pane.id);
  } else transient = panel;
  pane.showPopover?.();
  update();
  if (persistent) closeButton.focus({ preventScroll: true });
}

/** Attach deferred hover and keyboard-focus help to an existing control. */
export function attachInformation(
  target: HTMLElement,
  content: Content,
  options?: InformationOptions,
): void {
  const show = () => {
    const container = containerFor(target, options);
    if (
      (restoringFocus && target.contains(restoringFocus)) ||
      pending?.anchor === target ||
      transient?.anchor === target ||
      pinned.has(container)
    )
      return;
    cancelPending();
    pending = {
      anchor: target,
      container,
      timer: window.setTimeout(() => {
        pending = undefined;
        openPanel(target, content, options, false);
      }, 350),
    };
  };
  target.addEventListener("pointerenter", (event) => {
    if (!event.buttons && event.pointerType !== "touch") show();
  });
  target.addEventListener("pointerleave", () => {
    if (!target.matches(":focus-within")) cancelPending(target);
  });
  target.addEventListener("focusin", show);
  target.addEventListener("focusout", () => {
    if (!target.matches(":hover")) cancelPending(target);
  });
}

/** Create an independent help control whose panel closes through its toggle or close button. */
export function informationButton(
  content: Content,
  options?: InformationOptions & { label?: string },
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "information-button";
  button.textContent = "?";
  button.setAttribute("aria-label", options?.label ?? "More information");
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    openPanel(button, content, options, true);
  });
  return button;
}

/** Keep short explanations on the heading instead of reserving a paragraph in the form. */
export function sectionHeading(title: string, summary: string, tag: "h2" | "h3" | "legend" = "h3") {
  const heading = document.createElement(tag);
  heading.className = "information-heading";
  heading.setAttribute("aria-label", title);
  const help = { title, summary, details: [], links: [] };
  heading.append(title, informationButton(help, { label: `About ${title}` }));
  attachInformation(heading, help);
  return heading;
}
