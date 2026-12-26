import type { AssertionAnnotation, AssertionValue } from "../../subsystems/semantics/contracts.ts";
import { assertionAnnotationSchema } from "../../subsystems/semantics/schemas.ts";
import {
  configureDialogDate,
  type DialogDateKind,
  dialogDateError,
  dialogDateHint,
  formatDialogDate,
  parseDialogDate,
} from "./dialog-date.js";
import { iconButton, plusIcon, searchIcon, trashIcon } from "./icons.js";
import { pickIdentity } from "./identity-picker.js";
import { type IdentityChoice, localIdentityProvider } from "./identity-picker-model.js";
import { sectionHeading } from "./information-ui.js";
import "./assertion-ui.css";

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, value = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = value;
  result.className = className;
  return result;
};
const button = (label: string, action: () => void) => {
  const result = node("button", label, "button secondary");
  result.type = "button";
  result.addEventListener("click", action);
  return result;
};
function input(label: string, value = "", multiline = false) {
  const control = multiline ? node("textarea") : node("input");
  control.value = value;
  control.setAttribute("aria-label", label);
  const wrapper = node("label", label);
  wrapper.append(control);
  return { wrapper, control };
}
function readTemporalInput(input: string, kind: DialogDateKind): string {
  const value = parseDialogDate(input, kind);
  if (value.kind === "invalid") throw new Error(dialogDateError(kind));
  return value.kind === "blank" ? "" : value.value;
}
function temporalInput(label: string, kind: DialogDateKind, value = "") {
  const control = node("input");
  control.setAttribute("aria-label", label);
  configureDialogDate(control, kind, value);
  const wrapper = node("label", label);
  wrapper.append(control);
  if (kind === "date-time") wrapper.append(node("small", dialogDateHint(kind), "form-help"));
  return { wrapper, control, read: () => readTemporalInput(control.value, kind) };
}
function literalDateKind(datatype: string | undefined): DialogDateKind | undefined {
  const name = datatype?.replace("http://www.w3.org/2001/XMLSchema#", "xsd:");
  if (name === "xsd:date") return "date";
  if (name === "xsd:dateTime") return "date-time";
}

function select(label: string, values: readonly string[], initial = "") {
  const control = node("select");
  control.append(...values.map((value) => new Option(value || "Not recorded", value)));
  control.value = initial;
  control.setAttribute("aria-label", label);
  const wrapper = node("label", label);
  wrapper.append(control);
  return { wrapper, control };
}

export function assertionValueText(
  value: AssertionValue,
  label: (reference: string) => string = (reference) => reference,
  inDialog = false,
): string {
  if (value.kind === "reference") return label(value.reference);
  if (value.kind === "unknown") return "Unknown value";
  if (value.kind === "none") return "Explicitly no value";
  const literal =
    inDialog && typeof value.value === "string" && literalDateKind(value.datatype)
      ? formatDialogDate(value.value)
      : String(value.value);
  return `${literal}${value.unit ? ` ${value.unit}` : ""}${value.language ? ` [${value.language}]` : ""}`;
}

export function assertionDetails(
  annotation?: AssertionAnnotation,
  label?: (reference: string) => string,
  inDialog = false,
): HTMLElement {
  const result = node("div", "", "assertion-details");
  const date = (value: string) => (inDialog ? formatDialogDate(value) : value);
  if (!annotation || !Object.keys(annotation).length) {
    result.append(
      node("p", "No conditions or evidence have been recorded for this statement.", "form-help"),
    );
    return result;
  }
  const badges = node("p", "", "assertion-states");
  if (annotation.origin) badges.append(node("span", `Origin: ${annotation.origin}`));
  if (annotation.reviewState) badges.append(node("span", `Review: ${annotation.reviewState}`));
  result.append(badges);
  if (annotation.validFrom || annotation.validUntil)
    result.append(
      node(
        "p",
        `Valid ${annotation.validFrom ? date(annotation.validFrom) : "from an unspecified start"} → ${annotation.validUntil ? date(annotation.validUntil) : "an unspecified end"}`,
        "assertion-validity",
      ),
    );
  if (annotation.qualifiers?.length) {
    result.append(node("h4", "Conditions"));
    const list = node("ul");
    for (const qualifier of annotation.qualifiers)
      list.append(
        node(
          "li",
          `${qualifier.predicate}: ${assertionValueText(qualifier.value, label, inDialog)}`,
        ),
      );
    result.append(list);
  }
  if (annotation.evidence?.length) {
    result.append(node("h4", "Evidence"));
    const list = node("ul");
    for (const source of annotation.evidence) {
      const row = node("li");
      if (/^https?:\/\//i.test(source.reference)) {
        const link = node("a", source.reference);
        link.href = source.reference;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        row.append(link);
      } else row.append(node("span", label?.(source.reference) ?? source.reference));
      if (source.locator) row.append(node("small", source.locator));
      if (source.checksum) row.append(node("small", `Source checksum: ${source.checksum}`));
      list.append(row);
    }
    result.append(list);
  }
  if (annotation.recordedAt) result.append(node("p", `Recorded: ${date(annotation.recordedAt)}`));
  if (annotation.attributedTo)
    result.append(node("p", `Attributed to: ${annotation.attributedTo}`));
  if (annotation.rule)
    result.append(node("p", `Rule: ${annotation.rule.id} @ ${annotation.rule.version}`));
  if (annotation.derivedFrom?.length)
    result.append(node("p", `Derived from: ${annotation.derivedFrom.join(", ")}`));
  if (annotation.reason) result.append(node("p", annotation.reason));
  return result;
}

