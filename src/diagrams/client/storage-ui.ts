import "./storage-ui.css";
import type { ModelSnapshot, Point } from "../contracts.js";
import { sourceSchemaForCreation } from "../dot-local/source-guidance.js";
import type {
  BlockedProjection,
  IndexQuery,
  SourceDeletionResult,
  SourceList,
  SourceMutationResult,
  SourceObject,
  SourceTypeSummary,
  StorageStatus,
  StorageSummary,
} from "../dot-local/storage-contracts.js";
import type { ViewReferenceAddress } from "../view-references.js";
import { rebaseDraftValue } from "./live-draft.js";
import { SourceForm } from "./source-form.js";
import { getSourceValue, newSourceDraft, setSourceValue } from "./source-form-schema.js";
import { dynamicViewMarker, viewAccessibleLabel } from "./view-presentation.js";
import "./view-presentation.css";
import { confirmAction } from "./confirm-dialog.js";
import { formatDialogLocalTime } from "./dialog-date.js";
import { type MarkdownEditor, markdownEditor } from "./markdown-ui.js";

export type ApiRequest = <T>(
  path: string,
  method?: "GET" | "POST" | "PUT" | "DELETE",
  body?: unknown,
) => Promise<T>;
export interface RelationDraft {
  path: string;
  cardinality: "one" | "many";
  targetId: string;
  typeId: string;
  sourceEntityId: string;
  targetEntityId: string;
  routing?: import("../contracts.js").EdgeRouting;
  routingPoints?: Point[];
}
export interface SourcePlacement {
  viewId: string;
  entityId?: string;
  position?: Point;
  relation?: RelationDraft;
  viewReference?: ViewReferenceAddress;
}
interface EditorOptions {
  position?: Point;
  place?: boolean;
  relation?: RelationDraft;
}
interface StorageUIOptions {
  api: ApiRequest;
  currentView(storageId: string): string | undefined;
  activeView?(): string | undefined;
  changed(snapshot: ModelSnapshot, placement?: SourcePlacement): Promise<void>;
  include(storageId: string, entityId: string, viewReference?: ViewReferenceAddress): Promise<void>;
  locate(storageId: string, entityId: string, viewReference?: ViewReferenceAddress): Promise<void>;
}
interface IndexColumn {
  name: string;
  kind: string;
}
interface IndexTable {
  name: string;
  columns: IndexColumn[];
  system?: string;
}
interface IndexPage {
  rows: Record<string, unknown>[];
  columns: string[];
  freshness?: Record<string, unknown>;
}
interface SearchHit {
  type: string;
  id: string;
  title?: string;
  name?: string;
  fulltextExcerpt?: string;
  matchedChunk?: { text?: string } | null;
}
interface SearchResult {
  mode: string;
  hits: SearchHit[];
  index?: Record<string, unknown>;
}
interface ValidationResult {
  success: boolean;
  value?: unknown;
  errors?: { path?: string; message: string }[];
  repairs?: { path: string; message: string }[];
}

type Tab = "sources" | "search" | "index" | "status";
const tabs: Tab[] = ["sources", "search", "index", "status"];
const pageSize = 20;
const encode = encodeURIComponent;
const pathFor = (id: string) => `/api/storages/${encode(id)}`;
const sourcePath = (id: string, type: string, key: string) =>
  `${pathFor(id)}/sources/${encode(type)}/${encode(key)}`;
const human = (name: string) =>
  name
    .replace(/^node:/, "")
    .replace(/^edge:/, "Relationship: ")
    .replace(/[_:-]+/g, " ")
    .replace(/^./, (letter) => letter.toUpperCase());
const json = (value: unknown) => JSON.stringify(value, null, 2);
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function text<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  content = "",
  className?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}
function button(label: string, action: () => void, variant = "secondary") {
  const element = text("button", label, `button ${variant}`);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
}
function field(label: string, input: HTMLElement) {
  const container = text("label", label, "storage-field");
  container.append(input);
  return container;
}
function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "The operation could not be completed.";
  return error && typeof error === "object" && "details" in error && Array.isArray(error.details)
    ? [
        message,
        ...error.details.map((item) => item?.message).filter((item) => typeof item === "string"),
      ].join("\n")
    : message;
}
function note(element: HTMLElement, message: string, bad = false) {
  element.textContent = message;
  element.classList.toggle("storage-error", bad);
}

function pendingRelation(
  object: Record<string, unknown>,
  relation: RelationDraft,
): Record<string, unknown> {
  const path = ["relations", ...relation.path.split(".")];
  const existing = getSourceValue(object, path);
  const value =
    relation.cardinality === "one"
      ? relation.targetId
      : [...new Set([...(Array.isArray(existing) ? existing : []), relation.targetId])];
  return setSourceValue(object, path, value);
}
function freshness(index: Record<string, unknown> | undefined): string {
  if (!index) return "Index status unavailable.";
  if (index.syncing || index.pending || index.fresh === false) return "Index updates are pending.";
  return typeof index.generation === "number"
    ? `Index generation ${index.generation} is current.`
    : "Index is ready.";
}

