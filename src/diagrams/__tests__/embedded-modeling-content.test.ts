import assert from "node:assert/strict";
import test from "node:test";
import { typeIdentity } from "../../subsystems/data-type/modeling-context.ts";
import { objectReference } from "../../subsystems/object-reference-values.ts";
import { composeModelProfile } from "../composition.js";
import type { Entity, Properties } from "../contracts.js";
import { createDocument } from "../domain.js";
import { MODELED_EMBEDDED_KINDS } from "../embedded-content/catalog.js";
import type { EmbeddedContent, EmbeddedSection } from "../embedded-content/contracts.js";
import { MODELING_EMBEDDED_KINDS, modelingEmbeddedContent } from "../embedded-content/modeling.js";
import { ProfileRegistry } from "../profiles.js";

function fixture(primary = "class") {
  const registry = new ProfileRegistry(),
    initial = registry.get(primary);
  const profile = composeModelProfile(
    { profile: { id: initial.id, version: initial.version } },
    registry.list(),
  );
  const document = createDocument(
    { id: "embedded-models", name: "Embedded models", profileId: primary },
    profile,
  );
  const node = (id: string, canonical: string, properties: Properties = {}, label = id): Entity => {
    const type = profile.nodeTypes.find((type) => typeIdentity(profile, type) === canonical);
    assert(type, `Registered ${canonical} node type`);
    return (document.entities[id] = { id, type: type.id, label, properties });
  };
  let relation = 0;
  const edge = (
    canonical: string,
    sourceId: string,
    targetId: string,
    properties: Properties = {},
  ) => {
    const type = profile.edgeTypes.find((type) => typeIdentity(profile, type) === canonical);
    assert(type, `Registered ${canonical} relationship type`);
    const id = `edge-${++relation}`;
    return (document.relationships[id] = { id, type: type.id, sourceId, targetId, properties });
  };
  const preview = (id: string) => {
    const entity = document.entities[id]!;
    const type = profile.nodeTypes.find((type) => type.id === entity.type)!;
    const canonical = typeIdentity(profile, type),
      colon = canonical.indexOf(":");
    const before = structuredClone(document);
    const content = modelingEmbeddedContent({
      document,
      profile,
      entity,
      type,
      system: canonical.slice(0, colon),
      kind: canonical.slice(colon + 1),
    });
    assert.deepEqual(document, before, "Preview must not mutate canonical objects or views");
    return content;
  };
  return { profile, document, node, edge, preview };
}
function section<T extends EmbeddedSection["kind"]>(
  content: EmbeddedContent | undefined,
  kind: T,
  title: string,
): Extract<EmbeddedSection, { kind: T }> {
  const found = content?.sections.find(
    (item) => item.kind === kind && "title" in item && item.title === title,
  );
  assert(found, `Expected ${kind} section ${title}`);
  return found as Extract<EmbeddedSection, { kind: T }>;
}
const facts = (content: EmbeddedContent | undefined, title: string) =>
  Object.fromEntries(section(content, "facts", title).rows.map((row) => [row.label, row.value]));

test("classifier previews join canonical members outside the view and preserve parameter and return ownership", () => {
  const f = fixture();
  f.node("string", "data-type:scalar", {}, "Text");
  f.node("classifier", "class:classifier", { namespace: "example", classifierKind: "class" });
  f.node("base", "class:classifier");
  f.node("interface", "class:classifier", { classifierKind: "interface" });
  f.edge("class:generalizes", "classifier", "base");
  f.edge("class:realizes", "classifier", "interface");
  f.node("last", "class:property", { ordinal: 8, defaultExpression: '<img onerror="execute()">' });
  f.node("first", "class:property", {
    ordinal: 0,
    readOnly: true,
    nullable: true,
    lower: 0,
    upper: "*",
  });
  for (const id of ["last", "first"]) {
    f.edge("class:owns-property", "classifier", id);
    f.edge("class:property-type", id, "string");
  }
  f.node("inherited", "class:property", { ordinal: 0 });
  f.edge("class:owns-property", "base", "inherited");
  f.node(
    "method",
    "class:operation",
    { ordinal: 0, visibility: "protected", query: true },
    "lookup",
  );
  f.edge("class:owns-operation", "classifier", "method");
  for (const [id, ordinal, direction] of [
    ["z", 1, "in"],
    ["a", 0, "out"],
    ["result", 2, "return"],
  ] as const) {
    f.node(id, "class:parameter", { ordinal, direction });
    f.edge("class:has-parameter", "method", id);
    f.edge("class:parameter-type", id, "string");
  }
  const content = f.preview("classifier");
  assert.deepEqual(
    section(content, "table", "Properties").rows.map((row) => row[1]),
    ["first", "last"],
  );
  assert.equal(section(content, "table", "Properties").rows[0]![3], "0..*");
  assert.equal(section(content, "table", "Properties").rows[1]![5], '<img onerror="execute()">');
  assert.equal(
    section(content, "table", "Operations").rows[0]![1],
    "lookup(out a: Text, z: Text) → Text",
  );
  assert.deepEqual(facts(content, "Inheritance"), {
    "Base classifiers": "base",
    "Realized interfaces": "interface",
  });
  assert.equal(
    Object.keys(f.document.views.main!.nodes).length,
    0,
    "No member needs an occurrence to appear in the preview",
  );
  assert.deepEqual(
    section(f.preview("method"), "table", "Parameters and return").rows.map((row) => row[0]),
    ["out", "in", "return"],
  );
  assert.equal(f.preview("result"), undefined, "Parameters remain member rows");
});

