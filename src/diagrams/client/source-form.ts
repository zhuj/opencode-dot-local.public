import {
  checkDialogDate,
  configureDialogDate,
  dialogDateError,
  dialogDateHint,
  formatDialogDate,
  parseDialogDate,
  schemaDialogDateKind,
  withDialogDatePicker,
} from "./dialog-date.js";
import { plusIcon, trashIcon } from "./icons.js";
import { pickIdentity } from "./identity-picker.js";
import type { IdentityChoice, IdentityProvider } from "./identity-picker-model.js";
import { equalDraftValue, rebaseDraftValue } from "./live-draft.js";
import {
  describeSourceArrayItems,
  describeSourceForm,
  enableSourceGroup,
  firstImmutableSourceChange,
  firstManagedSourceField,
  getSourceValue,
  isSourceDraft,
  type SourceDraft,
  type SourceField,
  scaffoldSourceArrayItem,
  selectSourceBranch,
  setSourceValue,
  sourceFieldRequiresValue,
  sourceInputValue,
} from "./source-form-schema.js";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const json = (value: unknown) => JSON.stringify(value, null, 2);
const labelFor = (name: string) =>
  name === "id"
    ? "ID"
    : name
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .replace(/\bid\b/gi, "ID")
        .replace(/^./, (letter) => letter.toUpperCase());
const fieldName = (field: SourceField) =>
  typeof field.schema.title === "string" ? field.schema.title : labelFor(field.path.at(-1)!);
const fieldPath = (field: SourceField) => field.path.join(".");
const optionName = (value: unknown): string =>
  value === null
    ? "None"
    : value === ""
      ? "(Empty string)"
      : typeof value === "string"
        ? value
        : json(value);
const hasImmutableField = (field: SourceField): boolean =>
  field.immutable || (field.children?.some(hasImmutableField) ?? false);
const comparableSchema = (schema: SourceDraft): SourceDraft => {
  const guidance = schema["x-studio"];
  if (!isSourceDraft(guidance)) return schema;
  const { generatedAt: _generatedAt, ...stableGuidance } = guidance;
  return { ...schema, "x-studio": stableGuidance };
};

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  content = "",
  className?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}

function heading(field: SourceField, element: HTMLElement) {
  const row = node("span", "", "source-field-heading");
  row.append(element);
  if (sourceFieldRequiresValue(field)) row.append(node("span", "Required", "source-field-badge"));
  if (field.immutable) row.append(node("span", "Set at creation", "source-field-badge"));
  return row;
}

function description(field: SourceField, extra: string[] = []) {
  const parts = [
    ...(typeof field.schema.description === "string" ? [field.schema.description] : []),
    ...(field.immutableReason ? [field.immutableReason] : []),
    ...extra,
  ];
  return parts.join(" ");
}

export function readSourceDateField(
  field: SourceField,
  input: string,
): { readonly message: string } | { readonly value: string | null | undefined } {
  const kind = schemaDialogDateKind(field.schema);
  if (!kind) throw new Error("Expected a date field.");
  const result = parseDialogDate(input, kind);
  if (result.kind === "invalid") return { message: dialogDateError(kind) };
  const value =
    result.kind === "value"
      ? result.value
      : field.dateAllowsEmpty
        ? ""
        : field.required && field.nullable
          ? null
          : undefined;
  const message = checkRequired(field, value);
  return message ? { message } : { value };
}

export function checkRequired(field: SourceField, value: unknown): string | undefined {
  if (value === undefined && field.required && !field.nullable) return "Enter a value.";
  if (value === undefined || (value === null && field.nullable)) return undefined;
  const schema = field.schema;
  if (Object.hasOwn(schema, "const") && !field.branches && !Object.is(value, schema.const)) {
    return `Choose ${optionName(schema.const)}.`;
  }
  if (typeof value === "string") {
    const dateKind = schemaDialogDateKind(schema);
    if (dateKind) {
      if (value === "" && field.dateAllowsEmpty) return undefined;
      if (!checkDialogDate(value, dateKind)) return dialogDateError(dateKind);
    }
    if (typeof schema.minLength === "number" && Array.from(value).length < schema.minLength) {
      return schema.minLength === 1
        ? "Enter a value."
        : `Enter at least ${schema.minLength} characters.`;
    }
    if (typeof schema.maxLength === "number" && Array.from(value).length > schema.maxLength) {
      return `Enter at most ${schema.maxLength} characters.`;
    }
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern, "u").test(value))
          return "Enter a value in the format described above.";
      } catch {
        /* The backend checks patterns outside the browser's regex support. */
      }
    }
  }
  if (typeof value === "number") {
    if (field.kind === "integer" && !Number.isInteger(value)) return "Enter a whole number.";
    if (typeof schema.minimum === "number" && value < schema.minimum)
      return `Enter a value of at least ${schema.minimum}.`;
    if (typeof schema.maximum === "number" && value > schema.maximum)
      return `Enter a value of at most ${schema.maximum}.`;
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems)
      return `Provide at least ${schema.minItems} items.`;
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems)
      return `Provide at most ${schema.maxItems} items.`;
  }
  return undefined;
}

