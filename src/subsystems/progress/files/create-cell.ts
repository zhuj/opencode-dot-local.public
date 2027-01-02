import { FrameworkError } from "../../../lib/errors.ts";

export type ProgressCreateCell = "title" | "phase" | "statusNote";

const MAX_ROUTING_CELL_LENGTH = 120;
const lineBreaks = /[\r\n\v\f\u0085\u2028\u2029]/;
const maxLength = (field: ProgressCreateCell) =>
  field === "title" ? undefined : MAX_ROUTING_CELL_LENGTH;

export function progressCreateCellConstraints(field: ProgressCreateCell) {
  const limit = maxLength(field);
  const interior = limit === undefined ? "*" : `{0,${limit - 2}}`;
  return {
    description:
      "Nonblank single-line Markdown table cell without '|'. Surrounding whitespace is trimmed." +
      (limit === undefined ? "" : ` At most ${limit} UTF-16 code units after trimming.`),
    pattern: new RegExp(
      String.raw`^(?![\s\S]*(?:\||${lineBreaks.source}))\s*\S(?:[\s\S]${interior}\S)?\s*$`,
    ),
  };
}

export function requireProgressCreateCell(field: ProgressCreateCell, value: unknown): string {
  const invalid = (rule: string, message: string) =>
    new FrameworkError("INVALID_INPUT", `${field} ${message}`, { field, rule });
  if (typeof value !== "string") throw invalid("string", "must be a string.");
  if (lineBreaks.test(value)) throw invalid("singleLine", "must not contain line breaks.");
  if (value.includes("|")) throw invalid("noPipe", "must not contain a pipe ('|').");
  const trimmed = value.trim();
  if (trimmed.length === 0) throw invalid("nonblank", "must not be blank.");
  const limit = maxLength(field);
  if (limit !== undefined && trimmed.length > limit)
    throw invalid("maxLength", `must contain at most ${limit} UTF-16 code units after trimming.`);
  return trimmed;
}
