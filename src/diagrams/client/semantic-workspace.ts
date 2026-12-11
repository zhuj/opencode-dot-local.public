import { buildSemanticCatalog } from "../../subsystems/semantics/catalog.ts";
import type {
  SemanticCatalog,
  SemanticProjection,
  SemanticStatement,
} from "../../subsystems/semantics/read-contracts.ts";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { projectModelStatements, semanticEntityReference } from "../semantic-projection.js";
import { assertionDetails, assertionValueText } from "./assertion-ui.js";
import { formatDialogDate } from "./dialog-date.js";
import { pickIdentity } from "./identity-picker.js";
import { localIdentityProvider } from "./identity-picker-model.js";
import "./semantic-workspace.css";

type Lens = "statements" | "facts" | "vocabulary";
interface SemanticWorkspaceContext {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  selectedObject(): string | undefined;
  reveal(id: string): Promise<void>;
  edit(id: string): Promise<void>;
  annotate(id: string): Promise<void>;
  compose(subjectId?: string): Promise<void>;
  schema(owner: string): void;
  report(error: unknown): void;
}
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, value = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = value;
  result.className = className;
  return result;
};
const button = (label: string, action: () => void, className = "button secondary") => {
  const result = node("button", label, className);
  result.type = "button";
  result.addEventListener("click", action);
  return result;
};

/** Coordinated read lenses over one model. Writes continue through existing owning editors. */
export class SemanticWorkspaceUI {
  private dialog?: HTMLDialogElement;
  private base?: ModelSnapshot;
  private projection?: SemanticProjection;
  private catalog?: SemanticCatalog;
  private lens: Lens = "statements";
  private focus?: string;
  private selectedEntry?: string;
  private offset = 0;
  private referenceIds = new Map<string, string>();
  private labels = new Map<string, string>();
  private search?: HTMLInputElement;
  private state?: HTMLSelectElement;
  private result?: HTMLElement;
  private detail?: HTMLElement;
  private status?: HTMLElement;
  private page?: HTMLElement;
  private tabs: HTMLButtonElement[] = [];

  constructor(private readonly context: SemanticWorkspaceContext) {}

