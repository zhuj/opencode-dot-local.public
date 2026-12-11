import {
  isDocumentationUrl,
  type ModelSnapshot,
  type Operation,
  type Profile,
  type ViewSource,
} from "../contracts.js";
import { createGraphQuerySnapshot, type GraphQueryResult } from "../graph-query.js";
import { entityCaption, relationshipCaption } from "../projections.js";
import { createQueryRunner } from "../query-runner.js";
import { resolveViewGeneration } from "../view-evolution/state.js";
import type {
  CompiledViewPrefill,
  PrefillParameter,
  PrefillRecipe,
  PrefillValues,
} from "../view-prefill/contracts.js";
import {
  compileViewPrefill,
  prefillAnchorOptions,
  prefillDefaults,
  prefillTypeOptions,
  selectionQueryFailure,
  selectionRecipeBindings,
  viewPrefillRecipes,
} from "../view-prefill/index.js";
import { createUuid } from "./id.js";
import { createJqEditor } from "./jq-editor.js";
import { LatestQueryTask } from "./query-task.js";
import {
  assertPrefillPreviewCurrent,
  assertSelectionPrefillSeeds,
  bindSelectionPrefillSeeds,
  checkedPrefillSelection,
  type PrefillDraft,
  type PrefillSelection,
  prefillDraft,
  prefillIncludeOperations,
  prefillLimitFeedback,
  prefillSourceOperation,
  readPrefillDraft,
  requiredSelectionPrefillSeeds,
  sourcePrefillDraft,
  standalonePrefillQuery,
} from "./view-prefill-state.js";
import "./view-prefill-ui.css";

const recentKey = "diagram:view-prefill:recent:v1";
let sequence = 0;
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, value = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = value;
  result.className = className;
  return result;
};
const button = (label: string, action: () => void, className = "button secondary") => {
  const control = element("button", label, className);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
};
const hint = (value: string) => element("small", value, "prefill-hint");
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface RecentPrefill {
  modelId: string;
  viewTypeId: string;
  draft: PrefillDraft;
}
function recentPrefills(): RecentPrefill[] {
  try {
    const raw = localStorage.getItem(recentKey);
    if (!raw || raw.length > 200_000) return [];
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return [];
    return values.slice(0, 12).flatMap((value) => {
      if (
        !value ||
        typeof value !== "object" ||
        typeof value.modelId !== "string" ||
        typeof value.viewTypeId !== "string"
      )
        return [];
      const draft = readPrefillDraft(value.draft);
      return draft ? [{ modelId: value.modelId, viewTypeId: value.viewTypeId, draft }] : [];
    });
  } catch {
    return [];
  }
}

interface PrefillPanelOptions {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewTypeId: string;
  viewId?: string;
  selectedObjectIds?: string[];
  selectionSeeds?: string[];
  source?: ViewSource;
  currentSnapshot(): ModelSnapshot | undefined;
  currentProfile(): Profile | undefined;
  onChange(): void;
}
interface PreparedPrefill {
  base: ModelSnapshot;
  compiled: CompiledViewPrefill;
  selection: PrefillSelection;
  token: string;
}

/** The same generated form is embedded in New view and used to fill an existing view. */
export class ViewPrefillPanel {
  readonly element = element("section", "", "view-prefill-panel");
  private readonly recipeSelect = element("select");
  private readonly body = element("div", "", "prefill-body");
  private readonly description = element("p", "", "prefill-description");
  private readonly parameters = element("div", "", "prefill-parameter-grid");
  private readonly inclusions = element("div", "", "prefill-inclusion-grid");
  private readonly queryEditor = createJqEditor({
    label: "Generated jq query",
    value: "",
    rows: 11,
    readOnly: true,
    help: "This query is generated from the template settings. Validate previews its results. Copy the standalone query to edit it in View sources.",
    onValidate: () => {
      if (!this.busy) void this.preview();
    },
  });
  private readonly queryText = this.queryEditor.input;
  private readonly parameterText = element("pre");
  private readonly queryDetails = element("details", "", "prefill-query");
  private readonly scopeHint = hint(
    "This query searches the whole loaded model, including links and types hidden from this view. The saved query keeps that input scope and returns only the selected view types.",
  );
  private readonly result = element("div", "", "prefill-result");
  private readonly message = element("div", "", "prefill-error");
  private readonly saveSource = element("input");
  private readonly previewButton: HTMLButtonElement;
  private readonly reuseButton: HTMLButtonElement;
  private readonly savedRecipes = element("select");
  private readonly runner = createQueryRunner();
  private readonly task = new LatestQueryTask<GraphQueryResult>();
  private readonly id = `prefill-${++sequence}`;
  private recipes: PrefillRecipe[] = [];
  private recipe?: PrefillRecipe;
  private values: PrefillValues = {};
  private nodeTypes = new Set<string>();
  private edgeTypes = new Set<string>();
  private snapshot: ModelSnapshot;
  private profile: Profile;
  private viewTypeId: string;
  private prepared?: PreparedPrefill;
  private compiled?: CompiledViewPrefill;
  private generation = 0;
  private busy = false;
  private closed = false;

