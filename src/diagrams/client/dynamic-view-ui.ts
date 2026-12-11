import type {
  FlexCardType,
  ModelSnapshot,
  Profile,
  Scalar,
  ViewFilter,
  ViewSource,
} from "../contracts.js";
import {
  compileViewFilter,
  compileViewSourceBody,
  compileViewSources,
  createGraphQuerySnapshot,
  type GraphQueryResult,
} from "../graph-query.js";
import { getViewTypes } from "../projections.js";
import { createQueryRunner } from "../query-runner.js";
import {
  maximumViewFilters,
  maximumViewSourceExpression,
  maximumViewSources,
  viewSourcesSchema,
} from "../view-filters.js";
import { iconButton, plusIcon, trashIcon } from "./icons.js";
import { createUuid } from "./id.js";
import { createJqEditor, type JqEditorValidation, setJqEditorValidation } from "./jq-editor.js";
import { createLayoutProgress, type LayoutProgress } from "./layout-progress.js";
import { logQueryFailure } from "./query-diagnostics.js";
import { LatestQueryTask } from "./query-task.js";
import { enhanceSearchableSelect } from "./searchable-select.js";
import { typeSelectOptions } from "./type-select-options.js";
import { viewTypeOptions } from "./view-type-options.js";
import "./dynamic-view-ui.css";

type ValueKind = "text" | "number" | "boolean" | "null";
interface ConditionDraft {
  field: ViewFilter["field"];
  operator: ViewFilter["operator"];
  path: string[];
  value: string;
  valueKind: ValueKind;
  caseSensitive?: boolean;
  builderBackup?: ViewFilter;
  expressionDraft?: string;
  previousExpression?: string;
}
interface SourceDraft {
  id: string;
  name: string;
  viewTypeId: string;
  nodeFilters: ConditionDraft[];
  edgeFilters: ConditionDraft[];
  expression: string;
  custom: boolean;
  enabled: boolean;
  recipe?: ViewSource["recipe"];
  previousExpression?: string;
}

export type ViewFilterMode = "select" | "visible";
export interface TransientViewFilter {
  sources: ViewSource[];
  mode: ViewFilterMode;
}
export interface ViewFilterResult {
  modelId: string;
  viewId: string;
  checksum: string;
  nodeIds: string[];
  edgeIds: string[];
  contextNodeIds: string[];
  mode: ViewFilterMode;
  /** Visible backing relationships for label joins; excluded from matched-object selection. */
  contextEdgeIds?: string[];
}
export interface DynamicViewDialog {
  close(): void;
}

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  value = "",
  className = "",
): HTMLElementTagNameMap[K] => {
  const result = document.createElement(tag);
  result.textContent = value;
  result.className = className;
  return result;
};
const button = (
  label: string,
  run: () => void,
  className = "button secondary",
): HTMLButtonElement => {
  const result = element("button", label, className);
  result.type = "button";
  result.addEventListener("click", run);
  return result;
};
const field = (label: string, input: HTMLElement): HTMLLabelElement => {
  const result = element("label", "", "dynamic-view-field");
  result.append(element("span", label), input);
  return result;
};
const select = (
  label: string,
  options: readonly (readonly [string, string])[],
  value: string,
): HTMLSelectElement => {
  const control = element("select");
  control.setAttribute("aria-label", label);
  control.append(...options.map(([id, name]) => new Option(name, id)));
  if (!options.some(([id]) => id === value)) control.append(new Option(value, value));
  control.value = value;
  return enhanceSearchableSelect(control);
};
const input = (label: string, value: string, placeholder = ""): HTMLInputElement => {
  const control = element("input");
  control.type = "text";
  control.setAttribute("aria-label", label);
  control.value = value;
  control.placeholder = placeholder;
  control.autocomplete = "off";
  return control;
};

let sequence = 0;

interface DialogShell {
  dialog: HTMLDialogElement;
  body: HTMLDivElement;
  actions: HTMLDivElement;
  show(): void;
  close(): void;
  fail(message: string): void;
  busy(value: boolean): void;
}

function dialogShell(title: string, description: string): DialogShell {
  const previous = document.activeElement;
  const dialog = element("dialog", "", "dynamic-view-dialog");
  const form = element("form");
  form.noValidate = true;
  const heading = element("header", "", "dynamic-view-heading");
  const titleElement = element("h2", title);
  titleElement.id = `dynamic-view-dialog-title-${++sequence}`;
  dialog.setAttribute("aria-labelledby", titleElement.id);
  heading.append(titleElement, element("p", description));
  const body = element("div", "", "dynamic-view-body");
  const footer = element("footer", "", "dynamic-view-footer");
  const error = element("p", "", "dynamic-view-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const actions = element("div", "", "dialog-actions");
  footer.append(error, actions);
  form.append(heading, body, footer);
  dialog.append(form);
  document.body.append(dialog);
  let saving = false;
  let changed: (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement)[] =
    [];
  const close = () => {
    if (!saving) dialog.close();
  };
  form.addEventListener("submit", (event) => {
    if (saving) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });
  dialog.addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected)
      previous.focus({ preventScroll: true });
  });
  return {
    dialog,
    body,
    actions,
    close,
    show() {
      dialog.showModal();
    },
    fail(message) {
      error.textContent = message;
      error.hidden = !message;
    },
    busy(value) {
      saving = value;
      dialog.setAttribute("aria-busy", String(value));
      if (value) {
        changed = [
          ...form.querySelectorAll<
            HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
          >("input, select, textarea, button"),
        ].filter((control) => !control.disabled);
        for (const control of changed) control.disabled = true;
      } else {
        for (const control of changed) control.disabled = false;
        changed = [];
      }
    },
  };
}

