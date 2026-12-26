import { afterEach, describe, expect, test } from "bun:test";
import { confirmAction } from "./confirm-dialog.js";

/** Minimal DOM fake: just enough for confirm-dialog's element/dialog surface. */
class FakeElement {
  readonly children: FakeElement[] = [];
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<(event: never) => void>>();
  parent: FakeElement | undefined;
  textContent = "";
  className = "";
  type = "";
  id = "";
  open = false;
  focusCalls = 0;
  constructor(readonly tagName: string) {}
  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  remove(): void {
    const parent = this.parent;
    if (parent) parent.children.splice(parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  addEventListener(type: string, handler: (event: never) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(handler);
    this.listeners.set(type, list);
  }
  dispatch(type: string, event: unknown = { preventDefault() {} }): void {
    for (const handler of this.listeners.get(type) ?? []) handler(event as never);
  }
  showModal(): void {
    this.open = true;
  }
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.dispatch("close");
  }
  focus(): void {
    this.focusCalls += 1;
    fakeDocument.activeElement = this;
  }
  get isConnected(): boolean {
    let node: FakeElement | undefined = this;
    while (node.parent) node = node.parent;
    return node === fakeDocument.body || node === fakeDocument.documentElement;
  }
}

const fakeDocument = {
  body: new FakeElement("body"),
  documentElement: new FakeElement("html"),
  activeElement: undefined as FakeElement | undefined,
  createElement(tag: string): FakeElement {
    return new FakeElement(tag);
  },
};

function install() {
  fakeDocument.body = new FakeElement("body");
  fakeDocument.documentElement = new FakeElement("html");
  fakeDocument.activeElement = undefined;
  const globals = globalThis as Record<string, unknown>;
  globals.document = fakeDocument;
  globals.HTMLElement = FakeElement;
  globals.SVGElement = FakeElement;
}
afterEach(() => {
  const globals = globalThis as Record<string, unknown>;
  delete globals.document;
  delete globals.HTMLElement;
  delete globals.SVGElement;
});

function byTestId(root: FakeElement, testid: string): FakeElement | undefined {
  if (root.dataset.testid === testid) return root;
  for (const child of root.children) {
    const found = byTestId(child, testid);
    if (found) return found;
  }
  return undefined;
}

async function openConfirm(danger = false) {
  install();
  const prior = fakeDocument.createElement("button");
  fakeDocument.body.append(prior);
  fakeDocument.activeElement = prior;
  const promise = confirmAction({
    title: "Delete?",
    message: "Really delete?",
    confirmLabel: "Delete",
    danger,
  });
  const dialog = fakeDocument.body.children.at(-1)!;
  return { promise, dialog, prior };
}

describe("confirmAction", () => {
  test("explicit confirm resolves true, removes the dialog, and restores focus", async () => {
    const { promise, dialog, prior } = await openConfirm();
    expect(dialog.open).toBe(true);
    byTestId(dialog, "confirm-action-confirm")!.dispatch("click");
    await expect(promise).resolves.toBe(true);
    expect(fakeDocument.body.children).not.toContain(dialog);
    expect(prior.focusCalls).toBeGreaterThan(0);
    expect(fakeDocument.activeElement).toBe(prior);
  });

  test("cancel, Esc, and backdrop all resolve false", async () => {
    const cancelled = await openConfirm();
    byTestId(cancelled.dialog, "confirm-action-cancel")!.dispatch("click");
    await expect(cancelled.promise).resolves.toBe(false);

    const escaped = await openConfirm();
    escaped.dialog.dispatch("cancel", { preventDefault() {} });
    await expect(escaped.promise).resolves.toBe(false);

    const backdrop = await openConfirm();
    backdrop.dialog.dispatch("click", { target: backdrop.dialog });
    await expect(backdrop.promise).resolves.toBe(false);
  });

  test("a second concurrent request resolves false instead of stacking", async () => {
    const first = await openConfirm();
    await expect(
      confirmAction({ title: "Again?", message: "Second", confirmLabel: "OK" }),
    ).resolves.toBe(false);
    byTestId(first.dialog, "confirm-action-cancel")!.dispatch("click");
    await expect(first.promise).resolves.toBe(false);
  });

  test("DIA-08: a showModal failure settles false and does not strand the singleton", async () => {
    install();
    const original = FakeElement.prototype.showModal;
    (FakeElement.prototype as unknown as { showModal: () => void }).showModal = () => {
      throw new Error("modal unavailable");
    };
    try {
      await expect(confirmAction({ title: "T", message: "M", confirmLabel: "OK" })).resolves.toBe(
        false,
      );
    } finally {
      (FakeElement.prototype as unknown as { showModal: () => void }).showModal = original;
    }
    const { promise, dialog } = await openConfirm();
    byTestId(dialog, "confirm-action-cancel")!.dispatch("click");
    await expect(promise).resolves.toBe(false);
  });

  test("danger confirms focus Cancel first", async () => {
    const { promise, dialog } = await openConfirm(true);
    expect(fakeDocument.activeElement).toBe(byTestId(dialog, "confirm-action-cancel"));
    byTestId(dialog, "confirm-action-cancel")!.dispatch("click");
    await expect(promise).resolves.toBe(false);
  });
});
