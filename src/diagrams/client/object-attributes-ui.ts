import type { FlexCard, ModelDocument, Operation, Profile } from "../contracts.js";
import {
  FLEX_CARD_SCHEMA_DRAFT,
  flexCardAllowed,
  MAX_FLEX_CARDS,
  validateFlexCard,
} from "../flex-cards.js";
import { parseQueryData, type QueryDataFormat, stringifyQueryData } from "../query-codec.js";
import { formatDialogDate } from "./dialog-date.js";
import { iconButton, plusIcon, trashIcon } from "./icons.js";
import {
  type AttributeTarget,
  flexCardTypeOperations,
  type ObjectAttributePatch,
  objectAttributeOperations,
} from "./object-attribute-edits.js";
import { logClientError } from "./request-errors.js";
import "./object-attributes-ui.css";

export interface ObjectAttributesContext {
  getDocument(): ModelDocument;
  getProfile(): Profile;
  /** The caller submits against the snapshot captured when this dialog opens. */
  apply(operations: Operation[]): Promise<void>;
  /** Guarded source-record update; preserves its body and all unrelated header fields. */
  saveNativeAttributes?(entityId: string, attributes: ObjectAttributePatch): Promise<void>;
  report(message: string, error?: unknown): void;
  openSource?(entityId: string): void | Promise<void>;
}
export interface AttributeDialog {
  close(): void;
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const value = document.createElement(tag);
  value.textContent = text;
  value.className = className;
  return value;
};
const button = (label: string, run: () => void, primary = false) => {
  const value = el("button", label, primary ? "button primary" : "button secondary");
  value.type = "button";
  value.addEventListener("click", run);
  return value;
};
let nextId = 0;
function shell(title: string, description: string, context: ObjectAttributesContext) {
  const previous = document.activeElement;
  const dialog = el("dialog", "", "object-attributes-dialog");
  const heading = el("h2", title);
  heading.id = `object-attributes-title-${++nextId}`;
  dialog.setAttribute("aria-labelledby", heading.id);
  const header = el("header");
  header.append(heading, el("p", description));
  const body = el("div", "", "object-attributes-body");
  const footer = el("footer");
  const status = el("p", "", "object-attributes-status");
  status.setAttribute("role", "alert");
  status.hidden = true;
  const actions = el("div", "", "dialog-actions");
  footer.append(status, actions);
  dialog.append(header, body, footer);
  document.body.append(dialog);
  let busy = false;
  const close = () => {
    if (!busy) dialog.close();
  };
  actions.append(button("Cancel", close));
  dialog.addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  });
  const fail = (error: unknown) => {
    status.textContent = error instanceof Error ? error.message : String(error);
    status.hidden = false;
    logClientError(error, "Editing object attributes");
    context.report(status.textContent, error);
  };
  const save = async (
    read: () => Operation[],
    submit: (operations: Operation[]) => Promise<void> = (operations) => context.apply(operations),
  ) => {
    if (busy) return;
    try {
      const operations = read();
      if (!operations.length) {
        close();
        return;
      }
      busy = true;
      dialog.setAttribute("aria-busy", "true");
      status.hidden = true;
      const enabled = [
        ...dialog.querySelectorAll<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement
        >("input,textarea,select,button"),
      ].filter((control) => !control.disabled);
      enabled.forEach((control) => {
        control.disabled = true;
      });
      try {
        await submit(operations);
        busy = false;
        close();
      } finally {
        busy = false;
        dialog.removeAttribute("aria-busy");
        enabled.forEach((control) => {
          control.disabled = false;
        });
      }
    } catch (error) {
      fail(error);
    }
  };
  return { dialog, body, actions, close, fail, save, show: () => dialog.showModal() };
}