/** Remove source keys before writing any destinations: adjacent rows can share both. */
export function shiftSourceArrayDrafts<T>(
  drafts: Map<string, T>,
  path: string,
  removed: number,
): void {
  const prefix = `${path}.`;
  const shifted: [key: string, draft: T][] = [];
  for (const [key, draft] of drafts) {
    if (!key.startsWith(prefix)) continue;
    const [index, ...suffix] = key.slice(prefix.length).split(".");
    if (!/^(0|[1-9]\d*)$/.test(index)) continue;
    const position = Number(index);
    if (position < removed) continue;
    drafts.delete(key);
    if (position > removed) shifted.push([[path, position - 1, ...suffix].join("."), draft]);
  }
  for (const [key, draft] of shifted) drafts.set(key, draft);
}

export class SourceForm {
  readonly fields = node("fieldset", "", "source-generated-fields");
  readonly advanced = node("details", "", "storage-schema");
  readonly header = node("textarea");
  private readonly rawNotice = node("p", "", "storage-note storage-error");
  private readonly invalid = new Map<
    string,
    { input: string; message: string; baseline?: unknown }
  >();
  private readonly excludedGroups = new Map<string, SourceDraft>();
  private readonly checks = new Map<string, { control: Control; field: SourceField }>();
  private readonly arrayFields = new Map<string, { field: SourceField; disabled: boolean }>();
  private readonly now = new Date().toISOString();
  private draft: SourceDraft;
  private rawBaseline?: SourceDraft;
  private busy = false;
  private rawError = "";
  private conditionState = "[]";
  private fieldNumber = 0;
  private readonly referenceNames = new Map<string, IdentityChoice>();

  constructor(
    private schema: SourceDraft,
    initial: SourceDraft,
    private original?: SourceDraft,
    private readOnly = false,
    private referenceProvider?: (type: string) => IdentityProvider,
  ) {
    this.draft = sourceInputValue(schema, initial);
    this.original = original && sourceInputValue(schema, original);
    this.rawBaseline = this.original;
    this.header.id = "source-header-json";
    this.header.value = json(this.draft);
    this.header.spellcheck = false;
    this.header.readOnly = readOnly;
    this.rawNotice.id = "source-json-error";
    this.rawNotice.setAttribute("role", "status");
    this.header.setAttribute("aria-describedby", this.rawNotice.id);
    const label = node("label", "Source JSON", "storage-field");
    label.append(this.header);
    this.advanced.append(node("summary", "Advanced JSON"), label, this.rawNotice);
    this.header.addEventListener("input", () => this.readRaw());
    this.render();
  }

  focus() {
    const field = [...this.checks.values()].find(
      (item) =>
        sourceFieldRequiresValue(item.field) &&
        !item.control.disabled &&
        !(item.control instanceof HTMLInputElement && item.control.readOnly) &&
        !(item.control instanceof HTMLTextAreaElement && item.control.readOnly),
    );
    if (field) field.control.focus();
    else this.advanced.querySelector("summary")?.focus();
  }

  replace(value: SourceDraft, baseline = this.original): string | undefined {
    this.rawBaseline = baseline && sourceInputValue(this.schema, baseline);
    this.writeHeader(sourceInputValue(this.schema, value));
    this.readRaw();
    return this.rawError || undefined;
  }

  /** Incoming committed values become the baseline; only unsaved edits stay local. */
  rebase(latest: SourceDraft, readOnly = this.readOnly, schema = this.schema) {
    if (!this.original) return;
    latest = sourceInputValue(schema, latest);
    const previous = this.original;
    const previouslyReadOnly = this.readOnly;
    const schemaChanged = !equalDraftValue(comparableSchema(this.schema), comparableSchema(schema));
    this.schema = schema;
    this.original = latest;
    this.readOnly = readOnly;
    this.header.readOnly = readOnly;
    if (equalDraftValue(previous, latest) && previouslyReadOnly === readOnly && !schemaChanged)
      return;
    this.draft = rebaseDraftValue(previous, this.draft, latest);
    // An incomplete JSON buffer still describes edits against its old baseline.
    // Keep that buffer verbatim until it parses, then apply its delta to latest.
    if (!this.rawError) this.writeRaw();
    this.render(undefined, true);
    this.updateValidity();
  }

  updateSchema(schema: SourceDraft) {
    const changed = !equalDraftValue(comparableSchema(this.schema), comparableSchema(schema));
    this.schema = schema;
    if (!changed) return;
    // Existing creation defaults and every partially typed control remain drafts.
    this.render(undefined, true);
    this.updateValidity();
  }

  setBusy(busy: boolean) {
    this.busy = busy;
    this.fields.disabled = busy || !!this.rawError;
    this.header.disabled = busy;
  }