const propertyOperators = [
  ["equals", "equals"],
  ["notEquals", "does not equal"],
  ["contains", "contains"],
  ["notContains", "does not contain"],
  ["matches", "matches regex"],
  ["gt", "is greater than"],
  ["gte", "is at least"],
  ["lt", "is less than"],
  ["lte", "is at most"],
  ["exists", "exists"],
  ["notExists", "is missing"],
] as const;
const textOperators = propertyOperators.filter(
  ([operator]) => !["gt", "gte", "lt", "lte"].includes(operator),
);
const expressionExample = '.metadata.team == "platform"';
const flexExample = '.flex | any(.type == "risk" and .card.score >= 3)';

function pathEditor(draft: ConditionDraft, prefix: string, suggestions: string): HTMLDivElement {
  const wrapper = element("div", "", "dynamic-filter-path");
  const draw = () => {
    wrapper.replaceChildren();
    draft.path.forEach((key, index) => {
      const component = element("div", "", "dynamic-filter-path-key");
      const name = input(`${prefix} key ${index + 1}`, key, index ? "Nested key" : "Field key");
      name.maxLength = 256;
      if (!index && draft.field === "properties") name.setAttribute("list", suggestions);
      name.addEventListener("input", () => {
        draft.path[index] = name.value;
      });
      const remove = iconButton(
        button(
          "×",
          () => {
            draft.path.splice(index, 1);
            draw();
          },
          "dynamic-filter-remove",
        ),
        `Remove key ${index + 1}`,
        trashIcon(),
        "dynamic-filter-remove",
      );
      component.append(name, remove);
      wrapper.append(component);
    });
    const addLabel = draft.path.length ? "Add nested key" : "Choose field key";
    const add = iconButton(
      button(addLabel, () => {
        draft.path.push("");
        draw();
        wrapper
          .querySelectorAll("input")
          .item(draft.path.length - 1)
          ?.focus();
      }),
      addLabel,
      plusIcon(),
    );
    add.disabled = draft.path.length >= 8;
    wrapper.append(
      add,
      element(
        "small",
        draft.path.length
          ? "Each box is one exact key. Dots stay part of the key."
          : "No key compares the whole field.",
        "dynamic-filter-help",
      ),
    );
  };
  draw();
  return wrapper;
}

export function flexCardPredicate(type: string, filter?: ViewFilter): string {
  return `any(.flex[]?; .type == ${JSON.stringify(type)}${filter ? ` and ({properties: .card} | (${compileViewFilter({ ...filter, field: "properties" })}))` : ""})`;
}

function cardConditionPicker(
  definitions: Record<string, FlexCardType>,
  append: (filter: ViewFilter) => void,
): HTMLElement {
  const details = element("details", "", "dynamic-card-condition");
  details.append(element("summary", "Add a card condition"));
  const content = element("div", "", "dynamic-source-fields");
  const type = select(
    "Card type to match",
    Object.keys(definitions)
      .sort()
      .map((name) => [name, name]),
    Object.keys(definitions).sort()[0] ?? "",
  );
  const key = input("Card field key", "", "Leave empty to match this card type");
  key.maxLength = 256;
  const keys = element("datalist");
  keys.id = `dynamic-card-keys-${++sequence}`;
  key.setAttribute("list", keys.id);
  const comparison = select("Card field comparison", propertyOperators, "equals");
  const valueType = select(
    "Card comparison value type",
    [
      ["text", "Text"],
      ["number", "Number"],
      ["boolean", "Boolean"],
      ["null", "Null"],
    ],
    "text",
  );
  const value = input("Card comparison value", "", "Value");
  const updateKeys = () => {
    const properties = definitions[type.value]?.schema.properties;
    keys.replaceChildren(
      ...(properties && typeof properties === "object" && !Array.isArray(properties)
        ? Object.keys(properties)
        : []
      ).map((name) => new Option(name, name)),
    );
  };
  type.addEventListener("change", updateKeys);
  updateKeys();
  key.addEventListener("change", () => {
    const properties = definitions[type.value]?.schema.properties;
    const spec =
      properties && typeof properties === "object" && !Array.isArray(properties)
        ? properties[key.value]
        : undefined;
    const expected =
      spec && typeof spec === "object" && !Array.isArray(spec) ? spec.type : undefined;
    valueType.value =
      expected === "number" || expected === "integer"
        ? "number"
        : expected === "boolean"
          ? "boolean"
          : "text";
  });
  comparison.addEventListener("change", () => {
    if (["gt", "gte", "lt", "lte"].includes(comparison.value)) valueType.value = "number";
  });
  content.append(
    field("Card type", type),
    field("Card field (exact key)", key),
    field("Comparison", comparison),
    field("Value type", valueType),
    field("Value", value),
    keys,
  );
  const error = element("p", "", "dynamic-view-error");
  error.hidden = true;
  details.append(
    content,
    element(
      "p",
      "The type and field condition match the same card. An empty field matches any card of the chosen type. For a Boolean value, enter true or false.",
      "dynamic-filter-help",
    ),
    error,
  );
  details.append(
    button("Add card condition", () => {
      try {
        if (!type.value) throw new Error("Choose a registered card type.");
        const draft: ConditionDraft = {
          field: "properties",
          path: key.value ? [key.value] : [],
          operator: comparison.value as ViewFilter["operator"],
          value: value.value,
          valueKind: valueType.value as ValueKind,
        };
        if (["gt", "gte", "lt", "lte"].includes(draft.operator)) draft.valueKind = "number";
        if (draft.operator === "matches") draft.valueKind = "text";
        if (
          key.value &&
          draft.operator !== "exists" &&
          draft.operator !== "notExists" &&
          draft.valueKind === "boolean" &&
          value.value !== "true" &&
          value.value !== "false"
        )
          throw new Error("Enter true or false for a Boolean comparison.");
        const condition: ViewFilter | undefined = key.value
          ? {
              field: "properties",
              path: [key.value],
              operator: draft.operator,
              ...(draft.operator === "exists" || draft.operator === "notExists"
                ? {}
                : { value: scalarValue(draft) }),
            }
          : undefined;
        append({
          field: "expression",
          operator: "matches",
          value: flexCardPredicate(type.value, condition),
        });
        error.hidden = true;
        details.open = false;
      } catch (cause) {
        error.textContent = cause instanceof Error ? cause.message : String(cause);
        error.hidden = false;
      }
    }),
  );
  return details;
}