  constructor(private readonly options: PrefillPanelOptions) {
    this.snapshot = options.snapshot;
    this.profile = options.profile;
    this.viewTypeId = options.viewTypeId;
    const heading = element(
      "label",
      options.selectionSeeds
        ? "2. Choose a query template"
        : "Fill with existing objects (optional)",
      "prefill-heading",
    );
    this.recipeSelect.id = `${this.id}-recipe`;
    this.recipeSelect.dataset.testid = "prefill-recipe";
    heading.htmlFor = this.recipeSelect.id;
    this.recipeSelect.addEventListener("change", () => this.chooseRecipe(this.recipeSelect.value));
    this.reuseButton = button("Reuse last settings", () => this.restoreRecent());
    this.reuseButton.classList.add("prefill-reuse");
    const selector = element("div", "", "prefill-selector");
    selector.append(this.recipeSelect, this.reuseButton);
    this.savedRecipes.setAttribute("aria-label", "Reuse a saved query");
    this.savedRecipes.dataset.testid = "prefill-saved-recipe";
    this.savedRecipes.addEventListener("change", () => {
      const [viewId, sourceId] = this.savedRecipes.value.split("\u0000");
      const view = this.snapshot.document.views[viewId];
      const source = [...(view?.sources ?? []), ...(view?.generation?.templates ?? [])].find(
        (value) => value.id === sourceId,
      );
      if (source) this.restoreSource(source);
      this.savedRecipes.value = "";
    });
    const introduction = hint(
      options.selectionSeeds
        ? "Selected objects stay in the new view. The query adds their context. Choose an anchor explicitly when more than one selected object can fill a parameter."
        : "Choose a query to reuse objects from the shared model. Preview the result before adding it to this view.",
    );
    this.message.setAttribute("role", "alert");
    this.message.hidden = true;
    this.queryDetails.append(element("summary", "Parameters and executable query"));
    this.queryText.dataset.testid = "prefill-query";
    this.queryText.setAttribute("aria-label", "Generated jq query");
    this.queryEditor.setValidation({
      state: "idle",
      message: "Generated query · preview it to validate the current settings.",
    });
    this.parameterText.dataset.testid = "prefill-parameters";
    this.parameterText.setAttribute("aria-label", "Query parameters");
    const copy = button("Copy standalone query", () => void this.copyQuery());
    this.queryDetails.append(
      hint(
        "Parameters are bound separately to $params. Copy includes those values so the query can be reused in View sources.",
      ),
      this.parameterText,
      this.queryEditor.element,
      copy,
    );
    this.scopeHint.dataset.testid = "prefill-model-scope";
    this.scopeHint.hidden = true;
    this.previewButton = button("Preview objects", () => void this.preview());
    this.previewButton.dataset.testid = "prefill-preview";
    this.result.dataset.testid = "prefill-result";
    this.result.setAttribute("aria-live", "polite");
    this.saveSource.type = "checkbox";
    this.saveSource.dataset.testid = "prefill-save-source";
    this.saveSource.addEventListener("change", () => {
      this.fail("");
      if (this.prepared) this.renderResult(this.prepared.selection, this.prepared.base);
      options.onChange();
    });
    const source = element("label", "", "prefill-source-choice");
    const sourceLabel = element("span");
    sourceLabel.append(
      element("strong", "Keep this query for future updates"),
      hint(
        "New query-backed views use Review updates. Future matches are proposed before changing this view. Existing views keep their update policy. Objects added by hand retain their membership and layout.",
      ),
    );
    source.append(this.saveSource, sourceLabel);
    this.body.append(
      this.description,
      this.parameters,
      this.inclusions,
      this.scopeHint,
      this.queryDetails,
      source,
      this.previewButton,
      this.result,
    );
    this.element.append(
      heading,
      selector,
      this.savedRecipes,
      introduction,
      this.message,
      this.body,
    );
    this.setViewType(options.viewTypeId);
    if (options.source) {
      this.restoreSource(options.source);
      this.saveSource.checked = true;
      this.saveSource.disabled = true;
      this.savedRecipes.hidden = true;
      this.reuseButton.hidden = true;
    }
  }

  get selected(): boolean {
    return !!this.recipe;
  }
  get canApply(): boolean {
    return !this.recipe || (!!this.prepared && !this.busy);
  }
  get savesSource(): boolean {
    return this.saveSource.checked;
  }

