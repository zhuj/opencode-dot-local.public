import {
  isDocumentationUrl,
  type ModelDocument,
  type ModelSnapshot,
  type Operation,
  type Profile,
} from "../contracts.js";
import type {
  EvolutionApplyResult,
  EvolutionArtifactSummary,
  EvolutionCatalog,
  EvolutionDiff,
  EvolutionDifference,
  EvolutionParameter,
  EvolutionScenario,
  EvolutionSnapshot,
  EvolutionValue,
  EvolutionValues,
  MergeResolution,
  ModelChangePreview,
  ModelChangeRecipeDescriptor,
  ScenarioMergePreview,
} from "../model-evolution/contracts.js";
import { formatDialogLocalTime } from "./dialog-date.js";
import { historicalCanvas } from "./historical-canvas.js";
import { describeError } from "./request-errors.js";
import "./model-evolution-ui.css";

export interface ModelEvolutionUIOptions {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  currentSnapshot(): ModelSnapshot | undefined;
  request<T>(
    path: string,
    method?: "GET" | "POST" | "PUT" | "DELETE",
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T>;
  onApplied(before: ModelSnapshot, after: ModelSnapshot, label: string): Promise<void>;
  onObserved?(after: ModelSnapshot): Promise<void>;
}
type Tab = "changes" | "snapshots" | "scenarios";
const encode = encodeURIComponent;
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
};
const small = (text: string) => node("small", text, "evolution-hint");
const control = (text: string, action: () => void, primary = false) => {
  const button = node("button", text, `button ${primary ? "primary" : "secondary"}`);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
};
const section = (title: string, description?: string) => {
  const element = node("section", "", "evolution-section");
  element.append(node("h3", title));
  if (description) element.append(node("p", description));
  return element;
};
const field = (label: string, input: HTMLElement, description?: string) => {
  const result = node("label", label);
  result.append(input);
  if (description) result.append(small(description));
  return result;
};
const valueText = (value: EvolutionValue): string =>
  !value.exists
    ? "Absent"
    : typeof value.value === "string"
      ? value.value
      : (JSON.stringify(value.value, null, 2) ?? "null");
const layerLabels: Record<EvolutionDifference["layer"], string> = {
  semantic: "Model objects and relationships",
  membership: "View contents",
  geometry: "Positions and connections",
  definition: "View and model settings",
};

/** Layered comparison stays explicit: changing a label is different from changing an occurrence or its position. */
export function evolutionDiffElement(diff: EvolutionDiff): HTMLElement {
  const result = node("div", "", "evolution-differences");
  const counts = node("div", "", "evolution-counts");
  if (diff.comparisonScope === "captured-identities")
    result.append(
      node(
        "p",
        "Comparison covers the captured objects and views. Objects outside that scope are not treated as additions or deletions.",
        "evolution-notice",
      ),
    );
  for (const warning of diff.warnings ?? []) result.append(node("p", warning, "evolution-notice"));
  for (const layer of Object.keys(layerLabels) as EvolutionDifference["layer"][])
    counts.append(
      node(
        "span",
        `${diff.counts[layer]} ${layer === "semantic" ? "model" : layer === "definition" ? "settings" : layer} changes`,
      ),
    );
  result.append(counts);
  if (!diff.changes.length) {
    result.append(
      node(
        "p",
        diff.comparisonScope === "captured-identities"
          ? "No differences within the captured scope."
          : "These states have no recorded differences.",
        "evolution-empty",
      ),
    );
    return result;
  }
  for (const layer of Object.keys(layerLabels) as EvolutionDifference["layer"][]) {
    const changes = diff.changes.filter((change) => change.layer === layer);
    if (!changes.length) continue;
    const details = node("details", "", "evolution-diff");
    details.open = layer === "semantic";
    details.append(node("summary", `${layerLabels[layer]} · ${changes.length}`));
    const rows = node("div", "", "evolution-diff-list");
    let displayed = 0;
    const more = control("Show more changes", () => renderNext());
    const renderNext = () => {
      for (const change of changes.slice(displayed, displayed + 200)) {
        const row = node("div", "", "evolution-diff-row");
        row.dataset.action = change.action;
        const identity = node("div");
        identity.append(
          node(
            "strong",
            `${change.action === "add" ? "Add" : change.action === "remove" ? "Remove" : "Change"} ${change.objectId}`,
          ),
          small(change.path.join(" › ") || change.objectKind),
        );
        const before = node("div");
        before.append(small("Before"), node("pre", valueText(change.before)));
        const after = node("div");
        after.append(small("After"), node("pre", valueText(change.after)));
        row.append(identity, before, after);
        rows.append(row);
      }
      displayed = Math.min(changes.length, displayed + 200);
      more.textContent = `Show next ${Math.min(200, changes.length - displayed)} changes (${displayed} of ${changes.length} shown)`;
      more.hidden = displayed === changes.length;
    };
    renderNext();
    details.append(rows, more);
    result.append(details);
  }
  return result;
}

let formSequence = 0;

