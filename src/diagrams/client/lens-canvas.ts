import "./lens.css";
import type { ModelDocument, ModelSnapshot, Profile, ViewProjection } from "../contracts.js";
import { parseDocument } from "../domain.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import {
  buildLensModel,
  filterLensRows,
  type LensFilter,
  type LensResult,
  type LensRow,
  lensMatrix,
} from "../lens-model.js";
import { projectView } from "../projections.js";
import { isOlderSnapshot, snapshotVersion } from "../snapshot-order.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";

export const isLensView = (profile: Profile, id: string | undefined) =>
  ["table", "matrix", "kanban", "swimlanes"].includes(
    profile.viewTypes?.find((type) => type.id === id)?.renderer ?? "",
  );
export interface LensCanvasContext {
  snapshot: ModelSnapshot;
  openGraph(id?: string): void;
  edit(id: string): void;
  createNode(type?: string): void;
  createRelationship(type?: string): void;
  report(error: unknown): void;
  readSource?(entityId: string): Promise<SourceObject | undefined>;
}
export interface LensCanvas extends DiagramCanvas {
  readonly lens: true;
  createNode(type?: string): void;
  createRelationship(type: string): void;
  editSelected(): void;
  finishEditing(): Promise<boolean>;
}
export const isLensCanvas = (canvas: DiagramCanvas | undefined): canvas is LensCanvas =>
  !!canvas && "lens" in canvas && canvas.lens === true;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const button = (text: string, run: () => void) => {
  const node = el("button", text);
  node.type = "button";
  node.className = "button secondary";
  node.addEventListener("click", run);
  return node;
};
const fmt = (value: unknown) =>
  value === null
    ? "Not recorded"
    : value === undefined
      ? "Unknown"
      : typeof value === "number"
        ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value)
        : String(value);
const select = (label: string) => {
  const node = el("select");
  node.setAttribute("aria-label", label);
  return node;
};

