import { iconButton, newWindowIcon, plusIcon, svgIcon, trashIcon } from "./icons.js";

type InspectorAction = readonly [label: string, icon: () => SVGElement];

const actions = {
  "generate-concept": [
    "Generate equivalent concept…",
    () => svgIcon(["M4 9h10M4 15h10M19 3v6m-3-3h6"]),
  ],
  "convert-concept": [
    "Convert concept / create specialized copy…",
    () => svgIcon(["M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"]),
  ],
  "inspect-source": [
    "Inspect source",
    () =>
      svgIcon([
        "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z",
        "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
      ]),
  ],
  "edit-source": ["Edit source", () => svgIcon(["m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"])],
  "edit-relationship-source": [
    "Edit relationship source",
    () => svgIcon(["m9 15 6-6m-5-3 2-2a4 4 0 0 1 6 6l-2 2m-2 6-2 2a4 4 0 0 1-6-6l2-2"]),
  ],
  "open-reference": ["Open referenced view", () => svgIcon(["M12 5h6v14h-6M3 12h11m-4-4 4 4-4 4"])],
  "open-reference-new-window": ["Open referenced view in new window", newWindowIcon],
  "route-connected-edges": [
    "Route connected edges…",
    () => svgIcon(["M3 3h4v4H3zM17 17h4v4h-4zM7 5h7v14h3"]),
  ],
  info: ["Info", () => svgIcon(["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "M12 7.5v.5m-1 3h1v5h1"])],
  facts: [
    "Facts & relationships…",
    () => svgIcon(["M3 3h5v5H3zM16 9h5v5h-5zM3 16h5v5H3zM8 7l8 4m-8 7 8-5"]),
  ],
  attributes: ["Attributes & cards…", () => svgIcon(["M4 5h16v14H4zM4 10h16m-12 4h2m3 0h4"])],
  "edit-evidence": [
    "Edit conditions & evidence…",
    () => svgIcon(["M8 4H5v17h14V4h-3M8 3h8v4H8zM8 12l2 2 4-4m-6 8h8"]),
  ],
  "explore-statements": [
    "Explore statements…",
    () => svgIcon(["M15 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-1 4 6 6M8 10h4"]),
  ],
  "expand-view": [
    "Expand view…",
    () => svgIcon(["M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 3l5 5m13-5-5 5M3 21l5-5m13 5-5-5"]),
  ],
  "generate-view": [
    "Generate view from selection…",
    () => svgIcon(["M12 5H4v15h16v-8m-2-9v8m-4-4h8M8 15h1m3 0h4"]),
  ],
  "new-subview": ["New subview from selection", plusIcon],
  "merge-selection": [
    "Merge selected objects…",
    () => svgIcon(["M4 5h4v4H4zM4 15h4v4H4zM16 10h4v4h-4zM8 7h4v10H8m4-5h4"]),
  ],
  "remove-from-view": ["Remove from view", () => svgIcon(["M4 5h16v14H4zM8 12h8"])],
  "delete-everywhere": ["Delete everywhere…", trashIcon],
} satisfies Record<string, InspectorAction>;

export function inspectorActionRow(): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "inspector-actions";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Selection actions");
  return row;
}

export function inspectorActionButton(
  action: keyof typeof actions,
  run: () => void,
): HTMLButtonElement {
  const [label, icon] = actions[action];
  const button = document.createElement("button");
  button.id = `inspector-${action}`;
  button.type = "button";
  button.addEventListener("click", run);
  return iconButton(button, label, icon(), "inspector-action-button");
}