  setViewType(viewTypeId: string): void {
    this.viewTypeId = viewTypeId;
    this.recipes = this.options.selectionSeeds
      ? selectionRecipeBindings(
          this.snapshot.document,
          this.profile,
          viewTypeId,
          this.options.selectionSeeds,
        ).map((binding) => binding.recipe)
      : viewPrefillRecipes(this.profile, viewTypeId);
    const previous = this.recipeSelect.value;
    const groups = new Map<string, HTMLOptGroupElement>();
    this.recipeSelect.replaceChildren(
      new Option(
        this.options.selectionSeeds
          ? "Only selected objects (no expansion)"
          : this.options.viewId
            ? "Choose a query…"
            : "Start with an empty view",
        "",
      ),
    );
    for (const recipe of this.recipes) {
      const label =
        recipe.systemId === "safe"
          ? "SAFe"
          : recipe.systemId === "archimate4"
            ? "ArchiMate 4"
            : recipe.systemId === "structree"
              ? "Structree"
              : "Any compatible type";
      let group = groups.get(label);
      if (!group) {
        group = element("optgroup");
        group.label = label;
        groups.set(label, group);
        this.recipeSelect.append(group);
      }
      const option = new Option(recipe.label, recipe.id);
      option.title = recipe.description;
      group.append(option);
    }
    this.recipeSelect.value = this.recipes.some((recipe) => recipe.id === previous)
      ? previous
      : this.options.selectionSeeds &&
          this.recipes.some((recipe) => recipe.id === "any.expand-neighborhood")
        ? "any.expand-neighborhood"
        : "";
    this.chooseRecipe(this.recipeSelect.value);
    this.updateReuse();
    this.savedRecipes.replaceChildren(new Option("Reuse a saved query…", ""));
    for (const view of Object.values(this.snapshot.document.views))
      for (const source of [...(view.sources ?? []), ...(view.generation?.templates ?? [])]) {
        const draft = sourcePrefillDraft(source);
        if (!draft || !this.recipes.some((recipe) => recipe.id === draft.recipeId)) continue;
        this.savedRecipes.append(
          new Option(
            `${view.name} · ${source.name} · v${draft.version}`,
            `${view.id}\u0000${source.id}`,
          ),
        );
      }
    this.savedRecipes.hidden = this.savedRecipes.options.length <= 1;
  }

  private restoreSource(source: ViewSource): void {
    const draft = sourcePrefillDraft(source),
      recipe = this.recipes.find((value) => value.id === draft?.recipeId);
    if (!draft || !recipe) {
      this.fail(
        "This query has no compatible recipe settings. Its saved expression can still be edited in View sources.",
      );
      return;
    }
    const restore = () => {
      this.recipeSelect.value = recipe.id;
      this.chooseRecipe(recipe.id, draft);
      if (this.options.source) this.saveSource.checked = true;
      this.options.onChange();
    };
    if (recipe.version === draft.version) {
      restore();
      return;
    }
    this.recipeSelect.value = "";
    this.chooseRecipe("");
    this.fail(
      `This source uses recipe v${draft.version}. The installed recipe is v${recipe.version}. The saved query keeps running unchanged until you review an upgrade.`,
    );
    const upgrade = button(`Compare with recipe v${recipe.version}`, restore);
    upgrade.dataset.testid = "prefill-upgrade";
    this.message.append(upgrade);
  }

  private updateReuse(): void {
    this.reuseButton.hidden = !recentPrefills().some(
      (value) =>
        value.modelId === this.snapshot.document.id && value.viewTypeId === this.viewTypeId,
    );
  }

  private restoreRecent(): void {
    const saved = recentPrefills().find(
      (value) =>
        value.modelId === this.snapshot.document.id && value.viewTypeId === this.viewTypeId,
    );
    const recipe = this.recipes.find((value) => value.id === saved?.draft.recipeId);
    if (!saved || !recipe || recipe.version !== saved.draft.version) {
      this.fail(
        "The last query is no longer compatible. Choose a query and its current parameters.",
      );
      return;
    }
    this.recipeSelect.value = recipe.id;
    this.chooseRecipe(recipe.id, saved.draft);
  }

  private chooseRecipe(id: string, draft?: PrefillDraft): void {
    this.invalidate();
    this.recipe = this.recipes.find((recipe) => recipe.id === id);
    this.scopeHint.hidden = true;
    this.body.hidden = !this.recipe;
    this.saveSource.checked = !!this.options.source;
    if (!this.recipe) {
      this.parameters.replaceChildren();
      this.options.onChange();
      return;
    }
    const recipe = this.recipe;
    const binding = this.options.selectionSeeds
      ? selectionRecipeBindings(
          this.snapshot.document,
          this.profile,
          this.viewTypeId,
          this.options.selectionSeeds,
        ).find((value) => value.recipe.id === id)
      : undefined;
    this.values = bindSelectionPrefillSeeds(
      recipe.id,
      { ...prefillDefaults(recipe), ...binding?.values, ...draft?.values },
      this.options.selectionSeeds,
    );
    for (const parameter of recipe.parameters) {
      if ((parameter.kind !== "node" && parameter.kind !== "nodes") || draft || binding) continue;
      const candidates = prefillAnchorOptions(
        this.snapshot.document,
        this.profile,
        this.viewTypeId,
        parameter,
      );
      const selected = candidates.filter((node) =>
        this.options.selectedObjectIds?.includes(node.id),
      );
      if (parameter.kind === "nodes") this.values[parameter.id] = selected.map((value) => value.id);
      else if (selected.length === 1) this.values[parameter.id] = selected[0].id;
    }
    const types = prefillTypeOptions(this.profile, this.viewTypeId, recipe);
    this.nodeTypes = new Set(
      draft
        ? draft.nodeTypes.filter((id) => types.nodes.some((type) => type.id === id))
        : types.nodes.filter((type) => type.selected).map((type) => type.id),
    );
    this.edgeTypes = new Set(
      draft
        ? draft.edgeTypes.filter((id) => types.edges.some((type) => type.id === id))
        : types.edges.filter((type) => type.selected).map((type) => type.id),
    );
    this.description.replaceChildren(document.createTextNode(recipe.description));
    const links = element("span", "", "prefill-references");
    for (const source of recipe.documentation) {
      if (!isDocumentationUrl(source.url)) continue;
      const link = element("a", source.label);
      link.href = source.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      links.append(link);
    }
    this.description.append(links);
    this.parameters.replaceChildren(
      ...recipe.parameters.map((parameter) => this.parameterControl(parameter)),
    );
    this.drawTypes();
    this.changed();
  }