function conditionList(
  profile: Profile,
  kind: "node" | "edge",
  drafts: ConditionDraft[],
  cards: Record<string, FlexCardType>,
): HTMLFieldSetElement {
  const noun = kind === "node" ? "Node" : "Relationship";
  const types = kind === "node" ? profile.nodeTypes : profile.edgeTypes;
  const group = element("fieldset", "", "dynamic-filter-group");
  group.append(element("legend", `${noun} conditions · all must match`));
  group.append(
    element(
      "p",
      "All conditions must match. No conditions includes every object at this stage. Regular expressions use jq test(), for example ^Platform.*.",
      "dynamic-filter-help",
    ),
  );
  const rows = element("div", "", "dynamic-filter-conditions");
  const suggestions = element("datalist");
  suggestions.id = `dynamic-properties-${++sequence}`;
  const properties = [...new Set(types.flatMap((type) => Object.keys(type.properties ?? {})))].sort(
    (a, b) => a.localeCompare(b),
  );
  suggestions.append(...properties.map((name) => new Option(name, name)));
  const renderRows = () => {
    rows.replaceChildren(
      ...drafts.map((draft, index) => {
        const row = element("div", "", "dynamic-filter-condition");
        const draw = () => {
          row.replaceChildren();
          const prefix = `${noun} condition ${index + 1}`;
          const target = select(
            `${prefix} field`,
            [
              ["type", "Type"],
              ["title", "Title"],
              ["text", "Search text"],
              ["id", "ID"],
              ["properties", "Property"],
              ["metadata", "Metadata"],
              ["tags", "Tags"],
              ["flex", "Flex cards"],
              ["expression", "Object predicate (jq)"],
            ],
            draft.field,
          );
          target.addEventListener("change", () => {
            if (draft.field === "expression") draft.expressionDraft = draft.value;
            draft.field = target.value as ConditionDraft["field"];
            draft.operator =
              draft.field === "expression"
                ? "matches"
                : ["title", "text"].includes(draft.field)
                  ? "contains"
                  : "equals";
            draft.valueKind = "text";
            if (draft.field === "type") draft.value = types[0]?.id ?? "";
            if (["properties", "metadata"].includes(draft.field) && !draft.path.length)
              draft.path = [""];
            if (!["properties", "metadata", "tags", "flex"].includes(draft.field)) draft.path = [];
            if (draft.field === "expression") draft.value = draft.expressionDraft ?? "";
            draw();
            row.querySelector("select")?.focus();
          });
          const values = element("div", "", "dynamic-filter-condition-fields");
          if (draft.field === "expression") {
            const memo = createJqEditor({
              label: `${prefix} predicate`,
              value: draft.value,
              placeholder: expressionExample,
              help: `Input is one ${kind === "node" ? "node" : "relationship"}. Return exactly one true or false value. Example: ${flexExample}`,
              onChange: (value) => {
                draft.value = value;
                draft.expressionDraft = value;
              },
            });
            values.append(memo.element);
            if (draft.builderBackup)
              values.append(
                button("Restore builder", () => {
                  draft.expressionDraft = draft.value;
                  Object.assign(draft, conditionDraft(draft.builderBackup!));
                  draw();
                  row.dispatchEvent(new Event("change", { bubbles: true }));
                  row.querySelector<HTMLSelectElement>("select")?.focus();
                }),
              );
            if (draft.previousExpression !== undefined)
              values.append(
                button("Restore previous jq", () => {
                  draft.value = draft.previousExpression!;
                  draft.expressionDraft = draft.value;
                  draft.previousExpression = undefined;
                  draw();
                  row.dispatchEvent(new Event("change", { bubbles: true }));
                  row.querySelector<HTMLTextAreaElement>("textarea")?.focus();
                }),
              );
          } else {
            if (["properties", "metadata", "tags", "flex"].includes(draft.field))
              values.append(pathEditor(draft, prefix, suggestions.id));
            const operator = select(
              `${prefix} comparison`,
              ["type", "title", "text", "id"].includes(draft.field)
                ? textOperators
                : propertyOperators,
              draft.operator,
            );
            operator.addEventListener("change", () => {
              draft.operator = operator.value as ViewFilter["operator"];
              if (["gt", "gte", "lt", "lte"].includes(draft.operator)) draft.valueKind = "number";
              else if (draft.operator === "matches") draft.valueKind = "text";
              draw();
              row.querySelector<HTMLSelectElement>('select[aria-label$="comparison"]')?.focus();
            });
            values.append(operator);
            const takesValue = draft.operator !== "exists" && draft.operator !== "notExists";
            const typedValue =
              ["properties", "metadata", "tags", "flex"].includes(draft.field) &&
              ["equals", "notEquals", "contains", "notContains"].includes(draft.operator);
            if (typedValue) {
              const type = select(
                `${prefix} value type`,
                [
                  ["text", "Text"],
                  ["number", "Number"],
                  ["boolean", "Boolean"],
                  ["null", "Null"],
                ],
                draft.valueKind,
              );
              type.className = "dynamic-value-type";
              type.addEventListener("change", () => {
                draft.valueKind = type.value as ValueKind;
                if (
                  draft.valueKind === "boolean" &&
                  draft.value !== "true" &&
                  draft.value !== "false"
                )
                  draft.value = "true";
                draw();
                row.querySelector<HTMLSelectElement>(".dynamic-value-type")?.focus();
              });
              values.append(type);
            }
            if (takesValue && draft.valueKind !== "null") {
              if (draft.field === "type" && ["equals", "notEquals"].includes(draft.operator)) {
                const type = element("select");
                type.setAttribute("aria-label", `${prefix} type`);
                type.append(
                  ...typeSelectOptions(types, { kind, fallbackSystemLabel: profile.label }),
                );
                if (!types.some((item) => item.id === draft.value))
                  type.append(new Option(draft.value, draft.value));
                type.value = draft.value;
                enhanceSearchableSelect(type);
                type.addEventListener("change", () => {
                  draft.value = type.value;
                  draft.valueKind = "text";
                });
                values.append(type);
              } else if (draft.valueKind === "boolean") {
                const value = select(
                  `${prefix} value`,
                  [
                    ["true", "True"],
                    ["false", "False"],
                  ],
                  draft.value,
                );
                value.addEventListener("change", () => {
                  draft.value = value.value;
                });
                values.append(value);
              } else {
                const value = input(
                  `${prefix} value`,
                  draft.value,
                  draft.operator === "matches" ? "e.g. ^Platform.*" : "Value",
                );
                if (draft.valueKind === "number") {
                  value.type = "number";
                  value.step = "any";
                }
                value.addEventListener("input", () => {
                  draft.value = value.value;
                });
                values.append(value);
              }
            }
            if (takesValue && draft.valueKind === "text") {
              const sensitivity = select(
                `${prefix} case matching`,
                [
                  ["", "Default case matching"],
                  ["true", "Case sensitive"],
                  ["false", "Ignore case"],
                ],
                draft.caseSensitive === undefined ? "" : String(draft.caseSensitive),
              );
              sensitivity.addEventListener("change", () => {
                draft.caseSensitive =
                  sensitivity.value === "" ? undefined : sensitivity.value === "true";
              });
              values.append(sensitivity);
            }
            const conversionError = element("p", "", "dynamic-view-error");
            conversionError.hidden = true;
            conversionError.setAttribute("role", "alert");
            const toJq = button("To jq", () => {
              try {
                conditionDraftToJq(draft);
                draw();
                row.dispatchEvent(new Event("change", { bubbles: true }));
                row.querySelector<HTMLTextAreaElement>("textarea")?.focus();
              } catch (error) {
                conversionError.textContent =
                  error instanceof Error ? error.message : String(error);
                conversionError.hidden = false;
              }
            });
            toJq.setAttribute("aria-label", `Convert ${prefix.toLowerCase()} to jq`);
            values.append(toJq, conversionError);
          }
          const remove = iconButton(
            button(
              "×",
              () => {
                drafts.splice(index, 1);
                renderRows();
                add.disabled = false;
                add.focus();
              },
              "dynamic-filter-remove",
            ),
            `Remove ${noun.toLowerCase()} condition ${index + 1}`,
            trashIcon(),
            "dynamic-filter-remove",
          );
          row.append(target, values, remove);
        };
        draw();
        return row;
      }),
    );
  };
  const add = iconButton(
    button("Add condition", () => {
      drafts.push({ field: "title", operator: "contains", path: [], value: "", valueKind: "text" });
      renderRows();
      add.disabled = drafts.length >= maximumViewFilters;
      rows.lastElementChild?.querySelector<HTMLSelectElement>("select")?.focus();
    }),
    "Add condition",
    plusIcon(),
  );
  add.disabled = drafts.length >= maximumViewFilters;
  group.append(rows, suggestions, add);
  if (Object.keys(cards).length)
    group.append(
      cardConditionPicker(cards, (filter) => {
        if (drafts.length >= maximumViewFilters)
          throw new Error(`A source supports up to ${maximumViewFilters} conditions per stage.`);
        drafts.push(conditionDraft(filter));
        renderRows();
        add.disabled = drafts.length >= maximumViewFilters;
        group.dispatchEvent(new Event("change", { bubbles: true }));
      }),
    );
  renderRows();
  return group;
}

