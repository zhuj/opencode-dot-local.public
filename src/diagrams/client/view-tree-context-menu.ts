import type { EditorAction } from "./editor-actions.js";

export interface ViewTreeMenuOptions {
  x: number;
  y: number;
  returnFocus: HTMLElement;
  resolveReturnFocus?(): HTMLElement | undefined;
  title: string;
  invoke(id: string): void;
}

export type ViewTreeMenuOpener = (
  items: EditorAction[],
  options: ViewTreeMenuOptions,
) => () => void;

interface ViewTreeMenuContext {
  identity(): string;
  name(viewId: string): string | undefined;
  actions(viewId: string): EditorAction[];
  openMenu: ViewTreeMenuOpener;
  notify(message: string): void;
  report(error: unknown): void;
}

/** Tree navigation stays local; only an explicit Open command changes the active view. */
export class ViewTreeContextMenu {
  private current?: { identity: string; openedAt: number; close(): void };

  constructor(
    private readonly host: HTMLElement,
    private readonly ctx: ViewTreeMenuContext,
  ) {
    host.addEventListener("contextmenu", (event) => {
      const item = this.item(event.target);
      if (!item) return;
      this.open(event, item, event.clientX, event.clientY);
    });
    host.addEventListener("keydown", (event) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing
      )
        return;
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      const item = this.item(event.target);
      if (!item) return;
      const bounds =
        item.querySelector(".view-tree-row")?.getBoundingClientRect() ??
        item.getBoundingClientRect();
      this.open(event, item, bounds.left + 16, bounds.bottom + 4);
    });
    // A scrolled tree no longer anchors the menu at the row the user invoked.
    // Scrolling the menu itself must remain possible on a small viewport.
    window.addEventListener(
      "scroll",
      (event) => {
        if (event.target instanceof Element && event.target.closest('[role="menu"]')) return;
        // A row may have scrolled into view before its pointer/keyboard gesture.
        // That earlier scroll event can be delivered after the menu has opened.
        if (this.current && event.timeStamp <= this.current.openedAt) return;
        this.close();
      },
      { capture: true, passive: true },
    );
  }

  decorate(item: HTMLElement): void {
    item.setAttribute("aria-haspopup", "menu");
    item.setAttribute("aria-controls", "canvas-context-menu");
    item.setAttribute("aria-description", "Right-click or press Shift+F10 for view actions.");
    const row = item.querySelector(".view-tree-row"),
      id = item.dataset.treeViewId;
    if (!row || !id || row.querySelector(".view-tree-menu-trigger")) return;
    const name = this.ctx.name(id) ?? "view";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.tabIndex = -1;
    trigger.className = "view-tree-menu-trigger";
    trigger.textContent = "⋯";
    trigger.setAttribute("aria-label", `Actions for ${name}`);
    trigger.title = `Actions for ${name}`;
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-controls", "canvas-context-menu");
    trigger.addEventListener("click", (event) => {
      const bounds = trigger.getBoundingClientRect();
      this.open(event, item, bounds.left, bounds.bottom + 4);
    });
    row.append(trigger);
  }

  refresh(): void {
    if (this.current && this.current.identity !== this.ctx.identity()) this.close();
  }

  close(): void {
    const current = this.current;
    this.current = undefined;
    current?.close();
  }

  private item(target: EventTarget | null): HTMLElement | undefined {
    const item =
      target instanceof Element ? target.closest<HTMLElement>("[data-tree-view-id]") : null;
    return item && this.host.contains(item) ? item : undefined;
  }

  private open(event: MouseEvent | KeyboardEvent, item: HTMLElement, x: number, y: number): void {
    const viewId = item.dataset.treeViewId;
    if (!viewId) return;
    const title = this.ctx.name(viewId),
      items = this.ctx.actions(viewId);
    if (!title || !items.length) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
    item.focus({ preventScroll: true });
    const identity = this.ctx.identity();
    const close = this.ctx.openMenu(items, {
      x,
      y,
      returnFocus: item,
      title,
      resolveReturnFocus: () => {
        const target =
          identity === this.ctx.identity()
            ? this.host.querySelector<HTMLElement>(`[data-tree-view-id="${CSS.escape(viewId)}"]`)
            : undefined;
        return (
          target ??
          this.host.querySelector<HTMLElement>('[data-tree-view-id][aria-selected="true"]') ??
          undefined
        );
      },
      invoke: (id) => {
        this.current = undefined;
        if (identity !== this.ctx.identity() || !this.ctx.name(viewId)) {
          this.ctx.notify("The view changed. Reopen its menu before choosing an action.");
          return;
        }
        // Availability is checked again at activation, not captured from a stale menu.
        const action = this.ctx.actions(viewId).find((action) => action.id === id);
        if (!action || action.disabled) {
          this.ctx.notify(action?.description ?? "This view action is no longer available.");
          return;
        }
        try {
          void Promise.resolve(action.run()).catch(this.ctx.report);
        } catch (error) {
          this.ctx.report(error);
        }
      },
    });
    this.current = { identity, openedAt: event.timeStamp, close };
  }
}