  private parameterControl(parameter: PrefillParameter): HTMLElement {
    const group = element("div", "", `prefill-parameter prefill-parameter-${parameter.kind}`);
    const label = element("label", parameter.label);
    label.htmlFor = `${this.id}-${parameter.id}`;
    const description = hint(parameter.description);
    description.id = `${this.id}-${parameter.id}-help`;
    let control: HTMLInputElement | HTMLSelectElement | HTMLDivElement;
    if (parameter.kind === "nodes") {
      const search = element("input");
      search.type = "search";
      search.placeholder = "Search existing objects";
      search.autocomplete = "off";
      search.dataset.prefillSearch = parameter.id;
      search.setAttribute("aria-label", `Search ${parameter.label}`);
      control = element("div", "", "prefill-node-choices");
      const list = control;
      list.setAttribute("role", "group");
      label.id = `${this.id}-${parameter.id}-label`;
      list.setAttribute("aria-labelledby", label.id);
      const count = hint("");
      const currentValue = this.values[parameter.id];
      const required = new Set(
        parameter.id === "seeds"
          ? requiredSelectionPrefillSeeds(this.recipe!.id, this.options.selectionSeeds)
          : [],
      );
      const selected = new Set([...required, ...(Array.isArray(currentValue) ? currentValue : [])]);
      if (required.size)
        description.append(
          " Originally selected objects are required. You can add others. To use a smaller selection, cancel and select again.",
        );
      const candidates = prefillAnchorOptions(
        this.snapshot.document,
        this.profile,
        this.viewTypeId,
        parameter,
      );
      const draw = () => {
        const term = search.value.trim().toLocaleLowerCase();
        const matches = candidates.filter((value) =>
          `${value.label} ${value.type} ${value.id}`.toLocaleLowerCase().includes(term),
        );
        const visible = matches.slice(0, 200);
        for (const id of selected) {
          const value = candidates.find((value) => value.id === id);
          if (value && !visible.some((item) => item.id === id)) visible.unshift(value);
        }
        list.replaceChildren();
        for (const value of visible) {
          const row = element("label", "", "prefill-node-choice"),
            check = element("input"),
            caption = element("span");
          check.type = "checkbox";
          check.checked = selected.has(value.id);
          check.dataset.prefillNodeCandidate = value.id;
          check.disabled = required.has(value.id);
          caption.append(
            element("strong", value.label || value.id),
            hint(
              `${value.type} · ${value.id}${required.has(value.id) ? " · Originally selected · required" : ""}`,
            ),
          );
          check.addEventListener("change", () => {
            if (required.has(value.id)) {
              check.checked = true;
              return;
            }
            if (check.checked) selected.add(value.id);
            else selected.delete(value.id);
            this.values[parameter.id] = [...selected];
            updateCount(matches.length);
            this.drawTypes();
            this.changed();
          });
          row.append(check, caption);
          list.append(row);
        }
        for (const id of selected)
          if (!candidates.some((value) => value.id === id)) {
            const row = element("label", "", "prefill-node-choice"),
              check = element("input");
            check.type = "checkbox";
            check.checked = true;
            check.disabled = required.has(id);
            check.dataset.prefillNodeCandidate = id;
            check.addEventListener("change", () => {
              if (required.has(id)) {
                check.checked = true;
                return;
              }
              selected.delete(id);
              this.values[parameter.id] = [...selected];
              draw();
              this.drawTypes();
              this.changed();
            });
            row.append(
              check,
              document.createTextNode(
                `Unavailable ${required.has(id) ? "originally selected object (required)" : "object"}: ${id}`,
              ),
            );
            list.append(row);
          }
        updateCount(matches.length);
      };
      const updateCount = (matches: number) => {
        count.textContent = `${selected.size} selected · Choose ${parameter.min}–${parameter.max} objects · ${matches} matching${matches > 200 ? " (showing 200 plus selected objects)" : ""}`;
      };
      search.addEventListener("input", draw);
      search.addEventListener("keydown", (event) => {
        if (event.key === "Enter") event.preventDefault();
      });
      draw();
      group.append(label, search, list, count, description);
    } else if (parameter.kind === "node") {
      const search = element("input");
      search.type = "search";
      search.placeholder = "Search by name, type, or ID";
      search.autocomplete = "off";
      search.dataset.prefillSearch = parameter.id;
      search.setAttribute("aria-label", `Search ${parameter.label}`);
      control = element("select");
      const select = control;
      select.required = !parameter.optional;
      const count = hint("");
      const draw = () => {
        const candidates = prefillAnchorOptions(
          this.snapshot.document,
          this.profile,
          this.viewTypeId,
          parameter,
        );
        const term = search.value.trim().toLocaleLowerCase();
        const matches = candidates.filter((node) =>
          `${node.label} ${node.type} ${node.id}`.toLocaleLowerCase().includes(term),
        );
        const visible = matches.slice(0, 200);
        const selected = candidates.find((node) => node.id === this.values[parameter.id]);
        if (selected && !visible.some((node) => node.id === selected.id)) visible.unshift(selected);
        select.replaceChildren(
          new Option(parameter.optional ? "Any / no filter" : "Choose an existing object…", ""),
          ...visible.map(
            (node) => new Option(`${node.label || node.id} · ${node.type} · ${node.id}`, node.id),
          ),
        );
        const current = String(this.values[parameter.id] ?? "");
        if (current && !selected)
          select.append(new Option(`Unavailable object: ${current}`, current));
        select.value = current;
        count.textContent = !candidates.length
          ? "No compatible objects exist in this model. Choose another view type or query."
          : `${matches.length} matching objects${matches.length > 200 ? " · Showing 200; refine your search" : ""}`;
      };
      search.addEventListener("input", draw);
      search.addEventListener("keydown", (event) => {
        if (event.key === "Enter") event.preventDefault();
      });
      select.addEventListener("change", () => {
        this.values[parameter.id] = select.value;
        this.drawTypes();
        this.changed();
      });
      draw();
      group.append(label, search, select, count, description);
    } else if (parameter.kind === "enum") {
      control = element("select");
      const select = control;
      select.append(...parameter.options.map((option) => new Option(option.label, option.value)));
      select.value = String(this.values[parameter.id]);
      select.addEventListener("change", () => {
        this.values[parameter.id] = select.value;
        this.changed();
      });
      group.append(label, select, description);
    } else {
      const input = element("input");
      control = input;
      if (parameter.kind === "boolean") {
        input.type = "checkbox";
        input.checked = this.values[parameter.id] === true;
        input.addEventListener("change", () => {
          this.values[parameter.id] = input.checked;
          this.changed();
        });
        label.prepend(input);
        group.append(label, description);
      } else {
        input.type = "number";
        input.min = String(parameter.min);
        input.max = String(parameter.max);
        input.step = "1";
        input.required = true;
        input.value = String(this.values[parameter.id]);
        input.addEventListener("input", () => {
          this.values[parameter.id] = input.value === "" ? Number.NaN : Number(input.value);
          this.changed();
        });
        group.append(label, input, description);
      }
    }
    control.id = label.htmlFor;
    control.dataset.prefillParameter = parameter.id;
    control.setAttribute("aria-describedby", description.id);
    return group;
  }