  open(lens: Lens = "statements", objectId = this.context.selectedObject()): void {
    if (!this.context.snapshot() || !this.context.profile()) return;
    this.lens = lens;
    this.focus = undefined;
    this.selectedEntry = undefined;
    this.offset = 0;
    if (this.dialog?.open) {
      this.refresh(true);
      this.selectObject(objectId);
      this.render();
      return;
    }
    const prior = document.activeElement;
    const dialog = node("dialog", "", "semantic-workspace");
    this.dialog = dialog;
    dialog.setAttribute("aria-labelledby", "semantic-workspace-title");
    const header = node("header");
    const title = node("h2", "Facts & vocabulary");
    title.id = "semantic-workspace-title";
    const close = button("Close", () => dialog.close());
    header.append(title, close);
    const help = node(
      "p",
      "Explore shared model facts, inspect their evidence, and browse the registered vocabulary. Literal values stay inline. Edit each fact through its owning object or source.",
      "semantic-help",
    );
    const tablist = node("nav");
    tablist.setAttribute("role", "tablist");
    tablist.setAttribute("aria-label", "Semantic workspace lenses");
    this.tabs = (["statements", "facts", "vocabulary"] as const).map((value, index, values) => {
      const tab = button(
        value === "statements" ? "Statements" : value === "facts" ? "Object facts" : "Vocabulary",
        () => {
          this.lens = value;
          this.selectedEntry = undefined;
          this.offset = 0;
          this.render();
        },
      );
      tab.dataset.lens = value;
      tab.id = `semantic-tab-${value}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", "semantic-results");
      tab.addEventListener("keydown", (event) => {
        const next =
          event.key === "ArrowRight"
            ? (index + 1) % values.length
            : event.key === "ArrowLeft"
              ? (index + values.length - 1) % values.length
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? values.length - 1
                  : undefined;
        if (next !== undefined) {
          event.preventDefault();
          this.tabs[next].click();
          this.tabs[next].focus();
        }
      });
      tablist.append(tab);
      return tab;
    });
    const controls = node("div", "", "semantic-controls");
    const search = node("input");
    search.type = "search";
    search.placeholder = "Search facts, types, predicates or IDs…";
    search.setAttribute("aria-label", "Search facts and vocabulary");
    this.search = search;
    const state = node("select");
    state.setAttribute("aria-label", "Statement review or origin filter");
    state.append(
      ...[
        ["", "All review states and origins"],
        ["accepted", "Accepted"],
        ["proposed", "Proposed"],
        ["disputed", "Disputed"],
        ["superseded", "Superseded"],
        ["retracted", "Retracted"],
        ["inferred", "Inferred origin"],
      ].map(([value, label]) => new Option(label, value)),
    );
    this.state = state;
    const choose = button("Choose object…", () => void this.chooseObject());
    const add = button("Add relationship…", () => {
      const id = this.focus && this.referenceIds.get(this.focus);
      dialog.close();
      void this.context.compose(id || undefined).catch(this.context.report);
    });
    controls.append(search, state, choose, add);
    const status = node("p", "", "semantic-status");
    status.setAttribute("role", "status");
    this.status = status;
    const content = node("div", "", "semantic-content");
    const result = node("section", "", "semantic-results");
    result.id = "semantic-results";
    result.setAttribute("role", "tabpanel");
    this.result = result;
    const detail = node("aside", "", "semantic-detail");
    detail.setAttribute("aria-label", "Selected fact or vocabulary entry");
    this.detail = detail;
    content.append(result, detail);
    const footer = node("footer");
    this.page = node("div", "", "semantic-pagination");
    footer.append(
      this.page,
      button("Refresh facts", () => this.refresh(true)),
      button("Type graph…", () => {
        dialog.close();
        this.context.schema("");
      }),
    );
    dialog.append(header, help, tablist, controls, status, content, footer);
    document.body.append(dialog);
    search.addEventListener("input", () => {
      this.offset = 0;
      this.render();
    });
    state.addEventListener("change", () => {
      this.offset = 0;
      this.render();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      this.dialog = undefined;
      this.base = undefined;
      this.tabs = [];
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus();
    });
    dialog.showModal();
    this.refresh(true);
    this.selectObject(objectId);
    this.render();
    search.focus();
  }

  refresh(force = false): void {
    if (!this.dialog?.open) return;
    const base = this.context.snapshot(),
      profile = this.context.profile();
    if (!base || !profile) {
      this.dialog.close();
      return;
    }
    if (!force && base.checksum === this.base?.checksum) return;
    if (this.base && this.base.document.id !== base.document.id) this.focus = undefined;
    this.base = base;
    this.catalog = buildSemanticCatalog([], [profile]);
    this.projection = projectModelStatements(base.document, profile);
    this.referenceIds.clear();
    this.labels.clear();
    for (const entity of Object.values(base.document.entities))
      this.referenceIds.set(semanticEntityReference(entity, profile, base.document), entity.id);
    for (const object of this.projection.objects) {
      this.labels.set(object.reference, object.label);
      if (base.document.relationships[object.id])
        this.referenceIds.set(object.reference, object.id);
    }
    this.render();
  }

  private label = (reference: string) => this.labels.get(reference) ?? reference;
  private selectObject(id?: string): void {
    if (id) this.focus = [...this.referenceIds].find(([, objectId]) => objectId === id)?.[0];
  }
  private async chooseObject() {
    const projection = this.projection;
    if (!projection) return;
    const choices = projection.objects.map((item) => ({
      id: item.reference,
      label: item.label,
      type: item.type,
      owner: item.origin.owner,
      detail: item.origin.sourceKind,
    }));
    const result = await pickIdentity({
      title: "Object facts",
      provider: localIdentityProvider(choices),
      selected: choices.filter((choice) => choice.id === this.focus),
    });
    if (!result?.[0] || !this.dialog?.open) return;
    this.focus = result[0].id;
    this.lens = "facts";
    this.offset = 0;
    this.render();
  }
  private run(action: () => Promise<void>) {
    this.dialog?.close();
    void action().catch(this.context.report);
  }

  private statementDetails(statement: SemanticStatement) {
    const detail = this.detail!;
    detail.replaceChildren(node("h3", "Statement"));
    const predicate = this.catalog?.predicates.find((item) => item.id === statement.predicate);
    detail.append(
      node(
        "p",
        `${this.label(statement.subject)} — ${predicate?.label ?? statement.predicate} → ${assertionValueText(statement.object, this.label, true)}`,
        "assertion-sentence",
      ),
      node("code", statement.id),
      node("p", `Owner: ${statement.origin.owner} · ${statement.origin.sourceKind}`),
    );
    if (statement.origin.fieldPath)
      detail.append(node("p", `Source field: ${statement.origin.fieldPath}`));
    if (statement.origin.path) detail.append(node("code", statement.origin.path));
    detail.append(assertionDetails(statement.annotation, this.label, true));
    const sourceId = this.referenceIds.get(statement.origin.sourceRef ?? statement.subject);
    if (sourceId)
      detail.append(
        button("Open owning object / source", () => this.run(() => this.context.edit(sourceId))),
      );
    const relationshipId = this.referenceIds.get(statement.id);
    if (relationshipId && this.base?.document.relationships[relationshipId])
      detail.append(
        button("Edit conditions & evidence…", () =>
          this.run(() => this.context.annotate(relationshipId)),
        ),
      );
    const subjectId = this.referenceIds.get(statement.subject);
    if (subjectId)
      detail.append(
        button("Locate subject in diagram", () => this.run(() => this.context.reveal(subjectId))),
      );
    detail.append(
      button("Inspect predicate", () => {
        this.lens = "vocabulary";
        this.selectedEntry = `predicate:${statement.predicate}`;
        this.search!.value = statement.predicate;
        this.offset = 0;
        this.render();
      }),
    );
  }

  private typeList(title: string, values: readonly string[]): HTMLElement {
    const section = node("details");
    section.open = values.length <= 6;
    section.append(node("summary", `${title} (${values.length})`));
    const list = node("ul");
    const labels = new Map(this.catalog?.types.map((type) => [type.id, type.label]));
    for (const id of values) {
      const item = node("li", labels.get(id) ?? id);
      if (labels.has(id)) item.append(node("code", id));
      list.append(item);
    }
    section.append(values.length ? list : node("p", "Unspecified"));
    return section;
  }

  private render(): void {
    if (!this.result || !this.projection || !this.catalog || !this.base) return;
    for (const tab of this.tabs) {
      const active = tab.dataset.lens === this.lens;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    this.result.setAttribute("aria-labelledby", `semantic-tab-${this.lens}`);
    this.state!.hidden = this.lens === "vocabulary";
    this.result.replaceChildren();
    this.detail!.replaceChildren(
      node("p", "Choose a fact, type or predicate to inspect its identity, meaning and source."),
    );
    const words = (this.search?.value ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const match = (text: string) => words.every((word) => text.toLowerCase().includes(word));
    let rows: { id: string; key: string; label: string; detail: string; inspect(): void }[];
    if (this.lens === "vocabulary") {
      rows = [
        ...this.catalog.types.map((type) => ({
          id: type.id,
          key: `type:${type.id}`,
          label: type.label,
          detail: `Type · ${type.owner} · ${type.kind} · ${type.sourceKind}`,
          searchText: "",
          inspect: () => {
            this.detail!.replaceChildren(
              node("h3", type.label),
              node("code", type.id),
              node("p", `Type · ${type.owner} · ${type.sourceKind}`),
              node("p", type.description ?? "No additional description is registered."),
              button("Show predicates for this type", () => {
                this.search!.value = type.id;
                this.offset = 0;
                this.render();
              }),
              button("Open type graph", () => {
                this.dialog?.close();
                this.context.schema(type.owner);
              }),
            );
          },
        })),
        ...this.catalog.predicates.map((predicate) => ({
          id: predicate.id,
          key: `predicate:${predicate.id}`,
          label: predicate.label,
          detail: `Predicate · ${predicate.owner} · ${predicate.kind} · ${predicate.domain.length} subject ${predicate.domain.length === 1 ? "type" : "types"} → ${predicate.range.length === 1 ? predicate.range[0] : `${predicate.range.length} target types`}`,
          searchText: `${predicate.domain.join(" ")} ${predicate.range.join(" ")}`,
          inspect: () => {
            this.detail!.replaceChildren(
              node("h3", predicate.label),
              node("code", predicate.id),
              node("p", predicate.description ?? "Registered predicate"),
              this.typeList("Subject types", predicate.domain),
              this.typeList("Value / target types", predicate.range),
              node(
                "p",
                [
                  predicate.cardinality && `Cardinality: ${predicate.cardinality}`,
                  predicate.sourcePath && `Source field: ${predicate.sourcePath}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
              node(
                "p",
                "Subsystem ownership groups descriptors. It does not declare a subtype hierarchy or an inference rule.",
              ),
              button("Find statements with this predicate", () => {
                this.lens = "statements";
                this.search!.value = predicate.id;
                this.offset = 0;
                this.render();
              }),
            );
            if (predicate.property) {
              const property = predicate.property;
              const rules = [
                property.required && "Required",
                property.integer && "Whole number",
                property.minimum !== undefined && `Minimum: ${property.minimum}`,
                property.maximum !== undefined && `Maximum: ${property.maximum}`,
                property.minLength !== undefined && `Minimum length: ${property.minLength}`,
                property.maxLength !== undefined && `Maximum length: ${property.maxLength}`,
                property.format && `Format: ${property.format}`,
                property.unit && `Unit: ${property.unit}`,
                property.options && `Choices: ${property.options.join(", ")}`,
              ].filter(Boolean);
              this.detail!.append(
                node("h4", "Field constraints"),
                node("p", rules.join(" · ") || "No additional field constraints."),
              );
            }
          },
        })),
      ].filter((item) => match(`${item.id} ${item.label} ${item.detail} ${item.searchText}`));
    } else {
      if (this.lens === "facts") {
        this.result.append(
          node("h3", this.focus ? this.label(this.focus) : "Choose an object to inspect its facts"),
        );
        if (this.focus) {
          this.result.append(node("code", this.focus));
          this.result.append(
            button("Show all model statements", () => {
              this.lens = "statements";
              this.render();
            }),
          );
        }
      }
      const predicates = new Map(
        this.catalog.predicates.map((predicate) => [predicate.id, predicate]),
      );
      rows = this.projection.statements
        .filter(
          (statement) =>
            this.lens !== "facts" ||
            (!!this.focus &&
              (statement.subject === this.focus ||
                (statement.object.kind === "reference" &&
                  statement.object.reference === this.focus))),
        )
        .filter(
          (statement) =>
            !this.state!.value ||
            statement.annotation?.reviewState === this.state!.value ||
            (this.state!.value === "inferred" && statement.annotation?.origin === "inferred"),
        )
        .map((statement) => {
          const predicate = predicates.get(statement.predicate);
          const label = `${this.label(statement.subject)} — ${predicate?.label ?? statement.predicate} → ${assertionValueText(statement.object, this.label, true)}`;
          const conditions = statement.annotation?.qualifiers
            ?.map(
              (item) => `${item.predicate}: ${assertionValueText(item.value, this.label, true)}`,
            )
            .join("; ");
          const detail = [
            statement.predicate,
            statement.annotation?.reviewState,
            statement.annotation?.origin,
            statement.annotation?.validFrom &&
              `from ${formatDialogDate(statement.annotation.validFrom)}`,
            statement.annotation?.validUntil &&
              `until ${formatDialogDate(statement.annotation.validUntil)}`,
            conditions,
            statement.annotation?.evidence?.length
              ? `${statement.annotation.evidence.length} evidence sources`
              : undefined,
            `${statement.origin.owner} · ${statement.origin.sourceKind}`,
          ]
            .filter(Boolean)
            .join(" · ");
          return {
            id: statement.id,
            key: `statement:${statement.id}`,
            label,
            detail,
            inspect: () => this.statementDetails(statement),
            subject: statement.subject,
            object: statement.object,
            storedDates: [
              statement.annotation?.validFrom,
              statement.annotation?.validUntil,
              ...(statement.annotation?.qualifiers?.map((item) =>
                assertionValueText(item.value, this.label),
              ) ?? []),
            ].join(" "),
          };
        })
        .filter((item) =>
          match(
            `${item.id} ${item.label} ${item.detail} ${item.subject} ${JSON.stringify(item.object)} ${item.storedDates}`,
          ),
        );
    }
    if (this.offset >= rows.length) this.offset = 0;
    const list = node("div", "", "semantic-row-list");
    for (const row of rows.slice(this.offset, this.offset + 30)) {
      const item = button(
        "",
        () => {
          this.selectedEntry = row.key;
          for (const other of this.result!.querySelectorAll<HTMLButtonElement>(".semantic-row"))
            other.setAttribute("aria-pressed", String(other === item));
          row.inspect();
        },
        "semantic-row",
      );
      item.setAttribute("aria-pressed", String(row.key === this.selectedEntry));
      item.append(node("strong", row.label), node("small", row.detail));
      if (this.lens === "vocabulary") item.append(node("code", row.id));
      list.append(item);
      if (row.key === this.selectedEntry) row.inspect();
    }
    if (!rows.length)
      list.append(
        node(
          "p",
          this.lens === "facts" && !this.focus
            ? "Use Choose object to begin."
            : "No results in the loaded observation match these filters.",
        ),
      );
    this.result.append(list);
    this.status!.textContent =
      `${this.base.document.name} · ${rows.length} matching ${this.lens === "vocabulary" ? "entries" : "statements"} · ${this.projection.truncated ? "Observation is limited; absence is not confirmed." : "Loaded model observation"}${this.projection.issues.length ? ` · ${this.projection.issues.length} source issues` : ""}`;
    if (this.projection.issues.length) {
      const issues = node("details");
      issues.append(node("summary", "Observation issues"));
      for (const issue of this.projection.issues)
        issues.append(node("p", `${issue.code}: ${issue.message}`));
      this.result.append(issues);
    }
    const previous = button("Previous", () => {
      this.offset = Math.max(0, this.offset - 30);
      this.render();
    });
    previous.disabled = !this.offset;
    const next = button("Next", () => {
      this.offset += 30;
      this.render();
    });
    next.disabled = this.offset + 30 >= rows.length;
    this.page!.replaceChildren(
      previous,
      node(
        "span",
        rows.length
          ? `${this.offset + 1}–${Math.min(this.offset + 30, rows.length)} of ${rows.length}`
          : "0 entries",
      ),
      next,
    );
  }
}