function scalarValue(draft: ConditionDraft): Scalar {
  if (draft.valueKind === "null") return null;
  if (draft.valueKind === "boolean") return draft.value === "true";
  if (draft.valueKind === "number") {
    const value = Number(draft.value);
    if (!draft.value.trim() || !Number.isFinite(value))
      throw new Error("Enter a finite number for the numeric condition.");
    return value;
  }
  return draft.value;
}

function filterFromDraft(draft: ConditionDraft): ViewFilter {
  return {
    field: draft.field,
    operator: draft.operator,
    ...(draft.path.length ? { path: [...draft.path] } : {}),
    ...(draft.operator === "exists" || draft.operator === "notExists"
      ? {}
      : { value: scalarValue(draft) }),
    ...(draft.caseSensitive === undefined ? {} : { caseSensitive: draft.caseSensitive }),
  };
}

/** One-way, exact compiler conversion; the retained builder remains recoverable. */
export function conditionDraftToJq(draft: ConditionDraft): void {
  if (draft.field === "expression") return;
  const filter = filterFromDraft(draft),
    expression = compileViewFilter(filter);
  if (draft.expressionDraft !== undefined && draft.expressionDraft !== expression)
    draft.previousExpression = draft.expressionDraft;
  draft.builderBackup = filter;
  Object.assign(
    draft,
    conditionDraft({ field: "expression", operator: "matches", value: expression }),
  );
  draft.expressionDraft = expression;
}

/** Copy only the query body: view-type scoping and validation stay in the shared compiler. */
export function sourceDraftToJq(draft: SourceDraft): void {
  const { expression: ignored, ...rules } = viewSourceFromDraft({ ...draft, custom: false });
  const expression = compileViewSourceBody(rules);
  if (expression.length > maximumViewSourceExpression)
    throw new Error(
      `These builder rules exceed the ${maximumViewSourceExpression.toLocaleString()} character limit for one raw jq source. Narrow the rules before converting.`,
    );
  if (draft.expression.trim() && draft.expression !== expression)
    draft.previousExpression = draft.expression;
  draft.expression = expression;
  draft.custom = true;
}