  parse(): SourceDraft {
    if (this.rawError) this.readRaw();
    if (this.rawError) {
      this.advanced.open = true;
      this.header.focus();
      throw new Error(this.rawError);
    }
    for (const [path, { control, field }] of this.checks) {
      if (control.disabled) continue;
      const message =
        this.invalid.get(path)?.message ??
        checkRequired(field, getSourceValue(this.draft, field.path));
      if (message) {
        control.setCustomValidity(message);
        control.reportValidity();
        control.focus();
        throw new Error(`${path} · ${message}`);
      }
    }
    for (const [path, { field, disabled }] of this.arrayFields) {
      if (disabled) continue;
      const message =
        this.invalid.get(path)?.message ??
        checkRequired(field, getSourceValue(this.draft, field.path));
      if (message) {
        const cell = [...this.checks.entries()].find(([item]) => item.startsWith(`${path}.`))?.[1]
          .control;
        if (cell) cell.focus();
        else this.focusArrayAdd(field);
        throw new Error(`${path} · ${message}`);
      }
    }
    this.materializeNullableRequired();
    const immutable =
      this.original && firstImmutableSourceChange(this.schema, this.original, this.draft);
    if (immutable)
      throw new Error(`${immutable} is set at creation and must match the saved source.`);
    return sourceInputValue(this.schema, this.draft);
  }

  /**
   * A blank required+nullable field saves as an explicit null. Enabled check
   * fields and array parents cover scalars and list cells; the described
   * field tree covers object groups, whose own field has no single control.
   * Parents are materialized before children so an absent nullable group
   * becomes null instead of a created empty object.
   */
  private materializeNullableRequired() {
    let changed = false;
    const materialize = (field: SourceField) => {
      if (
        field.required &&
        field.nullable &&
        getSourceValue(this.draft, field.path) === undefined
      ) {
        this.draft = setSourceValue(this.draft, field.path, null);
        changed = true;
      }
    };
    for (const { control, field } of this.checks.values()) {
      if (!control.disabled) materialize(field);
    }
    for (const { field, disabled } of this.arrayFields.values()) {
      if (!disabled) materialize(field);
    }
    const walk = (fields: SourceField[], parentPresent: boolean) => {
      for (const field of fields) {
        if (parentPresent) materialize(field);
        if (isSourceDraft(getSourceValue(this.draft, field.path)) && field.children)
          walk(field.children, true);
      }
    };
    walk(describeSourceForm(this.schema, this.draft).fields, true);
    if (changed) this.writeRaw();
  }

  repairInput(): string {
    if (
      !this.rawError &&
      [...this.checks].some(([path, { control }]) => !control.disabled && this.invalid.has(path))
    )
      this.parse();
    return this.header.value;
  }

  get inputBaseline(): SourceDraft | undefined {
    return this.rawBaseline;
  }

  private readRaw() {
    this.rawError = "";
    try {
      const parsed: unknown = JSON.parse(this.header.value);
      if (!isSourceDraft(parsed)) throw new Error("The source header must be a JSON object.");
      const managed = firstManagedSourceField(this.schema, parsed);
      if (managed)
        throw new Error(
          `${managed} is managed automatically when the source is saved. Remove it from this input.`,
        );
      const value =
        this.rawBaseline && this.original
          ? rebaseDraftValue(this.rawBaseline, parsed, this.original)
          : parsed;
      const immutable =
        this.original && firstImmutableSourceChange(this.schema, this.original, value);
      if (immutable)
        throw new Error(`${immutable} is set at creation and must match the saved source.`);
      this.draft = value;
      if (this.rawBaseline !== this.original) this.writeHeader(value);
      this.rawBaseline = this.original;
      this.invalid.clear();
      this.excludedGroups.clear();
      this.render();
    } catch (error) {
      this.rawError =
        error instanceof SyntaxError
          ? "Enter valid JSON or use Preview repair."
          : (error as Error).message;
    }
    this.updateValidity();
  }

  private updateValidity() {
    this.fields.disabled = this.busy || !!this.rawError;
    this.rawNotice.textContent = this.rawError;
    this.header.setAttribute("aria-invalid", String(!!this.rawError));
  }

  private writeRaw() {
    this.writeHeader(this.draft);
    this.rawBaseline = this.original;
  }

  private writeHeader(value: SourceDraft) {
    const serialized = json(value);
    if (this.header.value === serialized) return;
    const focused = document.activeElement === this.header;
    const { selectionStart, selectionEnd, selectionDirection, scrollTop } = this.header;
    this.header.value = serialized;
    if (focused) this.header.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    this.header.scrollTop = scrollTop;
  }

