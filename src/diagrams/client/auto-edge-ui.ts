import "./auto-edge-ui.css";
import type { EdgeType, NodeType, Profile, Properties, RelationshipOption } from "../contracts.js";
import { relationshipHelp } from "../type-help.js";
import type { AutoConnectionRequest } from "./canvas.js";
import { relationshipPreview } from "./diagram-preview.js";
import { edgePreview } from "./edge-preview.js";
import {
  attachInformation,
  closeTransientInformation,
  disposeInformation,
  hasPinnedInformation,
  informationButton,
} from "./information-ui.js";

export interface AutoEdgeChoice {
  option: RelationshipOption;
  properties: Properties;
}

type Direction = RelationshipOption["direction"];
type DirectionFilter = "all" | Direction;
interface Row {
  element: HTMLElement;
  direction: Direction | "undirected";
  searchText: string;
}
interface Group {
  element: HTMLElement;
  scopes: Map<string, HTMLElement>;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag);
  item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function variants(type: EdgeType): Properties[] {
  const modes = type.properties?.accessMode?.options;
  return (type.localTypeId ?? type.id) === "access" && modes
    ? modes.map((accessMode) => ({ accessMode }))
    : [{}];
}

/** A temporary picker: choosing a row does not write a relationship. */
export function chooseAutoEdge(
  request: AutoConnectionRequest,
  profile: Profile,
  options: RelationshipOption[],
  sourceLabel: string,
  targetLabel: string,
  endpointTypes?: { sourceType?: NodeType; targetType?: NodeType },
): Promise<AutoEdgeChoice | undefined> {
  if (request.signal?.aborted) return Promise.resolve(undefined);
  closeTransientInformation();
  return new Promise((resolve) => {
    const dialog = element("dialog", "auto-edge-dialog");
    dialog.setAttribute("aria-label", "Choose relationship");
    const heading = element("h2", "", "Choose relationship");
    const endpoints = element("p", "auto-edge-endpoints", `${sourceLabel} ↔ ${targetLabel}`);
    endpoints.title = `First object: ${request.source.entityId}\nSecond object: ${request.target.entityId}`;
    const search = element("input", "");
    search.type = "search";
    search.placeholder = "Find a relationship or system…";
    search.setAttribute("aria-label", "Search relationship choices");
    const filters = element("div", "auto-edge-filters");
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "Relationship direction");
    const list = element("div", "auto-edge-options");
    const empty = element("p", "auto-edge-empty");
    empty.setAttribute("role", "status");
    const cancel = element("button", "button secondary", "Cancel");
    cancel.type = "button";
    const footer = element("div", "auto-edge-footer");
    footer.append(
      element("small", "", "Nothing is saved until the relationship is complete."),
      cancel,
    );
    dialog.append(heading, endpoints, search, filters, list, empty, footer);

    const previous = document.activeElement;
    let finished = false;
    const finish = (choice?: AutoEdgeChoice) => {
      if (finished) return;
      finished = true;
      request.signal?.removeEventListener("abort", abort);
      window.removeEventListener("resize", positionDialog);
      disposeInformation(dialog);
      dialog.close();
      dialog.remove();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
      resolve(choice);
    };
    const abort = () => finish();
    const positionDialog = () => {
      const box = dialog.getBoundingClientRect();
      dialog.style.left = `${Math.max(12, Math.min(request.position.clientX + 12, window.innerWidth - box.width - 12))}px`;
      dialog.style.top = `${Math.max(12, Math.min(request.position.clientY + 12, window.innerHeight - box.height - 12))}px`;
    };

    const source = { label: sourceLabel, type: endpointTypes?.sourceType };
    const target = { label: targetLabel, type: endpointTypes?.targetType };
    const labels = {
      all: "Both directions",
      forward: sourceLabel === targetLabel ? "First → second" : `${sourceLabel} → ${targetLabel}`,
      reverse: sourceLabel === targetLabel ? "Second → first" : `${targetLabel} → ${sourceLabel}`,
    };
    const types = new Map(profile.edgeTypes.map((type) => [type.id, type]));
    const groups: HTMLElement[] = [];
    const rows: Row[] = [];
    const section = (level: "h3" | "h4" | "h5", className: string, label: string) => {
      const group = element("section", className);
      if (label) group.append(element(level, "auto-edge-group-title", label));
      groups.push(group);
      return group;
    };
    const universalRoot = section("h3", "auto-edge-system auto-edge-universal", "Universal");
    universalRoot.dataset.systemId = "universal";
    const neutral = section("h4", "auto-edge-scope", "Undirected");
    universalRoot.append(neutral);
    const undirectedTypes = new Set<string>();
    for (const direction of ["forward", "reverse"] as const) {
      const group = section("h3", "auto-edge-direction", labels[direction]);
      group.dataset.direction = direction;
      const native = new Map<string, Group>();
      const universal = section("h4", "auto-edge-universal-direction", labels[direction]);
      universal.dataset.direction = direction;
      universalRoot.append(universal);
      const [from, to] = direction === "forward" ? [source, target] : [target, source];
      for (const option of options) {
        if (option.direction !== direction) continue;
        const type = types.get(option.typeId);
        if (!type || undirectedTypes.has(type.id)) continue;
        const undirected = type.universalKind === "relates" || type.universalKind === "is-the-same";
        if (undirected) undirectedTypes.add(type.id);
        const systemId = type.systemId ?? profile.id;
        const system = type.universalKind
          ? "Universal"
          : (type.systemLabel ?? type.systemId ?? profile.label);
        let container = undirected ? neutral : universal;
        if (!type.universalKind) {
          let systemGroup = native.get(systemId);
          if (!systemGroup) {
            const node = section("h4", "auto-edge-system", system);
            node.dataset.systemId = systemId;
            systemGroup = { element: node, scopes: new Map() };
            native.set(systemId, systemGroup);
            group.append(node);
          }
          const scope = type.group ?? "";
          let scopeGroup = systemGroup.scopes.get(scope);
          if (!scopeGroup) {
            scopeGroup = section("h5", "auto-edge-scope", scope);
            scopeGroup.dataset.scope = scope;
            systemGroup.scopes.set(scope, scopeGroup);
            systemGroup.element.append(scopeGroup);
          }
          container = scopeGroup;
        }
        for (const properties of variants(type)) {
          const accessMode = properties.accessMode;
          const suffix =
            typeof accessMode === "string"
              ? ` · ${accessMode === "readWrite" ? "read / write" : accessMode}`
              : "";
          const label = `${type.label}${suffix}`;
          const info = () => relationshipHelp(type, from.label, to.label, properties);
          const infoOptions = {
            container: dialog,
            preview: () => relationshipPreview(type, from, to, properties),
          };
          const row = element("div", "auto-edge-row");
          const item = element("button", "auto-edge-option");
          item.type = "button";
          item.dataset.typeId = type.id;
          item.dataset.direction = direction;
          if (accessMode) item.dataset.accessMode = String(accessMode);
          const description = undirected ? "undirected" : direction;
          item.setAttribute("aria-label", `${label} · ${description} · ${system}`);
          const names = element("span", "auto-edge-option-text");
          names.append(element("strong", "", label));
          names.append(element("small", "auto-edge-assertion", info().summary));
          const required = Object.values(option.requiredProperties).map((spec) => spec.label);
          const details = [
            undirected ? "Undirected" : "",
            required.length ? `Asks for ${required.join(", ")}` : "",
          ].filter(Boolean);
          if (details.length) names.append(element("small", "", details.join(" · ")));
          item.append(edgePreview(type, properties), names);
          item.addEventListener("click", () => finish({ option, properties }));
          attachInformation(item, info, infoOptions);
          row.append(
            item,
            informationButton(info, {
              ...infoOptions,
              label: `About ${label} · ${undirected ? "Undirected" : labels[direction]}`,
            }),
          );
          container.append(row);
          rows.push({
            element: row,
            direction: undirected ? "undirected" : direction,
            searchText:
              `${label} ${type.id} ${system} ${type.group ?? ""} ${type.description ?? ""}`.toLowerCase(),
          });
        }
      }
      list.append(group);
    }

    list.append(universalRoot);
    let selectedDirection: DirectionFilter = "all";
    const directionControls = (["all", "forward", "reverse"] as const).map((direction) => {
      const button = element("button", "auto-edge-filter");
      button.type = "button";
      button.dataset.directionFilter = direction;
      const count = element("span", "auto-edge-filter-count");
      button.append(element("span", "auto-edge-filter-label", labels[direction]), count);
      button.addEventListener("click", () => {
        selectedDirection = direction;
        draw();
      });
      filters.append(button);
      return { button, count, direction };
    });
    function draw() {
      closeTransientInformation();
      const needle = search.value.trim().toLowerCase();
      const counts = { all: 0, forward: 0, reverse: 0 };
      let visible = 0;
      for (const row of rows) {
        const matches = row.searchText.includes(needle);
        if (matches) {
          if (row.direction === "undirected") {
            counts.forward++;
            counts.reverse++;
          } else counts[row.direction]++;
          counts.all++;
        }
        row.element.hidden =
          !matches ||
          (selectedDirection !== "all" &&
            row.direction !== "undirected" &&
            row.direction !== selectedDirection);
        if (!row.element.hidden) visible++;
      }
      for (const group of groups)
        group.hidden = !group.querySelector(".auto-edge-row:not([hidden])");
      for (const { button, count, direction } of directionControls) {
        button.setAttribute("aria-pressed", String(selectedDirection === direction));
        count.textContent = String(counts[direction]);
      }
      list.hidden = visible === 0;
      list.scrollTop = 0;
      empty.hidden = visible > 0;
      empty.textContent =
        rows.length === 0
          ? "No valid relationship for these endpoints and ports in this view."
          : needle
            ? "No relationship in this direction matches the search."
            : "No valid relationship in this direction.";
      if (dialog.open) positionDialog();
    }

    cancel.addEventListener("click", abort);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (!hasPinnedInformation(dialog)) abort();
    });
    dialog.addEventListener("contextmenu", (event) => {
      if (event.target instanceof Element && event.target.closest(".information-popover")) return;
      event.preventDefault();
      if (!hasPinnedInformation(dialog)) abort();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog || hasPinnedInformation(dialog)) return;
      const box = dialog.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      )
        abort();
    });
    dialog.addEventListener("keydown", (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".information-popover, .information-button")
      )
        return;
      const buttons = [
        ...list.querySelectorAll<HTMLButtonElement>(
          ".auto-edge-row:not([hidden]) > .auto-edge-option",
        ),
      ];
      if (buttons.length === 0) return;
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === "ArrowDown"
          ? buttons[(index + 1) % buttons.length]
          : event.key === "ArrowUp"
            ? buttons[index <= 0 ? buttons.length - 1 : index - 1]
            : undefined;
      if (next) {
        event.preventDefault();
        next.focus();
      }
      if (event.key === "Enter" && document.activeElement === search && buttons.length === 1) {
        event.preventDefault();
        buttons[0].click();
      }
    });
    search.addEventListener("input", draw);
    request.signal?.addEventListener("abort", abort, { once: true });
    window.addEventListener("resize", positionDialog);
    document.body.append(dialog);
    draw();
    dialog.showModal();
    positionDialog();
    search.focus();
  });
}