function sourceEditor(
  profile: Profile,
  draft: SourceDraft,
  cards: Record<string, FlexCardType>,
  onNameChange?: () => void,
): HTMLDivElement {
  const editor = element("div", "", "dynamic-source-editor");
  editor.dataset.sourceEnabled = String(draft.enabled);
  const fields = element("div", "", "dynamic-source-fields");
  if (onNameChange) {
    const name = input("Source name", draft.name, "e.g. Active projects");
    name.maxLength = 120;
    name.addEventListener("input", () => {
      draft.name = name.value;
      onNameChange();
    });
    fields.append(field("Source name", name));
  }
  const viewType = element("select");
  viewType.setAttribute("aria-label", "Limit by view type");
  viewType.append(
    new Option("No view type restriction", ""),
    ...viewTypeOptions(getViewTypes(profile)),
  );
  if (draft.viewTypeId && !getViewTypes(profile).some((type) => type.id === draft.viewTypeId))
    viewType.append(new Option(draft.viewTypeId, draft.viewTypeId));
  viewType.value = draft.viewTypeId;
  enhanceSearchableSelect(viewType);
  viewType.addEventListener("change", () => {
    draft.viewTypeId = viewType.value;
  });
  fields.append(field("Input graph · view type scope", viewType));
  editor.append(fields);
  const enabled = element("input");
  enabled.type = "checkbox";
  enabled.checked = draft.enabled;
  enabled.addEventListener("change", () => {
    draft.enabled = enabled.checked;
    editor.dataset.sourceEnabled = String(draft.enabled);
    onNameChange?.();
  });
  const enabledLabel = element("label", "", "dynamic-source-enabled");
  enabledLabel.append(enabled, element("span", "Enable this source"));
  editor.append(enabledLabel);
  const tabs = element("div", "", "dynamic-query-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Edit source query");
  const panel = element("div", "", "dynamic-query-panel");
  panel.id = `dynamic-query-panel-${++sequence}`;
  panel.setAttribute("role", "tabpanel");
  let activeTab: "builder" | "expression" = draft.custom ? "expression" : "builder";
  let conversionMessage = "";
  const changed = () => editor.dispatchEvent(new Event("change", { bubbles: true }));
  const convert = () => {
    try {
      sourceDraftToJq(draft);
      activeTab = "expression";
      conversionMessage = "Copied the builder to editable jq. Builder rules are retained.";
      renderTab();
      changed();
      panel.querySelector<HTMLTextAreaElement>("textarea")?.focus();
    } catch (error) {
      conversionMessage = error instanceof Error ? error.message : String(error);
      renderTab();
    }
  };
  const renderTab = () => {
    builder.setAttribute("aria-selected", String(activeTab === "builder"));
    expression.setAttribute("aria-selected", String(activeTab === "expression"));
    builder.tabIndex = activeTab === "builder" ? 0 : -1;
    expression.tabIndex = activeTab === "expression" ? 0 : -1;
    panel.setAttribute("aria-labelledby", activeTab === "builder" ? builder.id : expression.id);
    panel.replaceChildren();
    if (activeTab === "builder") {
      if (draft.custom) {
        panel.append(
          element(
            "p",
            "This source uses a custom jq graph query. Builder rules are retained but do not control its matches.",
            "dynamic-filter-help",
          ),
        );
        panel.append(
          button("Use builder rules instead", () => {
            draft.custom = false;
            renderTab();
            changed();
          }),
        );
      }
      const nodes = conditionList(profile, "node", draft.nodeFilters, cards),
        edges = conditionList(profile, "edge", draft.edgeFilters, cards);
      nodes.disabled = draft.custom;
      edges.disabled = draft.custom;
      panel.append(nodes, edges);
      const conversion = element("div", "", "dynamic-query-conversion");
      conversion.append(
        button("To jq", convert),
        element(
          "p",
          "Copy these rules to an editable graph query. The view type scope still applies.",
          "dynamic-filter-help",
        ),
      );
      panel.append(conversion);
    } else {
      let generated = "",
        problem = "";
      try {
        const { expression: ignored, ...rules } = viewSourceFromDraft({ ...draft, custom: false });
        generated = compileViewSourceBody(rules);
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
      }
      const memo = createJqEditor({
        label: "Graph selection query (jq)",
        value: draft.custom ? draft.expression : generated,
        rows: 10,
        readOnly: !draft.custom,
        help: "Input is the scoped graph with .nodes and .edges. Return exactly one {nodeIds, edgeIds} object. IDs refer to model objects; the view type above restricts the input first.",
        onChange: (value) => {
          draft.expression = value;
        },
      });
      panel.append(
        element(
          "p",
          draft.custom
            ? "Custom jq controls matching. The retained Builder rules remain available in the other tab."
            : "This is the query body generated from the Builder. Preview, Apply and the server use the same compiler and jq engine.",
          "dynamic-filter-help",
        ),
        memo.element,
      );
      if (!draft.custom) {
        const customize = button("To jq", convert);
        customize.disabled = !!problem;
        panel.append(customize);
      }
      if (draft.previousExpression !== undefined)
        panel.append(
          button("Restore previous jq", () => {
            draft.expression = draft.previousExpression!;
            draft.previousExpression = undefined;
            draft.custom = true;
            conversionMessage = "Restored the previous jq draft.";
            renderTab();
            changed();
            panel.querySelector<HTMLTextAreaElement>("textarea")?.focus();
          }),
        );
      if (problem) panel.append(element("p", problem, "dynamic-view-error"));
      panel.append(
        element(
          "p",
          "Object predicates run against one node or relationship; graph queries run against the full scoped graph. Flex-card predicate example:",
          "dynamic-filter-help",
        ),
        element("code", flexExample),
      );
    }
    if (conversionMessage) {
      const notice = element("p", conversionMessage, "dynamic-query-conversion-message");
      notice.setAttribute("role", "status");
      panel.append(notice);
    }
  };
  const builder = button(
    "Builder",
    () => {
      activeTab = "builder";
      renderTab();
    },
    "dynamic-query-tab",
  );
  const expression = button(
    "Expression · jq",
    () => {
      activeTab = "expression";
      renderTab();
    },
    "dynamic-query-tab",
  );
  for (const [control, id] of [
    [builder, "builder"],
    [expression, "expression"],
  ] as const) {
    control.id = `${panel.id}-${id}`;
    control.setAttribute("role", "tab");
    control.setAttribute("aria-controls", panel.id);
    control.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      activeTab = activeTab === "builder" ? "expression" : "builder";
      renderTab();
      (activeTab === "builder" ? builder : expression).focus();
    });
  }
  tabs.append(builder, expression);
  editor.append(tabs, panel);
  renderTab();
  return editor;
}

