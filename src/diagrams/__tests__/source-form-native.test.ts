import assert from "node:assert/strict";
import test from "node:test";
import { isValidId } from "../../lib/base-schema.ts";
import { formatDialogDate, parseDialogDate } from "../client/dialog-date.js";
import * as propertyConstraints from "../client/property-constraints-ui.js";
import {
  checkRequired,
  readSourceDateField,
  shiftSourceArrayDrafts,
} from "../client/source-form.js";
import {
  describeSourceArrayItems,
  describeSourceFields,
  firstImmutableSourceChange,
  firstManagedSourceField,
  getSourceValue,
  newSourceDraft,
  type SourceDraft,
  type SourceField,
  scaffoldSourceArrayItem,
  setSourceValue,
  sourceFieldRequiresValue,
  sourceInputValue,
} from "../client/source-form-schema.js";
import { sourceSchema } from "../dot-local/native.js";
import { sourceFieldGuidance, sourceSchemaForCreation } from "../dot-local/source-guidance.js";

const calendarFields: SourceDraft = {
  type: "object",
  required: ["requiredDate", "nullableDate", "reviewDate", "timestamp"],
  properties: {
    optionalDate: { type: "string", format: "date" },
    requiredDate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    nullableDate: { type: ["string", "null"], format: "date" },
    reviewDate: {
      anyOf: [
        { type: "string", const: "" },
        { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      ],
    },
    timestamp: { type: "string", format: "date-time" },
  },
};
const calendarDraft = {
  optionalDate: "2024-02-29",
  requiredDate: "2024-02-29",
  nullableDate: "2024-02-29",
  reviewDate: "",
  timestamp: "2026-12-08t07:01:00.123456z",
};
function calendarField(key: keyof typeof calendarDraft): SourceField {
  const field = describeSourceFields(calendarFields, calendarDraft).find(
    (field) => field.path[0] === key,
  );
  assert(field);
  return field;
}

test("a pattern-only source calendar date rejects impossible days", () => {
  assert.ok(checkRequired(calendarField("requiredDate"), "2026-02-29"));
});

test("clearing an optional source date omits the payload key", () => {
  const field = calendarField("optionalDate");
  const change = readSourceDateField(field, "");
  assert("value" in change);
  const draft = setSourceValue(calendarDraft, field.path, change.value);
  assert(!Object.hasOwn(sourceInputValue(calendarFields, draft), "optionalDate"));
});

test("clearing a required nullable source date writes null", () => {
  const field = calendarField("nullableDate");
  const change = readSourceDateField(field, "");
  assert("value" in change);
  const draft = setSourceValue(calendarDraft, field.path, change.value);
  assert.equal(sourceInputValue(calendarFields, draft).nullableDate, null);
});

test("the empty sentinel in a date union remains editable as a date", () => {
  const field = calendarField("reviewDate");
  assert.deepEqual(readSourceDateField(field, ""), { value: "" });
  assert.deepEqual(readSourceDateField(field, "25.12.2026"), { value: "2026-12-25" });
});

test("a malformed source date edit does not supply a replacement draft value", () => {
  const change = readSourceDateField(calendarField("optionalDate"), "31.04.2026");
  assert("message" in change);
});

test("a displayed source timestamp converts to the original ISO payload", () => {
  const field = calendarField("timestamp");
  const display = formatDialogDate(calendarDraft.timestamp);
  assert.equal(display, "08.12.2026t07:01:00.123456z");
  const change = readSourceDateField(field, display);
  assert("value" in change);
  const draft = setSourceValue(calendarDraft, field.path, change.value);
  assert.deepEqual(sourceInputValue(calendarFields, draft), calendarDraft);
});

test("opening and saving a leap day preserves the exact ISO value", () => {
  const stored = "2000-02-29";
  const display = formatDialogDate(stored);
  assert.equal(display, "29.02.2000");
  assert.deepEqual(parseDialogDate(display, "date"), { kind: "value", value: stored });
});

test("date inputs distinguish blank from malformed values", () => {
  assert.deepEqual(parseDialogDate("", "date"), { kind: "blank" });
  for (const input of [" ", "29.02.1900", "31.04.2026", "1.02.2026", "2026-02-01", "01.02.2026\n"])
    assert.deepEqual(parseDialogDate(input, "date"), { kind: "invalid" }, input);
});

test("a string property declared as a date uses the calendar date format", () => {
  const property = { type: "string", label: "Due date", format: "date" } as const;
  assert.equal(propertyConstraints.propertyDialogDateKind(property), "date");
});

test("a string property declared as a date-time uses the timestamp format", () => {
  const property = { type: "string", label: "Updated at", format: "date-time" } as const;
  assert.equal(propertyConstraints.propertyDialogDateKind(property), "date-time");
});

test("date enum options use the declared calendar date format", () => {
  assert.equal(
    propertyConstraints.propertyDialogDateKind({
      type: "enum",
      label: "Release date",
      format: "date",
      options: ["2024-02-29"],
    }),
    "date",
  );
});

test("properties without a declared date format do not use date formatting", () => {
  const properties = [
    { type: "string", label: "Website", format: "uri" },
    { type: "string", label: "Target", format: "object-reference" },
    { type: "number", label: "Count" },
    { type: "string", label: "2024-02-29", default: "2024-02-29" },
  ] as const;
  for (const property of properties) {
    assert.equal(propertyConstraints.propertyDialogDateKind(property), undefined, property.label);
  }
});

test("an element property timestamp preserves the original offset and fractional precision", () => {
  const stored = "2026-12-08T00:20:00.123456+05:30";
  const display = formatDialogDate(stored);
  assert.equal(display, "08.12.2026T00:20:00.123456+05:30");
  assert.deepEqual(propertyConstraints.readPropertyDialogDate(display, "date-time"), {
    kind: "value",
    value: stored,
  });
});

test("timestamp inputs reject missing offsets, invalid calendar dates, and invalid clock times", () => {
  for (const input of ["08.12.2026T00:20:00", "29.02.2026T00:20:00Z", "08.12.2026T24:00:00Z"])
    assert.deepEqual(parseDialogDate(input, "date-time"), { kind: "invalid" }, input);
});

test("inspector property dates distinguish explicit clear from malformed text", () => {
  assert.deepEqual(propertyConstraints.readPropertyDialogDate("31.04.2026", "date"), {
    kind: "invalid",
  });
  assert.deepEqual(propertyConstraints.readPropertyDialogDate("", "date"), { kind: "blank" });
});

test("removing an array row preserves each surviving input and error regardless of edit order", () => {
  const third = { input: "third raw", message: "third error", baseline: { value: "third" } };
  const second = { input: "second raw", message: "second error", baseline: { value: "second" } };
  const first = { input: "removed raw", message: "removed error" };
  const other = { input: "other raw", message: "other error" };
  const drafts = new Map([
    ["plan.rows.2.dates.0", third],
    ["plan.rows.1.dates.0", second],
    ["plan.rows.0.dates.0", first],
    ["plan.rowsElsewhere.1.dates.0", other],
    ["plan.rows.metadata", other],
    ["plan.notes", other],
  ]);
  shiftSourceArrayDrafts(drafts, "plan.rows", 0);
  assert.deepEqual(
    drafts,
    new Map([
      ["plan.rows.0.dates.0", second],
      ["plan.rows.1.dates.0", third],
      ["plan.rowsElsewhere.1.dates.0", other],
      ["plan.rows.metadata", other],
      ["plan.notes", other],
    ]),
  );
});

const now = "2026-11-30T12:00:00.000Z";
function nativeSchema(type = "project"): SourceDraft {
  const schema = sourceSchema(type);
  return sourceSchemaForCreation({ ...schema, "x-studio": sourceFieldGuidance(type, schema) });
}

test("native creation drafts show a unique valid generated ID and omit managed timestamps", () => {
  const schema = nativeSchema(),
    before = structuredClone(schema),
    ids = new Set<string>();
  for (let count = 0; count < 20; count++) {
    const draft = newSourceDraft(schema, now);
    assert.equal(typeof draft.id, "string");
    assert(isValidId(draft.id as string));
    assert.match(
      draft.id as string,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    ids.add(draft.id as string);
    assert.equal(Object.hasOwn(draft, "createdAt"), false);
    assert.equal(Object.hasOwn(draft, "updatedAt"), false);
    assert.equal(
      draft.retiredAt,
      null,
      "Leaving retirement blank retains the schema-valid active state.",
    );
  }
  assert.equal(ids.size, 20);
  assert.deepEqual(schema, before);
});

test("Required markers represent schema-required values, not nullable JSON keys", () => {
  const schema = nativeSchema(),
    fields = describeSourceFields(schema, newSourceDraft(schema, now));
  const id = fields.find((field) => field.path.join(".") === "id")!;
  const retired = fields.find((field) => field.path.join(".") === "retiredAt")!;
  assert(id);
  assert(retired);
  assert.equal(sourceFieldRequiresValue(id), true);
  assert((schema.required as string[]).includes("retiredAt"), "The stored schema is unchanged.");
  assert.equal(
    retired.required,
    false,
    "The native write contract supplies null when this input is omitted.",
  );
  assert.equal(retired.nullable, true);
  assert.equal(sourceFieldRequiresValue(retired), false);
  assert.equal(
    fields.some((field) => ["createdAt", "updatedAt"].includes(field.path.join("."))),
    false,
  );
  const custom = describeSourceFields(
    {
      type: "object",
      required: ["required"],
      properties: {
        required: { type: "string" },
        optional: { type: "string" },
        nullable: { type: ["string", "null"] },
      },
    },
    { required: "", optional: "", nullable: null },
  );
  assert.deepEqual(
    custom.filter(sourceFieldRequiresValue).map((field) => field.path.join(".")),
    ["required"],
  );
  const omitted = describeSourceFields(schema, { id: "omitted-retirement" }).find(
    (field) => field.path.join(".") === "retiredAt",
  )!;
  assert(omitted);
  assert.equal(omitted.required, false);
  assert.equal(omitted.value, undefined);
});

test("typed dependency targets propagate targetTypes and keep object entries intact", () => {
  const schema: SourceDraft = {
    type: "object",
    properties: {
      relations: {
        type: "object",
        properties: {
          dependencies: {
            type: "array",
            items: {
              type: "object",
              required: ["targetType", "targetId"],
              properties: {
                targetType: {
                  type: "string",
                  enum: ["work_item", "planning_milestone", "planning_sync_point"],
                },
                targetId: { type: "string" },
                type: { type: "string", enum: ["FS", "SS", "FF", "SF"] },
                lagDays: { type: "integer" },
              },
            },
          },
        },
      },
    },
    "x-studio": {
      targets: {
        "relations.dependencies": {
          type: "work_item",
          targetTypes: ["work_item", "planning_milestone", "planning_sync_point"],
          cardinality: "many",
          ids: ["w-1", "m-1"],
          truncated: false,
        },
      },
    },
  };
  const entry = { targetType: "planning_milestone", targetId: "m-1", type: "FS", lagDays: 5 };
  const draft = { relations: { dependencies: [entry] } };
  const relations = describeSourceFields(schema, draft).find(
    (candidate) => candidate.path.join(".") === "relations",
  );
  const field = relations?.children?.find(
    (candidate) => candidate.path.join(".") === "relations.dependencies",
  );
  assert(field);
  assert.deepEqual(field.target?.targetTypes, [
    "work_item",
    "planning_milestone",
    "planning_sync_point",
  ]);
  assert.deepEqual(field.value, [entry]);
  const template = describeSourceArrayItems(schema, draft, field);
  assert(template?.children?.some((child) => child.path.at(-1) === "lagDays"));
  assert(template?.children?.some((child) => child.path.at(-1) === "targetType"));
});

test("editable source JSON excludes only managed header fields and leaves authored nested timestamps intact", () => {
  const schema = nativeSchema(),
    stored = {
      id: "source",
      createdAt: now,
      updatedAt: now,
      retiredAt: null,
      metadata: { createdAt: "authored metadata" },
      reviews: [{ createdAt: "evidence timestamp" }],
    };
  const input = sourceInputValue(schema, stored);
  assert.deepEqual(input, {
    id: "source",
    retiredAt: null,
    metadata: stored.metadata,
    reviews: stored.reviews,
  });
  assert.equal(stored.createdAt, now);
  assert.equal(stored.updatedAt, now);
  assert.equal(firstManagedSourceField(schema, input), undefined);
  assert.equal(firstManagedSourceField(schema, { ...input, createdAt: null }), "createdAt");
  assert.equal(firstManagedSourceField(schema, { ...input, updatedAt: now }), "updatedAt");
  assert.equal(
    firstImmutableSourceChange(schema, stored, input),
    undefined,
    "Omitting internal fields is not an identity change.",
  );
  assert.equal(firstImmutableSourceChange(schema, stored, { ...input, id: "renamed" }), "id");
});

test("ID generation preserves explicit schema defaults and constants, and is scoped to opted-in native forms", () => {
  const generated = () => "11111111-2222-4333-8444-555555555555";
  const schema = {
    type: "object",
    required: ["id"],
    properties: { id: { type: "string", minLength: 1 } },
    "x-studio": { generateId: true },
  };
  assert.equal(newSourceDraft(schema, now, generated).id, generated());
  assert.equal(
    newSourceDraft(
      { ...schema, properties: { id: { type: "string", default: "provided-id" } } },
      now,
      generated,
    ).id,
    "provided-id",
  );
  assert.equal(
    newSourceDraft(
      { ...schema, properties: { id: { type: "string", const: "fixed-id" } } },
      now,
      generated,
    ).id,
    "fixed-id",
  );
  assert.equal(newSourceDraft({ ...schema, "x-studio": {} }, now, generated).id, undefined);
});

function bareField(overrides: Partial<SourceField>): SourceField {
  return {
    path: ["value"],
    schema: {},
    required: true,
    immutable: false,
    nullable: false,
    value: undefined,
    ...overrides,
  };
}

test("required nullable fields accept a blank value while required non-nullable fields do not", () => {
  assert.equal(checkRequired(bareField({ nullable: true }), undefined), undefined);
  assert.equal(checkRequired(bareField({}), undefined), "Enter a value.");
  assert.equal(checkRequired(bareField({ required: false, nullable: true }), undefined), undefined);
  assert.equal(checkRequired(bareField({ nullable: true }), null), undefined);
});

test("source values address array elements by numeric path segments", () => {
  const draft: SourceDraft = { items: [{ text: "a" }, { text: "b" }], tags: ["x"] };
  assert.equal(getSourceValue(draft, ["items", "1", "text"]), "b");
  assert.equal(getSourceValue(draft, ["tags", "0"]), "x");
  assert.equal(getSourceValue(draft, ["items", "5", "text"]), undefined);
  const updated = setSourceValue(draft, ["items", "0", "text"], "z");
  assert.deepEqual(updated, { items: [{ text: "z" }, { text: "b" }], tags: ["x"] });
  assert.deepEqual(draft, { items: [{ text: "a" }, { text: "b" }], tags: ["x"] });
  assert.deepEqual(setSourceValue(draft, ["items", "2", "text"], "c"), {
    items: [{ text: "a" }, { text: "b" }, { text: "c" }],
    tags: ["x"],
  });
  assert.deepEqual(setSourceValue({}, ["items", "0", "text"], "first"), {
    items: [{ text: "first" }],
  });
  assert.deepEqual(setSourceValue(draft, ["tags", "0"], "y"), {
    items: [{ text: "a" }, { text: "b" }],
    tags: ["y"],
  });
});

test("array item fields describe object, scalar, $ref, and ambiguous item schemas", () => {
  const schema: SourceDraft = {
    type: "object",
    required: ["items", "tags"],
    properties: {
      items: {
        type: "array",
        minItems: 1,
        maxItems: 2,
        items: {
          type: "object",
          required: ["text"],
          properties: { text: { type: "string", minLength: 1 }, note: { type: "string" } },
        },
      },
      tags: { type: "array", items: { type: "string" } },
    },
  };
  const draft: SourceDraft = { items: [{ text: "hi" }], tags: ["a"] };
  const fields = describeSourceFields(schema, draft);
  const items = fields.find((field) => field.path.join(".") === "items")!;
  const tags = fields.find((field) => field.path.join(".") === "tags")!;
  const itemTemplate = describeSourceArrayItems(schema, draft, items);
  assert.equal(itemTemplate?.kind, "object");
  assert.deepEqual(
    itemTemplate?.children?.map((child) => child.path.at(-1)),
    ["text", "note"],
  );
  assert.equal(
    itemTemplate?.children?.find((child) => child.path.at(-1) === "text")?.required,
    true,
  );
  assert.equal(
    itemTemplate?.children?.find((child) => child.path.at(-1) === "note")?.required,
    false,
  );
  const tagTemplate = describeSourceArrayItems(schema, draft, tags);
  assert.equal(tagTemplate?.kind, "string");
  assert.equal(tagTemplate?.required, true);
  assert.equal(tagTemplate?.children, undefined);
  assert.deepEqual(scaffoldSourceArrayItem(schema, items, 1, now), {});

  const emptyItems = describeSourceFields(schema, { items: [], tags: [] }).find(
    (field) => field.path.join(".") === "items",
  )!;
  assert.deepEqual(
    describeSourceArrayItems(schema, { items: [] }, emptyItems)?.children?.map((child) =>
      child.path.at(-1),
    ),
    ["text", "note"],
  );

  const refSchema: SourceDraft = {
    type: "object",
    required: ["items"],
    $defs: {
      Item: {
        type: "object",
        required: ["text"],
        properties: { text: { type: "string", minLength: 1 } },
      },
    },
    properties: { items: { type: "array", items: { $ref: "#/$defs/Item" } } },
  };
  const refField = describeSourceFields(refSchema, { items: [] }).find(
    (field) => field.path.join(".") === "items",
  )!;
  assert.deepEqual(
    describeSourceArrayItems(refSchema, { items: [] }, refField)?.children?.map((child) =>
      child.path.at(-1),
    ),
    ["text"],
  );

  const ambiguousSchema: SourceDraft = {
    type: "object",
    required: ["items"],
    properties: {
      items: {
        type: "array",
        items: {
          anyOf: [
            {
              type: "object",
              required: ["type", "id"],
              properties: { type: { const: "a" }, id: { type: "string" } },
            },
            {
              type: "object",
              required: ["type", "id"],
              properties: { type: { const: "b" }, id: { type: "string" } },
            },
          ],
        },
      },
    },
  };
  const ambiguousField = describeSourceFields(ambiguousSchema, { items: [] }).find(
    (field) => field.path.join(".") === "items",
  )!;
  assert.equal(describeSourceArrayItems(ambiguousSchema, { items: [] }, ambiguousField), undefined);
});

test("nullable object fields expose their child fields for the include toggle", () => {
  const schema: SourceDraft = {
    type: "object",
    required: ["meta"],
    properties: {
      meta: {
        anyOf: [
          {
            type: "object",
            required: ["label"],
            properties: { label: { type: "string" } },
          },
          { type: "null" },
        ],
      },
    },
  };
  const field = describeSourceFields(schema, { meta: null }).find(
    (item) => item.path.join(".") === "meta",
  )!;
  assert.equal(field.nullable, true);
  assert.deepEqual(
    field.children?.map((child) => child.path.at(-1)),
    ["label"],
  );
});

test("managed timestamps remain excluded from conditional native creation schemas", () => {
  const schema = nativeSchema("work_item"),
    draft = newSourceDraft(schema, now);
  const fields = describeSourceFields(schema, draft);
  assert.equal(
    fields.some((field) => ["createdAt", "updatedAt"].includes(field.path.join("."))),
    false,
  );
  assert.equal(Object.hasOwn(draft, "createdAt"), false);
  assert.equal(Object.hasOwn(draft, "updatedAt"), false);
  assert.equal(isValidId(draft.id as string), true);
});
