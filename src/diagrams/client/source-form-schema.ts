import { createUuid } from "../id.js";
import { schemaDialogDateKind } from "./dialog-date.js";

export type SourceDraft = Record<string, unknown>;
type Schema = Readonly<SourceDraft>;

interface BranchChoice {
  value: unknown;
  description?: string;
}

export interface SourceTarget {
  type: string;
  /** Every endpoint type for typed envelope targets (e.g. progress dependencies). */
  targetTypes?: string[];
  cardinality: "one" | "many";
  ids: string[];
  truncated: boolean;
}

export interface SourceField {
  path: string[];
  schema: Schema;
  kind?: string;
  required: boolean;
  immutable: boolean;
  immutableReason?: string;
  nullable: boolean;
  readonly dateAllowsEmpty?: boolean;
  value: unknown;
  choices?: unknown[];
  branches?: BranchChoice[];
  target?: SourceTarget;
  children?: SourceField[];
}

/** A required JSON key can still permit a blank/null value in the form. */
export const sourceFieldRequiresValue = (
  field: Pick<SourceField, "required" | "nullable">,
): boolean => field.required && !field.nullable;

export function isSourceDraft(value: unknown): value is SourceDraft {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function safeKey(key: string) {
  return key !== "__proto__" && key !== "constructor" && key !== "prototype";
}

const ARRAY_INDEX = /^(0|[1-9]\d*)$/;

function own(value: unknown, key: string): unknown {
  if (Array.isArray(value))
    return ARRAY_INDEX.test(key) && Number(key) < value.length ? value[Number(key)] : undefined;
  return isSourceDraft(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function schemas(value: unknown): Schema[] {
  return Array.isArray(value) ? value.filter(isSourceDraft) : [];
}

function properties(schema: Schema): SourceDraft {
  return isSourceDraft(schema.properties) ? schema.properties : {};
}

function kindOf(schema: Schema): string | undefined {
  return typeof schema.type === "string"
    ? schema.type
    : isSourceDraft(schema.properties)
      ? "object"
      : undefined;
}

function choicesOf(schema: Schema): unknown[] | undefined {
  if (Object.hasOwn(schema, "const")) return [schema.const];
  return Array.isArray(schema.enum) ? schema.enum : undefined;
}

function matchesType(value: unknown, kind: string | undefined): boolean {
  switch (kind) {
    case "null":
      return value === null;
    case "array":
      return Array.isArray(value);
    case "object":
      return isSourceDraft(value);
    case "integer":
      return Number.isInteger(value);
    case undefined:
      return true;
    default:
      return typeof value === kind;
  }
}

function sameJson(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left))
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, i) => sameJson(value, right[i]))
    );
  if (!isSourceDraft(left) || !isSourceDraft(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJson(left[key], right[key]))
  );
}

function combine(left: Schema, right: Schema): Schema {
  const result = { ...left, ...right };
  if (left.properties && right.properties) {
    const merged = { ...properties(left) };
    for (const [key, schema] of Object.entries(properties(right))) {
      if (!safeKey(key)) continue;
      const existing = own(merged, key);
      merged[key] = existing === undefined ? schema : { allOf: [existing, schema] };
    }
    result.properties = merged;
  }
  if (left.required && right.required)
    result.required = [...new Set([...strings(left.required), ...strings(right.required)])];
  const leftChoices = choicesOf(left);
  const rightChoices = choicesOf(right);
  if (leftChoices && rightChoices) {
    const intersection = leftChoices.filter((value) =>
      rightChoices.some((choice) => sameJson(choice, value)),
    );
    if (intersection.length === 1 && Object.hasOwn(result, "const")) {
      result.const = intersection[0];
      delete result.enum;
    } else {
      delete result.const;
      result.enum = intersection;
    }
  }
  return result;
}

export function getSourceValue(value: unknown, path: readonly string[]): unknown {
  return path.reduce(own, value);
}

function setAt(current: unknown, path: readonly string[], value: unknown): unknown {
  const [key, ...rest] = path;
  if (Array.isArray(current) || (!isSourceDraft(current) && ARRAY_INDEX.test(key!))) {
    const result = Array.isArray(current) ? [...current] : [];
    const index = Number(key);
    result[index] = rest.length ? setAt(result[index], rest, value) : value;
    return result;
  }
  const source = isSourceDraft(current) ? current : {};
  const result = { ...source };
  if (rest.length) result[key!] = setAt(source[key!], rest, value);
  else if (value === undefined) delete result[key!];
  else result[key!] = value;
  return result;
}

