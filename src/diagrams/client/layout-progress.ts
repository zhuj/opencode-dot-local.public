import "./layout-progress.css";

export interface LayoutProgressOptions {
  label: string;
  onCancel?: () => void;
  delayMs?: number;
  /** A borderless indicator for opening models/views; layouts retain their card. */
  appearance?: "card" | "plain";
  /** Retire only this activity when its navigation is cancelled or replaced. */
  signal?: AbortSignal;
}

export interface LayoutProgressUpdate {
  label?: string;
  /** Actual worker counts only. Omit a value, or pass null, for indeterminate progress. */
  progress?: { completed: number; total: number } | null;
  /** Set false before saving: cancellation cannot undo a commit already in progress. */
  cancellable?: boolean;
}

export interface LayoutProgress {
  update(value: string | LayoutProgressUpdate): void;
  finish(): void;
  dispose(): void;
}

const active = new WeakMap<HTMLElement, LayoutProgress>();

/**
 * Pass the stable wrapper around the rendered view, not the element whose
 * children the renderer replaces. The overlay is a sibling of that content.
 */
export function createLayoutProgress(
  host: HTMLElement,
  options: LayoutProgressOptions,
): LayoutProgress {
  if (options.signal?.aborted) return { update() {}, finish() {}, dispose() {} };
  active.get(host)?.dispose();
  const document = host.ownerDocument;
  const element = (tag: "div" | "span" | "button", className: string) => {
    const item = document.createElement(tag);
    item.className = className;
    return item;
  };
  const previousBusy = host.getAttribute("aria-busy");
  const previousPosition = host.style.getPropertyValue("position");
  const previousPriority = host.style.getPropertyPriority("position");
  const positionChanged = document.defaultView?.getComputedStyle(host).position === "static";
  if (positionChanged) host.style.setProperty("position", "relative");
  host.setAttribute("aria-busy", "true");

  const overlay = element("div", "layout-progress-overlay");
  overlay.dataset.cancellable = "true";
  overlay.dataset.appearance = options.appearance ?? "card";
  const content = element("div", "layout-progress-content");
  const status = element("div", "layout-progress-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  const spinner = element("span", "layout-progress-spinner");
  spinner.setAttribute("aria-hidden", "true");
  const label = element("span", "layout-progress-label");
  const track = element("div", "layout-progress-track");
  track.hidden = true;
  track.setAttribute("role", "progressbar");
  track.dataset.indeterminate = "true";
  const fill = element("span", "layout-progress-fill");
  track.append(fill);
  status.append(spinner, label);
  content.append(status, track);
  overlay.append(content);

  let closed = false;
  let cancellable = true;
  let cancelRequested = false;
  const cancel = options.onCancel ? document.createElement("button") : undefined;
  const requestCancel = () => {
    if (closed || !cancellable || cancelRequested) return;
    cancelRequested = true;
    if (cancel) cancel.disabled = true;
    setLabel("Cancelling layout…");
    options.onCancel?.();
  };
  if (cancel) {
    cancel.type = "button";
    cancel.className = "layout-progress-cancel";
    cancel.textContent = "Cancel";
    cancel.setAttribute("aria-label", "Cancel layout calculation");
    cancel.addEventListener("click", requestCancel);
    content.append(cancel);
  }
  function setLabel(value: string): void {
    label.textContent = value.trim() || "Calculating layout…";
    track.setAttribute("aria-label", label.textContent);
  }
  setLabel(options.label);
  host.append(overlay);
  const delay =
    options.delayMs !== undefined && Number.isFinite(options.delayMs)
      ? Math.max(0, options.delayMs)
      : 3000;
  track.hidden = delay > 0;
  const timer =
    delay > 0
      ? setTimeout(() => {
          if (!closed) track.hidden = false;
        }, delay)
      : undefined;

  const dispose = () => {
    if (closed) return;
    closed = true;
    if (timer !== undefined) clearTimeout(timer);
    options.signal?.removeEventListener("abort", dispose);
    cancel?.removeEventListener("click", requestCancel);
    overlay.remove();
    if (host.getAttribute("aria-busy") === "true") {
      if (previousBusy === null) host.removeAttribute("aria-busy");
      else host.setAttribute("aria-busy", previousBusy);
    }
    if (
      positionChanged &&
      host.style.getPropertyValue("position") === "relative" &&
      !host.style.getPropertyPriority("position")
    ) {
      if (previousPosition) host.style.setProperty("position", previousPosition, previousPriority);
      else host.style.removeProperty("position");
    }
    if (active.get(host) === handle) active.delete(host);
  };
  const handle: LayoutProgress = {
    update(value) {
      if (closed) return;
      if (typeof value === "string") {
        setLabel(value);
        return;
      }
      if (value.label !== undefined) setLabel(value.label);
      if (value.cancellable !== undefined) {
        cancellable = value.cancellable;
        overlay.dataset.cancellable = String(cancellable);
        if (cancel) cancel.disabled = !cancellable || cancelRequested;
      }
      if (value.progress !== undefined) {
        const progress = value.progress;
        const determinate =
          progress &&
          Number.isFinite(progress.completed) &&
          Number.isFinite(progress.total) &&
          progress.completed >= 0 &&
          progress.total > 0;
        track.dataset.indeterminate = determinate ? "false" : "true";
        if (determinate) {
          const completed = Math.min(progress.completed, progress.total);
          track.setAttribute("aria-valuemin", "0");
          track.setAttribute("aria-valuemax", String(progress.total));
          track.setAttribute("aria-valuenow", String(completed));
          fill.style.width = `${(completed / progress.total) * 100}%`;
        } else {
          for (const name of ["aria-valuemin", "aria-valuemax", "aria-valuenow"])
            track.removeAttribute(name);
          fill.style.removeProperty("width");
        }
      }
    },
    finish: dispose,
    dispose,
  };
  active.set(host, handle);
  options.signal?.addEventListener("abort", dispose, { once: true });
  return handle;
}