  private render(model = describeSourceForm(this.schema, this.draft), preserveFocus = false) {
    const active =
      preserveFocus &&
      document.activeElement instanceof HTMLElement &&
      this.fields.contains(document.activeElement)
        ? document.activeElement
        : undefined;
    const path = active?.dataset.sourcePath;
    const group = active?.dataset.sourceGroup;
    const selection =
      active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement
        ? ([active.selectionStart, active.selectionEnd, active.selectionDirection] as const)
        : undefined;
    const scroll = active?.scrollTop;
    this.checks.clear();
    this.arrayFields.clear();
    this.fieldNumber = 0;
    this.conditionState = model.conditionState;
    this.fields.replaceChildren(
      node("legend", "Source fields"),
      ...model.fields.map((field) => this.renderField(field)),
    );
    const replacement = path
      ? this.checks.get(path)?.control
      : group
        ? [...this.fields.querySelectorAll<HTMLInputElement>("[data-source-group]")].find(
            (control) => control.dataset.sourceGroup === group,
          )
        : undefined;
    replacement?.focus({ preventScroll: true });
    if (
      (replacement instanceof HTMLInputElement || replacement instanceof HTMLTextAreaElement) &&
      typeof selection?.[0] === "number" &&
      typeof selection[1] === "number"
    ) {
      replacement.setSelectionRange(selection[0], selection[1], selection[2] ?? undefined);
    }
    if (replacement && scroll !== undefined) replacement.scrollTop = scroll;
  }