test("unresolved and ambiguous type slots are disclosed without choosing a false target", () => {
  const f = fixture();
  f.node("property", "class:property");
  assert.equal(facts(f.preview("property"), "Property type").Type, "Unspecified");
  f.node("a", "data-type:scalar");
  f.node("b", "data-type:scalar");
  f.edge("class:property-type", "property", "a");
  f.edge("class:property-type", "property", "b");
  const content = f.preview("property");
  assert.match(facts(content, "Property type").Type!, /^Ambiguous: a, b$/);
  assert.ok(
    content?.sections.some(
      (item) => item.kind === "notice" && /Multiple property-type/.test(item.text),
    ),
  );
  delete f.document.entities.a;
  assert.match(facts(f.preview("property"), "Property type").Type!, /a \(unavailable\)/);
});

test("record fields distinguish required from nullable and expose bounded, ordered rows", () => {
  const f = fixture("data-type");
  f.node("record", "data-type:record", {
    namespace: "api",
    contractVersion: "v2",
    openness: "closed",
  });
  f.node("text", "data-type:scalar");
  for (let index = 27; index >= 0; index--) {
    const id = `field-${index}`;
    f.node(id, "data-type:field", {
      ordinal: index,
      wireName: `wire_${index}`,
      required: index !== 0,
      nullable: index === 0,
      readOnly: index === 1,
    });
    f.edge("data-type:has-field", "record", id);
    f.edge("data-type:field-type", id, "text");
  }
  const fields = section(f.preview("record"), "table", "Fields");
  assert.equal(fields.total, 28);
  assert.equal(fields.rows.length, 24);
  assert.deepEqual(fields.rows[0], ["field-0", "wire_0", "text", "No", "Yes", "No"]);
  assert.equal(fields.rows[1]![5], "Yes");
  assert.equal(f.preview("field-0"), undefined);
});

test("enum, union, scalar, collection and alias templates expose their own contracts", () => {
  const f = fixture("data-type");
  f.node("scalar", "data-type:scalar", {
    scalarKind: "integer",
    minimum: 0,
    maximum: 10,
    pattern: "<script>literal()</script>",
  });
  assert.equal(facts(f.preview("scalar"), "Scalar and constraints").Minimum, "0");
  assert.equal(
    facts(f.preview("scalar"), "Scalar and constraints").Pattern,
    "<script>literal()</script>",
  );
  f.node("enum", "data-type:enum", { literalDomain: "mixed" });
  f.node("zero", "data-type:enum-value", { ordinal: 1, literal: "0", literalKind: "integer" });
  f.node("false", "data-type:enum-value", { ordinal: 0, literal: "false", literalKind: "boolean" });
  f.edge("data-type:has-value", "enum", "zero");
  f.edge("data-type:has-value", "enum", "false");
  assert.deepEqual(section(f.preview("enum"), "table", "Values").rows, [
    ["false", "false", "boolean"],
    ["zero", "0", "integer"],
  ]);
  f.node("union", "data-type:union", { unionKind: "tagged", discriminator: "kind" });
  f.node("variant", "data-type:variant", { ordinal: 0, tagValue: "count" });
  f.edge("data-type:has-variant", "union", "variant");
  f.edge("data-type:variant-type", "variant", "scalar");
  assert.deepEqual(section(f.preview("union"), "table", "Variants").rows, [
    ["variant", "count", "scalar"],
  ]);
  f.node("map", "data-type:collection", { collectionKind: "map", minItems: 0 });
  f.edge("data-type:key-type", "map", "enum");
  f.edge("data-type:value-type", "map", "union");
  assert.deepEqual(facts(f.preview("map"), "Types"), { Key: "enum", Value: "union" });
  assert.equal(facts(f.preview("map"), "Collection")["Min Items"], "0");
  f.node("alias", "data-type:alias", { opaque: false });
  f.edge("data-type:alias-of", "alias", "map");
  assert.deepEqual(facts(f.preview("alias"), "Target"), { Type: "map" });
  f.node("list", "data-type:collection");
  f.edge("data-type:item-type", "list", "alias");
  assert.deepEqual(facts(f.preview("list"), "Types"), { Item: "alias" });
});

