import "./jq-editor.css";

export type JqEditorValidation =
  | { state: "idle" | "checking" | "valid"; message?: string }
  | { state: "error"; message: string };

export interface JqEditorOptions {
  label: string;
  value: string;
  help: string;
  placeholder?: string;
  rows?: number;
  readOnly?: boolean;
  onChange?(value: string): void;
  /** Validate with the host's authoritative evaluator, never a syntax heuristic. */
  onValidate?(): void;
}

export interface JqEditor {
  element: HTMLDivElement;
  input: HTMLTextAreaElement;
  setValidation(validation: JqEditorValidation): void;
  focus(): void;
}

let sequence = 0;
const editors = new WeakMap<HTMLElement, JqEditor>();
const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  className = "",
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
};

/** A small raw-text editor; evaluation and cancellation remain owned by its host. */
export function createJqEditor(options: JqEditorOptions): JqEditor {
  const root = element("div", "", "jq-editor");
  const id = `jq-editor-${++sequence}`;
  const heading = element("div", "", "jq-editor-heading");
  const label = element("label", options.label);
  label.htmlFor = id;
  const controls = element("div", "", "jq-editor-actions");
  const expand = element("button", "Expand", "button secondary");
  expand.type = "button";
  expand.setAttribute("aria-label", `Expand ${options.label}`);
  expand.setAttribute("aria-expanded", "false");
  const input = element("textarea", "", "jq-editor-input");
  input.id = id;
  input.value = options.value;
  input.rows = options.rows ?? 4;
  input.setAttribute("aria-label", options.label);
  input.spellcheck = false;
  input.autocomplete = "off";
  input.placeholder = options.placeholder ?? "";
  input.readOnly = options.readOnly ?? false;
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("autocorrect", "off");
  const help = element("p", options.help, "jq-editor-help");
  help.id = `${id}-help`;
  const status = element("p", "", "jq-editor-status");
  status.id = `${id}-status`;
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  input.setAttribute("aria-describedby", `${help.id} ${status.id}`);
  const validate = element("button", "Validate", "button secondary");
  validate.type = "button";
  validate.setAttribute("aria-label", `Validate ${options.label}`);
  const requestValidation = () => {
    if (input.disabled || input.matches(":disabled")) return;
    if (options.onValidate) options.onValidate();
    else root.dispatchEvent(new Event("jq-validate", { bubbles: true }));
  };
  validate.addEventListener("click", requestValidation);
  expand.addEventListener("click", () => {
    const expanded = root.classList.toggle("jq-editor-expanded");
    expand.textContent = expanded ? "Collapse" : "Expand";
    expand.setAttribute("aria-expanded", String(expanded));
    expand.setAttribute("aria-label", `${expanded ? "Collapse" : "Expand"} ${options.label}`);
    input.focus({ preventScroll: true });
  });
  input.addEventListener("keydown", (event) => {
    // Plain Enter edits the expression; Tab deliberately keeps its native focus behavior.
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      requestValidation();
    }
  });
  const editor: JqEditor = {
    element: root,
    input,
    focus() {
      input.focus({ preventScroll: true });
    },
    setValidation(validation) {
      root.dataset.validation = validation.state;
      input.setAttribute("aria-invalid", String(validation.state === "error"));
      status.textContent =
        validation.message ??
        {
          idle: "Not validated yet.",
          checking: "Checking the current query…",
          valid: "Validated against the current input.",
          error: "Invalid jq.",
        }[validation.state];
      status.dataset.state = validation.state;
    },
  };
  input.addEventListener("input", () => {
    editor.setValidation({ state: "idle", message: "Changed · waiting for validation." });
    options.onChange?.(input.value);
  });
  controls.append(validate, expand);
  heading.append(label, controls);
  root.append(heading, input, help, status);
  editors.set(root, editor);
  editor.setValidation({
    state: "idle",
    message: input.readOnly
      ? "Generated jq · read-only reference."
      : "Raw jq · Ctrl/⌘+Enter validates; Tab moves to the next control.",
  });
  return editor;
}

/** A combined graph preview validates the exact program that Apply will execute. */
export function setJqEditorValidation(root: HTMLElement, validation: JqEditorValidation): void {
  for (const node of root.querySelectorAll<HTMLElement>(".jq-editor")) {
    const editor = editors.get(node);
    if (!editor) continue;
    const source = node.closest<HTMLElement>(".dynamic-source-editor");
    if (source?.dataset.sourceEnabled === "false")
      editor.setValidation({
        state: "idle",
        message: "Source disabled · this expression is excluded from the preview.",
      });
    else if (editor.input.matches(":disabled"))
      editor.setValidation({
        state: "idle",
        message: "Retained builder rule · the custom graph query controls matching.",
      });
    else editor.setValidation(validation);
  }
}