/** Shared canonical selection and owner editing across tables, matrices and lane projections. */
export function createLensCanvas(
  baseDiv: string,
  modelId: string,
  viewId: string,
  initialProfile: Profile,
  callbacks: CanvasCallbacks,
  context: LensCanvasContext,
): LensCanvas {
  const host = document.getElementById(baseDiv)!;
  host.classList.add("lens-editor");
  let snapshot = context.snapshot,
    profile = initialProfile,
    projection: ViewProjection,
    model: LensResult,
    disposed = false,
    loaded = false;
  let selected: string | undefined,
    visible: Set<string> | undefined,
    highlights = new Set<string>(),
    page = 0,
    sortKey = "Object",
    descending = false,
    baseline: ModelDocument | undefined;
  const details = new Map<string, Record<string, unknown>>(),
    detailRevisions = new Map<string, string>();
  const toolbar = el("div");
  toolbar.className = "lens-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "View presentation");
  const title = el("strong"),
    mode = select("Representation");
  for (const [id, label] of [
    ["table", "Table"],
    ["matrix", "Matrix"],
    ["kanban", "Board"],
    ["swimlanes", "Swimlanes"],
  ])
    mode.add(new Option(label, id));
  const search = el("input");
  search.type = "search";
  search.placeholder = "Filter visible rows";
  search.setAttribute("aria-label", "Search visible rows");
  const owner = select("Source subsystem"),
    state = select("Work or owner state"),
    predicate = select("Relationship type");
  const summary = el("div");
  summary.className = "lens-summary";
  summary.setAttribute("aria-live", "polite");
  const diagnostics = el("div");
  diagnostics.className = "lens-diagnostics";
  const viewport = el("div");
  viewport.className = "lens-viewport";
  viewport.tabIndex = 0;
  const footer = el("div");
  footer.className = "lens-footer";
  const pageSize = 100;
  const baselineInput = el("input");
  baselineInput.type = "file";
  baselineInput.accept = ".json";
  baselineInput.hidden = true;
  baselineInput.addEventListener(
    "change",
    () =>
      void (async () => {
        try {
          const file = baselineInput.files?.[0];
          if (!file) return;
          if (file.size > 64 * 1024 * 1024)
            throw new Error("Choose a model baseline under 64 MiB.");
          const input = JSON.parse(await file.text());
          baseline = parseDocument(input.document ?? input);
          refresh();
        } catch (error) {
          context.report(error);
        } finally {
          baselineInput.value = "";
        }
      })(),
  );
  toolbar.append(
    title,
    mode,
    search,
    owner,
    state,
    predicate,
    button("Edit source", () => edit()),
    button("All model ↗", () => context.openGraph(selected)),
    button("CSV ↓", download),
    button("Load source details", () => void loadDetails()),
    button("Compare baseline…", () => baselineInput.click()),
    baselineInput,
  );
  host.replaceChildren(toolbar, summary, diagnostics, viewport, footer);
  function setOptions(control: HTMLSelectElement, values: string[], empty: string) {
    const value = control.value;
    control.replaceChildren(
      new Option(empty, ""),
      ...[...new Set(values)].sort().map((value) => new Option(value, value)),
    );
    if (values.includes(value)) control.value = value;
  }
  const filters = (): LensFilter => ({
    text: search.value,
    owner: owner.value,
    state: state.value,
    predicate: predicate.value,
  });
  function filtered() {
    return filterLensRows(model, filters())
      .filter((row) => !visible || row.occurrenceIds.some((id) => visible!.has(id)))
      .sort((a, b) => {
        const x = a.values[sortKey],
          y = b.values[sortKey];
        return (
          (typeof x === "number" && typeof y === "number" ? x - y : fmt(x).localeCompare(fmt(y))) *
            (descending ? -1 : 1) || a.id.localeCompare(b.id)
        );
      });
  }
  function selectRow(row: LensRow, focus = false) {
    selected = row.id;
    const keys = row.occurrenceIds.map((id) => `${row.kind === "node" ? "node" : "edge"}:${id}`);
    callbacks.selection(keys.slice(0, 1));
    decorate();
    if (focus)
      viewport.querySelector<HTMLElement>(`[data-lens-id="${CSS.escape(row.id)}"]`)?.focus();
  }
  function decorate() {
    for (const item of viewport.querySelectorAll<HTMLElement>("[data-lens-id]")) {
      const id = item.dataset.lensId!,
        row = model.rows.find((row) => row.id === id);
      item.classList.toggle("is-selected", id === selected);
      item.classList.toggle(
        "is-highlighted",
        !!row?.occurrenceIds.some((key) => highlights.has(key) || highlights.has(`node:${key}`)),
      );
      item.setAttribute("aria-selected", String(id === selected));
    }
  }
  function bind(node: HTMLElement, row: LensRow) {
    node.dataset.lensId = row.id;
    node.tabIndex = 0;
    node.title = `${row.reference}\n${row.sources.length} source identity/identities`;
    node.addEventListener("click", () => selectRow(row));
    node.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      context.edit(row.id);
    });
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === "F2") {
        event.preventDefault();
        event.stopPropagation();
        context.edit(row.id);
      }
    });
  }
  function renderTable(rows: LensRow[]) {
    const table = el("table");
    table.className = "lens-table";
    const head = el("thead"),
      header = el("tr");
    for (const key of model.columns) {
      const cell = el("th");
      cell.scope = "col";
      cell.append(
        button(`${key}${sortKey === key ? (descending ? " ↓" : " ↑") : ""}`, () => {
          descending = sortKey === key ? !descending : false;
          sortKey = key;
          paint();
        }),
      );
      header.append(cell);
    }
    head.append(header);
    const body = el("tbody");
    for (const row of rows) {
      const tr = el("tr");
      bind(tr, row);
      for (const key of model.columns) tr.append(el("td", fmt(row.values[key])));
      body.append(tr);
    }
    table.append(head, body);
    viewport.append(table);
  }
  function renderMatrix(rows: LensRow[]) {
    let cells: ReturnType<typeof lensMatrix>;
    try {
      cells = lensMatrix(model, rows, rows, predicate.value || undefined);
    } catch (error) {
      viewport.append(el("p", error instanceof Error ? error.message : String(error)));
      return;
    }
    const table = el("table");
    table.className = "lens-table lens-matrix";
    table.setAttribute("aria-label", "Directed relationships: source rows to target columns");
    const head = el("thead"),
      header = el("tr");
    header.append(el("th", "Source ↓ / Target →"));
    for (const row of rows) header.append(el("th", row.label));
    head.append(header);
    const body = el("tbody");
    for (const [i, row] of rows.entries()) {
      const tr = el("tr");
      const th = el("th", row.label);
      th.scope = "row";
      bind(th, row);
      tr.append(th);
      for (const [j, column] of rows.entries()) {
        const data = cells[i * rows.length + j],
          cell = el("td");
        cell.className = `lens-cell-${data.state}`;
        const label =
          data.state === "present"
            ? `${data.relationshipIds.length} link${data.relationshipIds.length === 1 ? "" : "s"}`
            : data.state === "unknown"
              ? "?"
              : "—";
        const control = button(label, () => {
          if (data.relationshipIds[0]) context.edit(data.relationshipIds[0]);
          else {
            selectRow(row);
            summary.textContent = `${row.label} → ${column.label}: ${data.state === "unknown" ? "source coverage is incomplete" : "no recorded direct link in this scope"}. Use the owner relation editor to add a link.`;
          }
        });
        control.title = `${row.label} → ${column.label}: ${data.state}. ${data.relationshipIds.join(", ")}`;
        cell.append(control);
        tr.append(cell);
      }
      body.append(tr);
    }
    table.append(head, body);
    viewport.append(table);
  }
  function renderLanes(rows: LensRow[]) {
    const lanes = new Map<string, LensRow[]>();
    for (const row of rows) {
      const key =
        mode.value === "kanban" ? String(row.values.State ?? "Unknown") : (row.lane ?? row.owner);
      const list = lanes.get(key) ?? [];
      list.push(row);
      lanes.set(key, list);
    }
    const board = el("div");
    board.className = `lens-board ${mode.value === "swimlanes" ? "lens-swimlanes" : ""}`;
    for (const [label, items] of lanes) {
      const lane = el("section");
      lane.className = "lens-lane";
      lane.append(el("h3", `${label} · ${items.length}`));
      const content = el("div");
      content.className = "lens-lane-content";
      for (const row of items) {
        const card = el("article");
        card.className = "lens-card";
        bind(card, row);
        card.append(el("strong", row.label), el("small", row.type));
        for (const key of model.columns.filter((key) => !["Object", "Type", "Owner"].includes(key)))
          card.append(el("div", `${key}: ${fmt(row.values[key])}`));
        const related = model.links.filter(
          (link) => link.sourceId === row.id || link.targetId === row.id,
        );
        if (related.length) {
          const list = el("details");
          list.append(
            el(
              "summary",
              `${related.length} recorded connection${related.length === 1 ? "" : "s"}`,
            ),
          );
          for (const link of related) {
            const other = link.sourceId === row.id ? link.targetId : link.sourceId;
            list.append(
              button(
                `${link.sourceId === row.id ? "→" : "←"} ${link.label}: ${snapshot.document.entities[other]?.label ?? other}`,
                () => context.edit(link.id),
              ),
            );
          }
          card.append(list);
        }
        content.append(card);
      }
      lane.append(content);
      board.append(lane);
    }
    viewport.append(board);
  }
  function paint() {
    if (!loaded || disposed) return;
    const rows = filtered();
    page = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
    const current =
      mode.value === "matrix" ? rows : rows.slice(page * pageSize, (page + 1) * pageSize);
    viewport.replaceChildren();
    if (!rows.length)
      viewport.append(
        el(
          "p",
          "No recorded objects match this display. Clear filters or use a saved query to add existing objects.",
        ),
      );
    else if (mode.value === "matrix") renderMatrix(current);
    else if (mode.value === "table") renderTable(current);
    else renderLanes(current);
    summary.textContent = `${rows.length} visible / ${model.rows.length} scoped rows · ${model.links.length} recorded links · coverage ${model.coverage} · revision ${model.revision}. ${Object.entries(
      model.summary,
    )
      .filter(([key]) =>
        ["knownSP", "totalSP", "distinctContributions", "missingEstimates"].includes(key),
      )
      .map(([key, v]) => `${key}: ${fmt(v)}`)
      .join(" · ")}`;
    footer.replaceChildren();
    if (mode.value !== "matrix" && rows.length > pageSize)
      footer.append(
        button("Previous", () => {
          page = Math.max(0, page - 1);
          paint();
        }),
        el("span", `Page ${page + 1} of ${Math.ceil(rows.length / pageSize)}`),
        button("Next", () => {
          page = Math.min(Math.ceil(rows.length / pageSize) - 1, page + 1);
          paint();
        }),
      );
    footer.append(
      el(
        "small",
        "Rows and cells retain canonical identities. Display filters do not change totals, ownership, or membership.",
      ),
    );
    decorate();
    callbacks.rendered(
      snapshot.document.revision,
      snapshot.checksum,
      snapshot.projectionGeneration,
      snapshot.projectionEpoch,
    );
  }
  function refresh() {
    if (disposed) return;
    projection = projectView(snapshot.document, profile, viewId);
    const preset = profile.viewTypes?.find((type) => type.id === projection.viewTypeId);
    title.textContent = preset?.label ?? projection.name;
    model = buildLensModel(snapshot, profile, projection, {
      details,
      ...(baseline ? { baseline } : {}),
    });
    setOptions(
      owner,
      model.rows.map((row) => row.owner),
      "All subsystems",
    );
    setOptions(
      state,
      model.rows.map((row) => String(row.values.State ?? "Unknown")),
      "All owner states",
    );
    setOptions(
      predicate,
      model.links.map((link) => link.type),
      "All relationship types",
    );
    diagnostics.replaceChildren(...model.diagnostics.map((message) => el("p", message)));
    paint();
  }
  function edit() {
    if (selected) context.edit(selected);
    else callbacks.message("Select an existing canonical row to edit its owner.", "INFO");
  }
  async function loadDetails() {
    if (!context.readSource) {
      callbacks.message("Native source details are unavailable in this repository.", "WARNING");
      return;
    }
    const targets = filtered().filter(
      (row) =>
        row.kind === "node" &&
        typeof snapshot.document.entities[row.id]?.properties.sourceType === "string",
    );
    if (targets.length > 200) {
      callbacks.message(
        "Filter to at most 200 native objects before loading source details.",
        "WARNING",
      );
      return;
    }
    const checksum = snapshot.checksum;
    const results = await Promise.allSettled(
      targets.map(async (row) => {
        const source = await context.readSource!(row.id);
        if (source) {
          const expected = snapshot.document.entities[row.id]?.properties.sourceChecksum;
          if (source.partial || (typeof expected === "string" && expected !== source.checksum))
            throw new Error(`Source changed or partial: ${row.label}`);
          return { id: row.id, source };
        }
        return undefined;
      }),
    );
    if (disposed || snapshot.checksum !== checksum) return;
    let errors = 0;
    for (const result of results) {
      if (result.status === "fulfilled" && result.value) {
        details.set(result.value.id, result.value.source.object);
        detailRevisions.set(result.value.id, result.value.source.checksum);
      } else errors++;
    }
    refresh();
    if (errors)
      callbacks.message(
        `${errors} source detail reads unavailable. Their fields remain unknown.`,
        "WARNING",
      );
  }
  function download() {
    const rows = filtered(),
      quote = (value: unknown) => {
        let text = fmt(value);
        if (/^[=+@-]/.test(text)) text = `'${text}`;
        return `"${text.replaceAll('"', '""')}"`;
      };
    const csv = [
      ["Canonical reference", ...model.columns].map(quote).join(","),
      ...rows.map((row) =>
        [row.reference, ...model.columns.map((key) => row.values[key])].map(quote).join(","),
      ),
    ].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" }),
      url = URL.createObjectURL(blob),
      link = el("a");
    link.href = url;
    link.download = `${modelId}-${viewId}-${model.mode}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  for (const control of [search, owner, state, predicate])
    control.addEventListener(control === search ? "input" : "change", () => {
      page = 0;
      paint();
    });
  mode.addEventListener("change", () => {
    page = 0;
    paint();
  });
  viewport.addEventListener("keydown", (event) => {
    if ((event.target as HTMLElement).closest("input,textarea,select,button")) return;
    const rows = filtered(),
      index = rows.findIndex((row) => row.id === selected);
    const next =
      event.key === "ArrowDown"
        ? rows[Math.min(rows.length - 1, index + 1)]
        : event.key === "ArrowUp"
          ? rows[Math.max(0, index - 1)]
          : undefined;
    if (next) {
      event.preventDefault();
      event.stopPropagation();
      page = Math.floor(rows.indexOf(next) / pageSize);
      paint();
      selectRow(next, true);
    }
  });
  return {
    lens: true,
    async load() {
      loaded = true;
      projection = projectView(snapshot.document, profile, viewId);
      mode.value =
        profile.viewTypes?.find((type) => type.id === projection.viewTypeId)?.renderer ?? "table";
      refresh();
    },
    update(next, nextProfile) {
      if (disposed || next.document.id !== modelId || isOlderSnapshot(next, snapshot)) return;
      snapshot = next;
      profile = nextProfile;
      for (const [id, checksum] of detailRevisions)
        if (next.document.entities[id]?.properties.sourceChecksum !== checksum) {
          details.delete(id);
          detailRevisions.delete(id);
        }
      if (loaded) refresh();
    },
    createNode: context.createNode,
    createRelationship: context.createRelationship,
    editSelected: edit,
    async finishEditing() {
      return true;
    },
    async dispatch() {
      callbacks.toolReset();
      callbacks.message(
        "Edit a canonical source or open the graph to add or remove objects.",
        "INFO",
      );
    },
    async select(ids, options) {
      const row = model?.rows.find((row) =>
        row.occurrenceIds.some((id) =>
          ids.includes(`${row.kind === "node" ? "node" : "edge"}:${id}`),
        ),
      );
      if (row) {
        const index = filtered().findIndex((item) => item.id === row.id);
        if (index >= 0) page = Math.floor(index / pageSize);
        paint();
        selectRow(row, options?.center);
      } else {
        selected = undefined;
        decorate();
        callbacks.selection([]);
      }
    },
    setHighlights(ids) {
      highlights = new Set(ids);
      decorate();
    },
    async setVisibility(ids) {
      const next = ids
        ? new Set(
            ids.map((id) => (id.startsWith("node:") || id.startsWith("edge:") ? id.slice(5) : id)),
          )
        : undefined;
      if (
        (next === undefined && visible === undefined) ||
        (next && visible && next.size === visible.size && [...next].every((id) => visible!.has(id)))
      )
        return;
      visible = next;
      paint();
    },
    zoom(multiplier) {
      viewport.style.fontSize = `${Math.max(9, Math.min(24, parseFloat(getComputedStyle(viewport).fontSize) * multiplier))}px`;
    },
    fit() {
      viewport.scrollTo(0, 0);
    },
    center() {
      return { x: 0, y: 0 };
    },
    position() {
      return { x: 0, y: 0 };
    },
    previewLink() {
      return [];
    },
    gestureState() {
      return "idle";
    },
    cancelGesture() {
      return false;
    },
    startAutoConnect() {
      context.createRelationship();
      return false;
    },
    refreshGrid() {},
    async refreshDetails() {
      refresh();
    },
    async refreshPresentation() {
      refresh();
    },
    deleteSelectedBend() {
      return false;
    },
    async previewLayout() {},
    async bufferLayout() {},
    async clearLayoutPreview() {},
    async flushGeometry() {
      return true;
    },
    geometryVersion(version) {
      return version.checksum === snapshot.checksum ? snapshotVersion(snapshot) : version;
    },
    async dispose() {
      disposed = true;
      host.replaceChildren();
      host.classList.remove("lens-editor");
    },
  };
}