test("ER previews preserve composite foreign-key mappings and calculate attribute key participation", () => {
  const f = fixture("er");
  f.node("owner", "er:entity", { modelLevel: "physical", storageFamily: "relational" });
  f.node("target", "er:entity");
  f.node("text", "data-type:scalar");
  f.node("key", "er:key", { kind: "primary" });
  f.edge("er:owns-key", "target", "key");
  f.node("fk", "er:foreign-key", { onDelete: "cascade", onUpdate: "restrict" });
  f.edge("er:owns-foreign-key", "owner", "fk");
  f.edge("er:references-key", "fk", "key");
  for (const [index, title] of ["account", "region"].entries()) {
    f.node(`src-${index}`, "er:attribute", { ordinal: index, nullable: false }, `source_${title}`);
    f.node(`dst-${index}`, "er:attribute", { ordinal: index }, `target_${title}`);
    f.edge("er:owns-attribute", "owner", `src-${index}`);
    f.edge("er:attribute-type", `src-${index}`, "text");
    f.edge("er:owns-attribute", "target", `dst-${index}`);
    f.node(`member-${index}`, "er:key-member", { ordinal: index });
    f.edge("er:has-key-member", "key", `member-${index}`);
    f.edge("er:key-member-attribute", `member-${index}`, `dst-${index}`);
    f.node(`mapping-${index}`, "er:foreign-key-member", { ordinal: index });
    f.edge("er:has-foreign-key-member", "fk", `mapping-${index}`);
    f.edge("er:source-attribute", `mapping-${index}`, `src-${index}`);
    f.edge("er:target-key-member", `mapping-${index}`, `member-${1 - index}`);
  }
  const foreign = f.preview("fk");
  assert.deepEqual(facts(foreign, "Reference"), { Owner: "owner", Target: "target / key" });
  assert.deepEqual(section(foreign, "table", "Attribute mappings").rows, [
    ["source_account", "target_region"],
    ["source_region", "target_account"],
  ]);
  assert.deepEqual(section(f.preview("key"), "table", "Attributes").rows, [
    ["target_account"],
    ["target_region"],
  ]);
  assert.equal(facts(f.preview("dst-0"), "Key participation").Keys, "primary: key");
  assert.equal(facts(f.preview("src-0"), "Key participation").Keys, "FK: fk");
  assert.equal(section(f.preview("owner"), "table", "Foreign keys").rows[0]![3], "cascade");
});

test("use cases join participation roles, canonical subjects, scope and extension conditions", () => {
  const f = fixture("use-case");
  f.node("subject", "archimate4:applicationComponent");
  f.node("boundary", "use-case:system-boundary", {
    scopeStatement: "## Checkout",
    subjectRef: objectReference({ type: "node:archimate4:applicationComponent", id: "subject" }),
  });
  f.node("case", "use-case:use-case", {
    goal: "**Buy** products",
    precondition: "Logged in",
    successCondition: "Order recorded",
  });
  f.node("support", "use-case:actor");
  f.node("primary", "use-case:actor");
  f.node("extension", "use-case:use-case");
  f.edge("use-case:participates-in", "support", "case", { role: "supporting" });
  f.edge("use-case:participates-in", "primary", "case", { role: "primary" });
  f.edge("use-case:in-scope", "case", "boundary");
  f.edge("use-case:extends", "extension", "case", {
    condition: "failed && retryable",
    locationHint: "Payment",
  });
  assert.deepEqual(section(f.preview("case"), "table", "Actors").rows, [
    ["primary", "primary"],
    ["supporting", "support"],
  ]);
  assert.equal(section(f.preview("case"), "markdown", "Goal").body, "**Buy** products");
  assert.deepEqual(section(f.preview("case"), "table", "Extensions").rows, [
    ["Extended by", "extension", "failed && retryable", "Payment"],
  ]);
  assert.deepEqual(facts(f.preview("boundary"), "Subject"), { Represents: "subject" });
  assert.deepEqual(section(f.preview("boundary"), "table", "Use cases").rows, [
    ["case", "**Buy** products"],
  ]);
  assert.deepEqual(section(f.preview("primary"), "table", "Participation").rows, [
    ["primary", "case"],
  ]);
});

