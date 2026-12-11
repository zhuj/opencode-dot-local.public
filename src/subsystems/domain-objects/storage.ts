import type { PropertySpec } from "../base/notation.ts";

/** Canonical semantic records; views store references and presentation separately. */
export type ObjectSourceKind = "entity" | "relationship";

export interface SourceTypeIdentity {
  readonly id: string;
  readonly systemId?: string;
  readonly localTypeId?: string;
  readonly special?: "annotation" | "view";
  readonly properties?: Readonly<Record<string, PropertySpec>>;
}

export interface SourceTypeProfile {
  readonly id?: string;
  readonly nodeTypes: readonly SourceTypeIdentity[];
  readonly edgeTypes: readonly SourceTypeIdentity[];
}

// These are application domains, not filesystem roots supplied by an object.
// Unknown/custom vocabularies retain their full type in the generic object store.
const domainSystems = [
  "archimate",
  "bpmn",
  "dfd",
  "estimation",
  "mindmap",
  "planning",
  "safe",
  "wbs",
  "dependencies",
  "use-case",
  "data-type",
  "class",
  "sequence",
  "er",
] as const;
const domainOwners: ReadonlySet<string> = new Set(domainSystems);
const aliases: Readonly<Record<string, string>> = {
  "safe-core": "safe",
  "safe-ai": "safe",
  archimate4: "archimate",
};

export const domainSourceDirectories: readonly (readonly [string, ObjectSourceKind])[] =
  Object.freeze([
    ...domainSystems.flatMap((system) => [
      [`.${system}/nodes`, "entity"] as const,
      [`.${system}/edges`, "relationship"] as const,
    ]),
    [".annotations/nodes", "entity"] as const,
    [".objects/nodes", "entity"] as const,
    [".relations/edges", "relationship"] as const,
  ]);

/** Read compatibility only: new records are never authored below diagram/. */
export const legacyObjectSourceDirectories = [
  ["diagram/entities", "entity"],
  ["diagram/relationships", "relationship"],
] as const;

export const objectSourceDirectories: readonly (readonly [string, ObjectSourceKind])[] =
  Object.freeze([...domainSourceDirectories, ...legacyObjectSourceDirectories]);

/** Attributes of source-derived relationships are shared semantic records, not additional edges. */
export const relationAnnotationDirectory = ".relations/annotations";
export const legacyRelationAnnotationDirectory = "diagram/annotations";
export const relationAnnotationSourceDirectories = [
  [relationAnnotationDirectory, "annotation"],
  [legacyRelationAnnotationDirectory, "annotation"],
] as const;

function sourceKind(
  filename: string,
  directories: readonly (readonly [string, ObjectSourceKind])[],
): ObjectSourceKind | undefined {
  if (!/\.(?:yaml|yml|json)$/i.test(filename) || filename.includes("\\") || filename.includes("\0"))
    return;
  const parts = filename.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return;
  return directories.find(([directory]) => filename.startsWith(`${directory}/`))?.[1];
}

export const classifyObjectSourcePath = (filename: string): ObjectSourceKind | undefined =>
  sourceKind(filename, objectSourceDirectories);

export const isDomainObjectSourcePath = (filename: string): boolean =>
  sourceKind(filename, domainSourceDirectories) !== undefined;

/** Kept separate from node/edge classification: these files contain no endpoints or object type. */
export const isRelationAnnotationSourcePath = (filename: string): boolean =>
  sourceKind(filename, [[relationAnnotationDirectory, "relationship"]]) !== undefined;

export const isLegacyRelationAnnotationSourcePath = (filename: string): boolean =>
  sourceKind(filename, [[legacyRelationAnnotationDirectory, "relationship"]]) !== undefined;

export const isSharedSemanticSourcePath = (filename: string): boolean =>
  isDomainObjectSourcePath(filename) || isRelationAnnotationSourcePath(filename);

function canonicalTypeIdentity(type: SourceTypeIdentity, fallback = "universal"): string {
  const split = type.id.indexOf(":");
  const system = type.systemId ?? (split > 0 ? type.id.slice(0, split) : fallback);
  const local = type.localTypeId ?? (split > 0 ? type.id.slice(split + 1) : type.id);
  return `${system}:${local}`;
}

/** One linear lookup; schema construction must not recursively search every type. */
export function sourceTypeDefinition(
  kind: ObjectSourceKind,
  type: string,
  profile?: SourceTypeProfile,
): SourceTypeIdentity | undefined {
  const types = kind === "entity" ? profile?.nodeTypes : profile?.edgeTypes;
  return (
    types?.find((candidate) => candidate.id === type) ??
    types?.find((candidate) => canonicalTypeIdentity(candidate, profile?.id) === type)
  );
}

/** Qualified types preserve meaning when the same source is opened in another model. */
export function canonicalObjectType(
  kind: ObjectSourceKind,
  object: { readonly type: string },
  profile?: SourceTypeProfile,
): string {
  const origin = sourceTypeDefinition(kind, object.type, profile);
  const split = object.type.indexOf(":");
  const system =
    origin?.systemId ?? (split > 0 ? object.type.slice(0, split) : (profile?.id ?? "universal"));
  const local = origin?.localTypeId ?? (split > 0 ? object.type.slice(split + 1) : object.type);
  return `${system}:${local}`;
}

/** Source ownership follows a resolved vocabulary, never a view or an occurrence. */
export function domainSourceOwner(
  kind: ObjectSourceKind,
  object: { readonly type: string },
  profile?: SourceTypeProfile,
): string {
  const origin = sourceTypeDefinition(kind, object.type, profile);
  const qualified = object.type.includes(":")
    ? object.type.slice(0, object.type.indexOf(":"))
    : undefined;
  const system = origin?.systemId ?? qualified ?? profile?.id ?? "universal";
  const owner = aliases[system] ?? system;
  const local = origin?.localTypeId ?? object.type.slice(object.type.lastIndexOf(":") + 1);
  if (
    kind === "entity" &&
    (origin?.special === "annotation" || (owner === "universal" && local === "annotation"))
  )
    return "annotations";
  if (domainOwners.has(owner)) return owner;
  return kind === "entity" ? "objects" : "relations";
}

export function domainSourceDirectory(
  kind: ObjectSourceKind,
  object: { readonly type: string },
  profile?: SourceTypeProfile,
): string {
  return `.${domainSourceOwner(kind, object, profile)}/${kind === "entity" ? "nodes" : "edges"}`;
}

export function objectSourceFilename(
  kind: ObjectSourceKind,
  object: { readonly id: string; readonly type: string },
  format: "yaml" | "yml" | "json",
  profile?: SourceTypeProfile,
): string {
  return `${domainSourceDirectory(kind, object, profile)}/${encodeURIComponent(object.id)}.${format}`;
}