export function setSourceValue(
  draft: SourceDraft,
  path: readonly string[],
  value: unknown,
): SourceDraft {
  if (!path.length || !path.every(safeKey)) return draft;
  return setAt(draft, path, value) as SourceDraft;
}

interface Selection {
  schema: Schema;
  nullable: boolean;
  readonly dateAllowsEmpty?: boolean;
  kind?: string;
  branches?: { key: string; choices: BranchChoice[] };
}

function discriminator(root: Schema, alternatives: Schema[], depth: number): Selection["branches"] {
  if (alternatives.length < 2 || !alternatives.every((item) => kindOf(item) === "object"))
    return undefined;
  for (const key of strings(alternatives[0].required).filter(safeKey)) {
    const choices = alternatives.map((alternative) => {
      if (!strings(alternative.required).includes(key)) return undefined;
      const values = choicesOf(flatten(root, own(alternative.properties, key), depth + 1));
      if (values?.length !== 1 || !["string", "boolean", "number"].includes(typeof values[0]))
        return undefined;
      return {
        value: values[0],
        description:
          typeof alternative.description === "string" ? alternative.description : undefined,
      };
    });
    if (
      choices.every((choice) => choice !== undefined) &&
      new Set(choices.map((choice) => choice.value)).size === choices.length
    ) {
      return { key, choices };
    }
  }
  return undefined;
}

function matchesCondition(root: Schema, raw: unknown, value: unknown, depth: number): boolean {
  if (typeof raw === "boolean") return raw;
  if (depth > 22 || !isSourceDraft(raw)) return false;
  const condition = flatten(root, raw, depth, value);
  const types = typeof condition.type === "string" ? [condition.type] : strings(condition.type);
  if (types.length && !types.some((type) => matchesType(value, type))) return false;
  if (choicesOf(condition)?.every((choice) => !sameJson(choice, value))) return false;
  if (
    strings(condition.required).some((key) => !isSourceDraft(value) || !Object.hasOwn(value, key))
  )
    return false;
  return Object.entries(properties(condition)).every(
    ([key, test]) =>
      !isSourceDraft(value) ||
      !Object.hasOwn(value, key) ||
      matchesCondition(root, test, value[key], depth + 1),
  );
}

function flatten(
  root: Schema,
  raw: unknown,
  depth: number,
  value?: unknown,
  conditions?: string[],
): Schema {
  if (!isSourceDraft(raw) || depth > 22) return {};
  const { $ref, allOf, if: predicate, then, else: otherwise, dependentRequired, ...schema } = raw;
  const reference =
    $ref === "#"
      ? root
      : typeof $ref === "string" && $ref.startsWith("#/")
        ? getSourceValue(
            root,
            $ref
              .slice(2)
              .split("/")
              .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~")),
          )
        : undefined;
  const inherited = flatten(root, reference, depth + 1, value, conditions);
  let result = schemas(allOf).reduce(
    (merged, part) => combine(merged, flatten(root, part, depth + 1, value, conditions)),
    combine(inherited, schema),
  );
  if (predicate !== undefined) {
    const match = matchesCondition(root, predicate, value, depth + 1);
    conditions?.push(match ? "then" : "else");
    result = combine(result, flatten(root, match ? then : otherwise, depth + 1, value, conditions));
  }
  if (isSourceDraft(dependentRequired)) {
    const dependencies = Object.keys(dependentRequired).filter(
      (key) => isSourceDraft(value) && Object.hasOwn(value, key),
    );
    conditions?.push(JSON.stringify(dependencies));
    if (dependencies.length)
      result = combine(result, {
        required: dependencies.flatMap((key) => strings(dependentRequired[key])),
      });
  }
  return result;
}