test("DFD summaries retain flow direction, content, format and authored narrative", () => {
  const f = fixture("dfd");
  f.node("process", "dfd:process", { reference: "1", purpose: "## Transform orders" });
  f.node("store", "dfd:data-store", { reference: "D1", contents: "Order records" });
  f.node("external", "dfd:external-entity", { role: "Customer" });
  f.edge("dfd:data-flow", "external", "process", {
    data: "Order",
    format: "JSON",
    description: "Submitted",
  });
  f.edge("dfd:data-flow", "process", "store", { data: "Validated order", format: "Record" });
  assert.deepEqual(section(f.preview("process"), "table", "Data exchanged").rows, [
    ["Incoming", "external", "Order", "JSON", "Submitted"],
    ["Outgoing", "store", "Validated order", "Record", ""],
  ]);
  assert.equal(section(f.preview("store"), "markdown", "Contents").body, "Order records");
  assert.equal(section(f.preview("external"), "markdown", "Role").body, "Customer");
});

test("BPMN task and container templates use inherited canonical scope and explicit data associations", () => {
  const f = fixture("bpmn");
  f.node("process", "bpmn:process", { purpose: "Fulfil orders" });
  f.node("pool", "bpmn:participant", { processId: "process" });
  f.node("lane", "bpmn:lane", { participantId: "pool", responsibility: "**Operations**" });
  f.node("task", "bpmn:task", { laneId: "lane", taskKind: "service", loopKind: "standard" });
  f.node("data", "bpmn:data-object", {
    processId: "process",
    state: "validated",
    collection: true,
  });
  f.node("store", "bpmn:data-store", { reference: "Store reference" });
  f.edge("bpmn:data-input-association", "data", "task");
  f.edge("bpmn:data-output-association", "task", "store");
  const task = f.preview("task");
  assert.deepEqual(facts(task, "Scope"), { Process: "process", Participant: "pool", Lane: "lane" });
  assert.equal(section(task, "markdown", "Lane responsibility").body, "**Operations**");
  assert.deepEqual(section(task, "table", "Data inputs").rows, [["data"]]);
  assert.deepEqual(section(task, "table", "Data outputs").rows, [["store"]]);
  assert.deepEqual(section(f.preview("lane"), "table", "Members").rows, [["task", "Task"]]);
  assert.equal(section(f.preview("pool"), "markdown", "Process purpose").body, "Fulfil orders");
  assert.ok(section(f.preview("pool"), "table", "Members").rows.some((row) => row[0] === "task"));
  assert.deepEqual(section(f.preview("store"), "table", "Usage").rows, [["Written by", "task"]]);
  assert.equal(facts(f.preview("data"), "Data object").Collection, "Yes");
});

test("BPMN references, message payloads and gateway conditions remain type-specific", () => {
  const f = fixture("bpmn");
  f.node("process", "bpmn:process", { purpose: "Called process purpose" });
  f.node("call", "bpmn:call-activity", { calledProcessId: "process" });
  f.node("sub", "bpmn:sub-process");
  f.node("child", "bpmn:task", { processId: "sub" });
  f.node("annotation", "bpmn:text-annotation", { text: "# Authored note" });
  f.node("message", "bpmn:message", { payload: "**Order** payload" });
  f.edge("bpmn:message-flow", "call", "child", { messageId: "message" });
  f.node("gateway", "bpmn:complex-gateway", { activationCondition: "all(x => x.ready)" });
  f.edge("bpmn:sequence-flow", "gateway", "child", { condition: "value > 0", defaultFlow: false });
  assert.equal(
    section(f.preview("call"), "markdown", "Called process purpose").body,
    "Called process purpose",
  );
  assert.deepEqual(section(f.preview("sub"), "table", "Members").rows, [["child", "Task"]]);
  assert.equal(section(f.preview("annotation"), "markdown", "Annotation").body, "# Authored note");
  assert.deepEqual(section(f.preview("message"), "table", "Message flows").rows, [
    ["call", "child", ""],
  ]);
  assert.equal(section(f.preview("message"), "markdown", "Payload").body, "**Order** payload");
  const gate = f.preview("gateway");
  assert.equal(facts(gate, "Gateway")["Activation Condition"], "all(x => x.ready)");
  assert.deepEqual(section(gate, "table", "Outgoing branches").rows, [
    ["child", "value > 0", "No"],
  ]);
});