function conditionDraft(filter: ViewFilter): ConditionDraft {
  return {
    field: filter.field,
    operator: filter.operator,
    path: [...(filter.path ?? [])],
    value: filter.value === null || filter.value === undefined ? "" : String(filter.value),
    valueKind:
      filter.value === null
        ? "null"
        : typeof filter.value === "boolean"
          ? "boolean"
          : typeof filter.value === "number"
            ? "number"
            : "text",
    ...(filter.caseSensitive === undefined ? {} : { caseSensitive: filter.caseSensitive }),
  };
}

/** Keep editing state separate from persisted scalars and exact property-key paths. */
export function viewSourceDraft(source: ViewSource): SourceDraft {
  return {
    id: source.id,
    name: source.name ?? "",
    viewTypeId: source.viewTypeId ?? "",
    expression: source.expression ?? "",
    custom: source.expression !== undefined,
    enabled: source.enabled !== false,
    ...(source.recipe ? { recipe: structuredClone(source.recipe) } : {}),
    nodeFilters: (source.nodeFilters ?? []).map(conditionDraft),
    edgeFilters: (source.edgeFilters ?? []).map(conditionDraft),
  };
}

export function viewSourceFromDraft(draft: SourceDraft): ViewSource {
  if (draft.custom && !draft.expression.trim())
    throw new Error("Enter a jq graph query or explicitly choose “Use builder rules instead”.");
  const filters = (rows: ConditionDraft[]): ViewFilter[] => rows.map(filterFromDraft);
  return {
    id: draft.id,
    ...(draft.recipe ? { recipe: structuredClone(draft.recipe) } : {}),
    ...(draft.enabled ? {} : { enabled: false }),
    ...(draft.name.trim() ? { name: draft.name.trim() } : {}),
    ...(draft.viewTypeId ? { viewTypeId: draft.viewTypeId } : {}),
    ...(draft.custom ? { expression: draft.expression } : {}),
    ...(draft.nodeFilters.length ? { nodeFilters: filters(draft.nodeFilters) } : {}),
    ...(draft.edgeFilters.length ? { edgeFilters: filters(draft.edgeFilters) } : {}),
  };
}