/** Resolve enough of the schema for controls, keeping the backend as the validator. */
function selectSchema(
  root: Schema,
  raw: unknown,
  value: unknown,
  depth = 0,
  conditions?: string[],
): Selection {
  const flattened = flatten(root, raw, depth, value, conditions);
  const { anyOf, oneOf, ...base } = flattened;
  const alternatives = schemas(oneOf ?? anyOf).map((part) =>
    flatten(root, part, depth + 1, value, conditions),
  );
  if (!alternatives.length) {
    const types = strings(base.type);
    const kind =
      kindOf(base) ??
      types.find((type) => type !== "null" && value !== undefined && matchesType(value, type)) ??
      types.find((type) => type !== "null") ??
      types[0];
    const choices = choicesOf(base);
    return {
      schema: base,
      kind,
      nullable:
        (kind === "null" || types.includes("null") || kind === undefined) &&
        (!choices || choices.includes(null)),
    };
  }
  const variants = alternatives.filter((part) => kindOf(part) !== "null");
  const branches = discriminator(root, variants, depth);
  const branchIndex =
    branches?.choices.findIndex((choice) => sameJson(choice.value, own(value, branches.key))) ?? -1;
  const current =
    branchIndex >= 0
      ? variants[branchIndex]
      : variants.find(
          (part) =>
            value !== undefined &&
            matchesType(value, kindOf(part)) &&
            (choicesOf(part)?.some((choice) => sameJson(choice, value)) ?? true),
        );
  const commonKind = kindOf(variants[0] ?? {});
  const sameKind = commonKind && variants.every((part) => kindOf(part) === commonKind);
  // A union of strings may permit both a special empty value and a constrained string.
  const looseScalar =
    sameKind &&
    variants.length > 1 &&
    commonKind !== "object" &&
    !variants.every((part) => choicesOf(part) !== undefined);
  const allChoices =
    sameKind && variants.length > 1 && variants.every((part) => choicesOf(part) !== undefined)
      ? { type: commonKind, enum: variants.flatMap((part) => choicesOf(part) ?? []) }
      : undefined;
  const oneDate =
    looseScalar && commonKind === "string"
      ? variants.find((part) => schemaDialogDateKind(part) !== undefined)
      : undefined;
  const dateAllowsEmpty =
    !!oneDate &&
    variants.every(
      (part) => part === oneDate || (choicesOf(part)?.length === 1 && choicesOf(part)?.[0] === ""),
    );
  const option =
    allChoices ??
    (dateAllowsEmpty ? oneDate : undefined) ??
    (looseScalar ? { type: commonKind } : (current ?? variants[0] ?? alternatives[0]));
  const resolved = selectSchema(root, option, value, depth + 1, conditions);
  const schema = combine(resolved.schema, base);
  const nullOption = alternatives.some((part) => kindOf(part) === "null");
  const nullable =
    (resolved.nullable || nullOption) && (!choicesOf(base) || choicesOf(base)!.includes(null));
  return {
    schema,
    kind: kindOf(base) ?? resolved.kind,
    nullable,
    dateAllowsEmpty,
    branches: branches ?? resolved.branches,
  };
}

function timestampKind(schema: Schema, path: readonly string[]) {
  if (
    schema.format === "date-time" ||
    (path.length === 1 && ["createdAt", "updatedAt", "retiredAt"].includes(path[0]))
  )
    return "date-time";
  return schema.format;
}

function scaffold(root: Schema, raw: unknown, path: string[], now: string, depth = 0): unknown {
  if (depth > 12) return undefined;
  const { schema, kind, nullable } = selectSchema(root, raw, undefined, depth);
  if (Object.hasOwn(schema, "default")) return structuredClone(schema.default);
  const choices = choicesOf(schema)?.filter((value) =>
    value === null ? nullable : matchesType(value, kind),
  );
  if (choices?.length === 1) return structuredClone(choices[0]);
  if (nullable && kind !== undefined) return null;
  if (choices) return undefined;
  switch (kind) {
    case "object":
      return Object.fromEntries(
        Object.entries(properties(schema))
          .filter(([key]) => safeKey(key))
          .flatMap(([key, child]) => {
            const required = strings(schema.required).includes(key);
            if (!required && !Object.hasOwn(flatten(root, child, depth + 1), "default")) return [];
            const value = scaffold(root, child, [...path, key], now, depth + 1);
            return value === undefined ? [] : [[key, value]];
          }),
      );
    case "array":
      return [];
    case "boolean":
      return undefined;
    case "string":
      return timestampKind(schema, path) === "date-time"
        ? now
        : schema.minLength || schema.pattern
          ? undefined
          : "";
    default:
      return undefined;
  }
}

export function newSourceDraft(
  schema: Schema,
  now = new Date().toISOString(),
  generateId: () => string = createUuid,
): SourceDraft {
  const value = scaffold(schema, schema, [], now);
  const draft = sourceInputValue(schema, isSourceDraft(value) ? value : {});
  const root = selectSchema(schema, schema, draft).schema;
  const id = selectSchema(schema, own(root.properties, "id"), draft.id);
  if (
    own(schema["x-studio"], "generateId") === true &&
    id.kind === "string" &&
    !choicesOf(id.schema) &&
    (draft.id === undefined || draft.id === "")
  )
    draft.id = generateId();
  return draft;
}

function managedPaths(schema: Schema): string[] {
  return strings(own(schema["x-studio"], "managedPaths")).filter((path) =>
    path.split(".").every(safeKey),
  );
}