  private drawTypes(): void {
    if (!this.recipe) return;
    const types = prefillTypeOptions(this.profile, this.viewTypeId, this.recipe);
    const anchorTypes = new Set(
      this.recipe.parameters
        .filter(
          (parameter) =>
            parameter.kind === "nodes" || (parameter.kind === "node" && !parameter.optional),
        )
        .flatMap((parameter) => {
          const value = this.values[parameter.id];
          return (Array.isArray(value) ? value : typeof value === "string" ? [value] : []).flatMap(
            (id) =>
              this.snapshot.document.entities[id] ? [this.snapshot.document.entities[id].type] : [],
          );
        }),
    );
    for (const id of anchorTypes) this.nodeTypes.add(id);
    this.inclusions.replaceChildren();
    for (const [kind, options, selected] of [
      ["node", types.nodes, this.nodeTypes],
      ["edge", types.edges, this.edgeTypes],
    ] as const) {
      const details = element("details", "", "prefill-types");
      const summary = element(
        "summary",
        `${kind === "node" ? "Node" : "Relationship"} types to add · ${selected.size} of ${options.length}`,
      );
      const controls = element("div", "", "prefill-type-actions");
      controls.append(
        button("All", () => {
          for (const option of options) selected.add(option.id);
          this.drawTypes();
          this.changed();
        }),
        button("None", () => {
          selected.clear();
          this.drawTypes();
          this.changed();
        }),
      );
      const list = element("div", "", "prefill-type-list");
      for (const option of options) {
        const row = element("label");
        const check = element("input");
        check.type = "checkbox";
        check.checked = selected.has(option.id);
        check.disabled = kind === "node" && anchorTypes.has(option.id);
        if (kind === "node") check.dataset.prefillNodeType = option.id;
        else check.dataset.prefillEdgeType = option.id;
        const objects =
          kind === "node" ? this.snapshot.document.entities : this.snapshot.document.relationships;
        const count = Object.values(objects).filter((object) => object.type === option.id).length;
        const caption = element("span", `${option.label}${check.disabled ? " · anchor" : ""}`);
        caption.append(hint(`${count} existing · ${option.id}`));
        row.append(check, caption);
        list.append(row);
        check.addEventListener("change", () => {
          if (check.checked) selected.add(option.id);
          else selected.delete(option.id);
          summary.textContent = `${kind === "node" ? "Node" : "Relationship"} types to add · ${selected.size} of ${options.length}`;
          this.changed();
        });
      }
      details.append(
        summary,
        hint(
          "Only compatible types are offered. These choices control the objects added; the query may traverse other compatible intermediate objects.",
        ),
        controls,
        list,
      );
      this.inclusions.append(details);
    }
  }