test("BPMN ambiguous participant assignment stays indeterminate", () => {
  const f = fixture("bpmn");
  f.node("process", "bpmn:process");
  f.node("a", "bpmn:participant", { processId: "process" });
  f.node("b", "bpmn:participant", { processId: "process" });
  f.node("task", "bpmn:task", { processId: "process" });
  assert.equal(facts(f.preview("task"), "Scope").Participant, "Ambiguous");
  assert.ok(
    !f.preview("a")?.sections.some((item) => item.kind === "table" && item.title === "Members"),
  );
});

test("sequence previews resolve typed participants, literal guards, loop bounds and event boundaries", () => {
  const f = fixture("sequence");
  f.node("interaction", "sequence:interaction", {
    scenarioScope: "Purchase",
    completeness: "partial",
  });
  f.node("classifier", "class:classifier");
  f.node("represented", "archimate4:applicationComponent");
  f.node("lifeline", "sequence:lifeline", { roleName: "service" });
  f.edge("sequence:has-lifeline", "interaction", "lifeline");
  f.edge("sequence:typed-by", "lifeline", "classifier");
  f.edge("sequence:represents", "lifeline", "represented");
  f.node("fragment", "sequence:fragment", {
    operator: "loop",
    minIterations: 0,
    maxIterations: "*",
  });
  f.node("operand", "sequence:operand", { ordinal: 0, guard: "<script>neverExecute()</script>" });
  f.edge("sequence:has-operand", "fragment", "operand");
  assert.deepEqual(section(f.preview("interaction"), "table", "Participants").rows, [
    ["lifeline", "service", "represented", "classifier"],
  ]);
  assert.equal(facts(f.preview("fragment"), "Loop")["Min Iterations"], "0");
  assert.equal(
    section(f.preview("fragment"), "table", "Operands").rows[0]![1],
    "<script>neverExecute()</script>",
  );
  f.node("reference", "sequence:fragment", {
    operator: "ref",
    referencedInteractionRef: objectReference({
      type: "node:sequence:interaction",
      id: "interaction",
    }),
  });
  assert.equal(facts(f.preview("reference"), "Reference").Interaction, "interaction");
  f.node("execution", "sequence:execution");
  f.node("operation", "class:operation");
  f.node("start", "sequence:event");
  f.node("finish", "sequence:event");
  f.edge("sequence:execution-on", "execution", "lifeline");
  f.edge("sequence:executes", "execution", "operation");
  f.edge("sequence:starts-at", "execution", "start");
  f.edge("sequence:finishes-at", "execution", "finish");
  assert.deepEqual(facts(f.preview("execution"), "Execution"), {
    Operation: "operation",
    Lifeline: "lifeline",
    "Start event": "start",
    "Finish event": "finish",
  });
  assert.equal(f.preview("start"), undefined);
  assert.equal(f.preview("operand"), undefined);
});

test("the supported inventory handles incomplete nodes without adding low-priority kinds or trusting the wrong reference type", () => {
  for (const [system, kinds] of Object.entries(MODELING_EMBEDDED_KINDS)) {
    assert.deepEqual(
      [...(MODELED_EMBEDDED_KINDS[system] ?? [])].sort(),
      [...kinds].sort(),
      `${system} menu capabilities match its provider`,
    );
    const f = fixture(system);
    for (const kind of kinds) {
      f.node(kind, `${system}:${kind}`);
      assert.ok(f.preview(kind), `Supports ${system}:${kind}`);
    }
  }
  const f = fixture("sequence");
  f.node("same-id", "class:classifier");
  f.node("reference", "sequence:fragment", {
    operator: "ref",
    referencedInteractionRef: objectReference({ type: "node:sequence:interaction", id: "same-id" }),
  });
  assert.match(facts(f.preview("reference"), "Reference").Interaction!, /unavailable/);
});