/** Canonical server values never enter an editable field or its JSON buffer. */
export function sourceInputValue(schema: Schema, value: SourceDraft): SourceDraft {
  return managedPaths(schema).reduce(
    (draft, path) => setSourceValue(draft, path.split("."), undefined),
    { ...value },
  );
}

export function firstManagedSourceField(schema: Schema, value: SourceDraft): string | undefined {
  return managedPaths(schema).find((path) => getSourceValue(value, path.split(".")) !== undefined);
}

function metadataPaths(schema: Schema): string[] {
  const managed = new Set(managedPaths(schema));
  return [
    ...new Set(["id", "createdAt", ...strings(own(schema["x-studio"], "immutablePaths"))]),
  ].filter((path) => !managed.has(path));
}

export function firstImmutableSourceChange(
  schema: Schema,
  original: SourceDraft,
  draft: SourceDraft,
): string | undefined {
  return metadataPaths(schema).find(
    (path) =>
      !sameJson(getSourceValue(original, path.split(".")), getSourceValue(draft, path.split("."))),
  );
}

function targetAt(root: Schema, path: string[]): SourceTarget | undefined {
  const targets = own(root["x-studio"], "targets");
  const full = own(targets, path.join("."));
  const target =
    full ?? (path[0] === "relations" ? own(targets, path.slice(1).join(".")) : undefined);
  if (
    !isSourceDraft(target) ||
    typeof target.type !== "string" ||
    (target.cardinality !== "many" && target.cardinality !== "one")
  )
    return undefined;
  const targetTypes = strings(target.targetTypes);
  return {
    type: target.type,
    ...(targetTypes.length ? { targetTypes } : {}),
    cardinality: target.cardinality,
    ids: strings(target.ids),
    truncated: target.truncated === true,
  };
}

function describe(
  root: Schema,
  raw: unknown,
  draft: SourceDraft,
  path: string[],
  required: boolean,
  paths: string[],
  activeConditions: [string[], string[]][],
  depth = 0,
): SourceField {
  const value = getSourceValue(draft, path);
  const conditions: string[] = [];
  const selected = selectSchema(root, raw, value, depth, conditions);
  if (conditions.length) activeConditions.push([path, conditions]);
  const immutable = paths.some(
    (at) => path.join(".") === at || path.join(".").startsWith(`${at}.`),
  );
  const reason = own(own(root["x-studio"], "immutableReason"), path.join("."));
  const target = targetAt(root, path);
  const values = choicesOf(selected.schema)?.filter((choice) =>
    choice === null ? selected.nullable : matchesType(choice, selected.kind),
  );
  const inputDefaults = own(root["x-studio"], "inputDefaults");
  const defaulted = isSourceDraft(inputDefaults) && Object.hasOwn(inputDefaults, path.join("."));
  const field: SourceField = {
    path,
    schema: { ...selected.schema, format: timestampKind(selected.schema, path) },
    kind: selected.kind,
    dateAllowsEmpty: selected.dateAllowsEmpty,
    value,
    required: required && !defaulted,
    immutable,
    immutableReason: typeof reason === "string" ? reason : undefined,
    nullable: selected.nullable,
    choices: values,
    target,
  };
  if (selected.kind !== "object" || depth > 10 || !Object.keys(properties(selected.schema)).length)
    return field;
  const keys = new Set([
    ...Object.keys(properties(selected.schema)),
    ...strings(selected.schema.required),
  ]);
  field.children = [...keys].filter(safeKey).flatMap((key) => {
    const childPath = [...path, key];
    if (managedPaths(root).includes(childPath.join("."))) return [];
    const childRequired = strings(selected.schema.required).includes(key);
    const branch = selected.branches?.key === key ? selected.branches.choices : undefined;
    const typedTarget = targetAt(root, childPath);
    if (
      !childRequired &&
      !branch &&
      !typedTarget &&
      getSourceValue(draft, childPath) === undefined &&
      !paths.some((at) => at === childPath.join(".") || at.startsWith(`${childPath.join(".")}.`))
    )
      return [];
    const child = describe(
      root,
      own(selected.schema.properties, key),
      draft,
      childPath,
      childRequired,
      paths,
      activeConditions,
      depth + 1,
    );
    return [
      {
        ...child,
        branches: branch,
        choices: branch?.map((option) => option.value) ?? child.choices,
      },
    ];
  });
  return field;
}
export function describeSourceFields(schema: Schema, draft: SourceDraft): SourceField[] {
  return describeSourceForm(schema, draft).fields;
}

export function describeSourceForm(
  schema: Schema,
  draft: SourceDraft,
): { fields: SourceField[]; conditionState: string } {
  const activeConditions: [string[], string[]][] = [];
  const root = describe(schema, schema, draft, [], true, metadataPaths(schema), activeConditions);
  return { fields: root.children ?? [], conditionState: JSON.stringify(activeConditions) };
}

