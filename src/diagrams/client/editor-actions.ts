import "./editor-actions.css";

export interface EditorAction {
  id: string;
  label: string;
  group: string;
  run(): void | Promise<unknown>;
  disabled?: boolean;
  description?: string;
  keywords?: string;
  shortcut?: string;
  danger?: boolean;
}

/** Shared by the command search and contextual menus; names and handlers have one owner. */
export function matchingEditorActions(actions: EditorAction[], query: string): EditorAction[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return actions.filter((action) => {
    const title = `${action.label} ${action.group} ${action.keywords ?? ""}`.toLocaleLowerCase();
    return words.every((word) => title.includes(word));
  });
}

export class EditorActionsDialog {
  private readonly dialog = document.createElement("dialog");
  private readonly input = document.createElement("input");
  private readonly results = document.createElement("div");
  private readonly scope = document.createElement("p");
  private readonly status = document.createElement("p");
  private returnFocus?: HTMLElement | SVGElement;
  private signature = "";
  private pendingAction?: { id: string; identity: string };

  constructor(
    private readonly context: {
      actions(): EditorAction[];
      scope(): string;
      identity(): string;
      invoke(id: string): void;
    },
  ) {
    this.dialog.id = "editor-actions-dialog";
    this.dialog.className = "editor-actions-dialog";
    this.dialog.setAttribute("aria-labelledby", "editor-actions-title");
    this.dialog.setAttribute("aria-describedby", "editor-actions-scope");
    const heading = document.createElement("header");
    const title = document.createElement("h2");
    title.id = "editor-actions-title";
    title.textContent = "Actions";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "icon-button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close actions");
    close.addEventListener("click", () => this.close());
    heading.append(title, close);
    this.scope.id = "editor-actions-scope";
    this.scope.className = "editor-actions-scope";
    this.input.type = "search";
    this.input.placeholder = "Search actions… e.g. align, neighbors, routes";
    this.input.setAttribute("aria-label", "Search diagram actions");
    this.input.autocomplete = "off";
    this.input.setAttribute("aria-controls", "editor-action-results");
    this.results.id = "editor-action-results";
    this.results.className = "editor-action-results";
    this.status.className = "editor-action-status";
    this.status.setAttribute("role", "status");
    const footer = document.createElement("footer");
    footer.textContent = "↑ ↓ to browse · Enter to run · Esc to close";
    this.dialog.append(heading, this.scope, this.input, this.status, this.results, footer);
    document.body.append(this.dialog);
    this.input.addEventListener("input", () => this.render());
    this.dialog.addEventListener("close", () => {
      if (this.dialog.open) return;
      const pending = this.pendingAction;
      this.pendingAction = undefined;
      if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
      // Native close is queued. Start an action only after returning focus, so
      // an inline editor or newly focused Find control keeps its own focus.
      if (pending && pending.identity === this.context.identity()) this.context.invoke(pending.id);
    });
    this.dialog.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.close();
        return;
      }
      const buttons = [
        ...this.results.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      ];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      let target: HTMLButtonElement | undefined;
      if (event.key === "ArrowDown") target = buttons[(index + 1) % buttons.length];
      else if (event.key === "ArrowUp")
        target =
          buttons[index < 0 ? buttons.length - 1 : (index + buttons.length - 1) % buttons.length];
      else if (event.target !== this.input && event.key === "Home") target = buttons[0];
      else if (event.target !== this.input && event.key === "End") target = buttons.at(-1);
      if (target) {
        event.preventDefault();
        target.focus();
        return;
      }
      if (event.target === this.input && event.key === "Enter") {
        event.preventDefault();
        buttons[0]?.click();
      }
      if (
        event.target !== this.input &&
        event.key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key !== " "
      ) {
        event.preventDefault();
        this.input.value += event.key;
        this.input.focus();
        this.render();
      }
    });
  }

  get open(): boolean {
    return this.dialog.open;
  }
  show(query = "", returnFocus?: HTMLElement | SVGElement): void {
    this.pendingAction = undefined;
    const active = returnFocus ?? document.activeElement;
    if (active instanceof HTMLElement || active instanceof SVGElement) this.returnFocus = active;
    this.input.value = query;
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    this.input.focus();
    this.input.select();
  }
  close(): void {
    this.pendingAction = undefined;
    if (this.dialog.open) this.dialog.close();
  }
  refresh(): void {
    if (this.dialog.open) this.render();
  }

  private render(): void {
    const actions = matchingEditorActions(this.context.actions(), this.input.value);
    const scope = this.context.scope();
    const signature = JSON.stringify([
      scope,
      this.input.value,
      actions.map(({ id, label, description, disabled, shortcut }) => [
        id,
        label,
        description,
        disabled,
        shortcut,
      ]),
    ]);
    if (signature === this.signature) return;
    this.signature = signature;
    const focusedId =
      document.activeElement instanceof HTMLElement && this.results.contains(document.activeElement)
        ? document.activeElement.dataset.actionId
        : undefined;
    this.scope.textContent = scope;
    this.results.replaceChildren();
    this.status.textContent = actions.length
      ? `${actions.length} action${actions.length === 1 ? "" : "s"}`
      : "No matching actions. Try a shorter name.";
    const groups = new Map<string, HTMLElement>();
    for (const action of actions) {
      let group = groups.get(action.group);
      if (!group) {
        group = document.createElement("section");
        group.setAttribute("aria-label", action.group);
        const heading = document.createElement("h3");
        heading.textContent = action.group;
        group.append(heading);
        groups.set(action.group, group);
        this.results.append(group);
      }
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.actionId = action.id;
      button.disabled = !!action.disabled;
      button.classList.toggle("destructive", !!action.danger);
      const label = document.createElement("span");
      label.textContent = action.label;
      const details = document.createElement("span");
      details.className = "editor-action-copy";
      details.append(label);
      if (action.description) {
        const description = document.createElement("small");
        description.textContent = action.description;
        details.append(description);
      }
      button.append(details);
      if (action.shortcut) {
        const shortcut = document.createElement("kbd");
        shortcut.textContent = action.shortcut;
        button.append(shortcut);
      }
      button.addEventListener("click", () => {
        this.pendingAction = { id: action.id, identity: this.context.identity() };
        this.dialog.close();
      });
      group.append(button);
    }
    if (focusedId) {
      const target = [
        ...this.results.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      ].find((button) => button.dataset.actionId === focusedId);
      (target ?? this.input).focus({ preventScroll: true });
    }
  }
}