/** Forms are generated solely from each subsystem recipe's versioned parameter descriptor. */
function recipeFields(
  recipe: ModelChangeRecipeDescriptor,
  catalog: EvolutionCatalog,
  model: ModelDocument,
  profile: Profile,
  values: EvolutionValues,
  changed: () => void,
): HTMLElement {
  const fields = node("div", "", "evolution-fields");
  const prefix = `evolution-form-${++formSequence}`;
  const localType = (id: string, kind: "entity" | "relationship") =>
    (kind === "entity" ? profile.nodeTypes : profile.edgeTypes).find((type) => type.id === id)
      ?.localTypeId ?? id.slice(id.lastIndexOf(":") + 1);
  const objects = (parameter: EvolutionParameter) =>
    catalog.objects.filter(
      (object) =>
        object.kind === (parameter.objectKind ?? "entity") &&
        (!parameter.types?.length ||
          parameter.types.includes(object.type) ||
          parameter.types.includes(localType(object.type, object.kind))),
    );
  for (const parameter of recipe.parameters) {
    if (values[parameter.id] === undefined && parameter.default !== undefined)
      values[parameter.id] = structuredClone(parameter.default);
    let input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (parameter.kind === "mapping") {
      const mapping = node("section", "", "evolution-mapping");
      mapping.append(node("h4", parameter.label));
      if (parameter.description) mapping.append(small(parameter.description));
      const rows = node("div");
      const data = Array.isArray(values[parameter.id])
        ? (values[parameter.id] as Record<string, unknown>[])
        : [];
      values[parameter.id] = data;
      const names: Record<string, string> = {
        relationshipId: "Relationship",
        sourceId: "New source",
        targetId: "New target",
        viewId: "View",
        occurrenceId: "Connection placement",
        sourceOccurrenceId: "Source placement",
        targetOccurrenceId: "Target placement",
        remove: "Remove",
      };
      const paint = () => {
        rows.replaceChildren();
        data.forEach((item, index) => {
          const row = node("div", "", "evolution-mapping-row");
          for (const key of parameter.mapping?.fields ?? [
            "relationshipId",
            "sourceId",
            "targetId",
          ]) {
            if (key === "remove") {
              const checkbox = node("input");
              checkbox.type = "checkbox";
              checkbox.checked = item.remove === true;
              checkbox.addEventListener("change", () => {
                if (checkbox.checked) item.remove = true;
                else delete item.remove;
                changed();
              });
              const label = field(
                parameter.mapping?.fields.includes("occurrenceId")
                  ? "Remove from view"
                  : "Delete relationship",
                checkbox,
              );
              label.className = "evolution-boolean";
              row.append(label);
              continue;
            }
            const entry = node("input");
            entry.value = typeof item[key] === "string" ? String(item[key]) : "";
            entry.setAttribute(
              "aria-label",
              `${parameter.label} row ${index + 1} ${names[key] ?? key}`,
            );
            const list = node("datalist");
            list.id = `${prefix}-${parameter.id}-${index}-${key}`;
            entry.setAttribute("list", list.id);
            const choices: { id: string; label: string }[] =
              key === "viewId"
                ? Object.values(model.views).map((view) => ({ id: view.id, label: view.name }))
                : key.endsWith("OccurrenceId") || key === "occurrenceId"
                  ? Object.values(model.views)
                      .filter((view) => !item.viewId || view.id === item.viewId)
                      .flatMap((view) =>
                        key === "occurrenceId"
                          ? Object.values(view.edges).map((edge) => ({
                              id: edge.id,
                              label: `${view.name}: ${model.relationships[edge.relationshipId]?.label || edge.relationshipId}`,
                            }))
                          : Object.values(view.nodes).map((occurrence) => ({
                              id: occurrence.id,
                              label: `${view.name}: ${model.entities[occurrence.entityId]?.label || occurrence.entityId}`,
                            })),
                      )
                  : catalog.objects.filter(
                      (object) =>
                        object.kind === (key === "relationshipId" ? "relationship" : "entity"),
                    );
            for (const choice of choices) {
              const option = node("option");
              option.value = choice.id;
              option.label = choice.label;
              list.append(option);
            }
            entry.placeholder =
              key === "sourceId" || key === "targetId"
                ? "Unchanged, existing ID, or new ID above"
                : "Select or enter ID";
            entry.addEventListener("input", () => {
              if (entry.value.trim()) item[key] = entry.value.trim();
              else delete item[key];
              changed();
            });
            row.append(field(names[key] ?? key, entry), list);
          }
          row.append(
            control("Remove row", () => {
              data.splice(index, 1);
              paint();
              changed();
            }),
          );
          rows.append(row);
        });
      };
      mapping.append(
        rows,
        control("Add mapping", () => {
          data.push({});
          paint();
          changed();
        }),
      );
      paint();
      fields.append(mapping);
      continue;
    }
    if (
      parameter.kind === "object" ||
      parameter.kind === "objects" ||
      parameter.kind === "select"
    ) {
      const select = node("select");
      input = select;
      if (parameter.kind === "objects") select.multiple = true;
      else
        select.add(new Option(parameter.required ? "Choose an object…" : "None / unchanged", ""));
      const choices =
        parameter.kind === "select"
          ? (parameter.options ?? [])
          : objects(parameter).map((object) => ({
              value: object.id,
              label: `${object.label || object.id} · ${object.type} · ${object.id}`,
            }));
      for (const option of choices) select.add(new Option(option.label, option.value));
      if (select.multiple)
        for (const option of select.options)
          option.selected =
            Array.isArray(values[parameter.id]) &&
            (values[parameter.id] as unknown[]).includes(option.value);
      else
        select.value = typeof values[parameter.id] === "string" ? String(values[parameter.id]) : "";
      select.addEventListener("change", () => {
        values[parameter.id] = select.multiple
          ? Array.from(select.selectedOptions).map((option) => option.value)
          : select.value;
        changed();
      });
    } else {
      const entry = node("input");
      input = entry;
      entry.type =
        parameter.kind === "boolean" ? "checkbox" : parameter.kind === "number" ? "number" : "text";
      if (parameter.kind === "boolean") entry.checked = values[parameter.id] === true;
      else entry.value = values[parameter.id] === undefined ? "" : String(values[parameter.id]);
      if (parameter.maxLength) entry.maxLength = parameter.maxLength;
      if (parameter.min !== undefined) entry.min = String(parameter.min);
      if (parameter.max !== undefined) entry.max = String(parameter.max);
      entry.addEventListener("input", () => {
        values[parameter.id] =
          parameter.kind === "boolean"
            ? entry.checked
            : parameter.kind === "number"
              ? entry.value
                ? Number(entry.value)
                : undefined
              : entry.value;
        changed();
      });
    }
    input.name = parameter.id;
    input.dataset.parameter = parameter.id;
    input.setAttribute("aria-label", parameter.label);
    input.required = parameter.required === true;
    const label = field(parameter.label, input, parameter.description);
    if (parameter.kind === "boolean") label.className = "evolution-boolean";
    if (parameter.kind === "objects") label.classList.add("evolution-full");
    fields.append(label);
  }
  return fields;
}

