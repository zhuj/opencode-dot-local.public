import { isCalendarDate, isTimestamp } from "../../subsystems/base/property-constraints.ts";

export type DialogDateKind = "date" | "date-time" | "date-or-time";
export type DialogDateResult =
  | { readonly kind: "blank" }
  | { readonly kind: "invalid" }
  | { readonly kind: "value"; readonly value: string };

const dateExample = "DD.MM.YYYY";
const timestampExample = "DD.MM.YYYYT14:30:00Z";
const shownDate = /^(\d{2})\.(\d{2})\.(\d{4})(.*)$/;
const sourceDatePatterns = new Set([
  String.raw`^\d{4}-\d{2}-\d{2}$`,
  "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
  "^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$",
]);
const sourceTimestampPattern = String.raw`^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])[Tt](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$`;

export function schemaDialogDateKind(
  schema: Readonly<Record<string, unknown>>,
): DialogDateKind | undefined {
  if (schema.format === "date" || schema.format === "date-time") return schema.format;
  if (typeof schema.pattern !== "string" || schema.format !== undefined) return;
  if (sourceDatePatterns.has(schema.pattern)) return "date";
  if (schema.pattern === sourceTimestampPattern) return "date-time";
}

export function checkDialogDate(value: string, kind: DialogDateKind): boolean {
  return (
    (kind !== "date-time" && isCalendarDate(value)) ||
    (kind !== "date" && isTimestamp(value.toUpperCase()))
  );
}

export function formatDialogDate(value: string): string {
  if (!checkDialogDate(value, "date-or-time")) return value;
  return `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}${value.slice(10)}`;
}

/** For existing local-time readouts: keep the user's clock time and show its timezone. */
export function formatDialogLocalTime(value: string | number): string {
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) return String(value);
  const date = [
    String(time.getDate()).padStart(2, "0"),
    String(time.getMonth() + 1).padStart(2, "0"),
    String(time.getFullYear()).padStart(4, "0"),
  ].join(".");
  const clock = time.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "shortOffset",
  });
  return `${date}, ${clock}`;
}

export function parseDialogDate(input: string, kind: DialogDateKind): DialogDateResult {
  if (input === "") return { kind: "blank" };
  const parts = shownDate.exec(input);
  if (!parts || parts[0] !== input) return { kind: "invalid" };
  const [, day, month, year, time] = parts;
  const value = `${year}-${month}-${day}${time}`;
  return checkDialogDate(value, kind) ? { kind: "value", value } : { kind: "invalid" };
}

export function dialogDateHint(kind: DialogDateKind): string {
  if (kind === "date") return dateExample;
  const timestamp = `${timestampExample} (time and timezone required)`;
  return kind === "date-time" ? timestamp : `${dateExample} or ${timestamp}`;
}

export function dialogDateError(kind: DialogDateKind): string {
  return `Enter a real date as ${dialogDateHint(kind)}.`;
}

export function configureDialogDate(
  control: HTMLInputElement,
  kind: DialogDateKind,
  value: string,
) {
  control.type = "text";
  control.spellcheck = false;
  control.autocomplete = "off";
  control.placeholder = kind === "date-time" ? timestampExample : dateExample;
  control.title = dialogDateHint(kind);
  if (kind === "date") control.dataset.dialogDate = "true";
  else delete control.dataset.dialogDate;
  control.value = formatDialogDate(value);
}

/** The picker is only a projection of the one editable value; it never submits. */
export function withDialogDatePicker(control: HTMLElement, label?: string): HTMLElement {
  if (
    !(control instanceof HTMLInputElement) ||
    control.dataset.dialogDate !== "true" ||
    control.readOnly ||
    control.disabled ||
    typeof control.showPicker !== "function"
  )
    return control;
  const wrapper = document.createElement("span");
  wrapper.className = "dialog-date-control";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button secondary compact dialog-date-trigger";
  button.textContent = "Calendar";
  const name = label ?? control.getAttribute("aria-label");
  if (name) button.setAttribute("aria-label", `Open calendar for ${name.trim()}`);
  const picker = document.createElement("input");
  picker.type = "date";
  picker.className = "dialog-date-picker";
  picker.tabIndex = -1;
  picker.setAttribute("aria-hidden", "true");
  button.addEventListener("click", () => {
    const value = parseDialogDate(control.value, "date");
    picker.value = value.kind === "value" ? value.value : "";
    try {
      picker.showPicker();
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      control.focus();
    }
  });
  picker.addEventListener("input", (event) => event.stopPropagation());
  picker.addEventListener("change", (event) => {
    event.stopPropagation();
    control.value = formatDialogDate(picker.value);
    control.focus();
    control.dispatchEvent(new Event("input", { bubbles: true }));
  });
  wrapper.append(control, button, picker);
  return wrapper;
}