  private invalidate(): void {
    this.generation++;
    this.task.cancel();
    this.busy = false;
    this.prepared = undefined;
    this.compiled = undefined;
    this.previewButton.textContent = "Preview objects";
    this.previewButton.disabled = false;
    this.result.replaceChildren(
      hint("Preview required after changing the query, parameters, or included types."),
    );
    delete this.result.dataset.prefillStatus;
    this.queryEditor.setValidation({
      state: "idle",
      message: "Settings changed · preview required.",
    });
    this.fail("");
  }

  private changed(): void {
    this.invalidate();
    if (this.recipe) {
      try {
        this.compiled = this.compile();
        this.queryText.value = this.compiled.request.expression;
        this.scopeHint.hidden = !this.compiled.requiresModelScope;
        this.parameterText.textContent = JSON.stringify(this.compiled.request.parameters, null, 2);
      } catch (error) {
        this.queryText.value = "";
        this.parameterText.textContent = JSON.stringify(this.values, null, 2);
        this.result.replaceChildren(hint(errorMessage(error)));
        this.queryEditor.setValidation({ state: "error", message: errorMessage(error) });
      }
    }
    this.options.onChange();
  }

  private compile(): CompiledViewPrefill {
    if (!this.recipe) throw new Error("Choose a query first.");
    assertSelectionPrefillSeeds(this.recipe.id, this.values, this.options.selectionSeeds);
    return compileViewPrefill(
      this.snapshot.document,
      this.profile,
      this.viewTypeId,
      this.recipe.id,
      this.values,
      { nodeTypes: [...this.nodeTypes], edgeTypes: [...this.edgeTypes] },
    );
  }

