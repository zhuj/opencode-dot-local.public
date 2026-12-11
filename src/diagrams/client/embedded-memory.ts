import { svg } from "@eclipse-glsp/client";
import { h, type VNode } from "snabbdom";
import type { Bounds } from "../contracts.js";
import type { EmbeddedContent } from "../embedded-content/contracts.js";

export type MemoryMarkdownReader = (
  objectId: string,
  checksum: string,
  signal: AbortSignal,
) => Promise<string | undefined>;
export type EmbeddedContentReader = (
  objectId: string,
  version: string,
  signal: AbortSignal,
) => Promise<EmbeddedContent | string | undefined>;
type PreviewState = "loading" | "ready" | "empty" | "unavailable";
interface Preview {
  key: string;
  objectId: string;
  checksum: string;
  controller: AbortController;
  surfaces: Set<HTMLElement>;
  state: PreviewState;
  content?: HTMLElement;
}

/** Canvas-local source reads. Occurrences share a request, never persisted body text. */
export class EmbeddedMemoryPreviews {
  private readonly previews = new Map<string, Preview>();
  private readonly surfaces = new WeakMap<HTMLElement, Preview>();
  private readonly waiting: Preview[] = [];
  private readonly settledWaiters = new Set<{ resolve(): void; reject(error: Error): void }>();
  private active = 0;
  private disposed = false;

  constructor(
    private readonly read: EmbeddedContentReader | undefined,
    private readonly renderMarkdown: (body: string, label: string) => HTMLElement,
  ) {}

  render(
    objectId: string,
    checksum: string,
    label: string,
    bounds: Bounds,
    ink: string,
    kind = "memory",
  ): VNode {
    const surface = h("div", {
      key: JSON.stringify([objectId, checksum]),
      ns: "http://www.w3.org/1999/xhtml",
      attrs: {
        class: `embedded-content-preview${kind === "memory" ? " embedded-memory-preview" : ""}`,
        "aria-label": `${label}: read-only embedded content`,
      },
      style: { color: ink },
      hook: {
        insert: (vnode) => this.mount(vnode.elm as HTMLElement, objectId, checksum),
        update: (_old, vnode) => this.mount(vnode.elm as HTMLElement, objectId, checksum),
        destroy: (vnode) => this.unmount(vnode.elm as HTMLElement),
      },
    });
    return svg(
      "foreignObject",
      {
        ...bounds,
        "data-content-embed": objectId,
        ...(kind === "memory" ? { "data-memory-embed": objectId } : {}),
        "pointer-events": "none",
      },
      surface,
    );
  }

  private mount(surface: HTMLElement, objectId: string, checksum: string): void {
    if (this.disposed) return;
    const key = JSON.stringify([objectId, checksum]);
    if (this.surfaces.get(surface)?.key === key) return;
    this.unmount(surface);
    let preview = this.previews.get(key);
    if (!preview) {
      preview = {
        key,
        objectId,
        checksum,
        controller: new AbortController(),
        surfaces: new Set(),
        state: "loading",
      };
      this.previews.set(key, preview);
      this.waiting.push(preview);
    }
    preview.surfaces.add(surface);
    this.surfaces.set(surface, preview);
    this.paint(surface, preview);
    this.drain();
  }

  private unmount(surface: HTMLElement): void {
    const preview = this.surfaces.get(surface);
    if (!preview) return;
    this.surfaces.delete(surface);
    preview.surfaces.delete(surface);
    if (preview.surfaces.size) return;
    // A VDOM patch can destroy every old surface before inserting its replacements.
    // Retain the shared read through that patch; release only if it stays unowned.
    queueMicrotask(() => {
      if (preview.surfaces.size || this.previews.get(preview.key) !== preview) return;
      preview.controller.abort();
      this.previews.delete(preview.key);
      const queued = this.waiting.indexOf(preview);
      if (queued >= 0) this.waiting.splice(queued, 1);
      this.drain();
    });
  }

  private paint(surface: HTMLElement, preview: Preview): void {
    surface.dataset.state = preview.state;
    surface.setAttribute("aria-busy", String(preview.state === "loading"));
    if (preview.content) surface.replaceChildren(preview.content.cloneNode(true));
    else
      surface.textContent =
        preview.state === "loading"
          ? "Loading embedded content…"
          : preview.state === "empty"
            ? "No embedded content is available. Open the source to add details."
            : "Embedded content unavailable. Open its source, or reopen this preview to retry.";
  }

  private drain(): void {
    // A view can contain many memories. Bound parallel reads and cancel work
    // whose last occurrence was removed, collapsed, or replaced by a new source.
    while (!this.disposed && this.active < 4 && this.waiting.length) {
      const next = this.waiting.findIndex(
        (preview) => !preview.controller.signal.aborted && preview.surfaces.size > 0,
      );
      if (next < 0) break;
      const preview = this.waiting.splice(next, 1)[0]!;
      this.active++;
      void this.load(preview).finally(() => {
        this.active--;
        this.drain();
      });
    }
    if (!this.hasPendingReads()) for (const waiter of this.settledWaiters) waiter.resolve();
  }