export function openModelEvolution(options: ModelEvolutionUIOptions): { close(): void } {
  const existing = document.querySelector<HTMLDialogElement>(".model-evolution-dialog");
  if (existing) {
    existing.focus();
    return { close: () => existing.close() };
  }
  const dialog = node("dialog", "", "model-evolution-dialog");
  dialog.dataset.testid = "model-evolution-dialog";
  const shell = node("div", "", "evolution-shell");
  const heading = node("div", "", "evolution-header");
  const title = node("div");
  title.append(
    node("h2", "Evolve model"),
    node("p", "Review changes, capture a baseline, and explore an isolated target state."),
  );
  let closeRequested = false;
  const requestClose = () => {
    if (busy) {
      closeRequested = true;
      return;
    }
    dialog.close();
  };
  const close = control("Close", requestClose);
  close.setAttribute("aria-label", "Close model evolution");
  heading.append(title, close);
  const tabs = node("div", "", "evolution-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Model evolution");
  const content = node("div", "", "evolution-content");
  content.setAttribute("role", "tabpanel");
  content.id = "model-evolution-panel";
  const status = node("p", "", "evolution-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  shell.append(heading, tabs, content, status);
  dialog.append(shell);
  document.body.append(dialog);
  const controller = new AbortController();
  let _tab: Tab = "changes",
    busy = false,
    generation = 0;
  let live = options.snapshot,
    scenario: EvolutionScenario | undefined,
    selectedCapture: EvolutionSnapshot | undefined;
  let catalog: EvolutionCatalog | undefined,
    recipeId = "",
    values: EvolutionValues = {},
    currentPreview: ModelChangePreview | undefined;
  let capturedList: EvolutionArtifactSummary[] = [],
    scenarioList: EvolutionArtifactSummary[] = [];
  const modelId = live.document.id,
    modelPath = `/api/models/${encode(modelId)}/evolution`;
  const pathForTarget = () =>
    scenario ? `/api/evolution/scenarios/${encode(scenario.id)}` : modelPath;
  const targetDocument = () => scenario?.document ?? live.document;
  const targetProfile = () => scenario?.profile ?? options.profile;
  const targetGuard = () =>
    scenario
      ? { expectedRevision: scenario.revision, expectedChecksum: scenario.checksum }
      : { expectedRevision: live.document.revision, expectedChecksum: live.checksum };
  const request = <T>(
    path: string,
    method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
    body?: unknown,
  ) => options.request<T>(path, method, body, controller.signal);
  const message = (text: string, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  const syncLive = () => {
    const current = options.currentSnapshot();
    if (current?.document.id === modelId) live = current;
  };
  const lock = (value: boolean) => {
    busy = value;
    dialog.classList.toggle("evolution-busy", value);
    dialog.setAttribute("aria-busy", String(value));
    for (const element of dialog.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLButtonElement | HTMLTextAreaElement
    >("input, select, textarea, button")) {
      if (element === close) continue;
      if (value) {
        element.dataset.wasDisabled = String(element.disabled);
        element.disabled = true;
      } else if (element.dataset.wasDisabled !== undefined) {
        element.disabled = element.dataset.wasDisabled === "true";
        delete element.dataset.wasDisabled;
      }
    }
  };
  const run = async (label: string, work: () => Promise<void>) => {
    if (busy || controller.signal.aborted) return;
    lock(true);
    message(label);
    try {
      await work();
    } catch (error) {
      if (!controller.signal.aborted) {
        message(describeError(error), true);
        currentPreview = undefined;
      }
    } finally {
      if (!controller.signal.aborted) {
        lock(false);
        if (closeRequested) dialog.close();
      }
    }
  };
  const invalidate = () => {
    generation++;
    currentPreview = undefined;
    content.querySelector("[data-evolution-preview]")?.remove();
  };
  const loadCatalog = async () => {
    catalog = await request<EvolutionCatalog>(`${pathForTarget()}/catalog`);
  };
  const refreshLists = async () => {
    const lists = await Promise.all([
      request<EvolutionArtifactSummary[]>(`${modelPath}/snapshots`),
      request<EvolutionArtifactSummary[]>(`${modelPath}/scenarios`),
    ]);
    capturedList = lists[0];
    scenarioList = lists[1];
  };
  const tabButtons = new Map<Tab, HTMLButtonElement>();
  const selectTab = async (next: Tab) => {
    _tab = next;
    invalidate();
    for (const [name, button] of tabButtons) {
      button.setAttribute("aria-selected", String(name === next));
      button.tabIndex = name === next ? 0 : -1;
    }
    content.setAttribute("aria-labelledby", `evolution-tab-${next}`);
    if (next === "changes") {
      syncLive();
      await loadCatalog();
      renderChanges();
    } else {
      await refreshLists();
      next === "snapshots" ? renderSnapshots() : renderScenarios();
    }
  };
  for (const [key, label] of [
    ["changes", "Change model"],
    ["snapshots", "Snapshots"],
    ["scenarios", "Target scenarios"],
  ] as const) {
    const button = control(label, () => {
      void run("Loading…", () => selectTab(key));
    });
    button.id = `evolution-tab-${key}`;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", content.id);
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const keys: Tab[] = ["changes", "snapshots", "scenarios"];
      const next =
        event.key === "Home"
          ? keys[0]
          : event.key === "End"
            ? keys[2]
            : keys[(keys.indexOf(key) + (event.key === "ArrowRight" ? 1 : 2)) % 3];
      void run("Loading…", async () => {
        await selectTab(next);
        tabButtons.get(next)?.focus();
      });
    });
    tabButtons.set(key, button);
    tabs.append(button);
  }

  function targetBanner(): HTMLElement {
    const banner = node("div", "", "evolution-target");
    banner.dataset.scenario = String(!!scenario);
    const description = node("div");
    description.append(
      node(
        "strong",
        scenario ? `Target scenario: ${scenario.name}` : `Live model: ${live.document.name}`,
      ),
      small(
        scenario
          ? "Changes are saved only in this scenario. Apply to live is a separate three-way review."
          : "The preview is read-only. Applying a reviewed change updates the live model.",
      ),
    );
    banner.append(description);
    if (scenario)
      banner.append(
        control("Use live model", () => {
          void run("Opening live model…", async () => {
            scenario = undefined;
            values = {};
            await selectTab("changes");
            message("Live model selected.");
          });
        }),
      );
    return banner;
  }

  function renderChanges(): void {
    content.replaceChildren(targetBanner());
    if (!catalog) return;
    const form = node("form", "", "evolution-section");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void previewRecipe();
    });
    form.append(node("h3", "Choose a model change"));
    const select = node("select");
    select.setAttribute("aria-label", "Model change recipe");
    select.dataset.testid = "evolution-recipe";
    select.add(new Option("Choose a change…", ""));
    for (const recipe of catalog.recipes)
      select.add(
        new Option(
          `${recipe.systemId === "safe" ? "SAFe" : recipe.systemId === "archimate" ? "ArchiMate" : "Common"} · ${recipe.label}`,
          recipe.id,
        ),
      );
    if (!catalog.recipes.some((recipe) => recipe.id === recipeId)) {
      recipeId = "";
      values = {};
    }
    select.value = recipeId;
    const fieldsHost = node("div");
    const paintFields = () => {
      fieldsHost.replaceChildren();
      const recipe = catalog?.recipes.find((item) => item.id === recipeId);
      if (!recipe || !catalog) return;
      fieldsHost.append(
        node("p", recipe.description),
        recipeFields(recipe, catalog, targetDocument(), targetProfile(), values, invalidate),
      );
      if (recipe.documentation?.length) {
        const links = node("p");
        for (const reference of recipe.documentation.filter((reference) =>
          isDocumentationUrl(reference.url),
        )) {
          const link = node("a", reference.label);
          link.href = reference.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          links.append(link, document.createTextNode(" "));
        }
        fieldsHost.append(links);
      }
      const preview = control(
        "Preview model change",
        () => {
          if (form.reportValidity()) void previewRecipe();
        },
        true,
      );
      preview.dataset.testid = "evolution-preview-change";
      fieldsHost.append(preview);
    };
    select.addEventListener("change", () => {
      recipeId = select.value;
      values = {};
      invalidate();
      paintFields();
    });
    form.append(field("Change recipe", select), fieldsHost);
    content.append(form);
    paintFields();
    renderObjectEditor();
    renderAdvancedOperations();
    if (scenario)
      content.append(
        control("Compare scenario with live model", () => {
          void run("Comparing states…", async () => {
            const diff = await request<EvolutionDiff>("/api/evolution/compare", "POST", {
              before: { kind: "live", modelId },
              after: { kind: "scenario", scenarioId: scenario!.id },
            });
            const result = section("Live compared with target scenario");
            result.append(evolutionDiffElement(diff));
            content.append(result);
            message("Comparison is read-only.");
          });
        }),
      );
  }

  async function previewRecipe(): Promise<void> {
    const recipe = catalog?.recipes.find((item) => item.id === recipeId);
    if (!recipe) return;
    await run("Preparing a reviewed model change…", async () => {
      syncLive();
      const token = ++generation;
      const preview = await request<ModelChangePreview>(`${pathForTarget()}/preview`, "POST", {
        ...targetGuard(),
        recipeId: recipe.id,
        version: recipe.version,
        values,
      });
      if (token !== generation || controller.signal.aborted) return;
      renderPreview(preview, recipe.label);
      message(
        preview.valid
          ? "Review the exact changes below, then apply."
          : "Resolve the listed choices before applying.",
        !preview.valid,
      );
    });
  }

  function renderObjectEditor(): void {
    if (!catalog) return;
    const details = node("details", "", "evolution-section");
    details.append(node("summary", "Edit an existing object"));
    details.append(
      node(
        "p",
        "Review a name or property change. Source-backed objects keep their authoritative source workflow.",
      ),
    );
    const select = node("select");
    select.setAttribute("aria-label", "Object to edit");
    select.add(new Option("Choose an object…", ""));
    for (const object of catalog.objects.filter(
      (object) => object.kind === "entity" && !object.native,
    ))
      select.add(new Option(`${object.label || object.id} · ${object.id}`, object.id));
    const labelInput = node("input");
    labelInput.setAttribute("aria-label", "New object name");
    const properties = node("textarea");
    properties.rows = 5;
    properties.setAttribute("aria-label", "Object properties as JSON");
    const form = node("div", "", "evolution-fields");
    form.append(field("Object", select), field("Name", labelInput));
    const propertiesField = field(
      "Properties",
      properties,
      "Declared object properties as a JSON object. Omitted properties follow the model operation schema.",
    );
    propertiesField.className = "evolution-full";
    form.append(propertiesField);
    const preview = control("Preview object edit", () => {
      void run("Checking object edit…", async () => {
        const object = targetDocument().entities[select.value];
        if (!object) throw new Error("Choose an existing object.");
        const parsed: unknown = JSON.parse(properties.value || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw new Error("Properties must be a JSON object.");
        const operations = [
          {
            kind: "updateEntity",
            entityId: object.id,
            label: labelInput.value,
            properties: parsed,
          },
        ];
        syncLive();
        const result = await request<ModelChangePreview>(
          `${pathForTarget()}/operations/preview`,
          "POST",
          { ...targetGuard(), operations },
        );
        renderPreview(result, "Edit object");
        message(
          result.valid ? "Object change ready for review." : "Review the validation issues.",
          !result.valid,
        );
      });
    });
    preview.disabled = true;
    select.addEventListener("change", () => {
      const object = targetDocument().entities[select.value];
      labelInput.value = object?.label ?? "";
      properties.value = JSON.stringify(object?.properties ?? {}, null, 2);
      preview.disabled = !object;
      invalidate();
    });
    labelInput.addEventListener("input", invalidate);
    properties.addEventListener("input", invalidate);
    details.append(form, preview);
    content.append(details);
  }

  function renderAdvancedOperations(): void {
    const advanced = node("details", "", "evolution-section");
    advanced.append(node("summary", "Advanced: review explicit operations"));
    advanced.append(
      node(
        "p",
        "Use the same validated model operations as the editor. Changes stay in the selected live model or isolated scenario. Review live saved-source changes through Check view updates so their evaluated result is preserved exactly.",
      ),
    );
    const operations = node("textarea");
    operations.rows = 6;
    operations.value = "[]";
    operations.spellcheck = false;
    operations.setAttribute("aria-label", "Model operations JSON");
    operations.addEventListener("input", invalidate);
    advanced.append(
      operations,
      control("Preview operations", () => {
        void run("Validating operations…", async () => {
          const parsed: unknown = JSON.parse(operations.value);
          if (!Array.isArray(parsed)) throw new Error("Supply a JSON array of model operations.");
          syncLive();
          const preview = await request<ModelChangePreview>(
            `${pathForTarget()}/operations/preview`,
            "POST",
            { ...targetGuard(), operations: parsed as Operation[] },
          );
          renderPreview(preview, "Apply model operations");
          message(
            preview.valid
              ? "Operations are ready for review."
              : "Resolve validation issues before applying.",
            !preview.valid,
          );
        });
      }),
    );
    content.append(advanced);
  }

  function renderPreview(preview: ModelChangePreview, label: string): void {
    content.querySelector("[data-evolution-preview]")?.remove();
    currentPreview = preview;
    const review = section("Review model change");
    review.dataset.evolutionPreview = "true";
    review.dataset.testid = "evolution-change-review";
    review.append(evolutionDiffElement(preview.diff));
    for (const warning of preview.warnings) review.append(node("p", warning, "evolution-notice"));
    for (const diagnostic of preview.diagnostics)
      review.append(node("p", `${diagnostic.code}: ${diagnostic.message}`, "evolution-notice"));
    const operations = node("details");
    operations.append(
      node("summary", "Exact operations and source patches"),
      node(
        "pre",
        JSON.stringify(
          {
            operations: preview.operations,
            nativePatches: preview.nativePatches,
            lineage: preview.lineage,
          },
          null,
          2,
        ),
        "evolution-code",
      ),
    );
    review.append(operations);
    if (preview.proposed && Object.keys(preview.proposed.views).length) {
      const visual = node("details");
      visual.append(node("summary", "Proposed saved diagram"));
      visual.append(historicalCanvas(preview.proposed, targetProfile(), options.viewId));
      review.append(visual);
    }
    const apply = control(
      scenario ? "Save change to scenario" : "Apply model change",
      () => {
        void run("Applying reviewed model change…", async () => {
          if (currentPreview !== preview || !preview.previewId)
            throw new Error("The preview changed. Check the model change again.");
          const result = await request<EvolutionApplyResult>(`${pathForTarget()}/apply`, "POST", {
            previewId: preview.previewId,
            expectedRevision: preview.baseRevision,
            expectedChecksum: preview.baseChecksum,
          });
          await acceptResult(result, label);
          invalidate();
          await loadCatalog();
          renderChanges();
          message(
            result.projection?.status === "blocked"
              ? (result.projection.message ??
                  "The source change was saved; diagram projection is pending.")
              : result.scenario
                ? "Saved in the isolated scenario. The live model is unchanged."
                : "Model change saved. Check affected views to review new contents.",
          );
        });
      },
      true,
    );
    apply.dataset.testid = "evolution-apply-change";
    apply.disabled = !preview.valid || !preview.previewId;
    review.append(
      node(
        "p",
        "Generated views use their saved update policy. A model change does not automatically rebuild every layout.",
      ),
      apply,
    );
    content.append(review);
    review.scrollIntoView({ block: "nearest" });
  }

  async function acceptResult(result: EvolutionApplyResult, label: string): Promise<void> {
    if (result.scenario) scenario = result.scenario;
    if (result.snapshot) {
      live = result.snapshot;
      if (result.native) await options.onObserved?.(result.snapshot);
      else if (result.before) await options.onApplied(result.before, result.snapshot, label);
      else await options.onObserved?.(result.snapshot);
    }
  }

  function renderSnapshots(): void {
    content.replaceChildren();
    const capture = section(
      "Capture a baseline",
      "A snapshot preserves the captured objects, relationships, vocabulary, view contents, and positions. It remains read-only as the live model evolves.",
    );
    const name = node("input");
    name.value = `${live.document.name} baseline`.slice(0, 200);
    name.maxLength = 200;
    name.setAttribute("aria-label", "Snapshot name");
    const scope = node("select");
    scope.setAttribute("aria-label", "Snapshot scope");
    scope.add(new Option("Whole observed model", "model"));
    scope.add(new Option("All model view", "@all"));
    for (const view of Object.values(live.document.views))
      scope.add(new Option(`View: ${view.name}`, view.id));
    const note = node("textarea");
    note.rows = 2;
    note.maxLength = 4000;
    note.setAttribute("aria-label", "Baseline purpose");
    const inputs = node("div", "", "evolution-fields");
    inputs.append(
      field("Name", name),
      field("Scope", scope),
      field("Purpose or architectural state", note),
    );
    capture.append(
      inputs,
      control(
        "Capture snapshot",
        () => {
          void run("Capturing immutable snapshot…", async () => {
            syncLive();
            selectedCapture = await request<EvolutionSnapshot>(`${modelPath}/snapshots`, "POST", {
              expectedRevision: live.document.revision,
              expectedChecksum: live.checksum,
              name: name.value,
              scope:
                scope.value === "model" ? { kind: "model" } : { kind: "view", viewId: scope.value },
              ...(note.value.trim() ? { note: note.value.trim() } : {}),
            });
            await refreshLists();
            renderSnapshots();
            message("Snapshot captured. Open it or create a target scenario.");
          });
        },
        true,
      ),
    );
    content.append(capture);
    const list = section("Saved snapshots");
    if (!capturedList.length)
      list.append(
        node("p", "Capture a baseline before exploring a target scenario.", "evolution-empty"),
      );
    const cards = node("div", "", "evolution-artifacts");
    for (const snapshot of capturedList)
      cards.append(
        artifactCard(snapshot, () => {
          void run("Opening captured state…", async () => {
            selectedCapture = await request<EvolutionSnapshot>(
              `/api/evolution/snapshots/${encode(snapshot.id)}`,
            );
            renderSnapshots();
            message("Read-only captured state.");
          });
        }),
      );
    list.append(cards);
    content.append(list);
    if (selectedCapture) renderCapture(selectedCapture);
  }

  function artifactCard(artifact: EvolutionArtifactSummary, open: () => void): HTMLElement {
    const card = node("article", "", "evolution-artifact");
    card.append(
      node("h4", artifact.name),
      node(
        "p",
        `${formatDialogLocalTime(artifact.createdAt)} · ${artifact.scope.kind === "model" ? "Model scope" : "View scope"}${artifact.modelComplete ? "" : " · bounded capture"}`,
      ),
      control(artifact.kind === "snapshot" ? "Open snapshot" : "Open scenario", open),
    );
    return card;
  }

  function coverageElement(capture: EvolutionSnapshot | EvolutionScenario): HTMLElement {
    const { coverage } = capture;
    const element = node("div");
    element.append(
      small(
        `${coverage.captured.entities} objects · ${coverage.captured.relationships} relationships · ${coverage.captured.views} saved views. ${coverage.modelComplete ? "Whole observed model captured." : `${coverage.omitted.entities} objects and ${coverage.omitted.relationships} relationships outside this scope.`}`,
      ),
    );
    for (const warning of coverage.warnings) element.append(node("p", warning, "evolution-notice"));
    element.append(
      small(
        "External documents and assets are referenced, not copied. Historical rendering uses the captured model and vocabulary only.",
      ),
    );
    return element;
  }

  function renderCapture(capture: EvolutionSnapshot): void {
    const details = section(capture.name, capture.note);
    details.dataset.testid = "evolution-snapshot-details";
    details.append(
      coverageElement(capture),
      historicalCanvas(capture.document, capture.profile, options.viewId),
    );
    const name = node("input");
    name.value = `${capture.name} target`.slice(0, 200);
    name.maxLength = 200;
    name.setAttribute("aria-label", "Target scenario name");
    const actions = node("div", "", "evolution-inline-controls");
    actions.append(
      field("Target scenario name", name),
      control(
        "Create target scenario",
        () => {
          void run("Creating isolated target scenario…", async () => {
            scenario = await request<EvolutionScenario>(
              `/api/evolution/snapshots/${encode(capture.id)}/scenarios`,
              "POST",
              { name: name.value },
            );
            values = {};
            await selectTab("scenarios");
            message("Target scenario created. Its source records and model data are isolated.");
          });
        },
        true,
      ),
      control("Compare snapshot with live", () => {
        void run("Comparing snapshot and live model…", async () => {
          const diff = await request<EvolutionDiff>("/api/evolution/compare", "POST", {
            before: { kind: "snapshot", snapshotId: capture.id },
            after: { kind: "live", modelId },
          });
          details.querySelector(".evolution-differences")?.remove();
          details.append(evolutionDiffElement(diff));
          message("Snapshot compared with the current live model.");
        });
      }),
    );
    details.append(actions);
    content.append(details);
  }

  function renderScenarios(): void {
    content.replaceChildren();
    const intro = section(
      "Isolated target scenarios",
      "Start from a captured baseline, make proposed changes, then compare baseline, live model, and target before applying. Shared object IDs preserve identity; separate storage preserves isolation.",
    );
    if (!scenarioList.length)
      intro.append(
        control("Capture a baseline first", () => {
          void run("Opening snapshots…", () => selectTab("snapshots"));
        }),
      );
    const list = node("div", "", "evolution-artifacts");
    for (const item of scenarioList)
      list.append(
        artifactCard(item, () => {
          void run("Opening target scenario…", async () => {
            scenario = await request<EvolutionScenario>(
              `/api/evolution/scenarios/${encode(item.id)}`,
            );
            values = {};
            renderScenarios();
            message("Scenario selected. Its edits remain isolated.");
          });
        }),
      );
    intro.append(list);
    content.append(intro);
    if (!scenario) return;
    const selected = scenario;
    const detail = section(selected.name);
    detail.dataset.testid = "evolution-scenario-details";
    detail.append(
      coverageElement(selected),
      historicalCanvas(selected.document, selected.profile, options.viewId),
    );
    const actions = node("div", "", "evolution-inline-controls");
    actions.append(
      control(
        "Edit scenario",
        () => {
          void run("Opening scenario changes…", () => selectTab("changes"));
        },
        true,
      ),
      control("Compare with baseline", () => {
        void run("Comparing scenario with baseline…", async () => {
          const diff = await request<EvolutionDiff>("/api/evolution/compare", "POST", {
            before: { kind: "snapshot", snapshotId: selected.sourceSnapshotId },
            after: { kind: "scenario", scenarioId: selected.id },
          });
          detail.querySelector(".evolution-differences")?.remove();
          detail.append(evolutionDiffElement(diff));
          message("Scenario changes compared with their immutable baseline.");
        });
      }),
      control("Review application to live", () => {
        void previewMerge(selected, {});
      }),
    );
    detail.append(actions);
    content.append(detail);
  }

  async function previewMerge(
    selected: EvolutionScenario,
    resolutions: Record<string, MergeResolution>,
  ): Promise<void> {
    await run("Comparing baseline, live model, and target…", async () => {
      syncLive();
      const preview = await request<ScenarioMergePreview>(
        `/api/evolution/scenarios/${encode(selected.id)}/merge/preview`,
        "POST",
        {
          resolutions,
          expectedRevision: live.document.revision,
          expectedChecksum: live.checksum,
          expectedScenarioRevision: selected.revision,
          expectedScenarioChecksum: selected.checksum,
        },
      );
      renderMerge(preview, selected, resolutions);
      message(
        preview.unresolvedConflictIds.length
          ? `${preview.unresolvedConflictIds.length} conflicts need a decision before applying.`
          : preview.valid
            ? "Three-way comparison ready. Review and apply explicitly."
            : "Resolve validation issues before applying.",
        !preview.valid,
      );
    });
  }

  function renderMerge(
    preview: ScenarioMergePreview,
    selected: EvolutionScenario,
    resolutions: Record<string, MergeResolution>,
  ): void {
    content.querySelector("[data-evolution-merge]")?.remove();
    const review = section(
      "Review target application",
      "Independent live changes are preserved. Conflicting changes require an explicit decision. Applying uses the exact checked live and scenario revisions.",
    );
    review.dataset.evolutionMerge = "true";
    review.dataset.testid = "evolution-merge-review";
    const decisions = structuredClone(resolutions);
    let changed = false;
    for (const conflict of preview.conflicts) {
      const card = node("div", "", "evolution-conflict");
      card.append(
        node("h4", `${conflict.objectId} · ${conflict.path.join(" › ") || conflict.objectKind}`),
      );
      const values = node("div", "", "evolution-conflict-values");
      for (const [label, value] of [
        ["Baseline", conflict.baseline],
        ["Current live", conflict.current],
        ["Target scenario", conflict.scenario],
      ] as const) {
        const column = node("div");
        column.append(node("strong", label), node("pre", valueText(value)));
        values.append(column);
      }
      const select = node("select");
      select.setAttribute("aria-label", `Resolve ${conflict.objectId} ${conflict.path.join(".")}`);
      for (const [label, value] of [
        ["Choose a resolution…", ""],
        ["Keep current live value", "current"],
        ["Use target scenario value", "scenario"],
        ["Restore baseline value", "baseline"],
      ])
        select.add(new Option(label, value));
      select.value = resolutions[conflict.id]?.choice ?? "";
      select.addEventListener("change", () => {
        if (select.value)
          decisions[conflict.id] = { choice: select.value as "current" | "scenario" | "baseline" };
        else delete decisions[conflict.id];
        changed = true;
        apply.disabled = true;
        message("Resolution changed. Check the three-way comparison again before applying.");
      });
      card.append(values, field("Resolution", select));
      review.append(card);
    }
    if (preview.conflicts.length)
      review.append(
        control("Check chosen resolutions", () => {
          void previewMerge(selected, decisions);
        }),
      );
    review.append(evolutionDiffElement(preview.diff));
    for (const warning of preview.warnings) review.append(node("p", warning, "evolution-notice"));
    for (const diagnostic of preview.diagnostics)
      review.append(node("p", `${diagnostic.code}: ${diagnostic.message}`, "evolution-notice"));
    const apply = control(
      "Apply reviewed target to live model",
      () => {
        void run("Applying reviewed target state…", async () => {
          if (changed || !preview.previewId)
            throw new Error("Check the chosen resolutions before applying.");
          const result = await request<EvolutionApplyResult>(
            `/api/evolution/scenarios/${encode(selected.id)}/merge/apply`,
            "POST",
            {
              previewId: preview.previewId,
              expectedRevision: preview.baseRevision,
              expectedChecksum: preview.baseChecksum,
              expectedScenarioRevision: preview.scenarioRevision,
              expectedScenarioChecksum: preview.scenarioChecksum,
            },
          );
          await acceptResult(result, `Apply target scenario: ${selected.name}`);
          review.remove();
          message(
            result.projection?.status === "blocked"
              ? (result.projection.message ??
                  "The source change was saved; view projection needs attention.")
              : "Reviewed target applied. Snapshot and scenario history are retained.",
          );
        });
      },
      true,
    );
    apply.dataset.testid = "evolution-apply-merge";
    apply.disabled =
      !preview.valid || !preview.previewId || preview.unresolvedConflictIds.length > 0;
    review.append(apply);
    content.append(review);
    review.scrollIntoView({ block: "nearest" });
  }

  dialog.addEventListener("cancel", (event) => {
    if (busy) {
      event.preventDefault();
      closeRequested = true;
    }
  });
  dialog.addEventListener(
    "close",
    () => {
      controller.abort();
      dialog.remove();
    },
    { once: true },
  );
  dialog.showModal();
  void run("Loading model evolution…", async () => {
    await selectTab("changes");
    message("Choose a change, or capture a baseline before exploring a target.");
  });
  return { close: requestClose };
}