interface AssertionEditorOptions {
  title: string;
  initial?: AssertionAnnotation;
  references: IdentityChoice[];
  predicates: { id: string; label: string }[];
  save(annotation: AssertionAnnotation | null): Promise<boolean>;
}

/** Editing metadata is explicit and atomic; review state never invokes a workflow action. */
export function openAssertionEditor(options: AssertionEditorOptions): void {
  if (document.querySelector("dialog.assertion-editor[open]")) return;
  const dialog = node("dialog", "", "assertion-editor");
  dialog.setAttribute("aria-labelledby", "assertion-editor-title");
  const title = sectionHeading(
    "Conditions, evidence & history",
    "This metadata belongs to the shared statement in every view. Conditions describe its meaning; evidence identifies supporting sources. Review state does not establish truth or complete a workflow.",
    "h2",
  );
  title.id = "assertion-editor-title";
  const statement = node("p", options.title, "assertion-sentence");
  const form = node("form");
  form.noValidate = true;
  const fields = node("fieldset");
  fields.className = "assertion-fields";
  const initial = options.initial ?? {};
  const origin = select("Origin", ["", "authored", "imported", "inferred"], initial.origin);
  const review = select(
    "Review state",
    ["", "proposed", "accepted", "disputed", "superseded", "retracted"],
    initial.reviewState,
  );
  const pair = (first: HTMLElement, second: HTMLElement) => {
    const row = node("div", "", "assertion-field-grid");
    row.append(first, second);
    return row;
  };
  fields.append(pair(origin.wrapper, review.wrapper));
  const validity = node("section");
  validity.append(sectionHeading("Conditions", dialogDateHint("date-or-time")));
  const from = temporalInput("Valid from (date or timestamp)", "date-or-time", initial.validFrom),
    until = temporalInput("Valid until (date or timestamp)", "date-or-time", initial.validUntil);
  validity.append(pair(from.wrapper, until.wrapper));
  const vocabulary = node("datalist");
  vocabulary.id = "assertion-predicate-options";
  vocabulary.append(...options.predicates.map((item) => new Option(item.label, item.id)));
  const qualifiers = node("div");
  qualifiers.className = "assertion-qualifiers";
  const qualifierRows: {
    element: HTMLElement;
    firstControl: HTMLInputElement | HTMLTextAreaElement;
    read(): { predicate: string; value: AssertionValue };
  }[] = [];
  const qualifierHint = node("p", "No conditions yet.", "form-help");
  const renumberQualifiers = () => {
    qualifierRows.forEach((entry, index) => {
      const remove = entry.element.querySelector<HTMLButtonElement>(
        'button[aria-label^="Remove condition"]',
      );
      if (!remove) return;
      const label = `Remove condition ${index + 1}`;
      remove.setAttribute("aria-label", label);
      remove.title = label;
    });
    qualifierHint.hidden = qualifierRows.length > 0;
  };
  const addQualifier = iconButton(
    button("Add condition", () => appendQualifier()),
    "Add condition",
    plusIcon(),
  );

  function valueEditor(initial: AssertionValue = { kind: "literal", value: "" }) {
    const section = node("div", "", "assertion-value");
    const kind = select(
      "Value kind",
      ["text", "number", "boolean", "reference", "unknown", "none"],
      initial.kind === "literal"
        ? typeof initial.value === "string"
          ? "text"
          : typeof initial.value
        : initial.kind,
    );
    const value = input(
      "Value",
      initial.kind === "literal"
        ? String(initial.value)
        : initial.kind === "reference"
          ? initial.reference
          : "",
    );
    const truth = select(
      "Boolean value",
      ["true", "false"],
      initial.kind === "literal" && typeof initial.value === "boolean"
        ? String(initial.value)
        : "true",
    );
    const choose = button("Choose referenced object…", () => {
      void pickIdentity({
        title: "Referenced object",
        provider: localIdentityProvider(options.references),
        selected: options.references.filter((item) => item.id === value.control.value),
        trigger: choose,
      }).then((choices) => {
        if (choices?.[0] && value.control.isConnected) value.control.value = choices[0].id;
      });
    });
    const extra = node("details");
    extra.append(node("summary", "Literal datatype, language or unit"));
    const datatype = input(
      "Datatype (qualified ID)",
      initial.kind === "literal" ? initial.datatype : "",
    );
    const language = input("Language tag", initial.kind === "literal" ? initial.language : "");
    const unit = input("Unit (numeric values)", initial.kind === "literal" ? initial.unit : "");
    extra.append(datatype.wrapper, language.wrapper, unit.wrapper);
    const hint = node("small", "", "form-help");
    value.wrapper.append(hint);
    let previousDateKind: DialogDateKind | undefined;
    const render = () => {
      value.wrapper.hidden = !["text", "number", "reference"].includes(kind.control.value);
      truth.wrapper.hidden = kind.control.value !== "boolean";
      choose.hidden = kind.control.value !== "reference";
      extra.hidden = !["text", "number", "boolean"].includes(kind.control.value);
      const dateKind =
        kind.control.value === "text" ? literalDateKind(datatype.control.value.trim()) : undefined;
      if (dateKind === previousDateKind) return;
      const control = value.control;
      if (!(control instanceof HTMLInputElement)) return;
      const oldValue = previousDateKind && parseDialogDate(control.value, previousDateKind);
      const valueForKind = oldValue && oldValue.kind === "value" ? oldValue.value : control.value;
      previousDateKind = dateKind;
      hint.textContent = dateKind ? dialogDateHint(dateKind) : "";
      if (dateKind) configureDialogDate(control, dateKind, valueForKind);
      else {
        control.value = valueForKind;
        control.removeAttribute("placeholder");
        control.removeAttribute("title");
      }
    };
    kind.control.addEventListener("change", render);
    datatype.control.addEventListener("change", render);
    render();
    section.append(kind.wrapper, value.wrapper, truth.wrapper, choose, extra);
    return {
      element: section,
      read: (): AssertionValue => {
        const selected = kind.control.value;
        if (selected === "unknown" || selected === "none") return { kind: selected };
        if (selected === "reference")
          return { kind: "reference", reference: value.control.value.trim() };
        if (selected === "number" && !value.control.value.trim())
          throw new Error("Enter a number for the condition value.");
        const dateKind =
          selected === "text" ? literalDateKind(datatype.control.value.trim()) : undefined;
        return {
          kind: "literal",
          value:
            selected === "number"
              ? Number(value.control.value)
              : selected === "boolean"
                ? truth.control.value === "true"
                : dateKind
                  ? readTemporalInput(value.control.value, dateKind)
                  : value.control.value,
          ...(datatype.control.value.trim() ? { datatype: datatype.control.value.trim() } : {}),
          ...(language.control.value.trim() ? { language: language.control.value.trim() } : {}),
          ...(unit.control.value.trim() ? { unit: unit.control.value.trim() } : {}),
        };
      },
    };
  }
  function appendQualifier(initial?: NonNullable<AssertionAnnotation["qualifiers"]>[number]) {
    if (qualifierRows.length >= 32) return;
    const row = node("section", "", "assertion-row");
    const predicate = input("Condition predicate", initial?.predicate);
    predicate.control.setAttribute("list", vocabulary.id);
    const value = valueEditor(initial?.value);
    const entry = {
      element: row,
      firstControl: predicate.control,
      read: () => ({ predicate: predicate.control.value.trim(), value: value.read() }),
    };
    qualifierRows.push(entry);
    row.append(
      predicate.wrapper,
      value.element,
      iconButton(
        button("Remove condition", () => {
          const index = qualifierRows.indexOf(entry);
          qualifierRows.splice(index, 1);
          row.remove();
          addQualifier.disabled = false;
          renumberQualifiers();
          (
            qualifierRows[index]?.firstControl ??
            qualifierRows[index - 1]?.firstControl ??
            addQualifier
          )?.focus();
        }),
        "Remove condition",
        trashIcon(),
      ),
    );
    qualifiers.append(row);
    addQualifier.disabled = qualifierRows.length >= 32;
    renumberQualifiers();
    if (!initial) predicate.control.focus();
  }
  for (const qualifier of initial.qualifiers ?? []) appendQualifier(qualifier);
  validity.append(vocabulary, qualifiers, qualifierHint, addQualifier);
  fields.append(validity);
  const evidenceSection = node("section");
  evidenceSection.append(
    sectionHeading(
      "Evidence",
      "Use a source URI and an optional page, passage or other locator. A reference records support; it does not prove the assertion.",
    ),
  );
  const evidence = node("div"),
    evidenceRows: {
      element: HTMLElement;
      firstControl: HTMLInputElement | HTMLTextAreaElement;
      read(): NonNullable<AssertionAnnotation["evidence"]>[number];
    }[] = [];
  const evidenceHint = node("p", "No evidence sources yet.", "form-help");
  const renumberEvidence = () => {
    evidenceRows.forEach((entry, index) => {
      const remove = entry.element.querySelector<HTMLButtonElement>(
        'button[aria-label^="Remove evidence"]',
      );
      if (!remove) return;
      const label = `Remove evidence source ${index + 1}`;
      remove.setAttribute("aria-label", label);
      remove.title = label;
    });
    evidenceHint.hidden = evidenceRows.length > 0;
  };
  const addEvidence = iconButton(
    button("Add evidence source", () => appendEvidence()),
    "Add evidence source",
    plusIcon(),
  );
  function appendEvidence(initial?: NonNullable<AssertionAnnotation["evidence"]>[number]) {
    if (evidenceRows.length >= 32) return;
    const row = node("section", "", "assertion-row"),
      reference = input("Source reference or URL", initial?.reference);
    const locator = input("Locator (page, passage or section)", initial?.locator),
      checksum = input("Source checksum (optional)", initial?.checksum);
    const choose = button("Choose existing source object…", () => {
      void pickIdentity({
        title: "Evidence source",
        provider: localIdentityProvider(options.references),
        trigger: choose,
      }).then((choices) => {
        if (choices?.[0] && reference.control.isConnected) reference.control.value = choices[0].id;
      });
    });
    const entry = {
      element: row,
      firstControl: reference.control,
      read: () => ({
        reference: reference.control.value.trim(),
        ...(locator.control.value.trim() ? { locator: locator.control.value.trim() } : {}),
        ...(checksum.control.value.trim() ? { checksum: checksum.control.value.trim() } : {}),
      }),
    };
    evidenceRows.push(entry);
    const sourceRow = node("div", "", "assertion-source-row");
    sourceRow.append(
      reference.wrapper,
      iconButton(choose, "Choose existing source object…", searchIcon()),
      iconButton(
        button("Remove evidence source", () => {
          const index = evidenceRows.indexOf(entry);
          evidenceRows.splice(index, 1);
          row.remove();
          addEvidence.disabled = false;
          renumberEvidence();
          (
            evidenceRows[index]?.firstControl ??
            evidenceRows[index - 1]?.firstControl ??
            addEvidence
          )?.focus();
        }),
        "Remove evidence source",
        trashIcon(),
      ),
    );
    row.append(sourceRow, pair(locator.wrapper, checksum.wrapper));
    evidence.append(row);
    addEvidence.disabled = evidenceRows.length >= 32;
    renumberEvidence();
    if (!initial) reference.control.focus();
  }
  for (const source of initial.evidence ?? []) appendEvidence(source);
  evidenceSection.append(evidence, evidenceHint, addEvidence);
  fields.append(evidenceSection);
  const history = node("details");
  history.open = !!(
    initial.recordedAt ||
    initial.attributedTo ||
    initial.rule ||
    initial.derivedFrom?.length ||
    initial.reason
  );
  history.append(node("summary", "History, attribution & inference"));
  const recorded = temporalInput("Recorded at", "date-time", initial.recordedAt),
    author = input("Attributed to", initial.attributedTo);
  const derived = input(
    "Derived from (one source URI per line)",
    initial.derivedFrom?.join("\n"),
    true,
  );
  const rule = input("Rule ID", initial.rule?.id),
    version = input("Rule version", initial.rule?.version),
    reason = input("Reason or review note", initial.reason, true);
  history.append(
    pair(recorded.wrapper, author.wrapper),
    derived.wrapper,
    pair(rule.wrapper, version.wrapper),
    reason.wrapper,
    node(
      "p",
      "Inferred assertions require source references and a versioned rule. Superseded or retracted assertions require a reason.",
      "form-help",
    ),
  );
  fields.append(history);
  const advanced = node("details");
  advanced.append(node("summary", "Advanced JSON"));
  const rawEnabled = node("input");
  rawEnabled.type = "checkbox";
  const rawLabel = node("label", "Use complete JSON instead of the fields above");
  rawLabel.prepend(rawEnabled);
  const raw = node("textarea");
  raw.setAttribute("aria-label", "Complete assertion metadata JSON");
  raw.spellcheck = false;
  raw.value = JSON.stringify(initial, null, 2);
  raw.disabled = true;
  advanced.append(rawLabel, raw);
  const readFields = (): AssertionAnnotation => {
    const validFrom = from.read();
    const validUntil = until.read();
    const recordedAt = recorded.read();
    return {
      ...(origin.control.value
        ? { origin: origin.control.value as AssertionAnnotation["origin"] }
        : {}),
      ...(review.control.value
        ? { reviewState: review.control.value as AssertionAnnotation["reviewState"] }
        : {}),
      ...(validFrom ? { validFrom } : {}),
      ...(validUntil ? { validUntil } : {}),
      ...(qualifierRows.length ? { qualifiers: qualifierRows.map((row) => row.read()) } : {}),
      ...(evidenceRows.length ? { evidence: evidenceRows.map((row) => row.read()) } : {}),
      ...(recordedAt ? { recordedAt } : {}),
      ...(author.control.value.trim() ? { attributedTo: author.control.value.trim() } : {}),
      ...(derived.control.value.trim()
        ? {
            derivedFrom: derived.control.value
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean),
          }
        : {}),
      ...(rule.control.value.trim() || version.control.value.trim()
        ? { rule: { id: rule.control.value.trim(), version: version.control.value.trim() } }
        : {}),
      ...(reason.control.value ? { reason: reason.control.value } : {}),
    };
  };
  const notice = node("p", "", "assertion-error");
  notice.setAttribute("role", "status");
  rawEnabled.addEventListener("change", () => {
    try {
      if (rawEnabled.checked) raw.value = JSON.stringify(readFields(), null, 2);
    } catch (error) {
      notice.textContent = (error as Error).message;
      rawEnabled.checked = false;
    }
    fields.disabled = rawEnabled.checked;
    raw.disabled = !rawEnabled.checked;
  });
  const footer = node("footer", "", "identity-picker-footer");
  let busy = false;
  const cancel = button("Cancel", () => {
    if (!busy) dialog.close();
  });
  const save = node("button", "Save statement metadata", "button primary");
  save.type = "submit";
  footer.append(notice, cancel, save);
  form.append(fields, advanced, footer);
  dialog.append(title, statement, form);
  document.body.append(dialog);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    void (async () => {
      try {
        const result = assertionAnnotationSchema.safeParse(
          rawEnabled.checked ? JSON.parse(raw.value) : readFields(),
        );
        if (!result.success) {
          notice.textContent = result.error.issues
            .map((issue) => `${issue.path.join(".") || "Statement"}: ${issue.message}`)
            .join("\n");
          return;
        }
        busy = true;
        save.disabled = cancel.disabled = true;
        fields.disabled = raw.disabled = rawEnabled.disabled = true;
        notice.textContent = "Saving shared statement metadata…";
        const saved = await options.save(Object.keys(result.data).length ? result.data : null);
        if (saved) dialog.close();
        else notice.textContent = "The metadata was not saved. Your draft is retained.";
      } catch (error) {
        notice.textContent =
          error instanceof Error ? error.message : "The metadata could not be saved.";
      } finally {
        busy = false;
        save.disabled = cancel.disabled = rawEnabled.disabled = false;
        fields.disabled = rawEnabled.checked;
        raw.disabled = !rawEnabled.checked;
      }
    })();
  });
  const previous = document.activeElement;
  dialog.addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  });
  dialog.showModal();
  origin.control.focus();
}
