import { optionNameMatches } from "./select-option-model.js";
import "./searchable-checklist.css";

export interface ChecklistOption {
  value: string;
  title: string;
  path?: readonly string[];
  detail?: string;
}
export interface SearchableChecklistOptions {
  label: string;
  options: readonly ChecklistOption[];
  value: readonly string[];
  onChange(value: string[]): void;
}
export interface SearchableChecklist {
  element: HTMLElement;
  value(): string[];
}
const pageSize = 100;
let sequence = 0;

/** Native checkbox selection persists independently of the filtered, paged list. */
export function createSearchableChecklist(
  settings: SearchableChecklistOptions,
): SearchableChecklist {
  const id = `searchable-checklist-${++sequence}`;
  const element = document.createElement("fieldset");
  element.className = "searchable-checklist";
  const legend = document.createElement("legend");
  legend.textContent = settings.label;
  const search = document.createElement("input");
  search.type = "search";
  search.autocomplete = "off";
  search.spellcheck = false;
  search.className = "searchable-checklist-search";
  search.placeholder = "Filter names…";
  search.setAttribute("aria-label", `Filter ${settings.label} by name`);
  const toolbar = document.createElement("div");
  toolbar.className = "searchable-checklist-actions";
  const selectMatches = document.createElement("button"),
    clearMatches = document.createElement("button");
  for (const button of [selectMatches, clearMatches]) {
    button.type = "button";
    button.className = "button secondary";
  }
  const onlyLabel = document.createElement("label");
  onlyLabel.className = "searchable-checklist-selected-only";
  const selectedOnly = document.createElement("input");
  selectedOnly.type = "checkbox";
  selectedOnly.setAttribute("aria-label", `Selected only in ${settings.label}`);
  onlyLabel.append(selectedOnly, document.createTextNode("Selected only"));
  toolbar.append(selectMatches, clearMatches, onlyLabel);
  const status = document.createElement("p");
  status.className = "searchable-checklist-status";
  status.id = `${id}-status`;
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  search.setAttribute("aria-describedby", status.id);
  const list = document.createElement("div");
  list.className = "searchable-checklist-list";
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", settings.label);
  const more = document.createElement("button");
  more.type = "button";
  more.className = "button secondary searchable-checklist-more";
  const seen = new Set<string>();
  const options = settings.options
    .filter((option) => {
      if (seen.has(option.value)) return false;
      seen.add(option.value);
      return true;
    })
    .sort((a, b) => {
      const left = a.path ?? [],
        right = b.path ?? [];
      for (let depth = 0; depth < Math.max(left.length, right.length); depth++) {
        if (left[depth] === undefined) return -1;
        if (right[depth] === undefined) return 1;
        const order = left[depth].localeCompare(right[depth]);
        if (order) return order;
      }
      return a.title.localeCompare(b.title) || a.value.localeCompare(b.value);
    });
  const selected = new Set(settings.value);
  let limit = pageSize,
    matches: ChecklistOption[] = [],
    inputs: HTMLInputElement[] = [];

  const updateStatus = () => {
    const selectedMatches = matches.filter((option) => selected.has(option.value)).length;
    const unavailable = [...selected].filter((value) => !seen.has(value)).length;
    status.textContent =
      `${selected.size} selected · ${matches.length} matching names · Showing ${Math.min(limit, matches.length)} of ${matches.length}` +
      (unavailable
        ? ` · ${unavailable} selected ${unavailable === 1 ? "value is" : "values are"} unavailable`
        : "");
    selectMatches.textContent = `Select matches (${matches.length})`;
    clearMatches.textContent = `Clear matches (${matches.length})`;
    selectMatches.title = `Select all ${matches.length} matching names, including matches beyond the displayed page.`;
    clearMatches.title = `Clear all ${matches.length} matching names. Selections outside this filter stay selected.`;
    selectMatches.disabled = selectedMatches === matches.length;
    clearMatches.disabled = selectedMatches === 0;
    more.hidden = limit >= matches.length;
    const remaining = Math.max(0, matches.length - limit);
    more.textContent = `Show ${Math.min(pageSize, remaining)} more (${remaining} remaining)`;
  };
  const notify = () => settings.onChange([...selected]);
  const draw = () => {
    matches = options.filter(
      (option) =>
        optionNameMatches(option.title, search.value) &&
        (!selectedOnly.checked || selected.has(option.value)),
    );
    list.replaceChildren();
    inputs = [];
    let previousPath: readonly string[] = [];
    for (const option of matches.slice(0, limit)) {
      const path = option.path ?? [];
      path.forEach((part, depth) => {
        if (
          part === previousPath[depth] &&
          path.slice(0, depth).every((parent, at) => parent === previousPath[at])
        )
          return;
        const heading = document.createElement("div");
        heading.className = "searchable-checklist-group";
        heading.dataset.depth = String(depth);
        heading.textContent = part;
        heading.style.paddingInlineStart = `${8 + Math.min(depth, 3) * 12}px`;
        list.append(heading);
      });
      previousPath = path;
      const row = document.createElement("label");
      row.className = "searchable-checklist-option";
      row.style.paddingInlineStart = `${8 + Math.min(path.length, 3) * 12}px`;
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = option.value;
      check.dataset.choiceId = option.value;
      check.checked = selected.has(option.value);
      check.setAttribute(
        "aria-label",
        [option.title || option.value, ...path, ...(option.detail ? [option.detail] : [])].join(
          " · ",
        ),
      );
      const caption = document.createElement("span");
      caption.className = "searchable-checklist-caption";
      const title = document.createElement("span");
      title.textContent = option.title || "Unnamed object";
      caption.append(title);
      if (option.detail) {
        const detail = document.createElement("small");
        detail.textContent = option.detail;
        caption.append(detail);
      }
      row.title = [
        ...path,
        option.title || option.value,
        ...(option.detail ? [option.detail] : []),
      ].join(" › ");
      const index = inputs.length;
      check.addEventListener("change", () => {
        if (check.checked) selected.add(option.value);
        else selected.delete(option.value);
        if (selectedOnly.checked) {
          draw();
          (inputs[Math.min(index, inputs.length - 1)] ?? search).focus();
        } else updateStatus();
        notify();
      });
      row.append(check, caption);
      list.append(row);
      inputs.push(check);
    }
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "searchable-checklist-empty";
      empty.textContent = selectedOnly.checked
        ? "No selected names match this filter."
        : search.value.trim()
          ? "No matching names."
          : "No options available.";
      list.append(empty);
    }
    updateStatus();
  };
  const bulk = (checked: boolean) => {
    let changed = false;
    for (const option of matches) {
      if (checked && !selected.has(option.value)) {
        selected.add(option.value);
        changed = true;
      } else if (!checked && selected.delete(option.value)) changed = true;
    }
    draw();
    const active = document.activeElement;
    if (active === selectMatches && selectMatches.disabled)
      (clearMatches.disabled ? search : clearMatches).focus();
    if (active === clearMatches && clearMatches.disabled)
      (selectMatches.disabled ? search : selectMatches).focus();
    if (changed) notify();
  };
  selectMatches.addEventListener("click", () => bulk(true));
  clearMatches.addEventListener("click", () => bulk(false));
  search.addEventListener("input", () => {
    limit = pageSize;
    draw();
  });
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  selectedOnly.addEventListener("change", () => {
    limit = pageSize;
    draw();
  });
  more.addEventListener("click", () => {
    const previous = inputs.length;
    limit += pageSize;
    draw();
    inputs[previous]?.focus();
  });
  element.append(legend, search, toolbar, status, list, more);
  draw();
  return { element, value: () => [...selected] };
}
