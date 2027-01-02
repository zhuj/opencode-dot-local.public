import type { AgentTool } from "../agent/contracts.js";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
};
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
let nextForm = 0;

/** Ordinary schema properties receive controls; the exact JSON editor supports arbitrary MCP schemas. */
export function createAgentToolForm(tool: AgentTool) {
  const root = element("div", "", "agent-tool-form");
  const fields = element("div", "", "agent-tool-fields");
  const schema = tool.inputSchema;
  const properties = object(schema.properties) ? schema.properties : {};
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((value): value is string => typeof value === "string")
      : [],
  );
  const inputs = new Map<
    string,
    {
      control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
      schema: Record<string, unknown>;
    }
  >();
  const prefix = `agent-tool-form-${++nextForm}`;
  for (const [name, raw] of Object.entries(properties).slice(0, 80)) {
    const property = object(raw) ? raw : {};
    const wrapper = element("div", "", "agent-tool-field");
    const label = element(
      "label",
      `${typeof property.title === "string" ? property.title : name}${required.has(name) ? " *" : ""}`,
    );
    let control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (
      Array.isArray(property.enum) &&
      property.enum.length <= 100 &&
      property.enum.every((value) => ["string", "number", "boolean"].includes(typeof value))
    ) {
      const select = element("select");
      select.append(new Option("Choose…", ""));
      for (const value of property.enum)
        select.append(new Option(String(value), JSON.stringify(value)));
      control = select;
    } else if (property.type === "boolean") {
      const select = element("select");
      select.append(
        new Option("Not set", ""),
        new Option("True", "true"),
        new Option("False", "false"),
      );
      control = select;
    } else if (
      property.type === "string" ||
      property.type === "number" ||
      property.type === "integer"
    ) {
      const input = element("input");
      input.type =
        property.type === "string"
          ? /password|secret|token|authorization/i.test(name)
            ? "password"
            : "text"
          : "number";
      if (property.type === "number") input.step = "any";
      if (property.type === "integer") input.step = "1";
      if (typeof property.minimum === "number") input.min = String(property.minimum);
      if (typeof property.maximum === "number") input.max = String(property.maximum);
      if (typeof property.minLength === "number") input.minLength = Math.max(0, property.minLength);
      input.maxLength =
        typeof property.maxLength === "number" ? Math.min(32_000, property.maxLength) : 32_000;
      input.autocomplete = "off";
      control = input;
    } else {
      const textarea = element("textarea");
      textarea.rows = 3;
      textarea.maxLength = 64_000;
      textarea.placeholder =
        property.type === "array" ? "[]" : property.type === "object" ? "{}" : "JSON value";
      control = textarea;
    }
    control.id = `${prefix}-${inputs.size}`;
    label.htmlFor = control.id;
    control.setAttribute("aria-required", String(required.has(name)));
    if (property.default !== undefined)
      control.value =
        control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement
          ? JSON.stringify(property.default)
          : String(property.default);
    wrapper.append(label, control);
    if (typeof property.description === "string") {
      const description = element("small", property.description);
      description.id = `${control.id}-description`;
      control.setAttribute("aria-describedby", description.id);
      wrapper.append(description);
    }
    inputs.set(name, { control, schema: property });
    fields.append(wrapper);
  }
  const advanced = element("details", "", "agent-tool-json");
  advanced.append(element("summary", "JSON arguments"));
  const raw = element("textarea");
  raw.rows = 8;
  raw.maxLength = 100_000;
  raw.spellcheck = false;
  raw.setAttribute("aria-label", `${tool.name} JSON arguments`);
  raw.value = "{}";
  advanced.append(
    raw,
    element(
      "small",
      "Use JSON for nested schemas, additional properties, and exact argument control.",
    ),
  );
  if (!inputs.size || Object.keys(properties).length > 80) advanced.open = true;
  root.append(fields, advanced);

  function readFields(): Record<string, unknown> {
    const values: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const [name, { control, schema: property }] of inputs) {
      const value = control.value;
      if (!value && !required.has(name)) continue;
      if (!value && property.type !== "string") throw new Error(`${name} is required.`);
      if (control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
        try {
          values[name] = JSON.parse(value);
        } catch {
          throw new Error(`${name} must contain valid JSON.`);
        }
      } else if (property.type === "number" || property.type === "integer") {
        const numeric = Number(value);
        if (
          !Number.isFinite(numeric) ||
          (property.type === "integer" && !Number.isInteger(numeric))
        )
          throw new Error(
            `${name} must be ${property.type === "integer" ? "an integer" : "a number"}.`,
          );
        if (
          (typeof property.minimum === "number" && numeric < property.minimum) ||
          (typeof property.maximum === "number" && numeric > property.maximum)
        )
          throw new Error(`${name} is outside the allowed range.`);
        values[name] = numeric;
      } else {
        if (typeof property.minLength === "number" && value.length < property.minLength)
          throw new Error(`${name} is too short.`);
        values[name] = value;
      }
    }
    return values;
  }
  let rawEdited = false;
  raw.addEventListener("input", () => {
    rawEdited = true;
  });
  advanced.addEventListener("toggle", () => {
    if (!advanced.open || rawEdited) return;
    try {
      raw.value = JSON.stringify(readFields(), null, 2);
    } catch {
      /* Preserve JSON until required fields are complete. */
    }
  });
  return {
    element: root,
    read(): Record<string, unknown> {
      if (!advanced.open) return readFields();
      let value: unknown;
      try {
        value = JSON.parse(raw.value);
      } catch {
        throw new Error("Tool arguments must be valid JSON.");
      }
      if (!object(value)) throw new Error("Tool arguments must be a JSON object.");
      for (const key of required)
        if (!Object.hasOwn(value, key)) throw new Error(`${key} is required.`);
      return value;
    },
  };
}