  private set(field: SourceField, value: unknown, updateConditions = true) {
    this.draft = setSourceValue(this.draft, field.path, value);
    this.writeRaw();
    if (!updateConditions || this.conditionState === "[]") return;
    const model = describeSourceForm(this.schema, this.draft);
    if (model.conditionState === this.conditionState) return;
    const active = this.checks.get(fieldPath(field))?.control;
    const focused = document.activeElement === active;
    const selection =
      focused && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
        ? [active.selectionStart, active.selectionEnd]
        : undefined;
    this.render(model);
    if (!focused) return;
    const control = this.checks.get(fieldPath(field))?.control;
    control?.focus({ preventScroll: true });
    if (
      (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
      typeof selection?.[0] === "number" &&
      typeof selection[1] === "number"
    ) {
      control.setSelectionRange(selection[0], selection[1]);
    }
  }

  private renderField(field: SourceField, inactive = false): HTMLElement {
    if (
      field.children?.length &&
      (field.value === undefined ||
        isSourceDraft(field.value) ||
        (field.value === null && field.nullable))
    )
      return this.group(field, inactive);

    const id = `source-field-${++this.fieldNumber}`;
    const container = node("div", "", "storage-field source-field");
    const label = node("label", fieldName(field));
    label.htmlFor = id;
    const extra: string[] = [];
    const locked = this.readOnly || (!!this.original && field.immutable);
    const wrongType =
      field.value !== undefined &&
      !(field.value === null && field.nullable) &&
      (field.kind === "object"
        ? !isSourceDraft(field.value)
        : field.kind === "array"
          ? !Array.isArray(field.value)
          : field.kind === "integer"
            ? !Number.isInteger(field.value)
            : !!field.kind && field.kind !== "null" && typeof field.value !== field.kind);
    const control = wrongType ? this.jsonControl(field, extra) : this.control(field, extra);
    if (
      !(control instanceof HTMLInputElement) &&
      !(control instanceof HTMLSelectElement) &&
      !(control instanceof HTMLTextAreaElement)
    ) {
      // Container editors (the array list/table) register their cells in
      // this.checks themselves; the parent field is tracked separately so
      // parse() can still enforce its schema rules (min/maxItems).
      control.id = id;
      if (sourceFieldRequiresValue(field) && !locked && !inactive)
        control.setAttribute("aria-required", "true");
      if (locked || inactive)
        for (const item of control.querySelectorAll<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
        >("input, select, textarea, button"))
          item.disabled = true;
      this.arrayFields.set(fieldPath(field), { field, disabled: locked || inactive });
      const help = node("small", description(field, extra), "source-field-help");
      help.id = `${id}-help`;
      container.append(heading(field, label), control);
      if (help.textContent) container.append(help);
      return container;
    }
    control.id = id;
    control.dataset.sourcePath = fieldPath(field);
    if (sourceFieldRequiresValue(field) && !locked && !inactive)
      control.setAttribute("aria-required", "true");
    if (locked && !(control instanceof HTMLSelectElement)) control.readOnly = true;
    if (inactive || (locked && control instanceof HTMLSelectElement)) control.disabled = true;
    const help = node("small", description(field, extra), "source-field-help");
    help.id = `${id}-help`;
    if (help.textContent) control.setAttribute("aria-describedby", help.id);
    container.append(heading(field, label), withDialogDatePicker(control, fieldName(field)));
    if (field.target && this.referenceProvider && !wrongType) {
      const target = field.target;
      const browse = node(
        "button",
        target.cardinality === "many" ? "Choose linked objects…" : "Choose linked object…",
        "button secondary identity-browse",
      );
      browse.type = "button";
      browse.disabled = inactive || locked;
      browse.dataset.sourceReference = fieldPath(field);
      browse.addEventListener("click", () => {
        const current = getSourceValue(this.draft, field.path);
        const ids =
          typeof current === "string"
            ? [current]
            : Array.isArray(current)
              ? current.filter((value): value is string => typeof value === "string")
              : [];
        void pickIdentity({
          title: fieldName(field),
          provider: this.referenceProvider!(target.type),
          description: `Choose existing ${labelFor(target.type).toLowerCase()} objects. Shared identities are kept when saved.`,
          selected: ids.map(
            (id) =>
              this.referenceNames.get(`${target.type}:${id}`) ?? {
                id,
                label: id,
                type: target.type,
              },
          ),
          multiple: target.cardinality === "many",
          allowEmpty: !field.required || field.nullable || target.cardinality === "many",
          trigger: browse,
        }).then((choices) => {
          if (!choices || !control.isConnected || this.busy || this.readOnly) return;
          for (const choice of choices)
            this.referenceNames.set(`${target.type}:${choice.id}`, choice);
          this.invalid.delete(fieldPath(field));
          this.set(
            field,
            target.cardinality === "many"
              ? choices.map((choice) => choice.id)
              : (choices[0]?.id ?? (field.nullable ? null : undefined)),
          );
          this.render();
          this.fields.dispatchEvent(new Event("input", { bubbles: true }));
          [...this.fields.querySelectorAll<HTMLButtonElement>("[data-source-reference]")]
            .find((item) => item.dataset.sourceReference === fieldPath(field))
            ?.focus();
        });
      });
      container.append(browse);
      if (control instanceof HTMLSelectElement)
        for (const option of control.options) {
          const choice = this.referenceNames.get(`${target.type}:${option.value}`);
          if (choice) option.textContent = `${choice.label} · ${choice.id}`;
        }
    }
    if (
      field.target?.cardinality === "one" &&
      field.target.truncated &&
      control instanceof HTMLInputElement
    ) {
      const list = node("datalist");
      list.id = `${id}-targets`;
      list.append(...field.target.ids.map((targetId) => new Option(targetId, targetId)));
      control.setAttribute("list", list.id);
      container.append(list);
    }
    if (help.textContent) container.append(help);
    this.checks.set(fieldPath(field), { control, field });
    return container;
  }

  private group(field: SourceField, inactive: boolean) {
    const group = node("fieldset", "", "source-field-group");
    const legend = node("legend");
    legend.append(heading(field, node("span", fieldName(field))));
    group.append(legend);
    const help = description(field);
    if (help) group.append(node("small", help, "source-field-help"));
    const present = isSourceDraft(field.value);
    if (!field.required || field.nullable) {
      const toggle = node("input");
      toggle.type = "checkbox";
      toggle.checked = present;
      toggle.disabled = inactive || this.readOnly || (!!this.original && hasImmutableField(field));
      toggle.dataset.sourceGroup = fieldPath(field);
      const label = node("label", "", "storage-check");
      label.append(toggle, document.createTextNode(`Include ${fieldName(field).toLowerCase()}`));
      group.append(label);
      if (field.nullable) group.append(node("small", "Uncheck to save null.", "source-field-help"));
      toggle.addEventListener("change", () => {
        const path = fieldPath(field);
        if (toggle.checked) {
          const previous = this.excludedGroups.get(path);
          this.draft = previous
            ? setSourceValue(this.draft, field.path, previous)
            : enableSourceGroup(this.draft, this.schema, field, this.now);
          this.writeRaw();
        } else {
          const current = getSourceValue(this.draft, field.path);
          if (isSourceDraft(current)) this.excludedGroups.set(path, current);
          this.set(field, field.nullable ? null : undefined, false);
        }
        this.render();
        [...this.fields.querySelectorAll<HTMLInputElement>("[data-source-group]")]
          .find((control) => control.dataset.sourceGroup === path)
          ?.focus({ preventScroll: true });
      });
    }
    const children = field.children ?? [];
    const enabled = present || (field.required && !field.nullable);
    // An absent nullable group still shows its (disabled) child fields so
    // the value that null replaces stays visible; other absent groups keep
    // showing only immutable children.
    const visible = enabled || field.nullable ? children : children.filter(hasImmutableField);
    group.append(...visible.map((child) => this.renderField(child, inactive || !enabled)));
    return group;
  }

  private control(field: SourceField, extra: string[]): Control | HTMLElement {
    const { target } = field;
    // Typed object arrays (e.g. dependency envelopes carrying targetType/lagDays)
    // keep their object-row editor even when a relation target is present; the
    // string multi-relation picker would lose every field but the target id.
    if (field.kind === "array") {
      const template = describeSourceArrayItems(this.schema, this.draft, field);
      if (template?.children?.length) {
        const editor = this.arrayEditor(field, extra);
        if (editor) return editor;
      }
    }
    if (target?.cardinality === "many" && !target.truncated && field.kind === "array") {
      return this.multiRelation(field, target.ids, extra);
    }
    if (field.kind === "array" && !target) {
      const editor = this.arrayEditor(field, extra);
      if (editor) return editor;
    }
    if (target?.cardinality === "many" && target.truncated) {
      extra.push(
        this.referenceProvider
          ? "Choose linked objects to search all sources, or edit the exact IDs below."
          : `There are more ${labelFor(target.type).toLowerCase()} sources. Enter their IDs as a JSON array.`,
      );
    }
    if (target?.cardinality === "one" && !target.truncated) {
      const ids = field.choices
        ? target.ids.filter((id) => field.choices!.includes(id))
        : target.ids;
      if (!ids.length)
        extra.push(`No ${labelFor(target.type).toLowerCase()} sources are available.`);
      return this.select(field, [...ids, ...(field.nullable ? [null] : [])], extra);
    }
    if (field.choices?.every((choice) => choice === null || typeof choice !== "object")) {
      return this.select(
        field,
        [...field.choices, ...(field.nullable && !field.choices.includes(null) ? [null] : [])],
        extra,
      );
    }
    if (field.kind === "boolean")
      return this.select(field, [true, false, ...(field.nullable ? [null] : [])], extra);
    if (field.kind === "null") return this.select(field, [null], extra);
    if (field.kind === "string" || field.kind === "integer" || field.kind === "number") {
      const input = this.scalar(field, extra);
      if (target?.cardinality === "one" && target.truncated) {
        extra.push(
          `Search suggestions or enter the exact ${labelFor(target.type).toLowerCase()} ID.`,
        );
      }
      return input;
    }
    return this.jsonControl(field, extra);
  }

  private focusArrayAdd(field: SourceField) {
    [...this.fields.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.dataset.sourceArrayAdd === fieldPath(field))
      ?.focus({ preventScroll: true });
  }

  private focusArrayCell(field: SourceField, index: number, subKey?: string): boolean {
    const base = `${fieldPath(field)}.${index}`;
    const control = this.checks.get(subKey ? `${base}.${subKey}` : base)?.control;
    if (!control) return false;
    control.focus({ preventScroll: true });
    return true;
  }

  private registerArrayCell(field: SourceField, control: Control) {
    control.dataset.sourcePath = fieldPath(field);
    if (sourceFieldRequiresValue(field)) control.setAttribute("aria-required", "true");
    this.checks.set(fieldPath(field), { control, field });
  }

  private arrayItemControl(field: SourceField, extra: string[]): Control {
    const control = this.control(field, extra);
    if (
      control instanceof HTMLInputElement ||
      control instanceof HTMLSelectElement ||
      control instanceof HTMLTextAreaElement
    )
      return control;
    return this.jsonControl(field, extra);
  }

  private arrayEditor(field: SourceField, extra: string[]): HTMLElement | undefined {
    const template = describeSourceArrayItems(this.schema, this.draft, field);
    if (!template) return undefined;
    const path = fieldPath(field);
    const items = Array.isArray(field.value) ? field.value : [];
    const maxItems = typeof field.schema.maxItems === "number" ? field.schema.maxItems : undefined;
    const minItems = typeof field.schema.minItems === "number" ? field.schema.minItems : undefined;
    if (minItems !== undefined) extra.push(`Provide at least ${minItems} items.`);
    if (maxItems !== undefined) extra.push(`Provide at most ${maxItems} items.`);
    const objectItems = template.children?.length ? template : undefined;
    const firstSubKey = objectItems?.children?.[0]?.path.at(-1);
    const updateItems = (next: unknown[], focusIndex: number | undefined, removed?: number) => {
      if (removed !== undefined) shiftSourceArrayDrafts(this.invalid, path, removed);
      this.set(field, next, false);
      this.render();
      this.fields.dispatchEvent(new Event("input", { bubbles: true }));
      if (focusIndex === undefined || !this.focusArrayCell(field, focusIndex, firstSubKey))
        this.focusArrayAdd(field);
    };
    const removeButton = (index: number) => {
      const button = node("button", "", "button secondary icon-button source-array-remove");
      button.type = "button";
      button.dataset.sourceArrayRemove = path;
      button.setAttribute("aria-label", `Remove item ${index + 1}`);
      button.title = `Remove item ${index + 1}`;
      button.append(trashIcon());
      button.addEventListener("click", () => {
        const current = getSourceValue(this.draft, field.path);
        if (!Array.isArray(current)) return;
        const next = [...current];
        next.splice(index, 1);
        updateItems(next, next.length === 0 ? undefined : index > 0 ? index - 1 : 0, index);
      });
      return button;
    };
    const container = node("div", "", "source-array-editor");
    if (field.value === null)
      container.append(node("p", "Value is null. Add an item to replace it.", "source-array-hint"));
    else if (items.length === 0) container.append(node("p", "No items yet.", "source-array-hint"));
    if (objectItems) {
      const subs = objectItems.children!;
      const table = node("table", "", "source-array-table");
      const head = node("tr");
      for (const sub of subs) {
        const heading = node("th", fieldName(sub));
        const dateKind = schemaDialogDateKind(sub.schema);
        if (dateKind) heading.append(node("div", dialogDateHint(dateKind), "source-array-hint"));
        head.append(heading);
      }
      const actions = node("th", "");
      actions.setAttribute("aria-label", "Actions");
      head.append(actions);
      const thead = node("thead");
      thead.append(head);
      table.append(thead);
      const body = node("tbody");
      items.forEach((_item, index) => {
        const row = node("tr");
        for (const sub of subs) {
          const subKey = sub.path.at(-1)!;
          const cellField: SourceField = {
            ...sub,
            path: [...field.path, String(index), subKey],
            value: getSourceValue(this.draft, [...field.path, String(index), subKey]),
          };
          const cellExtra: string[] = [];
          const cell =
            sub.kind === "object" || sub.kind === "array"
              ? this.jsonControl(cellField, cellExtra)
              : this.arrayItemControl(cellField, cellExtra);
          this.registerArrayCell(cellField, cell);
          const td = node("td");
          if (schemaDialogDateKind(cellField.schema))
            cell.setAttribute("aria-label", `${fieldName(sub)} for item ${index + 1}`);
          td.append(withDialogDatePicker(cell));
          row.append(td);
        }
        const actionsCell = node("td");
        actionsCell.append(removeButton(index));
        row.append(actionsCell);
        body.append(row);
      });
      table.append(body);
      const scroll = node("div", "", "source-array-table-scroll");
      scroll.append(table);
      container.append(scroll);
    } else {
      const dateKind = schemaDialogDateKind(template.schema);
      if (dateKind) extra.push(dialogDateHint(dateKind));
      const list = node("div", "", "source-array-list");
      items.forEach((item, index) => {
        const cellField: SourceField = {
          ...template,
          path: [...field.path, String(index)],
          value: item,
        };
        const cell = this.arrayItemControl(cellField, []);
        this.registerArrayCell(cellField, cell);
        const row = node("div", "", "source-array-row");
        if (schemaDialogDateKind(cellField.schema))
          cell.setAttribute("aria-label", `${fieldName(field)} item ${index + 1}`);
        row.append(withDialogDatePicker(cell), removeButton(index));
        list.append(row);
      });
      container.append(list);
    }
    const addButton = node("button", "", "button secondary icon-button source-array-add");
    addButton.type = "button";
    addButton.dataset.sourceArrayAdd = path;
    addButton.setAttribute("aria-label", "Add item");
    addButton.title = "Add item";
    addButton.append(plusIcon());
    addButton.disabled = maxItems !== undefined && items.length >= maxItems;
    addButton.addEventListener("click", () => {
      const current = getSourceValue(this.draft, field.path);
      const next = Array.isArray(current) ? [...current] : [];
      if (maxItems !== undefined && next.length >= maxItems) return;
      next.push(scaffoldSourceArrayItem(this.schema, field, next.length, this.now));
      updateItems(next, next.length - 1);
    });
    container.append(addButton);
    return container;
  }

  private select(field: SourceField, choices: unknown[], extra: string[]): HTMLSelectElement {
    const control = node("select");
    const current = field.value;
    if (current !== undefined && !choices.some((choice) => Object.is(choice, current)))
      choices = [...choices, current];
    if (field.nullable && current === undefined && !choices.some((choice) => choice === null))
      choices = [...choices, null];
    const optionValues = choices.map((choice) =>
      typeof choice === "string" && choice ? choice : `\u0000${json(choice)}`,
    );
    // A blank nullable value displays as the null choice, not the first
    // real choice; non-nullable blanks keep the placeholder option.
    if ((current === undefined && !field.nullable) || (!field.required && !field.nullable))
      control.append(new Option("Choose a value", ""));
    for (const [index, choice] of choices.entries()) {
      const label =
        typeof choice === "string" && choice && schemaDialogDateKind(field.schema)
          ? formatDialogDate(choice)
          : optionName(choice);
      const option = new Option(label, optionValues[index]);
      const detail = field.branches?.find((branch) => Object.is(branch.value, choice))?.description;
      if (detail) option.title = detail;
      control.append(option);
    }
    const currentIndex = choices.findIndex((choice) => Object.is(choice, current));
    control.value =
      current === undefined
        ? field.nullable
          ? (optionValues[choices.indexOf(null)] ?? "")
          : ""
        : (optionValues[currentIndex] ?? "");
    const detail = field.branches?.find((branch) => Object.is(branch.value, current))?.description;
    if (detail) extra.push(detail);
    control.addEventListener("change", () => {
      control.setCustomValidity("");
      const selected = choices[optionValues.indexOf(control.value)];
      const value = selected === undefined && field.nullable ? null : selected;
      if (!field.branches) {
        this.set(field, value);
        return;
      }
      this.draft = selectSourceBranch(this.draft, this.schema, field, value, this.now);
      this.writeRaw();
      this.render();
      this.checks.get(fieldPath(field))?.control.focus();
    });
    return control;
  }

  private multiRelation(field: SourceField, ids: string[], extra: string[]): HTMLSelectElement {
    const control = node("select");
    control.multiple = true;
    const current = Array.isArray(field.value) ? field.value : [];
    const choices = [...new Set([...ids, ...current])];
    control.size = Math.max(2, Math.min(choices.length, 5));
    for (const choice of choices) {
      if (typeof choice === "string")
        control.append(new Option(choice, choice, false, current.includes(choice)));
    }
    control.addEventListener("change", () => {
      const selected = [...control.selectedOptions].map((option) => option.value);
      // Keep the order already authored in the record.
      this.set(field, [
        ...current.filter((value) => selected.includes(value)),
        ...selected.filter((value) => !current.includes(value)),
      ]);
      control.setCustomValidity("");
    });
    extra.push(
      ids.length
        ? "Use Ctrl or Command to select more than one."
        : `No ${labelFor(field.target!.type).toLowerCase()} sources are available.`,
    );
    return control;
  }

  private scalar(field: SourceField, extra: string[]): HTMLInputElement | HTMLTextAreaElement {
    const { kind, value } = field;
    const dateKind = kind === "string" ? schemaDialogDateKind(field.schema) : undefined;
    const multiline =
      kind === "string" &&
      !dateKind &&
      (field.path.at(-1) === "description" || (typeof value === "string" && value.includes("\n")));
    const control = multiline ? node("textarea") : node("input");
    const numeric = kind === "integer" || kind === "number";
    if (dateKind && control instanceof HTMLInputElement) {
      const path = fieldPath(field);
      configureDialogDate(control, dateKind, typeof value === "string" ? value : "");
      const invalid = this.invalid.get(path);
      if (invalid) {
        control.value = invalid.input;
        control.setCustomValidity(invalid.message);
      }
      extra.push(dialogDateHint(dateKind));
      if (field.required && field.nullable) extra.push("Leave blank to use null.");
      control.addEventListener("input", () => {
        const change = readSourceDateField(field, control.value);
        if ("message" in change) {
          this.invalid.set(path, { input: control.value, message: change.message });
          control.setCustomValidity(change.message);
          return;
        }
        this.invalid.delete(path);
        control.setCustomValidity("");
        this.set(field, change.value);
      });
      return control;
    }
    if (control instanceof HTMLInputElement) {
      control.type = numeric ? "number" : "text";
      if (numeric) control.step = kind === "integer" ? "1" : "any";
    }
    if (field.nullable) extra.push("Leave blank to use null.");
    const path = fieldPath(field);
    control.value =
      this.invalid.get(path)?.input ??
      (typeof value === "string" || typeof value === "number" ? String(value) : "");
    control.addEventListener("input", () => {
      this.invalid.delete(path);
      control.setCustomValidity("");
      const input = control.value;
      if (control instanceof HTMLInputElement && control.validity.badInput) {
        this.invalid.set(path, { input, message: "Enter a number." });
        return;
      }
      const updated =
        input === "" && field.nullable
          ? null
          : numeric
            ? input === ""
              ? undefined
              : Number(input)
            : input;
      this.set(field, updated);
    });
    return control;
  }

  private jsonControl(field: SourceField, extra: string[]): HTMLTextAreaElement {
    const control = node("textarea");
    control.spellcheck = false;
    const path = fieldPath(field);
    const expected =
      field.kind === "array"
        ? "a JSON array"
        : field.kind === "object"
          ? "a JSON object"
          : "a JSON value";
    extra.push(`Enter ${expected}${field.nullable ? " or null" : ""}.`);
    control.value =
      this.invalid.get(path)?.input ?? (field.value === undefined ? "" : json(field.value));
    control.addEventListener("input", () => {
      control.setCustomValidity("");
      const input = control.value;
      try {
        const value: unknown = input.trim() ? JSON.parse(input) : field.nullable ? null : undefined;
        if (
          !(
            value === undefined ||
            (value === null && field.nullable) ||
            (field.kind === "object"
              ? isSourceDraft(value)
              : field.kind === "array"
                ? Array.isArray(value)
                : true)
          )
        )
          throw new Error(expected);
        const invalid = this.invalid.get(path);
        const updated = invalid
          ? rebaseDraftValue(invalid.baseline, value, getSourceValue(this.draft, field.path))
          : value;
        this.invalid.delete(path);
        if (invalid && !equalDraftValue(value, updated)) {
          const { selectionStart, selectionEnd, selectionDirection, scrollTop } = control;
          control.value = updated === undefined ? "" : json(updated);
          control.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
          control.scrollTop = scrollTop;
        }
        this.set(field, updated);
      } catch {
        const invalid = this.invalid.get(path);
        this.invalid.set(path, {
          input,
          message: `Enter ${expected}${field.nullable ? " or null" : ""}.`,
          baseline: invalid ? invalid.baseline : getSourceValue(this.draft, field.path),
        });
      }
    });
    return control;
  }
}
