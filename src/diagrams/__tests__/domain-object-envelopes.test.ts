import assert from "node:assert/strict";
import test from "node:test";
import { Validator } from "@cfworker/json-schema";
import {
  domainObjectJsonSchema,
  validateDomainObject,
} from "../../subsystems/domain-objects/schema.ts";
import type { SourceTypeProfile } from "../../subsystems/domain-objects/storage.ts";
import { composeModelProfile } from "../composition.js";
import { ProfileRegistry } from "../profiles.js";

const registry = new ProfileRegistry();
const profile = composeModelProfile(
  { profile: { id: "universal", version: "1.0.0" } },
  registry.list(),
);
const base = { id: "concept", type: "universal:concept", label: "Concept", properties: {} };
const port = {
  id: "related",
  label: "Related",
  direction: "both",
  property: "related",
  edgeTypes: ["universal:relates"],
};

test("strict semantic port schemas match runtime bounds and exclude presentation", () => {
  const validate = (object: unknown) =>
    validateDomainObject("entity", object as typeof base, profile);
  const schema = new Validator(domainObjectJsonSchema("entity", base.type, profile));
  const valid = { ...base, ports: [port] };
  assert.deepEqual(validate(valid), valid);
  assert.equal(schema.validate(valid).valid, true);
  for (const invalidPort of [
    { ...port, label: "" },
    { ...port, label: "  " },
    { ...port, property: "../related" },
    { ...port, edgeTypes: ["universal:relates", "universal:relates"] },
    { ...port, edgeTypes: Array.from({ length: 129 }, (_, index) => `universal:edge${index}`) },
    { ...port, side: "right" },
    { ...port, offset: 0.2 },
  ]) {
    const invalid = { ...base, ports: [invalidPort] };
    assert.throws(() => validate(invalid));
    assert.equal(schema.validate(invalid).valid, false);
  }
  assert.throws(() => validate({ ...base, ports: [port, { ...port, label: "Another name" }] }));
  assert.throws(() =>
    validate({
      ...base,
      ports: Array.from({ length: 65 }, (_, index) => ({ ...port, id: `port${index}` })),
    }),
  );
});

test("flex envelopes enforce safe versions, timestamps, names and payload bounds", () => {
  const card = {
    type: "acceptance",
    card: { done: true },
    schemaVersion: 1,
    updatedAt: "2026-01-01T12:00:00+01:00",
  };
  const schema = new Validator(domainObjectJsonSchema("entity", base.type, profile));
  assert.deepEqual(validateDomainObject("entity", { ...base, flex: [card] }, profile).flex, [card]);
  for (const invalidCard of [
    { ...card, type: " acceptance" },
    { ...card, type: "acceptance " },
    { ...card, type: "constructor" },
    { ...card, type: "__proto__" },
    { ...card, updatedAt: "yesterday" },
    { ...card, schemaVersion: Number.MAX_SAFE_INTEGER + 1 },
    { ...card, schemaVersion: 0.5 },
  ]) {
    const invalid = { ...base, flex: [invalidCard] };
    assert.throws(() => validateDomainObject("entity", invalid, profile));
    assert.equal(schema.validate(invalid).valid, false);
  }
  assert.throws(() =>
    validateDomainObject(
      "entity",
      { ...base, flex: [{ type: "large", card: { text: "x".repeat(262_144) } }] },
      profile,
    ),
  );
});

test("qualified relationship identities preserve independently bounded system and type IDs", () => {
  const system = "s".repeat(96),
    localEdge = "e".repeat(96);
  const custom: SourceTypeProfile = {
    id: system,
    nodeTypes: [{ id: "concept", systemId: system, localTypeId: "concept", properties: {} }],
    edgeTypes: [{ id: localEdge, systemId: system, localTypeId: localEdge, properties: {} }],
  };
  const object = { ...base, type: "concept", ports: [{ ...port, edgeTypes: [localEdge] }] };
  const normalized = validateDomainObject("entity", object, custom);
  assert.equal(normalized.ports[0]!.edgeTypes[0], `${system}:${localEdge}`);
  assert.equal(normalized.ports[0]!.edgeTypes[0]!.length, 193);
  assert.equal(
    new Validator(domainObjectJsonSchema("entity", normalized.type, custom)).validate(normalized)
      .valid,
    true,
  );
});