  private async preview(): Promise<void> {
    if (this.busy) {
      this.changed();
      return;
    }
    this.fail("");
    const current = this.options.currentSnapshot();
    if (!current || current.document.id !== this.snapshot.document.id) {
      this.fail("Reopen this dialog in the current model.");
      return;
    }
    if (
      this.options.viewId &&
      current.document.views[this.options.viewId]?.viewTypeId !==
        this.snapshot.document.views[this.options.viewId]?.viewTypeId
    ) {
      this.fail(
        "The destination view type changed. Reopen this dialog to choose a compatible query.",
      );
      return;
    }
    this.snapshot = current;
    this.profile = this.options.currentProfile() ?? this.profile;
    let compiled: CompiledViewPrefill;
    try {
      compiled = this.compile();
    } catch (error) {
      this.fail(errorMessage(error));
      this.queryEditor.setValidation({ state: "error", message: errorMessage(error) });
      return;
    }
    this.compiled = compiled;
    this.prepared = undefined;
    const base = this.snapshot,
      token = JSON.stringify(compiled.request),
      generation = ++this.generation;
    this.queryText.value = compiled.request.expression;
    this.parameterText.textContent = JSON.stringify(compiled.request.parameters, null, 2);
    this.busy = true;
    this.previewButton.textContent = "Cancel preview";
    this.options.onChange();
    this.queryEditor.setValidation({
      state: "checking",
      message: "Running the generated query against the current model…",
    });
    this.result.dataset.prefillStatus = "running";
    this.result.replaceChildren(hint("Evaluating existing model objects…"));
    try {
      const graph = createGraphQuerySnapshot(base.document, this.profile);
      const result = await this.task.run((signal) =>
        this.runner.run(graph, compiled.request, { signal }),
      );
      if (!result || this.closed || generation !== this.generation) return;
      assertPrefillPreviewCurrent(base, this.options.currentSnapshot());
      const selection = checkedPrefillSelection(
        base,
        this.profile,
        this.viewTypeId,
        compiled,
        result.selection,
      );
      assertSelectionPrefillSeeds(
        compiled.recipe.id,
        compiled.values,
        this.options.selectionSeeds,
        selection,
      );
      this.prepared = { base, compiled, selection, token };
      this.renderResult(selection, base);
      this.queryEditor.setValidation({
        state: "valid",
        message: "Query executed successfully; the result satisfies the selected view types.",
      });
      this.remember(compiled);
    } catch (error) {
      if (!this.closed && generation === this.generation) {
        this.previewFailed(error);
        this.result.replaceChildren(
          hint("Nothing has been changed. Adjust the scope and preview again."),
        );
        this.queryEditor.setValidation({ state: "error", message: errorMessage(error) });
      }
      if (generation === this.generation) this.result.dataset.prefillStatus = "error";
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.previewButton.textContent = "Preview objects";
        this.options.onChange();
      }
    }
  }

  private renderResult(selection: PrefillSelection, base: ModelSnapshot): void {
    this.result.dataset.prefillStatus = "ready";
    const compiled = this.prepared?.compiled;
    const gapQuestion = !!compiled?.recipe.stages.some((stage) =>
      stage.missingLinks?.cases.some(
        (question) => question.value === compiled.values[stage.missingLinks!.parameter],
      ),
    );
    const existing = this.options.viewId && base.document.views[this.options.viewId];
    const existingNodes = new Set(
      existing ? Object.values(existing.nodes).map((node) => node.entityId) : [],
    );
    const existingEdges = new Set(
      existing ? Object.values(existing.edges).map((edge) => edge.relationshipId) : [],
    );
    const newNodes = selection.nodeIds.filter((id) => !existingNodes.has(id)).length;
    const newEdges = selection.edgeIds.filter((id) => !existingEdges.has(id)).length;
    const totals = element("div", "", "prefill-totals");
    totals.append(
      element("strong", `${selection.nodeIds.length} nodes`),
      element("strong", `${selection.edgeIds.length} relationships`),
      element("span", `${newNodes + newEdges} new references`),
    );
    this.result.replaceChildren(
      element("h3", "Preview · existing objects only"),
      totals,
      hint(
        `${newNodes} nodes and ${newEdges} relationships will be added. Existing placement and shared objects are preserved. Model revision ${base.document.revision}.`,
      ),
    );
    if (this.options.selectionSeeds?.length) {
      const manual = this.options.selectionSeeds.filter((id) => !selection.nodeIds.includes(id));
      const required = requiredSelectionPrefillSeeds(
        compiled?.recipe.id ?? "",
        this.options.selectionSeeds,
      );
      this.result.append(
        hint(
          required.length
            ? `All ${required.length} originally selected objects are included in this query and will be kept manually.`
            : `${this.options.selectionSeeds.length} originally selected objects will be kept manually${manual.length ? `, including ${manual.length} outside this query result` : ""}.`,
        ),
      );
    }
    if (gapQuestion) {
      const context = hint(
        "This question checks recorded links in the loaded model. Totals include the retained anchor and any requested context, so they can exceed the number of records matching the gap question.",
      );
      context.dataset.testid = "prefill-gap-context";
      this.result.append(context);
    }
    if (existing && !this.saveSource.checked) {
      const support = resolveViewGeneration(existing).support;
      const adopting =
        Object.values(existing.nodes).filter(
          (node) => selection.nodeIds.includes(node.entityId) && !support.nodes[node.id]?.manual,
        ).length +
        Object.values(existing.edges).filter(
          (edge) =>
            selection.edgeIds.includes(edge.relationshipId) && !support.edges[edge.id]?.manual,
        ).length;
      if (adopting)
        this.result.append(
          hint(
            `${adopting} existing generated references will also be kept manually, so later source changes cannot remove them.`,
          ),
        );
    }
    if (!selection.nodeIds.length)
      this.result.append(
        element(
          "p",
          gapQuestion
            ? "No records match this missing-link question in the loaded model. You can keep the query for future updates."
            : "No objects match these settings. Check the anchor, scope, and type choices.",
        ),
      );
    const lists = element("div", "", "prefill-result-lists");
    for (const [kind, ids] of [
      ["node", selection.nodeIds],
      ["edge", selection.edgeIds],
    ] as const) {
      const details = element("details");
      details.open = ids.length <= 12;
      details.append(
        element("summary", `${kind === "node" ? "Nodes" : "Relationships"} (${ids.length})`),
      );
      const list = element("ul");
      for (const id of ids.slice(0, 80)) {
        const object =
          kind === "node" ? base.document.entities[id] : base.document.relationships[id];
        const type = (kind === "node" ? this.profile.nodeTypes : this.profile.edgeTypes).find(
          (type) => type.id === object.type,
        );
        const row = element("li");
        const name =
          kind === "node"
            ? entityCaption(
                base.document.entities[id],
                this.profile.nodeTypes.find((type) => type.id === object.type),
                base.document,
              )
            : relationshipCaption(
                base.document.relationships[id],
                this.profile.edgeTypes.find((type) => type.id === object.type),
                this.profile.id,
              );
        row.append(
          element("span", name || id),
          hint(
            `${type?.label ?? object.type} · ${id}${(kind === "node" ? existingNodes : existingEdges).has(id) ? " · already in view" : ""}`,
          ),
        );
        list.append(row);
      }
      details.append(list);
      if (ids.length > 80)
        details.append(
          hint(`Showing 80 of ${ids.length}. All ${ids.length} matched objects are included.`),
        );
      lists.append(details);
    }
    this.result.append(lists);
  }

  private previewFailed(error: unknown): void {
    const raw = errorMessage(error),
      feedback = prefillLimitFeedback(raw, this.recipe);
    const selectionFailure = selectionQueryFailure(raw);
    this.fail(feedback?.message ?? selectionFailure?.message ?? raw);
    if (selectionFailure) this.message.dataset.queryFailure = selectionFailure.code;
    const retry = feedback?.retry;
    if (!retry) return;
    const generation = this.generation,
      recipe = this.recipe;
    const actions = element("div", "", "prefill-error-actions");
    const control = button(retry.label, () => {
      if (this.closed || this.busy || this.generation !== generation || this.recipe !== recipe)
        return;
      const input = this.parameters.querySelector<HTMLInputElement>(
        `input[data-prefill-parameter="${retry.parameterId}"]`,
      );
      if (!input) return;
      input.value = String(retry.maximum);
      this.values[retry.parameterId] = retry.maximum;
      this.changed();
      this.previewButton.focus({ preventScroll: true });
      void this.preview();
    });
    control.dataset.testid = "prefill-limit-retry";
    control.dataset.prefillLimitParameter = retry.parameterId;
    control.setAttribute("aria-describedby", `${this.id}-error-message`);
    actions.append(control);
    this.message.append(actions);
  }

  prepare(viewId: string): { base: ModelSnapshot; operations: Operation[] } | undefined {
    if (!this.recipe) return;
    const ready = this.prepared;
    if (!ready || this.busy) throw new Error("Preview the query before adding objects.");
    assertPrefillPreviewCurrent(ready.base, this.options.currentSnapshot());
    if (JSON.stringify(this.compile().request) !== ready.token)
      throw new Error("The query settings changed. Preview again.");
    assertSelectionPrefillSeeds(
      ready.compiled.recipe.id,
      ready.compiled.values,
      this.options.selectionSeeds,
      ready.selection,
    );
    const operations = this.saveSource.checked
      ? [
          prefillSourceOperation(
            ready.base,
            viewId,
            this.viewTypeId,
            ready.compiled,
            this.options.source?.id ?? `prefill-${createUuid().slice(0, 12)}`,
          ),
        ].filter((operation): operation is Operation => !!operation)
      : prefillIncludeOperations(viewId, ready.selection);
    return { base: ready.base, operations };
  }

  private remember(compiled: CompiledViewPrefill): void {
    try {
      const value: RecentPrefill = {
        modelId: this.snapshot.document.id,
        viewTypeId: this.viewTypeId,
        draft: prefillDraft(compiled),
      };
      const previous = recentPrefills().filter(
        (item) => item.modelId !== value.modelId || item.viewTypeId !== value.viewTypeId,
      );
      const values = [value, ...previous].slice(0, 12);
      while (values.length > 1 && JSON.stringify(values).length > 200_000) values.pop();
      if (JSON.stringify(values).length > 200_000) {
        this.result.append(
          hint(
            "These settings are too large for local Last settings. Keep the query to reuse them from a saved view.",
          ),
        );
        return;
      }
      localStorage.setItem(recentKey, JSON.stringify(values));
      this.updateReuse();
    } catch {
      /* Storage-disabled browsers still support the complete fill workflow. */
    }
  }

  private async copyQuery(): Promise<void> {
    try {
      const compiled = this.compile();
      await navigator.clipboard.writeText(standalonePrefillQuery(compiled));
      this.fail("");
      this.result.prepend(hint("Standalone query copied. It includes the current parameters."));
    } catch (error) {
      this.fail(
        `Could not copy the query: ${errorMessage(error)}. You can select the visible query and parameters.`,
      );
    }
  }

  fail(message: string): void {
    delete this.message.dataset.queryFailure;
    const text = element("span", message);
    text.id = `${this.id}-error-message`;
    this.message.replaceChildren(text);
    this.message.hidden = !message;
  }
  dispose(): void {
    this.closed = true;
    this.generation++;
    this.task.dispose();
    this.runner.dispose();
    this.fail("");
  }
}