function dataEditor(label: string, value: unknown, format: () => QueryDataFormat, rows = 6) {
  const field = el("label", "", "object-attribute-field");
  const input = el("textarea");
  input.rows = rows;
  input.spellcheck = false;
  input.setAttribute("aria-label", label);
  input.value = stringifyQueryData(value, format());
  input.addEventListener("input", () => input.removeAttribute("aria-invalid"));
  field.append(el("span", label), input);
  return {
    field,
    input,
    read: () => {
      try {
        const value = parseQueryData(input.value, format());
        input.removeAttribute("aria-invalid");
        return value;
      } catch (error) {
        input.setAttribute("aria-invalid", "true");
        input.focus();
        throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`, {
          cause: error,
        });
      }
    },
  };
}

export function openObjectAttributes(
  context: ObjectAttributesContext,
  target: AttributeTarget,
): AttributeDialog {
  const model = context.getDocument();
  const profile = context.getProfile();
  const object =
    target.kind === "entity" ? model.entities[target.id] : model.relationships[target.id];
  if (!object) throw new Error("The selected object is no longer available.");
  const type = (target.kind === "entity" ? profile.nodeTypes : profile.edgeTypes).find(
    (value) => value.id === object.type,
  );
  const native = type?.sourceKind === "dot-local";
  const nativeNode = native && target.kind === "entity";
  const sourceReadOnly = nativeNode && !context.saveNativeAttributes;
  const dialog = shell(
    `Attributes & cards · ${object.label || object.id}`,
    nativeNode
      ? "Metadata, tags and cards belong to the native source and follow it across models. Card definitions are scoped to this model; unavailable cards are retained as unvalidated."
      : native
        ? "These attributes and cards annotate this native relationship in this model. Its endpoints remain owned by the source."
        : "Custom attributes and optional schema-validated cards belong to this object in every model view.",
    context,
  );
  let format: QueryDataFormat = "json";
  const formatSelect = el("select");
  formatSelect.setAttribute("aria-label", "Attribute data format");
  formatSelect.append(new Option("JSON", "json"), new Option("YAML", "yaml"));
  const toolbar = el("div", "", "object-attributes-toolbar");
  toolbar.append(el("span", object.type), formatSelect);
  dialog.body.append(toolbar);
  if (sourceReadOnly)
    dialog.body.append(
      el(
        "p",
        "This source is read-only in the current workspace. You can inspect its attributes and cards here.",
        "object-attribute-note",
      ),
    );
  const editors: ReturnType<typeof dataEditor>[] = [];
  const attributes = new Map<
    "metadata" | "tags",
    { enabled: HTMLInputElement; editor: ReturnType<typeof dataEditor> }
  >();
  for (const key of ["metadata", "tags"] as const) {
    const section = el("section", "", "object-attribute-section");
    const enabled = el("input");
    enabled.type = "checkbox";
    enabled.checked = nativeNode || object[key] !== undefined;
    enabled.disabled = nativeNode;
    const heading = el("label", "", "object-attribute-enable");
    heading.append(enabled, el("span", key === "metadata" ? "Metadata" : "Tags"));
    const editor = dataEditor(
      key === "metadata" ? "Arbitrary nested JSON values" : "String-to-string tag map",
      object[key] ?? {},
      () => format,
    );
    editor.input.readOnly = sourceReadOnly;
    editor.input.disabled = !enabled.checked;
    enabled.addEventListener("change", () => {
      editor.input.disabled = !enabled.checked;
    });
    section.append(heading, editor.field);
    dialog.body.append(section);
    editors.push(editor);
    attributes.set(key, { enabled, editor });
  }
  if (nativeNode && context.openSource)
    dialog.body.append(
      button("Open full source record", () => {
        dialog.close();
        Promise.resolve()
          .then(() => context.openSource!(object.id))
          .catch(dialog.fail);
      }),
    );
  const section = el("section", "", "object-attribute-section");
  section.append(el("h3", "Flex cards"));
  const choices = Object.entries(model.flexCardTypes ?? {}).filter(([, definition]) =>
    flexCardAllowed(definition, target.kind === "entity" ? "node" : "edge", object.type),
  );
  const list = el("div", "", "object-flex-cards");
  let touched = false;
  const cards: {
    row: HTMLElement;
    select: HTMLSelectElement;
    editor: ReturnType<typeof dataEditor>;
    original?: FlexCard;
  }[] = [];
  let addCardButton: HTMLButtonElement | undefined;
  const emptyHint = el("p", "No cards yet.", "object-attribute-note");
  const renumberCards = () => {
    list
      .querySelectorAll<HTMLButtonElement>('button[aria-label^="Remove card"]')
      .forEach((remove, index) => {
        const label = `Remove card ${index + 1}`;
        remove.setAttribute("aria-label", label);
        remove.title = label;
      });
    emptyHint.hidden = cards.length > 0 || choices.length === 0;
  };
  const addCard = (card?: FlexCard) => {
    if (cards.length >= MAX_FLEX_CARDS) {
      dialog.fail(new Error(`An object may contain at most ${MAX_FLEX_CARDS} cards.`));
      return;
    }
    const row = el("article", "", "object-flex-card");
    const select = el("select");
    select.setAttribute("aria-label", "Card type");
    select.append(
      ...choices.map(
        ([name, definition]) =>
          new Option(definition.name ? `${definition.name} (${name})` : name, name),
      ),
    );
    if (card && !choices.some(([name]) => name === card.type))
      select.append(new Option(`${card.type} (unavailable)`, card.type));
    select.value = card?.type ?? choices[0]?.[0] ?? "";
    const editor = dataEditor("Card data", card?.card ?? {}, () => format);
    const schema = el("details");
    schema.append(el("summary", "View card schema"));
    const preview = el("pre");
    schema.append(preview);
    const version = el("small");
    const describe = () => {
      const definition = choices.find(([name]) => name === select.value)?.[1];
      preview.textContent = JSON.stringify(definition?.schema ?? {}, null, 2);
      editor.input.readOnly = sourceReadOnly || !definition;
      select.disabled = sourceReadOnly;
      const unavailable =
        card &&
        card.type === select.value &&
        (!definition || validateFlexCard(card, definition).length);
      version.textContent = `${card ? `Stored schema version ${card.schemaVersion ?? 1}. ` : ""}${definition ? `Edits use model definition version ${definition.version ?? 1}.` : "No applicable definition in this model."}${unavailable ? " This card is retained as unvalidated." : ""}`;
    };
    select.addEventListener("change", () => {
      touched = true;
      describe();
    });
    editor.input.addEventListener("input", () => {
      touched = true;
    });
    describe();
    const item = { row, select, editor, original: card };
    cards.push(item);
    editors.push(editor);
    const top = el("div", "", "object-attributes-toolbar");
    const remove = iconButton(
      button("Remove card", () => {
        touched = true;
        const index = cards.indexOf(item);
        cards.splice(index, 1);
        editors.splice(editors.indexOf(editor), 1);
        row.remove();
        renumberCards();
        (cards[index]?.select ?? cards[index - 1]?.select ?? addCardButton)?.focus();
      }),
      "Remove card",
      trashIcon(),
    );
    remove.disabled = sourceReadOnly;
    top.append(select, remove);
    row.append(top, version, editor.field, schema);
    if (card?.updatedAt) row.append(el("small", `Updated ${formatDialogDate(card.updatedAt)}`));
    list.append(row);
    renumberCards();
    return item;
  };
  for (const card of object.flex ?? []) addCard(card);
  renumberCards();
  section.append(emptyHint, list);
  if (choices.length && !sourceReadOnly) {
    addCardButton = iconButton(
      button("Add card", () => {
        touched = true;
        addCard()?.select.focus();
      }),
      "Add card",
      plusIcon(),
    );
    section.append(addCardButton);
  } else if (!choices.length)
    section.append(
      el(
        "p",
        "No card types apply to this object. Define a card type in “Card types…” and bind it to this type, or leave its type bindings unrestricted.",
        "object-attribute-note",
      ),
    );
  dialog.body.append(section);
  formatSelect.addEventListener("change", () => {
    const next = formatSelect.value as QueryDataFormat;
    try {
      const values = editors.map((editor) => editor.read());
      editors.forEach((editor, index) => {
        editor.input.value = stringifyQueryData(values[index], next);
      });
      format = next;
    } catch (error) {
      formatSelect.value = format;
      dialog.fail(error);
    }
  });
  let nativeAttributes: ObjectAttributePatch = {};
  const save = button(
    "Save attributes",
    () =>
      void dialog.save(
        () => {
          const values: Record<string, unknown> = {};
          for (const [key, { enabled, editor }] of attributes)
            values[key] = enabled.checked ? editor.read() : null;
          const flex = cards.map(({ select, editor, original }) => {
            const card = editor.read();
            const unchanged =
              original?.type === select.value &&
              JSON.stringify(original.card) === JSON.stringify(card);
            return unchanged
              ? original
              : {
                  type: select.value,
                  schemaVersion: model.flexCardTypes?.[select.value]?.version ?? 1,
                  card,
                  updatedAt: new Date().toISOString(),
                };
          });
          if (flex.length || touched || object.flex !== undefined) values.flex = flex;
          nativeAttributes = values as ObjectAttributePatch;
          return objectAttributeOperations(model, profile, target, values);
        },
        nativeNode ? () => context.saveNativeAttributes!(object.id, nativeAttributes) : undefined,
      ),
    true,
  );
  save.disabled = sourceReadOnly;
  dialog.actions.append(save);
  dialog.show();
  return { close: dialog.close };
}

export function openFlexCardTypes(context: ObjectAttributesContext): AttributeDialog {
  const model = context.getDocument();
  const profile = context.getProfile();
  const dialog = shell(
    "Card types",
    "Named JSON Schema draft-07 definitions, shared by every object and view in this model. JSON and YAML describe the same values.",
    context,
  );
  let format: QueryDataFormat = "json";
  const formatSelect = el("select");
  formatSelect.setAttribute("aria-label", "Card schema format");
  formatSelect.append(new Option("JSON", "json"), new Option("YAML", "yaml"));
  const editor = dataEditor(
    "Named card type definitions",
    model.flexCardTypes ?? {},
    () => format,
    19,
  );
  const toolbar = el("div", "", "object-attributes-toolbar");
  toolbar.append(
    formatSelect,
    button("Add example type", () => {
      try {
        const value = editor.read();
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("Card types must be a named object map.");
        let name = "assessment";
        for (let index = 2; Object.hasOwn(value, name); index++) name = `assessment-${index}`;
        const next = {
          ...value,
          [name]: {
            name: "Assessment",
            version: 1,
            ...(profile.nodeTypes[0] ? { nodeTypes: [profile.nodeTypes[0].id] } : {}),
            schema: {
              $schema: FLEX_CARD_SCHEMA_DRAFT,
              type: "object",
              properties: {
                score: { type: "integer", minimum: 0, maximum: 5 },
                note: { type: "string" },
              },
              required: ["score"],
              additionalProperties: false,
            },
          },
        };
        editor.input.value = stringifyQueryData(next, format);
      } catch (error) {
        dialog.fail(error);
      }
    }),
  );
  const types = el("details");
  types.append(el("summary", "Available object types"));
  const listing = el(
    "pre",
    JSON.stringify(
      {
        nodeTypes: profile.nodeTypes.map((type) => ({ id: type.id, name: type.label })),
        edgeTypes: profile.edgeTypes.map((type) => ({ id: type.id, name: type.label })),
      },
      null,
      2,
    ),
  );
  types.append(listing);
  dialog.body.append(
    toolbar,
    editor.field,
    el(
      "p",
      "Definitions are local to this model. Use nodeTypes and/or edgeTypes to bind a definition. If neither is present, it applies to all object types; otherwise only listed kinds and types are permitted. Definition version and card schemaVersion must match; omitted versions mean 1. Edits must preserve the validity of affected cards. Native cards from other models are retained as unvalidated when no compatible definition is available. Local acyclic references are supported; remote references and unsupported keywords/formats are rejected.",
      "object-attribute-note",
    ),
    types,
  );
  formatSelect.addEventListener("change", () => {
    const next = formatSelect.value as QueryDataFormat;
    try {
      editor.input.value = stringifyQueryData(editor.read(), next);
      format = next;
    } catch (error) {
      formatSelect.value = format;
      dialog.fail(error);
    }
  });
  dialog.actions.append(
    button(
      "Save card types",
      () => void dialog.save(() => flexCardTypeOperations(model, profile, editor.read())),
      true,
    ),
  );
  dialog.show();
  return { close: dialog.close };
}