export class StorageUI {
  private panel = get<HTMLDialogElement>("storage-panel");
  private editor = get<HTMLDialogElement>("source-editor");
  private panelContent = get("storage-panel-content");
  private editorContent = get("source-editor-content");
  private storageId = "";
  private panelEpoch = 0;
  private editorEpoch = 0;
  private editorVersion = 0;
  private editorStorageId = "";
  private editorBusy = false;
  // biome-ignore lint/correctness/noUnusedPrivateClassMembers: assigned in showTab as declared class state
  private tab: Tab = "sources";
  private refreshTab: (() => void) | undefined;
  private refreshEditor: (() => void) | undefined;
  private markdownEditor: MarkdownEditor | undefined;
  private sourceType = "";
  private sourceText = "";

  constructor(private readonly options: StorageUIOptions) {
    get("close-storage-panel").addEventListener("click", () => this.panel.close());
    get("close-source-editor").addEventListener("click", () => {
      if (!this.editorBusy) this.editor.close();
    });
    this.editor.addEventListener("cancel", (event) => {
      if (this.editorBusy) event.preventDefault();
    });
    this.panel.addEventListener("close", () => {
      this.panelEpoch++;
      this.refreshTab = undefined;
    });
    this.editor.addEventListener("close", () => {
      this.markdownEditor?.destroy();
      this.markdownEditor = undefined;
      this.editorEpoch++;
      this.editorStorageId = "";
      this.refreshEditor = undefined;
    });
    for (const [index, tab] of tabs.entries()) {
      const control = get<HTMLButtonElement>(`storage-tab-${tab}`);
      control.addEventListener("click", () => this.showTab(tab));
      control.addEventListener("keydown", (event) => {
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : event.key === "ArrowRight"
                ? (index + 1) % tabs.length
                : event.key === "ArrowLeft"
                  ? (index + tabs.length - 1) % tabs.length
                  : undefined;
        if (next === undefined) return;
        event.preventDefault();
        this.showTab(tabs[next]);
        get(`storage-tab-${tabs[next]}`).focus();
      });
    }
  }

  open(storageId: string, name: string) {
    if (this.storageId !== storageId) {
      this.sourceType = "";
      this.sourceText = "";
    }
    this.storageId = storageId;
    get("storage-panel-title").textContent = name;
    if (!this.panel.open) this.panel.showModal();
    this.showTab("sources");
    get("storage-tab-sources").focus();
  }

  filesChanged(storageId: string) {
    if (this.panel.open && this.storageId === storageId) this.refreshTab?.();
    if (this.editor.open && this.editorStorageId === storageId) {
      this.editorVersion++;
      this.refreshEditor?.();
    }
  }

  /** Call after accepting a live model snapshot, once its source index is current. */
  observe(snapshot: ModelSnapshot) {
    this.filesChanged(snapshot.document.id);
  }

  create(storageId: string, type: string, options: EditorOptions = {}) {
    return this.openEditor(storageId, type, undefined, options);
  }
  edit(storageId: string, type: string, id: string, options: EditorOptions = {}) {
    return this.openEditor(storageId, type, id, options);
  }

  private showTab(tab: Tab) {
    this.tab = tab;
    this.refreshTab = undefined;
    const epoch = ++this.panelEpoch;
    const storageId = this.storageId;
    const current = () => this.panel.open && epoch === this.panelEpoch;
    for (const candidate of tabs) {
      const control = get(`storage-tab-${candidate}`);
      control.setAttribute("aria-selected", String(candidate === tab));
      control.tabIndex = candidate === tab ? 0 : -1;
    }
    this.panelContent.setAttribute("aria-labelledby", `storage-tab-${tab}`);
    this.panelContent.replaceChildren(text("p", "Loading…", "storage-note"));
    const promise = {
      sources: () => this.sources(storageId, current),
      search: () => this.search(storageId, current),
      index: () => this.index(storageId, current),
      status: () => this.status(storageId, current),
    }[tab]();
    void promise.catch((error) => {
      if (current())
        this.panelContent.replaceChildren(
          text("p", errorText(error), "storage-note storage-error"),
        );
    });
  }

