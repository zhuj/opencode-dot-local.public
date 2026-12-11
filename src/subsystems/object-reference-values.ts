/** Canonical reference values shared by browser and source adapters; no I/O. */
export interface ObjectAddress {
  readonly type: string;
  readonly id: string;
}

/** An address in the caller's selected project scope, not a storage path or network URL. */
export type LocalObjectReference =
  | ({ readonly kind: "object" } & ObjectAddress)
  | { readonly kind: "memory" | "progress"; readonly id: string };

export const referenceSourceTypePattern =
  /^(?:[a-z][a-z0-9_]{0,95}|(?:node|edge):[A-Za-z][A-Za-z0-9_.:-]{0,192})$/;
export const maximumReferenceCharacters = 4096;
export const maximumProjectedReferences = 128;
const maximumIdBytes = 512;

function validId(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value !== value.trim() ||
    value.length > maximumIdBytes ||
    value === "." ||
    value === ".." ||
    /[\\/]/u.test(value) ||
    new TextEncoder().encode(value).byteLength > maximumIdBytes
  )
    return false;
  for (const character of value) {
    const unit = character.charCodeAt(0);
    if (unit <= 0x1f || unit === 0x7f) return false;
    if (character.length === 1 && unit >= 0xd800 && unit <= 0xdfff) return false;
  }
  return true;
}

function invalidReference(): never {
  throw new Error(
    "Use a canonical dot-local object, memory or progress reference with a bounded, percent-encoded identity.",
  );
}

/** Encode exactly once. Case and Unicode in a durable source identity are never normalized. */
export function formatObjectReference(reference: LocalObjectReference): string {
  if (!reference || typeof reference !== "object" || !validId(reference.id)) invalidReference();
  const object = reference.kind === "object";
  if (!object && reference.kind !== "memory" && reference.kind !== "progress") invalidReference();
  const fields = new Set(object ? ["kind", "type", "id"] : ["kind", "id"]);
  if (
    Object.keys(reference).some((key) => !fields.has(key)) ||
    Object.getOwnPropertySymbols(reference).length > 0
  )
    invalidReference();
  if (
    object &&
    (typeof reference.type !== "string" || !referenceSourceTypePattern.test(reference.type))
  )
    invalidReference();
  const address = object
    ? `object/${encodeURIComponent(reference.type)}/${encodeURIComponent(reference.id)}`
    : `${reference.kind}/${encodeURIComponent(reference.id)}`;
  const value = `dot-local://${address}`;
  if (value.length > maximumReferenceCharacters) invalidReference();
  return value;
}

/** A compatibility convenience for canonical native and subsystem node/edge addresses. */
export function objectReference(address: ObjectAddress): string {
  return formatObjectReference({ kind: "object", type: address.type, id: address.id });
}

/**
 * Recognize only the canonical spelling. No URL normalization, relative paths,
 * query strings, fragments, credentials, network access or double decoding.
 * Unrecognized legacy text remains the caller's data and is never rewritten.
 */
export function parseObjectReference(value: unknown): LocalObjectReference | undefined {
  if (typeof value !== "string" || value.length > maximumReferenceCharacters) return;
  const match = /^dot-local:\/\/(object|memory|progress)\/([^?#]+)$/u.exec(value);
  if (!match) return;
  const [, kind, path] = match;
  if (!kind || !path) return;
  const segments = path.split("/");
  try {
    let reference: LocalObjectReference;
    if (kind === "object") {
      if (segments.length !== 2 || !segments[0] || !segments[1]) return;
      reference = {
        kind,
        type: decodeURIComponent(segments[0]),
        id: decodeURIComponent(segments[1]),
      };
    } else {
      if (segments.length !== 1 || !segments[0]) return;
      reference = { kind: kind as "memory" | "progress", id: decodeURIComponent(segments[0]) };
    }
    return formatObjectReference(reference) === value ? reference : undefined;
  } catch {
    return;
  }
}
