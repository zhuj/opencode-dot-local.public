import {
  type IdentityChoice,
  type IdentityProvider,
  identityDescription,
} from "./identity-picker-model.js";
import "./identity-picker.css";

let sequence = 0;
export interface IdentityPickerOptions {
  title: string;
  description?: string;
  provider: IdentityProvider;
  selected?: IdentityChoice[];
  multiple?: boolean;
  allowEmpty?: boolean;
  actionLabel?: string;
  trigger?: HTMLElement;
}

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  value = "",
  className = "",
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
}

/** A bounded, keyboard-operable picker that never turns a typed label into a new identity. */
export function pickIdentity(
  options: IdentityPickerOptions,
): Promise<IdentityChoice[] | undefined> {
  return new Promise((resolve) => {
    const number = ++sequence,
      id = `identity-picker-${number}`;
    const returnFocus =
      options.trigger ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
    const dialog = node("dialog", "", "identity-picker");
    dialog.id = id;
    dialog.setAttribute("aria-labelledby", `${id}-title`);
    const title = node("h2", options.title);
    title.id = `${id}-title`;
    const help = node(
      "p",
      options.description ?? "Choose an existing object. Search by label, type, owner or ID.",
      "identity-picker-help",
    );
    const search = node("input");
    search.type = "search";
    search.placeholder = "Search labels, types or IDs…";
    search.setAttribute("aria-label", `Search ${options.title.toLowerCase()}`);
    search.autocomplete = "off";
    const status = node("p", "", "identity-picker-status");
    status.setAttribute("role", "status");
    const list = node("div", "", "identity-picker-results");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Matching objects");
    const selection = node("div", "", "identity-picker-selection");
    selection.setAttribute("aria-label", "Selected objects");
    const pages = node("div", "", "identity-picker-pages");
    const previous = node("button", "Previous", "button secondary"),
      next = node("button", "Next", "button secondary");
    const count = node("span");
    pages.append(previous, count, next);
    const footer = node("div", "", "identity-picker-footer");
    const cancel = node("button", "Cancel", "button secondary"),
      apply = node("button", options.actionLabel ?? "Use selection", "button primary");
    footer.append(cancel, apply);
    dialog.append(title, help, search, status, selection, list, pages, footer);
    document.body.append(dialog);
    for (const control of dialog.querySelectorAll("button")) control.type = "button";
    const selected = new Map((options.selected ?? []).map((choice) => [choice.id, choice]));
    let response: Awaited<ReturnType<IdentityProvider>> | undefined,
      request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined,
      finished = false,
      loading = false;
    const end = (result?: IdentityChoice[]) => {
      if (finished) return;
      finished = true;
      request?.abort();
      clearTimeout(timer);
      dialog.close();
      dialog.remove();
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      resolve(result);
    };
    const renderSelection = () => {
      selection.replaceChildren();
      if (options.multiple)
        for (const choice of selected.values()) {
          const remove = node("button", `${choice.label} ×`, "identity-picker-chip");
          remove.type = "button";
          remove.title = identityDescription(choice);
          remove.setAttribute(
            "aria-label",
            `Remove ${choice.label} (${choice.identity ?? choice.id}) from selection`,
          );
          remove.addEventListener("click", () => {
            selected.delete(choice.id);
            renderSelection();
            renderRows();
          });
          selection.append(remove);
        }
      apply.disabled = loading || (!selected.size && !options.allowEmpty);
      apply.textContent = options.multiple
        ? `${options.actionLabel ?? "Use selection"} (${selected.size})`
        : (options.actionLabel ?? "Use selection");
    };
    const renderRows = () => {
      list.replaceChildren();
      for (const choice of response?.items ?? []) {
        const row = node("label", "", "identity-picker-row");
        const input = node("input");
        input.type = options.multiple ? "checkbox" : "radio";
        input.name = id;
        input.value = choice.id;
        input.checked = selected.has(choice.id);
        const description = node("span");
        description.append(
          node("strong", choice.label),
          node("small", identityDescription(choice)),
        );
        row.append(input, description);
        list.append(row);
        input.addEventListener("change", () => {
          if (!options.multiple) selected.clear();
          if (input.checked) selected.set(choice.id, choice);
          else selected.delete(choice.id);
          renderSelection();
        });
        row.addEventListener("keydown", (event) => {
          const controls = [...list.querySelectorAll<HTMLInputElement>("input")];
          const at = controls.indexOf(input);
          const destination =
            event.key === "ArrowDown"
              ? controls[at + 1]
              : event.key === "ArrowUp"
                ? controls[at - 1]
                : undefined;
          if (destination) {
            event.preventDefault();
            destination.focus();
          }
          if (event.key === "Enter" && !apply.disabled) {
            event.preventDefault();
            end([...selected.values()]);
          }
        });
      }
      if (!response?.items.length && !loading)
        list.append(
          node("p", "No matching objects. Try another label or exact ID.", "identity-picker-help"),
        );
    };
    const load = async (offset = 0) => {
      request?.abort();
      const current = new AbortController();
      request = current;
      loading = true;
      status.textContent = "Searching…";
      list.setAttribute("aria-busy", "true");
      previous.disabled = next.disabled = true;
      renderSelection();
      try {
        const page = await options.provider({
          query: search.value.trim(),
          offset,
          limit: 30,
          signal: current.signal,
        });
        if (finished || current.signal.aborted) return;
        response = page;
        loading = false;
        for (const choice of page.items)
          if (selected.has(choice.id)) selected.set(choice.id, choice);
        renderRows();
        renderSelection();
        previous.disabled = page.offset === 0;
        next.disabled = page.offset + page.items.length >= page.total;
        count.textContent = page.total
          ? `${page.offset + 1}–${page.offset + page.items.length} of ${page.total}`
          : "0 objects";
        status.textContent = options.multiple
          ? "Selections are kept when searching or changing pages."
          : "Select an object, then use the selection.";
      } catch (error) {
        if (finished || current.signal.aborted) return;
        loading = false;
        list.replaceChildren();
        status.textContent =
          error instanceof Error ? error.message : "Could not load objects. Try searching again.";
        renderSelection();
      } finally {
        if (!finished && !current.signal.aborted) list.removeAttribute("aria-busy");
      }
    };
    search.addEventListener("input", () => {
      clearTimeout(timer);
      request?.abort();
      timer = setTimeout(() => void load(), 180);
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        clearTimeout(timer);
        void load();
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        list.querySelector<HTMLInputElement>("input")?.focus();
      }
    });
    previous.addEventListener("click", () => void load(Math.max(0, (response?.offset ?? 0) - 30)));
    next.addEventListener("click", () => void load((response?.offset ?? 0) + 30));
    cancel.addEventListener("click", () => end());
    apply.addEventListener("click", () => {
      if (!apply.disabled) end([...selected.values()]);
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end();
    });
    dialog.addEventListener("close", () => end());
    dialog.showModal();
    search.focus();
    void load();
  });
}
