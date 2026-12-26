import {
  matchingSelectOptions,
  type NamedSelectOption,
  readSelectOptions,
} from "./select-option-model.js";
import "./searchable-select.css";

const enhanced = new WeakSet<HTMLSelectElement>();
let sequence = 0;
let dismissActive: (() => void) | undefined;

function nameOf(select: HTMLSelectElement): string {
  const labelled = select
    .getAttribute("aria-labelledby")
    ?.split(/\s+/)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();
  const labels = [...(select.labels ?? [])]
    .map((label) => {
      const copy = label.cloneNode(true) as HTMLLabelElement;
      for (const control of copy.querySelectorAll(
        'select, input, textarea, button, [aria-hidden="true"]',
      ))
        control.remove();
      return copy.textContent?.trim();
    })
    .join(" ");
  return select.getAttribute("aria-label") || labelled || labels || "value";
}

/**
 * Keep the native select as the public control and selected-value display. Only
 * its popup is enhanced, so direct .value assignments, labels, disabled fieldsets,
 * form serialization and existing change handlers retain native semantics.
 */
export function enhanceSearchableSelect(select: HTMLSelectElement): HTMLSelectElement {
  if (
    select.hasAttribute("data-native-select") ||
    enhanced.has(select) ||
    select.multiple ||
    select.size > 1
  )
    return select;
  enhanced.add(select);
  select.classList.add("searchable-select");
  select.setAttribute("aria-haspopup", "dialog");
  select.setAttribute("aria-expanded", "false");
  let close: ((restoreFocus?: boolean) => void) | undefined;
  const available = () => !select.multiple && select.size <= 1 && !select.matches(":disabled");

  const open = (initial = "", last = false) => {
    if (close || !available() || !select.isConnected) return;
    dismissActive?.();
    const id = `searchable-select-${++sequence}`;
    const popup = document.createElement("div");
    popup.className = "searchable-select-popup";
    popup.id = id;
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", `Choose ${nameOf(select)}`);
    // Popover places this above both native modal dialogs and clipped tool panels.
    popup.popover = "manual";
    const search = document.createElement("input");
    search.type = "text";
    search.autocomplete = "off";
    search.spellcheck = false;
    search.className = "searchable-select-search";
    search.placeholder = "Filter names…";
    search.value = initial;
    search.setAttribute("aria-label", `Filter ${nameOf(select)} by name`);
    search.setAttribute("role", "combobox");
    search.setAttribute("aria-autocomplete", "list");
    search.setAttribute("aria-expanded", "true");
    search.setAttribute("aria-controls", `${id}-list`);
    const list = document.createElement("div");
    list.id = `${id}-list`;
    list.className = "searchable-select-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", nameOf(select));
    const status = document.createElement("p");
    status.className = "searchable-select-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    popup.append(search, list, status);
    const owner = select.closest<HTMLDialogElement>("dialog[open]");
    (owner ?? document.body).append(popup);
    const events = new AbortController();
    let options = readSelectOptions(select),
      visible: NamedSelectOption[] = [],
      active = -1;
    let optionElements: HTMLElement[] = [];
    const disabled = () => !available() || !select.isConnected || (!!owner && !owner.open);

    const position = () => {
      if (disabled()) {
        close?.(false);
        return;
      }
      const rect = select.getBoundingClientRect(),
        margin = 8;
      const width = Math.min(
        Math.max(rect.width, 280),
        Math.max(160, window.innerWidth - margin * 2),
      );
      const availableBelow = window.innerHeight - rect.bottom - margin;
      const availableAbove = rect.top - margin;
      const above = availableBelow < 220 && availableAbove > availableBelow;
      const height = Math.max(80, Math.min(420, above ? availableAbove : availableBelow));
      popup.style.width = `${width}px`;
      popup.style.maxHeight = `${height}px`;
      popup.style.left = `${Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin))}px`;
      popup.style.top = `${above ? Math.max(margin, rect.top - popup.getBoundingClientRect().height - 4) : rect.bottom + 4}px`;
    };
    const highlight = (index: number, scroll = true) => {
      active = index;
      optionElements.forEach((element, at) => element.classList.toggle("is-active", at === active));
      const focused = optionElements[active];
      if (focused) {
        search.setAttribute("aria-activedescendant", focused.id);
        if (scroll) focused.scrollIntoView({ block: "nearest" });
      } else search.removeAttribute("aria-activedescendant");
    };
    const choose = (index: number) => {
      const option = visible[index];
      if (!option || option.disabled || disabled()) return;
      const changed = select.selectedIndex !== option.index;
      select.selectedIndex = option.index;
      close?.(true);
      if (changed) {
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };
    const render = (preferSelected = false) => {
      visible = matchingSelectOptions(options, search.value);
      optionElements = [];
      list.replaceChildren();
      let previousPath: string[] = [];
      visible.forEach((option, index) => {
        option.path.forEach((part, depth) => {
          if (
            part === previousPath[depth] &&
            option.path.slice(0, depth).every((parent, at) => parent === previousPath[at])
          )
            return;
          const heading = document.createElement("div");
          heading.className = "searchable-select-group";
          heading.textContent = part;
          heading.style.paddingInlineStart = `${10 + depth * 12}px`;
          heading.dataset.depth = String(depth);
          heading.setAttribute("role", "presentation");
          list.append(heading);
        });
        previousPath = option.path;
        const row = document.createElement("div");
        row.id = `${id}-option-${index}`;
        row.className = "searchable-select-option";
        row.setAttribute("role", "option");
        const accessibleName = [
          ...option.path,
          option.title,
          ...(option.detail ? [option.detail] : []),
        ].join(" › ");
        row.setAttribute("aria-selected", String(select.selectedIndex === option.index));
        row.setAttribute("aria-label", accessibleName);
        row.style.paddingInlineStart = `${10 + option.path.length * 12}px`;
        row.title = accessibleName;
        if (option.disabled) row.setAttribute("aria-disabled", "true");
        const name = document.createElement("span");
        name.textContent = option.title;
        if (option.detail) {
          const detail = document.createElement("small");
          detail.className = "searchable-select-detail";
          detail.textContent = option.detail;
          name.append(detail);
        }
        const mark = document.createElement("span");
        mark.className = "searchable-select-check";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = select.selectedIndex === option.index ? "✓" : "";
        row.append(name, mark);
        row.addEventListener("pointerdown", (event) => event.preventDefault());
        row.addEventListener("pointermove", () => {
          if (!option.disabled) highlight(index, false);
        });
        row.addEventListener("click", () => choose(index));
        list.append(row);
        optionElements.push(row);
      });
      const enabled = visible
        .map((option, index) => ({ option, index }))
        .filter((item) => !item.option.disabled);
      const current = preferSelected
        ? enabled.find((item) => item.option.index === select.selectedIndex)?.index
        : undefined;
      highlight(current ?? (last ? enabled.at(-1)?.index : enabled[0]?.index) ?? -1, false);
      status.textContent = visible.length
        ? `${visible.length} ${visible.length === 1 ? "name" : "names"} · ↑↓ to move · Enter to choose`
        : search.value.trim()
          ? "No matching names"
          : "No options available";
      position();
    };
    close = (restoreFocus = false) => {
      if (!close) return;
      close = undefined;
      dismissActive = undefined;
      events.abort();
      observer.disconnect();
      if (popup.matches(":popover-open")) popup.hidePopover();
      popup.remove();
      select.setAttribute("aria-expanded", "false");
      select.removeAttribute("aria-controls");
      if (restoreFocus && select.isConnected && !select.matches(":disabled")) select.focus();
    };
    const observer = new MutationObserver((records) => {
      if (disabled()) {
        close?.(false);
        return;
      }
      if (records.some((record) => record.target === select || select.contains(record.target))) {
        options = readSelectOptions(select);
        render(true);
      }
    });
    // This observer exists only while one popup is open. It also handles removed rows.
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(select, { attributes: true, childList: true, subtree: true });
    for (let ancestor = select.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor instanceof HTMLFieldSetElement) observer.observe(ancestor, { attributes: true });
    }
    dismissActive = () => close?.(false);
    select.setAttribute("aria-expanded", "true");
    select.setAttribute("aria-controls", id);
    search.addEventListener(
      "input",
      () => {
        last = false;
        render();
      },
      { signal: events.signal },
    );
    search.addEventListener(
      "keydown",
      (event) => {
        if (event.isComposing) return;
        if (["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Escape") {
            close?.(true);
            return;
          }
          if (event.key === "Enter") {
            choose(active);
            return;
          }
          const direction = event.key === "ArrowDown" ? 1 : -1;
          let next = active + direction;
          while (next >= 0 && next < visible.length && visible[next].disabled) next += direction;
          if (next >= 0 && next < visible.length) highlight(next);
        } else if (event.key === "Tab") close?.(true);
      },
      { signal: events.signal },
    );
    popup.addEventListener(
      "focusout",
      () =>
        queueMicrotask(() => {
          if (close && !popup.contains(document.activeElement) && document.activeElement !== select)
            close(false);
        }),
      { signal: events.signal },
    );
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (
          event.target instanceof Node &&
          event.target !== select &&
          !popup.contains(event.target)
        )
          close?.(false);
      },
      { capture: true, signal: events.signal },
    );
    owner?.addEventListener("close", () => close?.(false), { signal: events.signal });
    window.addEventListener("resize", position, { signal: events.signal });
    window.addEventListener(
      "scroll",
      (event) => {
        if (!(event.target instanceof Node) || !popup.contains(event.target)) position();
      },
      { capture: true, signal: events.signal },
    );
    popup.showPopover();
    render(true);
    search.focus();
    highlight(active);
  };
  select.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !available()) return;
    event.preventDefault();
    select.focus();
    open();
  });
  select.addEventListener("click", (event) => {
    if (available()) {
      event.preventDefault();
      open();
    }
  });
  select.addEventListener(
    "keydown",
    (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || !available()) return;
      if (
        ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key) ||
        (event.key.length === 1 && !event.altKey)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        open(event.key.length === 1 && event.key !== " " ? event.key : "", event.key === "ArrowUp");
      }
    },
    true,
  );
  return select;
}