  private async sources(id: string, current: () => boolean) {
    const [types, storages] = await Promise.all([
      this.options.api<SourceTypeSummary[]>(`${pathFor(id)}/source-types`),
      this.options.api<StorageSummary[]>("/api/storages").catch(() => []),
    ]);
    if (!current()) return;
    const form = text("form", "", "storage-toolbar");
    const storage = text("select");
    storage.append(...storages.map((item) => new Option(item.name, item.id)));
    if (!storages.some((item) => item.id === id))
      storage.append(new Option(get("storage-panel-title").textContent || id, id));
    storage.value = id;
    storage.title = "Browse source objects while keeping the active diagram open.";
    storage.addEventListener("change", () => {
      const selected = storages.find((item) => item.id === storage.value);
      if (current() && selected) this.open(selected.id, selected.name);
    });
    const type = text("select");
    type.append(new Option("All types", ""));
    const groups = new Map<string, HTMLOptGroupElement>();
    const byName = new Map(types.map((entry) => [entry.name, entry]));
    for (const entry of types) {
      let group = groups.get(entry.group);
      if (!group) {
        group = text("optgroup");
        group.label = human(entry.group);
        groups.set(entry.group, group);
        type.append(group);
      }
      group.append(new Option(human(entry.name), entry.name));
    }
    type.value = byName.has(this.sourceType) ? this.sourceType : "";
    const query = text("input");
    query.type = "search";
    query.maxLength = 200;
    query.value = this.sourceText;
    const filter = text("button", "Filter", "button secondary");
    filter.type = "submit";
    const create = button(
      "New source",
      () => {
        void this.create(id, type.value || types[0].name, { place: true });
      },
      "primary",
    );
    create.disabled = !types.length;
    form.append(
      field("Source storage", storage),
      field("Source type", type),
      field("Filter sources", query),
      filter,
      create,
    );
    const notice = text("p", "", "storage-note");
    notice.setAttribute("role", "status");
    const results = text("div", "", "storage-results");
    const pages = text("div", "", "storage-pagination");
    this.panelContent.replaceChildren(form, notice, results, pages);
    let offset = 0;
    let request = 0;
    const load = async (next: number) => {
      const sequence = ++request;
      this.sourceType = type.value;
      this.sourceText = query.value;
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(next) });
      if (type.value) params.set("type", type.value);
      if (query.value.trim()) params.set("text", query.value.trim());
      note(notice, "Reading source files…");
      try {
        const data = await this.options.api<SourceList>(`${pathFor(id)}/sources?${params}`);
        if (!current() || sequence !== request) return;
        offset = data.offset;
        const selected = byName.get(type.value);
        note(notice, selected?.description ?? "");
        results.replaceChildren(
          ...data.objects.map((item) => {
            const label =
              typeof item.object.title === "string" && item.object.title
                ? item.object.title
                : typeof item.object.label === "string" && item.object.label
                  ? item.object.label
                  : typeof item.object.name === "string" && item.object.name
                    ? item.object.name
                    : item.id;
            const typeLabel = human(item.type);
            const subsystem = byName.get(item.type)?.group;
            const groupLabel = subsystem ? human(subsystem) : undefined;
            const caption = [
              groupLabel === typeLabel ? undefined : groupLabel,
              typeLabel,
              item.path,
              item.partial ? "Partial source" : undefined,
            ]
              .filter(Boolean)
              .join(" · ");
            return this.sourceRow(
              label,
              caption,
              () => void this.edit(id, item.type, item.id),
              item.entityId,
              id,
              item.type === "view" ? { modelId: id, viewId: item.id } : undefined,
              item.type === "view" &&
                Array.isArray(item.object.sources) &&
                item.object.sources.length > 0,
            );
          }),
        );
        if (!data.objects.length)
          results.append(text("p", "No sources match this selection.", "storage-note"));
        const nextPage = button("Next", () => void load(offset + data.limit));
        const prevPage = button("Previous", () => void load(Math.max(0, offset - data.limit)));
        nextPage.disabled = offset + data.limit >= data.total;
        prevPage.disabled = offset === 0;
        pages.replaceChildren(
          prevPage,
          text(
            "span",
            data.total
              ? `${offset + 1}–${offset + data.objects.length} of ${data.total}`
              : "0 sources",
          ),
          nextPage,
        );
      } catch (error) {
        if (current() && sequence === request) note(notice, errorText(error), true);
      }
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void load(0);
    });
    type.addEventListener("change", () => void load(0));
    this.refreshTab = () => void load(offset);
    await load(0);
  }

  private sourceRow(
    label: string,
    caption: string,
    open: () => void,
    entityId?: string,
    storageId?: string,
    viewReference?: ViewReferenceAddress,
    dynamic = false,
  ) {
    const row = text("div", "", "storage-result");
    row.dataset.dynamicView = String(dynamic);
    const detail = text("div");
    const name = text("strong", label);
    name.setAttribute("aria-label", viewAccessibleLabel(label, dynamic));
    if (dynamic) name.append(dynamicViewMarker());
    detail.append(name, text("small", caption));
    row.append(detail, button("Open source", open));
    if (viewReference && entityId && storageId)
      row.append(
        button("Open view", () =>
          this.perform(async () => {
            await this.options.locate(storageId, entityId, viewReference);
            this.panel.close();
          }),
        ),
      );
    const view = viewReference
      ? (this.options.activeView?.() ?? (storageId && this.options.currentView(storageId)))
      : storageId && this.options.currentView(storageId);
    if (entityId && storageId && view && view !== "@all") {
      row.append(
        button("Add to view", () =>
          this.perform(async () => {
            await this.options.include(storageId, entityId, viewReference);
            this.panel.close();
          }),
        ),
      );
    }
    return row;
  }

  private async search(id: string, current: () => boolean) {
    const status = await this.options.api<StorageStatus>(`${pathFor(id)}/status`);
    if (!current()) return;
    const embeddings = status.upstream.embeddings;
    const semantic =
      record(embeddings) &&
      typeof embeddings.provider === "string" &&
      embeddings.provider !== "disabled";
    const mode = text("select");
    mode.append(new Option("Full text", "fulltext"));
    if (semantic) mode.append(new Option("Hybrid", "hybrid"), new Option("Semantic", "semantic"));
    const query = text("input");
    query.type = "search";
    query.required = true;
    query.maxLength = 4_000;
    const submit = text("button", "Search", "button primary");
    submit.type = "submit";
    const form = text("form", "", "storage-toolbar");
    form.append(field("Search source content", query), field("Search mode", mode), submit);
    const notice = text("p", freshness(status.index), "storage-note");
    notice.setAttribute("role", "status");
    const results = text("div", "", "storage-results");
    this.panelContent.replaceChildren(form, notice, results);
    let request = 0;
    let lastQuery: { query: string; mode: string; topN: number } | undefined;
    const load = async (input: NonNullable<typeof lastQuery>) => {
      const sequence = ++request;
      lastQuery = input;
      submit.disabled = true;
      note(notice, "Searching…");
      try {
        const value = await this.options.api<SearchResult>(`${pathFor(id)}/search`, "POST", input);
        if (!current() || sequence !== request) return;
        note(
          notice,
          `${value.hits.length} ${value.hits.length === 1 ? "result" : "results"} · ${freshness(value.index)}`,
        );
        results.replaceChildren(
          ...value.hits.map((hit) =>
            this.sourceRow(
              hit.title || hit.name || hit.id,
              [`${human(hit.type)} · ${hit.id}`, hit.matchedChunk?.text ?? hit.fulltextExcerpt]
                .filter(Boolean)
                .join("\n")
                .slice(0, 4_096),
              () => void this.edit(id, hit.type, hit.id),
            ),
          ),
        );
      } catch (error) {
        if (current() && sequence === request) note(notice, errorText(error), true);
      } finally {
        if (current() && sequence === request) submit.disabled = false;
      }
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (submit.disabled || !query.value.trim()) return;
      void load({ query: query.value.trim(), mode: mode.value, topN: 30 });
    });
    this.refreshTab = () => {
      if (lastQuery) void load(lastQuery);
    };
  }

  private async index(id: string, current: () => boolean) {
    const tables = await this.options.api<IndexTable[]>(`${pathFor(id)}/index/tables`);
    if (!current()) return;
    if (!tables.length) {
      this.panelContent.replaceChildren(
        text("p", "No derived tables are available.", "storage-note"),
      );
      return;
    }
    const table = text("select");
    table.append(...tables.map((item) => new Option(item.name, item.name)));
    const column = text("select");
    const operator = text("select");
    operator.append(
      ...[
        ["eq", "Equals"],
        ["neq", "Does not equal"],
        ["contains", "Contains"],
        ["isNull", "Is empty"],
      ].map(([key, label]) => new Option(label, key)),
    );
    const input = text("input");
    input.maxLength = 4_096;
    const limit = text("input");
    limit.type = "number";
    limit.min = "1";
    limit.max = "200";
    limit.value = "50";
    limit.required = true;
    const submit = text("button", "Query index", "button primary");
    submit.type = "submit";
    const form = text("form", "", "storage-toolbar storage-index-form");
    form.append(
      field("Table", table),
      field("Filter field", column),
      field("Operator", operator),
      field("Filter value", input),
      field("Row limit", limit),
      submit,
    );
    const metadata = text("details", "", "storage-schema");
    const columnList = text("p");
    metadata.append(text("summary", "Table fields"), columnList);
    const notice = text("p", "Choose a table to read its cached rows.", "storage-note");
    notice.setAttribute("role", "status");
    const results = text("div", "", "storage-table");
    let request = 0;
    let lastQuery: IndexQuery | undefined;
    const schema = () => tables.find((item) => item.name === table.value)!;
    const columns = () => {
      column.replaceChildren(
        new Option("No filter", ""),
        ...schema().columns.map((item) => new Option(item.name, item.name)),
      );
      columnList.textContent = schema()
        .columns.map((item) => `${item.name} (${item.kind})`)
        .join(" · ");
    };
    const filterState = () => {
      operator.disabled = !column.value;
      input.disabled = !column.value || operator.value === "isNull";
    };
    table.addEventListener("change", () => {
      request++;
      lastQuery = undefined;
      submit.disabled = false;
      columns();
      filterState();
      results.replaceChildren();
      note(notice, "Query this table to refresh the rows.");
    });
    column.addEventListener("change", filterState);
    operator.addEventListener("change", filterState);
    columns();
    filterState();
    this.panelContent.replaceChildren(form, metadata, notice, results);
    const load = async (query: IndexQuery) => {
      const sequence = ++request;
      lastQuery = query;
      submit.disabled = true;
      note(notice, "Reading cached rows…");
      try {
        const result = await this.options.api<IndexPage>(
          `${pathFor(id)}/index/query`,
          "POST",
          query,
        );
        if (!current() || sequence !== request) return;
        note(
          notice,
          `${result.rows.length} ${result.rows.length === 1 ? "row" : "rows"} · ${freshness(result.freshness)}`,
        );
        const grid = text("table");
        const headings = text("tr");
        for (const column of result.columns) headings.append(text("th", column));
        const top = text("thead");
        top.append(headings);
        grid.append(top);
        const rows = text("tbody");
        for (const row of result.rows) {
          const line = text("tr");
          for (const key of result.columns) {
            const value = row[key];
            const cell = text(
              "td",
              value == null
                ? "—"
                : (typeof value === "object" ? JSON.stringify(value) : String(value)).slice(
                    0,
                    1_200,
                  ),
            );
            if (
              (key === "entity_id" ||
                (key === "id" && (query.table === "studio_nodes" || query.table === "nodes"))) &&
              typeof value === "string"
            ) {
              cell.replaceChildren(
                button(
                  value,
                  () =>
                    this.perform(async () => {
                      await this.options.locate(id, value);
                      this.panel.close();
                    }),
                  "storage-link",
                ),
              );
            }
            line.append(cell);
          }
          rows.append(line);
        }
        grid.append(rows);
        results.replaceChildren(grid);
      } catch (error) {
        if (current() && sequence === request) note(notice, errorText(error), true);
      } finally {
        if (current() && sequence === request) submit.disabled = false;
      }
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const query: IndexQuery = { table: table.value, limit: Number(limit.value), offset: 0 };
      if (column.value) {
        const kind = schema().columns.find((item) => item.name === column.value)?.kind;
        let value: unknown = input.value;
        if (operator.value !== "isNull" && kind === "boolean") {
          if (!["true", "false"].includes(input.value)) {
            note(notice, "Enter true or false for this field.", true);
            return;
          }
          value = input.value === "true";
        } else if (operator.value !== "isNull" && (kind === "integer" || kind === "number")) {
          value = Number(input.value);
          if (!input.value.trim() || !Number.isFinite(value)) {
            note(notice, "Enter a number for this field.", true);
            return;
          }
        }
        query.where = [
          {
            field: column.value,
            op: operator.value,
            ...(operator.value === "isNull" ? {} : { value }),
          },
        ];
      }
      void load(query);
    });
    this.refreshTab = () => {
      if (lastQuery) void load(lastQuery);
    };
  }

  private async status(id: string, current: () => boolean) {
    let request = 0;
    let rebuilding = false;
    const load = async () => {
      const sequence = ++request;
      const status = await this.options.api<StorageStatus>(`${pathFor(id)}/status`);
      if (!current() || sequence !== request) return;
      const summary = text("dl", "", "storage-status");
      const git = (key: string) => getSourceValue(status.git, [key]);
      const cadence = (key: string) => {
        const state = git(key);
        if (!record(state)) return "Unavailable";
        return [
          state.state ?? state.status ?? (state.enabled ? "Enabled" : "Disabled"),
          typeof state.dueAt === "number" ? `Due ${formatDialogLocalTime(state.dueAt)}` : undefined,
        ]
          .filter((item) => typeof item === "string" || typeof item === "number")
          .join(" · ");
      };
      const values = {
        "Source of truth": "Filesystem",
        "Storage path": status.path,
        Configuration: status.configPath,
        Views: status.viewsPath,
        Index: freshness(status.index),
        "Git commit": cadence("commit"),
        "Git push": cadence("push"),
      };
      for (const [key, value] of Object.entries(values))
        summary.append(text("dt", key), text("dd", value));
      const detail = text("details", "", "storage-schema");
      detail.open = this.panelContent.querySelector<HTMLDetailsElement>("details")?.open ?? false;
      detail.append(
        text("summary", "Index and Git details"),
        text("pre", json({ index: status.index, git: status.git })),
      );
      const notice = text("div", "", "storage-note");
      notice.setAttribute("role", "status");
      if (status.restartRequired)
        notice.append(text("p", "Configuration changes require a restart."));
      for (const item of status.issues)
        notice.append(text("p", item.message, `storage-${item.severity}`));
      const rebuild = button(
        "Rebuild index",
        () => {
          if (rebuilding) return;
          rebuilding = true;
          rebuild.disabled = true;
          note(notice, "Rebuilding the derived index from source files…");
          void this.options
            .api<StorageStatus>(`${pathFor(id)}/index/rebuild`, "POST", {})
            .then(async () => {
              rebuilding = false;
              if (current()) await load();
            })
            .catch((error) => {
              if (current()) note(notice, errorText(error), true);
            })
            .finally(() => {
              rebuilding = false;
              rebuild.disabled = false;
            });
        },
        "primary",
      );
      rebuild.disabled = rebuilding;
      this.panelContent.replaceChildren(
        summary,
        text("p", "Git settings are managed by the operator in .local.yaml.", "storage-note"),
        detail,
        notice,
        text("div", "", "storage-status-actions"),
      );
      this.panelContent.querySelector(".storage-status-actions")!.append(
        button("Refresh status", () => this.perform(load)),
        rebuild,
      );
    };
    this.refreshTab = () => this.perform(load);
    await load();
  }

  private async openEditor(
    id: string,
    type: string,
    sourceId: string | undefined,
    options: EditorOptions,
  ) {
    if (this.editor.open || this.editorBusy) return;
    const epoch = ++this.editorEpoch;
    const initialVersion = this.editorVersion;
    this.editorStorageId = id;
    this.refreshEditor = undefined;
    const viewId =
      type === "view"
        ? (this.options.activeView?.() ?? this.options.currentView(id))
        : this.options.currentView(id);
    const current = () => this.editor.open && this.editorEpoch === epoch;
    get("source-editor-title").textContent = sourceId
      ? `Edit ${human(type)}`
      : `New ${human(type)}`;
    this.markdownEditor?.destroy();
    this.markdownEditor = undefined;
    this.editorContent.replaceChildren(text("p", "Reading source schema…", "storage-note"));
    this.editor.showModal();
    try {
      const [sourceSchema, initialSource, types] = await Promise.all([
        this.options.api<Record<string, unknown>>(`${pathFor(id)}/source-schema/${encode(type)}`),
        sourceId
          ? this.options.api<SourceObject>(sourcePath(id, type, sourceId))
          : Promise.resolve(undefined),
        this.options.api<SourceTypeSummary[]>(`${pathFor(id)}/source-types`),
      ]);
      if (!current()) return;
      let source = initialSource;
      let guidance = sourceSchema["x-studio"];
      if (!sourceId && record(guidance) && typeof guidance.creationDisabled === "string") {
        const notice = text("p", guidance.creationDisabled, "storage-note");
        notice.setAttribute("role", "status");
        this.editorContent.replaceChildren(notice);
        get<HTMLButtonElement>("close-source-editor").focus();
        return;
      }
      const form = text("form", "", "source-edit-form");
      form.noValidate = true;
      let schema = source ? sourceSchema : sourceSchemaForCreation(sourceSchema);
      let appendOnly = !!source && record(guidance) && guidance.appendOnly === true;
      let readOnly = !!source?.partial || appendOnly;
      let object = source?.object ?? newSourceDraft(schema);
      if (source && !readOnly && options.relation)
        object = pendingRelation(object, options.relation);
      const sourceForm = new SourceForm(
        schema,
        object,
        source?.object,
        readOnly,
        (targetType) => async (request) => {
          const params = new URLSearchParams({
            type: targetType,
            text: request.query,
            offset: String(request.offset),
            limit: String(request.limit),
          });
          const result = await this.options.api<SourceList>(`${pathFor(id)}/sources?${params}`);
          return {
            ...result,
            items: result.objects.map((item) => ({
              id: item.id,
              label: String(item.object.title || item.object.label || item.object.name || item.id),
              type: human(item.type),
              owner: human(types.find((entry) => entry.name === item.type)?.group ?? item.type),
              identity: item.id,
              detail: item.partial ? "Partial source" : item.path,
            })),
          };
        },
      );
      const markdown = text("textarea");
      markdown.id = "source-markdown";
      markdown.maxLength = 800_000;
      markdown.value = source?.body ?? "";
      markdown.readOnly =
        readOnly || (!!source && record(guidance) && guidance.bodyImmutable === true);
      const markdownControl = markdownEditor(markdown, "Markdown body");
      this.markdownEditor = markdownControl;
      const markdownField = text("section", "", "storage-field storage-markdown-field");
      const markdownLabel = text("label", "Markdown body");
      markdownLabel.htmlFor = markdown.id;
      markdownField.append(markdownLabel, markdownControl.element);
      markdownField.hidden = record(guidance) && guidance.bodySupported === false;
      const notice = text("p", "", "storage-note");
      notice.setAttribute("role", "status");
      const descriptor = types.find((item) => item.name === type);
      const schemaDetails = text("details", "", "storage-schema");
      const schemaText = text("pre", json(schema));
      schemaDetails.append(text("summary", "Full JSON Schema"), schemaText);
      const add = text("input");
      add.type = "checkbox";
      add.checked = !!(options.place || options.relation);
      const placeOption = field("Add to current view", add);
      placeOption.classList.add("storage-check");
      placeOption.hidden = !viewId || viewId === "@all" || (!!source && !options.relation);
      const savedPath = text("p", source?.path ?? "", "source-record-path");
      if (source) form.append(savedPath);
      if (descriptor) form.append(text("p", descriptor.description, "storage-note"));
      if (options.relation)
        form.append(
          text(
            "p",
            `Review relations.${options.relation.path} before saving.`,
            "source-relation-note",
          ),
        );
      form.append(
        sourceForm.fields,
        markdownField,
        sourceForm.advanced,
        schemaDetails,
        placeOption,
        notice,
      );
      const actions = text("div", "", "storage-edit-actions");
      const save = text("button", "Save source", "button primary");
      save.type = "submit";
      const applyPreview = button("Use repaired JSON", () => {
        if (!repaired) return;
        const error = sourceForm.replace(repaired.value, repaired.baseline);
        applyPreview.hidden = true;
        note(notice, error ?? "Repaired JSON is in the draft.", !!error);
      });
      applyPreview.hidden = true;
      let repaired:
        | { value: Record<string, unknown>; baseline?: Record<string, unknown> }
        | undefined;
      form.addEventListener("input", () => {
        repaired = undefined;
        applyPreview.hidden = true;
      });
      const editableActions: HTMLButtonElement[] = [];
      const showSourceState = (previouslyReadOnly = readOnly) => {
        editableActions.forEach((control) => {
          control.hidden = readOnly;
        });
        if (readOnly) applyPreview.hidden = true;
        markdown.readOnly =
          readOnly || (!!source && record(guidance) && guidance.bodyImmutable === true);
        markdownField.hidden = record(guidance) && guidance.bodySupported === false;
        if (source?.partial) {
          note(
            notice,
            [
              "Partial source. Repair the Markdown file on disk before editing here.",
              ...(source.issues?.map((issue) => issue.message) ?? []),
            ].join("\n"),
            true,
          );
        } else if (appendOnly) {
          note(
            notice,
            "Saved observations are append-only. Their fields and Markdown body are read-only.",
          );
        } else if (previouslyReadOnly) note(notice, "");
      };
      const acceptSource = (latest: SourceObject) => {
        if (!source) return;
        const previouslyReadOnly = readOnly;
        const body = rebaseDraftValue(source.body, markdown.value, latest.body);
        if (markdown.value !== body) {
          const focused = document.activeElement === markdown;
          const { selectionStart, selectionEnd, selectionDirection, scrollTop } = markdown;
          markdown.value = body;
          if (focused) markdown.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
          markdown.scrollTop = scrollTop;
          markdownControl.refresh();
        }
        source = latest;
        readOnly = latest.partial || appendOnly;
        sourceForm.rebase(latest.object, readOnly, schema);
        savedPath.textContent = latest.path;
        showSourceState(previouslyReadOnly);
      };
      let sourceRequest = 0;
      let refreshPending = false;
      let refreshing = false;
      const readLatest = async (duringAction = false): Promise<boolean> => {
        if (!current()) return false;
        const sequence = ++sourceRequest;
        const version = this.editorVersion;
        let latest: SourceObject | undefined;
        let latestSchema: Record<string, unknown>;
        try {
          [latestSchema, latest] = await Promise.all([
            this.options.api<Record<string, unknown>>(
              `${pathFor(id)}/source-schema/${encode(type)}`,
            ),
            source
              ? this.options.api<SourceObject>(sourcePath(id, type, source.id))
              : Promise.resolve(undefined),
          ]);
        } catch (error) {
          if (!current() || sequence !== sourceRequest) return false;
          if (!duringAction && (this.editorBusy || version !== this.editorVersion)) {
            refreshPending = true;
            return false;
          }
          if (source && record(error) && error.status === 404) {
            this.editor.close();
            this.refreshTab?.();
            return false;
          }
          throw error;
        }
        if (!current() || sequence !== sourceRequest) return false;
        if (!duringAction && (this.editorBusy || version !== this.editorVersion)) {
          refreshPending = true;
          return false;
        }
        guidance = latestSchema["x-studio"];
        schema = source ? latestSchema : sourceSchemaForCreation(latestSchema);
        appendOnly = !!source && record(guidance) && guidance.appendOnly === true;
        schemaText.textContent = json(schema);
        if (latest) acceptSource(latest);
        else sourceForm.updateSchema(schema);
        return true;
      };
      const requestRefresh = () => {
        refreshPending = true;
        if (refreshing || this.editorBusy || !current()) return;
        refreshing = true;
        void (async () => {
          while (refreshPending && current() && !this.editorBusy) {
            refreshPending = false;
            await readLatest();
          }
        })()
          .catch((error) => {
            if (current()) note(notice, errorText(error), true);
          })
          .finally(() => {
            refreshing = false;
            if (refreshPending && current() && !this.editorBusy) requestRefresh();
          });
      };
      const run = (action: () => Promise<void>) => {
        if (this.editorBusy) return;
        this.editorBusy = true;
        const controls = [
          ...form.querySelectorAll<
            HTMLButtonElement | HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement
          >("button, textarea, input, select"),
        ];
        const disabled = controls.map((control) => control.disabled);
        controls.forEach((control) => {
          control.disabled = true;
        });
        sourceForm.setBusy(true);
        form.inert = true;
        get<HTMLButtonElement>("close-source-editor").disabled = true;
        void action()
          .catch((error) => {
            if (!current()) return;
            if (source && record(error) && error.status === 404) {
              this.editor.close();
              this.refreshTab?.();
              return;
            }
            note(notice, errorText(error), true);
          })
          .finally(() => {
            this.editorBusy = false;
            controls.forEach((control, i) => {
              control.disabled = disabled[i];
            });
            sourceForm.setBusy(false);
            form.inert = false;
            get<HTMLButtonElement>("close-source-editor").disabled = false;
            if (refreshPending && current()) requestRefresh();
          });
      };
      const validate = (repair: boolean) => {
        let input: unknown;
        try {
          input = repair ? sourceForm.repairInput() : sourceForm.parse();
        } catch (error) {
          note(notice, errorText(error), true);
          return;
        }
        const baseline = repair ? sourceForm.inputBaseline : source?.object;
        run(async () => {
          repaired = undefined;
          applyPreview.hidden = true;
          const preview = await this.options.api<ValidationResult>(
            `${pathFor(id)}/source-validate`,
            "POST",
            { type, input, repair },
          );
          if (preview.success && repair && preview.repairs?.length && record(preview.value)) {
            repaired = { value: preview.value, baseline };
            applyPreview.hidden = false;
          }
          const notices = (preview.success ? preview.repairs : preview.errors)?.map((item) =>
            [item.path, item.message].filter(Boolean).join(" · "),
          );
          note(
            notice,
            notices?.join("\n") ||
              (preview.success ? "Source JSON is valid." : "Source JSON failed validation."),
            !preview.success,
          );
        });
      };
      editableActions.push(
        button("Validate JSON", () => validate(false)),
        button("Preview repair", () => validate(true)),
      );
      actions.append(...editableActions, applyPreview);
      const showCommitted = (result: BlockedProjection) => {
        this.editorEpoch++;
        this.refreshEditor = undefined;
        this.editorContent.replaceChildren(
          text("p", result.projection.message, "storage-note"),
          button("Close", () => this.editor.close()),
        );
        this.refreshTab?.();
      };
      if (source) {
        const remove = button(
          "Delete source",
          async () => {
            if (
              !source ||
              !(await confirmAction({
                title: "Delete source",
                message: `Delete “${source.id}” from this storage and its views?`,
                confirmLabel: "Delete source",
                danger: true,
              }))
            )
              return;
            run(async () => {
              let result: SourceDeletionResult | undefined;
              {
                const checksum = source!.checksum;
                try {
                  result = await this.options.api<SourceDeletionResult>(
                    sourcePath(id, type, source!.id),
                    "DELETE",
                    { expectedChecksum: checksum },
                  );
                } catch (error) {
                  if (!record(error) || error.status !== 409 || error.code === "SOURCE_BUSY")
                    throw error;
                  if (!(await readLatest(true))) return;
                  if (source!.checksum === checksum) throw error;
                  // The revision changed after the user confirmed: never
                  // auto-retry against it. The refreshed source is open;
                  // deleting it requires a fresh confirmation.
                  note(
                    notice,
                    "Another edit arrived while deleting. The latest source is open; choose Delete source to continue.",
                  );
                  return;
                }
              }
              if (!result) return;
              if ("committed" in result) return showCommitted(result);
              await this.options.changed(result.snapshot).finally(() => this.editor.close());
              this.refreshTab?.();
            });
          },
          "danger-link",
        );
        editableActions.push(remove);
        actions.append(remove);
      }
      editableActions.push(save);
      actions.append(
        button("Cancel", () => this.editor.close()),
        save,
      );
      showSourceState();
      if (source?.entityId && viewId && viewId !== "@all" && !options.relation) {
        actions.append(
          button("Add to view", () =>
            run(async () => {
              await this.options.include(
                id,
                source!.entityId,
                type === "view" ? { modelId: id, viewId: source!.id } : undefined,
              );
              this.editor.close();
              if (this.panel.open) this.panel.close();
            }),
          ),
        );
      }
      form.append(actions);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (readOnly || this.editorBusy) return;
        try {
          sourceForm.parse();
        } catch (error) {
          note(notice, errorText(error), true);
          return;
        }
        run(async () => {
          let response: SourceMutationResult | undefined;
          for (let attempt = 0; attempt < 2; attempt++) {
            if (readOnly) return;
            const checksum = source?.checksum;
            const input = { object: sourceForm.parse(), body: markdown.value };
            try {
              response = source
                ? await this.options.api<SourceMutationResult>(
                    sourcePath(id, type, source.id),
                    "PUT",
                    { ...input, expectedChecksum: checksum },
                  )
                : await this.options.api<SourceMutationResult>(`${pathFor(id)}/sources`, "POST", {
                    type,
                    ...input,
                  });
              break;
            } catch (error) {
              if (!source || !record(error) || error.status !== 409 || error.code === "SOURCE_BUSY")
                throw error;
              if (!(await readLatest(true))) return;
              if (source.checksum === checksum) throw error;
              if (attempt)
                note(
                  notice,
                  "Another edit arrived while saving. Your draft is preserved; choose Save source to apply it.",
                );
            }
          }
          if (!response) return;
          if ("committed" in response) return showCommitted(response);
          const placement =
            viewId && (add.checked || (viewId === "@all" && (options.position || options.relation)))
              ? {
                  viewId,
                  entityId: response.source.entityId,
                  position: options.position,
                  relation: options.relation,
                  ...(type === "view"
                    ? { viewReference: { modelId: id, viewId: response.source.id } }
                    : {}),
                }
              : undefined;
          await this.options
            .changed(response.snapshot, placement)
            .finally(() => this.editor.close());
          this.refreshTab?.();
        });
      });
      this.editorContent.replaceChildren(form);
      sourceForm.focus();
      this.refreshEditor = requestRefresh;
      if (initialVersion !== this.editorVersion) requestRefresh();
    } catch (error) {
      if (!current()) return;
      if (sourceId && record(error) && error.status === 404) {
        this.editor.close();
        this.refreshTab?.();
      } else
        this.editorContent.replaceChildren(
          text("p", errorText(error), "storage-note storage-error"),
        );
    }
  }

  private perform(action: () => Promise<void>) {
    void action().catch((error) => {
      const notice = this.panelContent.querySelector<HTMLElement>('.storage-note[role="status"]');
      if (notice) note(notice, errorText(error), true);
    });
  }
}
