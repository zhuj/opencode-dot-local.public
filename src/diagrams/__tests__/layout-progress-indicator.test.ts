import assert from "node:assert/strict";
import test from "node:test";
import { createLayoutProgress } from "../client/layout-progress.js";

// Minimal DOM boundary for lifecycle behavior, not a simulated browser layout.
class Style {
  width = "";
  values = new Map<string, string>();
  priorities = new Map<string, string>();
  getPropertyValue(name: string): string {
    return name === "width" ? this.width : (this.values.get(name) ?? "");
  }
  getPropertyPriority(name: string) {
    return this.priorities.get(name) ?? "";
  }
  setProperty(name: string, value: string, priority = "") {
    this.values.set(name, value);
    this.priorities.set(name, priority);
  }
  removeProperty(name: string) {
    this.values.delete(name);
    this.priorities.delete(name);
    if (name === "width") this.width = "";
  }
}
class ElementStub extends EventTarget {
  style = new Style();
  attributes = new Map<string, string>();
  children: ElementStub[] = [];
  parent?: ElementStub;
  dataset: Record<string, string> = {};
  hidden = false;
  disabled = false;
  className = "";
  textContent = "";
  ownerDocument = dom;
  append(...children: ElementStub[]) {
    for (const child of children) {
      child.remove();
      child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children: ElementStub[]) {
    for (const child of [...this.children]) child.remove();
    this.append(...children);
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = undefined;
    }
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  element(): HTMLElement {
    return this as unknown as HTMLElement;
  }
}
const dom: {
  createElement(): ElementStub;
  defaultView: { getComputedStyle(element: ElementStub): { position: string } };
} = {
  createElement: () => new ElementStub(),
  defaultView: {
    getComputedStyle: (element) => ({
      position: element.style.getPropertyValue("position") || "static",
    }),
  },
};
const find = (root: ElementStub, className: string): ElementStub | undefined =>
  root.className === className
    ? root
    : root.children.map((child) => find(child, className)).find(Boolean);

function withClock(run: (clock: { advance(ms: number): void; pending(): number }) => void): void {
  const set = globalThis.setTimeout,
    clear = globalThis.clearTimeout;
  const pending = new Map<number, { at: number; callback(): void }>();
  let time = 0,
    sequence = 0;
  Reflect.set(globalThis, "setTimeout", (callback: () => void, ms = 0) => {
    const id = ++sequence;
    pending.set(id, { at: time + ms, callback });
    return id;
  });
  Reflect.set(globalThis, "clearTimeout", (id: number) => {
    pending.delete(id);
  });
  try {
    run({
      pending: () => pending.size,
      advance(ms) {
        time += ms;
        for (const [id, timer] of pending)
          if (timer.at <= time) {
            pending.delete(id);
            timer.callback();
          }
      },
    });
  } finally {
    globalThis.setTimeout = set;
    globalThis.clearTimeout = clear;
  }
}

test("the layout indicator shows immediately, survives view redraws and exposes measured progress after three seconds", () =>
  withClock((clock) => {
    const host = new ElementStub(),
      view = new ElementStub();
    host.append(view);
    const progress = createLayoutProgress(host.element(), { label: "Routing connections…" });
    assert.equal(host.getAttribute("aria-busy"), "true");
    assert(find(host, "layout-progress-spinner"));
    assert.equal(find(host, "layout-progress-status")?.getAttribute("role"), "status");
    const track = find(host, "layout-progress-track")!;
    assert.equal(track.getAttribute("aria-label"), "Routing connections…");
    assert.equal(track.getAttribute("aria-valuenow"), null);
    assert.equal(track.hidden, true);
    view.replaceChildren(new ElementStub());
    assert(find(host, "layout-progress-overlay"));
    clock.advance(2999);
    assert.equal(track.hidden, true);
    clock.advance(1);
    assert.equal(track.hidden, false);
    progress.update({ progress: { completed: 4, total: 10 } });
    assert.equal(track.dataset.indeterminate, "false");
    assert.equal(track.getAttribute("aria-valuenow"), "4");
    assert.equal(track.getAttribute("aria-valuemax"), "10");
    assert.equal(find(host, "layout-progress-fill")?.style.width, "40%");
    progress.update({ label: "Preparing layout changes…", progress: null });
    assert.equal(track.dataset.indeterminate, "true");
    assert.equal(track.getAttribute("aria-valuenow"), null);
    progress.finish();
    assert.equal(host.getAttribute("aria-busy"), null);
    assert.equal(clock.pending(), 0);
  }));

test("saving disables cancellation and blocks the view, while disposal removes handlers and restores the host", () =>
  withClock((clock) => {
    const host = new ElementStub();
    host.setAttribute("aria-busy", "false");
    let cancelled = 0;
    const progress = createLayoutProgress(host.element(), {
      label: "Calculating…",
      onCancel: () => {
        cancelled++;
      },
    });
    const overlay = find(host, "layout-progress-overlay")!,
      cancel = find(host, "layout-progress-cancel")!;
    assert.equal(overlay.dataset.cancellable, "true");
    assert.equal(host.style.getPropertyValue("position"), "relative");
    progress.update({ label: "Saving layout…", cancellable: false });
    assert.equal(cancel.disabled, true);
    assert.equal(overlay.dataset.cancellable, "false");
    cancel.dispatchEvent(new Event("click"));
    assert.equal(cancelled, 0);
    progress.update({ cancellable: true });
    cancel.dispatchEvent(new Event("click"));
    cancel.dispatchEvent(new Event("click"));
    assert.equal(cancelled, 1);
    progress.dispose();
    progress.finish();
    progress.update("Late worker message");
    cancel.dispatchEvent(new Event("click"));
    assert.equal(cancelled, 1);
    assert.equal(host.children.length, 0);
    assert.equal(host.getAttribute("aria-busy"), "false");
    assert.equal(host.style.getPropertyValue("position"), "");
    assert.equal(clock.pending(), 0);
  }));

test("replacing a preview retires its timer and stale handle without hiding the new overlay", () =>
  withClock((clock) => {
    const host = new ElementStub();
    host.style.setProperty("position", "absolute", "important");
    host.setAttribute("aria-busy", "true");
    const first = createLayoutProgress(host.element(), { label: "Old preview" });
    const oldTrack = find(host, "layout-progress-track")!;
    const second = createLayoutProgress(host.element(), { label: "New preview" });
    assert.equal(clock.pending(), 1);
    first.finish();
    first.update("Stale preview");
    assert.equal(find(host, "layout-progress-label")?.textContent, "New preview");
    assert.equal(find(host, "layout-progress-cancel"), undefined);
    const newTrack = find(host, "layout-progress-track")!;
    second.dispose();
    clock.advance(3000);
    assert.equal(oldTrack.hidden, true);
    assert.equal(newTrack.hidden, true);
    assert.equal(host.getAttribute("aria-busy"), "true");
    assert.equal(host.style.getPropertyValue("position"), "absolute");
    assert.equal(host.style.getPropertyPriority("position"), "important");
    assert.equal(clock.pending(), 0);
  }));

test("navigation loading is immediate and aborting an old request cannot clear the next view", () =>
  withClock((clock) => {
    const host = new ElementStub(),
      firstRequest = new AbortController(),
      secondRequest = new AbortController();
    const first = createLayoutProgress(host.element(), {
      label: "Loading first model…",
      appearance: "plain",
      delayMs: 0,
      signal: firstRequest.signal,
    });
    assert.equal(find(host, "layout-progress-track")?.hidden, false);
    assert.equal(find(host, "layout-progress-track")?.getAttribute("aria-valuenow"), null);
    assert.equal(find(host, "layout-progress-overlay")?.dataset.appearance, "plain");
    const second = createLayoutProgress(host.element(), {
      label: "Loading second view…",
      appearance: "plain",
      delayMs: 0,
      signal: secondRequest.signal,
    });
    firstRequest.abort();
    first.dispose();
    first.update("Obsolete load completed");
    assert.equal(find(host, "layout-progress-label")?.textContent, "Loading second view…");
    assert.equal(host.getAttribute("aria-busy"), "true");
    const obsolete = createLayoutProgress(host.element(), {
      label: "Already cancelled",
      signal: firstRequest.signal,
    });
    obsolete.dispose();
    assert.equal(find(host, "layout-progress-label")?.textContent, "Loading second view…");
    secondRequest.abort();
    second.update("Late render");
    second.finish();
    assert.equal(host.children.length, 0);
    assert.equal(host.getAttribute("aria-busy"), null);
    assert.equal(clock.pending(), 0);
  }));