function sourcesEditor(
  profile: Profile,
  sources: readonly ViewSource[],
  cards: Record<string, FlexCardType> = {},
): { element: HTMLDivElement; read(): ViewSource[] } {
  const drafts = sources.map(viewSourceDraft);
  let selected = drafts[0]?.id;
  const root = element("div", "", "dynamic-view-sources");
  const sidebar = element("aside", "", "dynamic-source-sidebar");
  sidebar.setAttribute("aria-label", "Sources");
  const list = element("div", "", "dynamic-source-list");
  const editor = element("section");
  editor.setAttribute("aria-label", "Selected source");
  const name = (draft: SourceDraft) => draft.name.trim() || draft.id;
  const renderList = () => {
    list.replaceChildren(
      ...[...drafts]
        .sort((a, b) => name(a).localeCompare(name(b)) || a.id.localeCompare(b.id))
        .map((draft) => {
          const choice = button(
            `${name(draft)}${draft.enabled ? "" : " · off"}`,
            () => {
              selected = draft.id;
              render();
            },
            "dynamic-source-choice",
          );
          choice.setAttribute("aria-pressed", String(selected === draft.id));
          return choice;
        }),
    );
    add.disabled = drafts.length >= maximumViewSources;
  };
  const render = () => {
    renderList();
    editor.replaceChildren();
    const draft = drafts.find((item) => item.id === selected);
    if (!draft) {
      editor.append(
        element(
          "p",
          "Add a source to include matching model objects. Each source contributes its matches; shared results appear once.",
          "dynamic-view-empty",
        ),
      );
      return;
    }
    editor.append(sourceEditor(profile, draft, cards, renderList));
    const actions = element("div", "", "dynamic-source-actions");
    actions.append(
      iconButton(
        button("Remove source", () => {
          const index = drafts.indexOf(draft);
          drafts.splice(index, 1);
          selected = drafts[Math.min(index, drafts.length - 1)]?.id;
          render();
        }),
        `Remove source ${drafts.indexOf(draft) + 1}`,
        trashIcon(),
        "button secondary icon-button",
      ),
    );
    editor.append(actions);
  };
  const add = iconButton(
    button("Add source", () => {
      const source = viewSourceDraft({
        id: `source-${createUuid().slice(0, 12)}`,
        name: `Source ${drafts.length + 1}`,
      });
      drafts.push(source);
      selected = source.id;
      render();
      editor.querySelector<HTMLInputElement>('input[aria-label="Source name"]')?.focus();
    }),
    "Add source",
    plusIcon(),
  );
  sidebar.append(element("h3", "Sources · combined as a union"), list, add);
  root.append(sidebar, editor);
  render();
  return {
    element: root,
    read() {
      const values = drafts.map((draft) => {
        try {
          return viewSourceFromDraft(draft);
        } catch (error) {
          throw new Error(
            `${name(draft)}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      });
      const parsed = viewSourcesSchema.safeParse(values);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const at = typeof issue?.path[0] === "number" ? issue.path[0] : undefined;
        throw new Error(
          `${at === undefined || !drafts[at] ? "" : `${name(drafts[at])}: `}${issue?.message ?? "Review the source conditions."}`,
        );
      }
      return parsed.data;
    },
  };
}

interface SourcesDialogOptions {
  profile: Profile;
  snapshot: ModelSnapshot;
  viewId: string;
  viewName: string;
  sources: readonly ViewSource[];
  saveLabel?: string;
  save(sources: ViewSource[]): Promise<boolean> | boolean;
}

function attachQueryPreview(
  shell: DialogShell,
  editor: ReturnType<typeof sourcesEditor>,
  snapshot: ModelSnapshot,
  profile: Profile,
  options: {
    viewId: string;
    scope: "model" | "view";
    quick?: { text?: string; type?: string; kind?: "node" | "edge" };
  },
) {
  const host = element("section", "", "dynamic-query-preview");
  host.setAttribute("aria-label", "Query preview");
  const content = element("div");
  content.setAttribute("aria-live", "polite");
  host.append(content);
  shell.body.append(host);
  const task = new LatestQueryTask<GraphQueryResult>(),
    runner = createQueryRunner();
  const inputGraph = createGraphQuerySnapshot(
    snapshot.document,
    profile,
    options.scope === "view" ? options.viewId : undefined,
  );
  let timer: ReturnType<typeof setTimeout> | undefined, indicator: LayoutProgress | undefined;
  let token = "",
    closed = false,
    paused = false,
    preparationFailure = "",
    pending: Promise<boolean> | undefined;
  let validation: JqEditorValidation = { state: "checking" };
  const publishValidation = (value: JqEditorValidation) => {
    validation = value;
    setJqEditorValidation(editor.element, value);
    for (const submit of shell.actions.querySelectorAll<HTMLButtonElement>('button[type="submit"]'))
      submit.disabled = value.state !== "valid";
  };
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    task.cancel();
    pending = undefined;
    indicator?.dispose();
    indicator = undefined;
  };
  const fail = (message: string) => {
    publishValidation({
      state: "error",
      message: message.length > 800 ? `${message.slice(0, 800)}… See Preview below.` : message,
    });
    content.replaceChildren(
      element("h3", "Query needs attention"),
      element("p", message, "dynamic-view-error dynamic-query-diagnostic"),
    );
  };
  const begin = (expression: string): Promise<boolean> => {
    if (closed || paused || token !== expression) return Promise.resolve(false);
    clearTimeout(timer);
    timer = undefined;
    const progress = createLayoutProgress(host, { label: "Previewing matches…" });
    indicator = progress;
    const work: Promise<boolean> = task
      .run((signal) =>
        runner.run(
          inputGraph,
          { expression, resultKind: "selection" },
          {
            signal,
            onProgress: (stage) =>
              progress.update(
                stage === "loading"
                  ? "Loading query engine…"
                  : stage === "queued"
                    ? "Waiting to preview…"
                    : "Evaluating source query…",
              ),
          },
        ),
      )
      .then((result) => {
        if (!result || closed || paused || token !== expression) return false;
        const selection = result.selection;
        if (!selection)
          throw new Error("The query did not return a graph selection. Return {nodeIds, edgeIds}.");
        const exampleCount = selection.nodeIds.length + selection.edgeIds.length;
        publishValidation({
          state: "valid",
          message: "Query ran successfully with jq on the current input.",
        });
        content.replaceChildren(
          element("h3", "Preview"),
          element(
            "p",
            exampleCount
              ? `Matching objects are shown below.${selection.contextNodeIds.length ? " Relationship endpoints are included for context." : ""}`
              : "Valid query · no matching objects.",
            "dynamic-query-count",
          ),
        );
        const examples = [
          ...selection.nodeIds.slice(0, 8).map((id) => snapshot.document.entities[id]?.label || id),
          ...selection.edgeIds
            .slice(0, 8)
            .map((id) => snapshot.document.relationships[id]?.label || id),
        ];
        const list = element("ul");
        list.append(...examples.slice(0, 8).map((label) => element("li", label)));
        content.append(list);
        content.append(
          element(
            "small",
            `Model revision ${snapshot.document.revision}${exampleCount > 8 ? " · More matches are available" : ""}`,
            "dynamic-filter-help",
          ),
        );
        return true;
      })
      .catch((error) => {
        if (
          closed ||
          paused ||
          token !== expression ||
          !logQueryFailure(error, "Previewing query", snapshot, options.viewId)
        )
          return false;
        fail(error instanceof Error ? error.message : String(error));
        return false;
      })
      .finally(() => {
        progress.dispose();
        if (indicator === progress) indicator = undefined;
        if (pending === work) pending = undefined;
      });
    pending = work;
    return work;
  };
  const schedule = () => {
    if (closed || paused) return;
    let expression: string;
    try {
      expression = compileViewSources(profile, editor.read(), {
        ...(options.scope === "view" ? { empty: "all" as const } : {}),
        ...(options.quick ? { quick: options.quick } : {}),
      });
    } catch (error) {
      token = "";
      cancel();
      const message = error instanceof Error ? error.message : String(error);
      if (preparationFailure !== message)
        logQueryFailure(error, "Preparing query preview", snapshot, options.viewId);
      preparationFailure = message;
      fail(message);
      return;
    }
    preparationFailure = "";
    if (expression === token) {
      setJqEditorValidation(editor.element, validation);
      return;
    }
    token = expression;
    cancel();
    publishValidation({ state: "checking", message: "Checking the current source query…" });
    content.replaceChildren(
      element("h3", "Preview"),
      element("p", "Checking jq and calculating matches…", "dynamic-filter-help"),
    );
    timer = setTimeout(() => {
      void begin(expression);
    }, 200);
  };
  const validate = async (retry = false): Promise<boolean> => {
    if (retry && validation.state === "error") token = "";
    schedule();
    if (closed || paused || !token || validation.state === "error") return false;
    if (validation.state === "valid") return true;
    const expression = token;
    const valid = await (pending ?? begin(expression));
    return valid && !closed && !paused && token === expression;
  };
  shell.body.addEventListener("input", schedule);
  shell.body.addEventListener("change", schedule);
  shell.body.addEventListener("click", () => queueMicrotask(schedule));
  shell.body.addEventListener("jq-validate", () => {
    void validate(true);
  });
  shell.dialog.addEventListener("close", () => {
    closed = true;
    cancel();
    task.dispose();
    runner.dispose();
  });
  schedule();
  return {
    validate,
    cancel() {
      paused = true;
      cancel();
      content.replaceChildren(
        element("p", "Preview paused while applying this draft.", "dynamic-filter-help"),
      );
    },
    resume() {
      if (!closed) {
        paused = false;
        token = "";
        schedule();
      }
    },
  };
}

export function openViewSourcesDialog(options: SourcesDialogOptions): DynamicViewDialog {
  const shell = dialogShell(
    `Sources for ${options.viewName}`,
    "Saved sources add matching objects to this view. Results are combined as a union, and objects already placed by hand retain their membership and layout.",
  );
  const editor = sourcesEditor(
    options.profile,
    options.sources,
    options.snapshot.document.flexCardTypes,
  );
  shell.body.append(editor.element);
  const preview = attachQueryPreview(shell, editor, options.snapshot, options.profile, {
    viewId: options.viewId,
    scope: "model",
  });
  shell.actions.append(button("Cancel", shell.close));
  const save = element("button", options.saveLabel ?? "Save sources", "button primary");
  save.type = "submit";
  save.disabled = true;
  shell.actions.append(save);
  let submitting = false;
  shell.dialog.addEventListener("submit", (event) => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    void (async () => {
      shell.fail("");
      let saved = false,
        paused = false;
      let progress: LayoutProgress | undefined;
      try {
        if (!(await preview.validate())) return;
        const sources = editor.read();
        preview.cancel();
        paused = true;
        shell.busy(true);
        progress = createLayoutProgress(shell.body, { label: "Saving sources…" });
        progress.update({ cancellable: false });
        saved = await options.save(sources);
      } catch (error) {
        if (logQueryFailure(error, "Saving view sources", options.snapshot, options.viewId))
          shell.fail(error instanceof Error ? error.message : String(error));
      } finally {
        progress?.dispose();
        shell.busy(false);
        submitting = false;
        if (paused && !saved) preview.resume();
      }
      if (saved) shell.close();
    })();
  });
  shell.show();
  return shell;
}

interface FilterDialogOptions {
  profile: Profile;
  snapshot: ModelSnapshot;
  viewId: string;
  quick?: { text?: string; type?: string; kind?: "node" | "edge" };
  value: TransientViewFilter;
  apply(value: TransientViewFilter): Promise<boolean> | boolean;
  clear(): void;
}

export function openViewFilterDialog(options: FilterDialogOptions): DynamicViewDialog {
  const shell = dialogShell(
    "Filter this view",
    "These sources use the same rules as saved view sources. They combine as a union within the current view, and the quick text/type search further narrows the matches. Nothing is saved to the model.",
  );
  let mode = options.value.mode;
  const modes = element("fieldset", "", "dynamic-filter-modes");
  modes.append(element("legend", "Apply matches to the canvas"));
  for (const [value, title, detail] of [
    [
      "select",
      "Select matches",
      "Select matching occurrences while keeping the full view visible.",
    ],
    [
      "visible",
      "Show matches only",
      "Show matching occurrences and the endpoints needed by matching relationships.",
    ],
  ] as const) {
    const label = element("label", "", "dynamic-filter-mode");
    const radio = element("input");
    radio.type = "radio";
    radio.name = "view-filter-mode";
    radio.value = value;
    radio.checked = mode === value;
    radio.addEventListener("change", () => {
      if (radio.checked) mode = value;
    });
    const description = element("span");
    description.append(element("strong", title), element("small", detail));
    label.append(radio, description);
    modes.append(label);
  }
  const initial = options.value.sources.length
    ? options.value.sources
    : [{ id: `filter-${createUuid().slice(0, 12)}`, name: "Filter 1" }];
  const editor = sourcesEditor(options.profile, initial, options.snapshot.document.flexCardTypes);
  shell.body.append(modes, editor.element);
  const preview = attachQueryPreview(shell, editor, options.snapshot, options.profile, {
    viewId: options.viewId,
    scope: "view",
    quick: options.quick,
  });
  shell.actions.append(
    button(
      "Clear filter",
      () => {
        options.clear();
        shell.close();
      },
      "button secondary dynamic-filter-clear",
    ),
    button("Cancel", shell.close),
  );
  const apply = element("button", "Apply filter", "button primary");
  apply.type = "submit";
  apply.disabled = true;
  shell.actions.append(apply);
  let submitting = false;
  shell.dialog.addEventListener("submit", (event) => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    void (async () => {
      shell.fail("");
      let applied = false,
        paused = false;
      try {
        if (!(await preview.validate())) return;
        const sources = editor.read();
        preview.cancel();
        paused = true;
        shell.busy(true);
        applied = await options.apply({ sources, mode });
      } catch (error) {
        if (logQueryFailure(error, "Applying view filter", options.snapshot, options.viewId))
          shell.fail(error instanceof Error ? error.message : String(error));
      } finally {
        shell.busy(false);
        submitting = false;
        if (paused && !applied) preview.resume();
      }
      if (applied) shell.close();
    })();
  });
  shell.show();
  return shell;
}
