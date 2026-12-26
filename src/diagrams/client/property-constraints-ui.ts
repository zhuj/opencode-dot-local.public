import { isCalendarDate, isTimestamp } from "../../subsystems/base/property-constraints.ts";
import type { PropertySpec, Scalar } from "../contracts.js";
import {
  type DialogDateKind,
  type DialogDateResult,
  dialogDateError,
  dialogDateHint,
  formatDialogDate,
  parseDialogDate,
  schemaDialogDateKind,
} from "./dialog-date.js";

export function propertyDialogDateKind(property: PropertySpec): DialogDateKind | undefined {
  return schemaDialogDateKind({ format: property.format });
}

export function readPropertyDialogDate(input: string, kind: DialogDateKind): DialogDateResult {
  const parsed = parseDialogDate(input, kind);
  return parsed.kind === "value" && kind === "date-time" && !isTimestamp(parsed.value)
    ? { kind: "invalid" }
    : parsed;
}

interface PropertyDateReading {
  readonly value: Scalar | undefined;
  readonly invalidInput?: string;
}

/** Invalid text belongs to the form, not to the persisted date or its rebase baseline. */
export function bindPropertyDialogDate(
  control: Pick<HTMLInputElement, "value" | "setCustomValidity" | "addEventListener">,
  { kind, value, invalidInput }: PropertyDateReading & { readonly kind: DialogDateKind },
): () => PropertyDateReading {
  let lastValid = value;
  control.value = invalidInput ?? formatDialogDate(String(value ?? ""));
  const read = (): PropertyDateReading => {
    const parsed = readPropertyDialogDate(control.value, kind);
    if (parsed.kind === "invalid") {
      control.setCustomValidity(dialogDateError(kind));
      return { value: lastValid, invalidInput: control.value };
    }
    control.setCustomValidity("");
    lastValid = parsed.kind === "value" ? parsed.value : undefined;
    return { value: lastValid };
  };
  read();
  control.addEventListener("input", read);
  return read;
}

export function applyPropertyConstraints(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  property: PropertySpec,
  dialogDate?: DialogDateKind,
): string {
  const hints: string[] = [];
  if (property.unit) hints.push(`Unit: ${property.unit}`);
  if (control instanceof HTMLInputElement && property.type === "number") {
    control.step = property.integer ? "1" : "any";
    if (property.minimum !== undefined) {
      control.min = String(property.minimum);
      hints.push(`Minimum ${property.minimum}`);
    }
    if (property.maximum !== undefined) {
      control.max = String(property.maximum);
      hints.push(`Maximum ${property.maximum}`);
    }
    if (property.integer) hints.push("Whole numbers");
  }
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    if (property.minLength !== undefined) control.minLength = property.minLength;
    if (property.maxLength !== undefined) control.maxLength = property.maxLength;
    if (property.minLength) hints.push(`At least ${property.minLength} characters`);
    if (property.maxLength !== undefined) hints.push(`Up to ${property.maxLength} characters`);
    if (dialogDate) {
      hints.push(dialogDateHint(dialogDate));
    } else if (property.format) {
      hints.push(
        property.format === "date-time"
          ? "ISO timestamp with timezone"
          : property.format === "object-reference"
            ? "Canonical object reference"
            : property.format,
      );
      if (control instanceof HTMLInputElement && property.format === "date") control.type = "date";
      if (control instanceof HTMLInputElement && property.format === "uri") control.type = "url";
      control.addEventListener("input", () => {
        const valid =
          !control.value ||
          (property.format === "date"
            ? isCalendarDate(control.value)
            : property.format === "date-time"
              ? isTimestamp(control.value)
              : true);
        control.setCustomValidity(
          valid
            ? ""
            : property.format === "date"
              ? "Enter a real calendar date."
              : "Enter an ISO timestamp with an explicit timezone.",
        );
      });
    }
  }
  return hints.join(" · ");
}