/**
 * Describe one array item against the root schema. Object items carry every
 * declared subfield (a table template), scalar items carry no children.
 * Returns undefined when the items schema cannot be resolved unambiguously,
 * so callers can fall back to a raw JSON editor.
 */
export function describeSourceArrayItems(
  schema: Schema,
  draft: SourceDraft,
  field: SourceField,
): SourceField | undefined {
  const raw = own(field.schema, "items");
  if (!isSourceDraft(raw)) return undefined;
  const sample = Array.isArray(field.value) ? field.value[0] : undefined;
  const flattened = flatten(schema, raw, 0, sample);
  const alternatives = schemas(own(flattened, "oneOf") ?? own(flattened, "anyOf"))
    .map((part) => flatten(schema, part, 1, sample))
    .filter((part) => kindOf(part) !== "null");
  if (alternatives.length > 1) {
    const kinds = new Set(alternatives.map((part) => kindOf(part)));
    const [kind] = [...kinds];
    if (kinds.size !== 1 || kind === undefined) return undefined;
    if (kind === "object") {
      const signatures = new Set(
        alternatives.map((part) => Object.keys(properties(part)).sort().join("\u0000")),
      );
      if (signatures.size !== 1 || discriminator(schema, alternatives, 0)) return undefined;
    }
  }
  const selection = selectSchema(schema, raw, sample);
  const templatePath = [...field.path, "0"];
  if (selection.kind !== "object" || !Object.keys(properties(selection.schema)).length)
    return describe(schema, raw, draft, templatePath, true, [], [], 0);
  let templateDraft = draft;
  if (sample === undefined || !Array.isArray(field.value)) {
    const scaffolded = scaffold(schema, raw, templatePath, new Date().toISOString());
    templateDraft = setSourceValue(draft, field.path, [
      isSourceDraft(scaffolded) ? scaffolded : {},
    ]);
  }
  const item = describe(schema, raw, templateDraft, templatePath, true, [], [], 0);
  const keys = [
    ...new Set([
      ...Object.keys(properties(selection.schema)),
      ...strings(selection.schema.required),
    ]),
  ];
  item.children = keys
    .filter(safeKey)
    .map((key) =>
      describe(
        schema,
        own(selection.schema.properties, key),
        templateDraft,
        [...templatePath, key],
        strings(selection.schema.required).includes(key),
        [],
        [],
        1,
      ),
    );
  return item;
}

export function scaffoldSourceArrayItem(
  schema: Schema,
  field: SourceField,
  index: number,
  now = new Date().toISOString(),
): unknown {
  const raw = own(field.schema, "items");
  if (!isSourceDraft(raw)) return undefined;
  const value = scaffold(schema, raw, [...field.path, String(index)], now);
  if (value !== undefined) return value;
  const selection = selectSchema(schema, raw, undefined);
  const choices = choicesOf(selection.schema)?.filter((choice) =>
    choice === null ? selection.nullable : matchesType(choice, selection.kind),
  );
  const choice = choices?.find((item) => item !== null) ?? choices?.[0];
  if (choice !== undefined) return structuredClone(choice);
  return selection.kind === "boolean" ? true : undefined;
}

export function enableSourceGroup(
  draft: SourceDraft,
  root: Schema,
  field: SourceField,
  now = new Date().toISOString(),
): SourceDraft {
  return setSourceValue(draft, field.path, scaffold(root, field.schema, field.path, now) ?? {});
}

export function selectSourceBranch(
  draft: SourceDraft,
  root: Schema,
  field: SourceField,
  value: unknown,
  now = new Date().toISOString(),
): SourceDraft {
  const revised = setSourceValue(draft, field.path, value);
  if (!field.branches?.some((branch) => sameJson(branch.value, value))) return revised;
  // Fill newly required values while leaving the rest of the draft as the author wrote it.
  const fill = (current: SourceDraft, fields: SourceField[]): SourceDraft => {
    for (const child of fields) {
      const existing = getSourceValue(current, child.path);
      if (existing === undefined && child.required) {
        const fallback =
          child.nullable && !Object.hasOwn(child.schema, "default")
            ? null
            : scaffold(root, child.schema, child.path, now);
        if (fallback !== undefined) current = setSourceValue(current, child.path, fallback);
      }
      if (isSourceDraft(getSourceValue(current, child.path)) && child.children)
        current = fill(current, child.children);
    }
    return current;
  };
  return fill(revised, describeSourceFields(root, revised));
}
