import type { EdgeLengthPriority } from "../contracts.js";
import type { ViewEdgeLengths } from "./layout-metrics.js";

const text = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  value: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
};
const length = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** Measurements describe the complete projected view, not the optimization score. */
export function renderViewEdgeLengths(
  container: HTMLDetailsElement,
  before: ViewEdgeLengths,
  after: ViewEdgeLengths,
  priority: EdgeLengthPriority = "longest-first",
): void {
  container.hidden = false;
  container.replaceChildren(text("summary", "Connection lengths · current view → preview"));
  const table = document.createElement("table");
  const header = document.createElement("tr");
  for (const label of ["Whole view", "Current", "Preview"]) {
    const cell = text("th", label);
    cell.scope = "col";
    header.append(cell);
  }
  table.append(header);
  for (const [label, key] of [
    ["Longest connection", "maxLength"],
    ["Total connection length", "totalLength"],
  ] as const) {
    const row = document.createElement("tr"),
      heading = text("th", label);
    heading.scope = "row";
    row.dataset.lengthMetric = key;
    row.dataset.before = String(before.summary[key]);
    row.dataset.after = String(after.summary[key]);
    row.append(
      heading,
      text("td", length(before.summary[key])),
      text("td", length(after.summary[key])),
    );
    table.append(row);
  }
  container.append(
    table,
    text(
      "p",
      `${after.summary.edgeCount} visible connection occurrences · canvas units. Measures endpoint-to-endpoint polylines, including saved bends, protected routes and unchanged objects. Rounded corners and arrowheads are not added to the length.`,
    ),
  );
  const perObject = document.createElement("details");
  perObject.className = "layout-incident-lengths";
  perObject.append(text("summary", "Worst incident lengths by object"));
  const sort = document.createElement("select");
  sort.setAttribute("aria-label", "Order incident connection lengths");
  sort.append(
    new Option("Longest incident connection", "maxLength"),
    new Option("Total incident length", "totalLength"),
  );
  sort.value = priority === "total-first" ? "totalLength" : "maxLength";
  sort.addEventListener("input", (event) => event.stopPropagation());
  const objects = document.createElement("table"),
    note = text("p", "");
  const more = text("button", "Show more objects");
  more.type = "button";
  more.className = "button secondary";
  let limit = 8;
  const draw = () => {
    const field = sort.value === "totalLength" ? "totalLength" : "maxLength";
    const other = field === "totalLength" ? "maxLength" : "totalLength";
    const rows = Object.entries(after.summary.byNode).sort(
      ([leftId, left], [rightId, right]) =>
        right[field] - left[field] || right[other] - left[other] || leftId.localeCompare(rightId),
    );
    const headings = document.createElement("tr");
    for (const label of ["Object occurrence", "Longest", "Total"]) {
      const cell = text("th", label);
      cell.scope = "col";
      headings.append(cell);
    }
    objects.replaceChildren(headings);
    for (const [id, current] of rows.slice(0, limit)) {
      const previous = before.summary.byNode[id] ?? { maxLength: 0, totalLength: 0 };
      const row = document.createElement("tr");
      row.dataset.incidentNode = id;
      row.dataset.maxLength = String(current.maxLength);
      row.dataset.totalLength = String(current.totalLength);
      const caption = text("th", after.labels[id] ?? id);
      caption.scope = "row";
      caption.append(
        text(
          "small",
          `${id} · ${current.edgeCount} incident ${current.edgeCount === 1 ? "connection" : "connections"}`,
        ),
      );
      row.append(
        caption,
        text("td", `${length(previous.maxLength)} → ${length(current.maxLength)}`),
        text("td", `${length(previous.totalLength)} → ${length(current.totalLength)}`),
      );
      objects.append(row);
    }
    note.textContent = `Showing ${Math.min(rows.length, limit)} of ${rows.length} object occurrences, sorted by preview ${field === "totalLength" ? "total incident length" : "longest incident connection"}. Connections contribute at both endpoints; self-loops count once and parallel connections count separately.`;
    more.hidden = limit >= rows.length;
  };
  sort.addEventListener("change", () => {
    limit = 8;
    draw();
  });
  more.addEventListener("click", () => {
    limit += 20;
    draw();
  });
  draw();
  perObject.append(sort, objects, note, more);
  container.append(perObject);
}