  private hasPendingReads(): boolean {
    return (
      this.active > 0 ||
      this.waiting.some(
        (preview) => !preview.controller.signal.aborted && preview.surfaces.size > 0,
      )
    );
  }

  /** Export waits for rendered content, including reads queued behind the concurrency limit. */
  whenSettled(timeoutMs = 10_000): Promise<void> {
    if (this.disposed)
      return Promise.reject(new Error("Embedded previews were disposed before export."));
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0)
      return Promise.reject(new Error("Preview wait timeout must be finite and nonnegative."));
    if (!this.hasPendingReads()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        this.settledWaiters.delete(waiter);
        if (error) reject(error);
        else resolve();
      };
      const waiter = { resolve: () => finish(), reject: (error: Error) => finish(error) };
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              "Embedded content is still loading. Wait for previews to finish and export again.",
            ),
          ),
        timeoutMs,
      );
      this.settledWaiters.add(waiter);
    });
  }

  private async load(preview: Preview): Promise<void> {
    try {
      const body = await this.read?.(preview.objectId, preview.checksum, preview.controller.signal);
      if (
        this.disposed ||
        preview.controller.signal.aborted ||
        this.previews.get(preview.key) !== preview
      )
        return;
      if (body === undefined) preview.state = "unavailable";
      else if (typeof body === "string" ? !body.trim() : !body.sections.length)
        preview.state = "empty";
      else {
        preview.content =
          typeof body === "string"
            ? this.renderMarkdown(body, "Embedded Markdown")
            : embeddedContentElement(body, this.renderMarkdown);
        // The entire preview belongs to its outer node. Inline links/checkboxes
        // must not steal keyboard focus or become separate canvas targets.
        for (const element of preview.content.querySelectorAll<HTMLElement>("a, input"))
          element.tabIndex = -1;
        preview.state = "ready";
      }
    } catch {
      if (this.disposed || preview.controller.signal.aborted) return;
      preview.state = "unavailable";
    }
    for (const surface of preview.surfaces) this.paint(surface, preview);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const preview of this.previews.values()) {
      preview.controller.abort();
      preview.surfaces.clear();
    }
    this.previews.clear();
    this.waiting.length = 0;
    for (const waiter of this.settledWaiters)
      waiter.reject(new Error("Embedded previews were disposed before export."));
  }
}

/** Values are text nodes; only explicitly registered narrative sections use sanitized Markdown. */
export function embeddedContentElement(
  content: EmbeddedContent,
  renderMarkdown: (body: string, label: string) => HTMLElement,
): HTMLElement {
  const root = document.createElement("div");
  root.className = "embedded-content-sections";
  for (const section of content.sections) {
    const wrapper = document.createElement("section");
    wrapper.className = `embedded-content-section embedded-content-${section.kind}`;
    if (section.kind === "notice") {
      wrapper.textContent = section.text;
      root.append(wrapper);
      continue;
    }
    if (section.title) {
      const heading = document.createElement("h3");
      heading.className = "embedded-section-title";
      heading.textContent = section.title;
      if (section.origin && section.origin !== "authored") {
        const origin = document.createElement("span");
        origin.className = "embedded-content-origin";
        origin.textContent = section.origin === "calculated" ? "Calculated" : "Linked";
        heading.append(origin);
      }
      wrapper.append(heading);
    }
    if (section.kind === "markdown")
      wrapper.append(renderMarkdown(section.body, section.title || "Embedded Markdown"));
    else if (section.kind === "facts") {
      const facts = document.createElement("dl");
      for (const row of section.rows) {
        const term = document.createElement("dt"),
          value = document.createElement("dd");
        term.textContent = row.label;
        value.textContent = row.value;
        facts.append(term, value);
      }
      wrapper.append(facts);
    } else {
      const table = document.createElement("table"),
        head = document.createElement("thead"),
        headings = document.createElement("tr");
      for (const title of section.columns) {
        const cell = document.createElement("th");
        cell.textContent = title;
        headings.append(cell);
      }
      head.append(headings);
      table.append(head);
      const body = document.createElement("tbody");
      for (const row of section.rows) {
        const line = document.createElement("tr");
        for (const text of row) {
          const cell = document.createElement("td");
          cell.textContent = text;
          line.append(cell);
        }
        body.append(line);
      }
      table.append(body);
      wrapper.append(table);
      if (section.total && section.total > section.rows.length) {
        const more = document.createElement("p");
        more.className = "embedded-content-notice";
        more.textContent = `+${section.total - section.rows.length} more rows. Open the source to see all ${section.total}.`;
        wrapper.append(more);
      }
    }
    root.append(wrapper);
  }
  return root;
}