export function openViewPrefillDialog(options: {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  selectedObjectIds?: string[];
  source?: ViewSource;
  currentSnapshot(): ModelSnapshot | undefined;
  currentProfile(): Profile | undefined;
  apply(operations: Operation[], base: ModelSnapshot): Promise<boolean>;
}): { close(): void } {
  const previous = document.activeElement;
  const view = options.snapshot.document.views[options.viewId];
  const dialog = element("dialog", "", "view-prefill-dialog");
  dialog.id = "view-prefill-dialog";
  const form = element("form");
  const title = element(
    "h2",
    options.source ? `Adjust ${options.source.name}` : `Fill ${view.name}`,
  );
  title.id = "view-prefill-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const apply = element("button", "Add objects to view", "button primary");
  apply.type = "submit";
  apply.id = "prefill-apply";
  let saving = false;
  let panel: ViewPrefillPanel;
  panel = new ViewPrefillPanel({
    ...options,
    viewTypeId: view.viewTypeId ?? "general",
    onChange() {
      apply.disabled = saving || !panel?.selected || !panel?.canApply;
      apply.textContent = options.source
        ? "Review source changes"
        : panel?.savesSource
          ? "Save query source"
          : "Add objects to view";
    },
  });
  const cancel = button("Cancel", () => {
    if (!saving) dialog.close();
  });
  const actions = element("div", "", "dialog-actions");
  actions.append(cancel, apply);
  form.append(title, panel.element, actions);
  dialog.append(form);
  document.body.append(dialog);
  apply.disabled = !panel.selected || !panel.canApply;
  dialog.addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    panel.dispose();
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (saving) return;
    void (async () => {
      let controls: (
        | HTMLInputElement
        | HTMLSelectElement
        | HTMLTextAreaElement
        | HTMLButtonElement
      )[] = [];
      try {
        const prepared = panel.prepare(options.viewId);
        if (!prepared) return;
        saving = true;
        apply.disabled = true;
        cancel.disabled = true;
        dialog.setAttribute("aria-busy", "true");
        controls = [
          ...form.querySelectorAll<
            HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
          >("input,select,textarea,button"),
        ].filter((control) => !control.disabled);
        for (const control of controls) control.disabled = true;
        const saved =
          !prepared.operations.length || (await options.apply(prepared.operations, prepared.base));
        if (saved) dialog.close();
      } catch (error) {
        panel.fail(errorMessage(error));
      } finally {
        saving = false;
        for (const control of controls) control.disabled = false;
        apply.disabled = !panel.selected || !panel.canApply;
        cancel.disabled = false;
        dialog.setAttribute("aria-busy", "false");
      }
    })();
  });
  dialog.showModal();
  return {
    close() {
      if (!saving) dialog.close();
    },
  };
}
