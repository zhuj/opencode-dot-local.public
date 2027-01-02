import type { Entity, Relationship } from "../contracts.js";
import type {
  ContentOrigin,
  EmbeddedContent,
  EmbeddedContentContext,
  EmbeddedSection,
} from "./contracts.js";

export const MAX_EMBEDDED_ROWS = 24;
export const MAX_EMBEDDED_TEXT = 32_000;
const cellText = (value: unknown) => {
  const result = text(value);
  return result.length > 2000 ? `${result.slice(0, 2000)}… (shortened; open source)` : result;
};
export const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export function at(value: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (current, key) => (Object.hasOwn(record(current), key) ? record(current)[key] : undefined),
      value,
    );
}
export function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(", ");
  return "";
}
export function label(value: string): string {
  const words = value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ");
  return words ? words[0]!.toUpperCase() + words.slice(1) : "";
}

/** Bounded lists disclose omissions; zero and false remain authored values. */
export class ContentBuilder {
  readonly sections: EmbeddedSection[] = [];
  facts(
    title: string,
    values: readonly (readonly [string, unknown])[],
    origin: ContentOrigin = "authored",
  ): this {
    const rows = values
      .map(([label, value]) => ({ label, value: cellText(value) }))
      .filter((row) => row.value);
    if (rows.length)
      this.sections.push({ kind: "facts", title, rows: rows.slice(0, MAX_EMBEDDED_ROWS), origin });
    if (rows.length > MAX_EMBEDDED_ROWS)
      this.notice(
        `${rows.length - MAX_EMBEDDED_ROWS} more properties are available in the source.`,
      );
    return this;
  }
  fields(
    title: string,
    object: unknown,
    fields: readonly (string | readonly [string, string])[],
    origin: ContentOrigin = "authored",
  ): this {
    return this.facts(
      title,
      fields.map((field) =>
        typeof field === "string"
          ? [label(field.split(".").at(-1)!), at(object, field)]
          : [field[1], at(object, field[0])],
      ),
      origin,
    );
  }
  markdown(title: string, body: unknown): this {
    const value = typeof body === "string" ? body.trim() : "";
    if (value)
      this.sections.push({ kind: "markdown", title, body: value.slice(0, MAX_EMBEDDED_TEXT) });
    if (value.length > MAX_EMBEDDED_TEXT)
      this.notice("Long text is shortened. Open the source to read the complete section.");
    return this;
  }
  table(
    title: string,
    columns: string[],
    rows: readonly (readonly unknown[])[],
    origin: ContentOrigin = "linked",
  ): this {
    if (rows.length)
      this.sections.push({
        kind: "table",
        title,
        columns,
        rows: rows.slice(0, MAX_EMBEDDED_ROWS).map((row) => row.map((value) => cellText(value))),
        total: rows.length,
        origin,
      });
    return this;
  }
  notice(message: string): this {
    if (message) this.sections.push({ kind: "notice", text: message });
    return this;
  }
  build(): EmbeddedContent {
    return { sections: this.sections };
  }
}

export function nodeIdentity(
  context: Pick<EmbeddedContentContext, "profile">,
  entity: Entity,
): { system: string; kind: string } {
  const type = context.profile.nodeTypes.find((type) => type.id === entity.type);
  const local = type?.localTypeId ?? type?.id ?? entity.type,
    split = local.indexOf(":");
  return {
    system: type?.systemId ?? (split < 0 ? context.profile.id : local.slice(0, split)),
    kind: split < 0 ? local : local.slice(split + 1),
  };
}
export function edgeIdentity(
  context: Pick<EmbeddedContentContext, "profile">,
  edge: Relationship,
): { system: string; kind: string } {
  const type = context.profile.edgeTypes.find((type) => type.id === edge.type);
  const local = type?.localTypeId ?? type?.id ?? edge.type,
    split = local.indexOf(":");
  return {
    system: type?.systemId ?? (split < 0 ? context.profile.id : local.slice(0, split)),
    kind: split < 0 ? local : local.slice(split + 1),
  };
}
export function edges(
  context: EmbeddedContentContext,
  id: string,
  system: string,
  kind: string,
  direction: "out" | "in" | "both" = "out",
): Relationship[] {
  return Object.values(context.document.relationships)
    .filter((edge) => {
      if (
        !(
          (direction !== "in" && edge.sourceId === id) ||
          (direction !== "out" && edge.targetId === id)
        )
      )
        return false;
      const identity = edgeIdentity(context, edge);
      return identity.system === system && identity.kind === kind;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
export function linked(
  context: EmbeddedContentContext,
  id: string,
  system: string,
  kind: string,
  direction: "out" | "in" = "out",
): Entity[] {
  return edges(context, id, system, kind, direction)
    .flatMap((edge) => {
      const entity = context.document.entities[direction === "out" ? edge.targetId : edge.sourceId];
      return entity ? [entity] : [];
    })
    .sort(
      (a, b) =>
        Number(a.properties.ordinal ?? 0) - Number(b.properties.ordinal ?? 0) ||
        a.id.localeCompare(b.id),
    );
}
export function entityLabel(context: EmbeddedContentContext, id: unknown): string {
  if (typeof id !== "string" || !id) return "";
  return context.document.entities[id]?.label ?? `${id} (unavailable)`;
}
/** Native relation fields hold source IDs, not generated diagram IDs. Resolve with the source type. */
export function nativeLabel(
  context: EmbeddedContentContext,
  sourceType: string,
  id: unknown,
): string {
  if (typeof id !== "string" || !id) return "";
  const entity = Object.values(context.document.entities).find(
    (entity) => entity.properties.sourceType === sourceType && entity.properties.sourceId === id,
  );
  return entity?.label ?? `${id} (unavailable)`;
}
