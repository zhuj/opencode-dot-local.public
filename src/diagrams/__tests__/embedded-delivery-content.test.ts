import assert from "node:assert/strict";
import test from "node:test";
import { planningTargetBinding } from "../../subsystems/progress/planning/model.ts";
import { composeModelProfile } from "../composition.js";
import type { Entity, ModelDocument, ObjectMetadata, Profile, Properties } from "../contracts.js";
import { createDocument } from "../domain.js";
import { MODELED_EMBEDDED_KINDS } from "../embedded-content/catalog.js";
import type { EmbeddedContent, EmbeddedContentContext } from "../embedded-content/contracts.js";
import { DELIVERY_EMBEDDED_KINDS, deliveryEmbeddedContent } from "../embedded-content/delivery.js";
import { ProfileRegistry } from "../profiles.js";
import { planningFixture } from "./planning-fixtures.js";

function context(document: ModelDocument, profile: Profile, id: string): EmbeddedContentContext {
  const entity = document.entities[id];
  const type = profile.nodeTypes.find((type) => type.id === entity.type)!;
  return {
    document,
    profile,
    entity,
    type,
    system: type.systemId ?? profile.id,
    kind: type.localTypeId ?? type.id,
  };
}
function fixture(system: string, composed = false) {
  const registry = new ProfileRegistry(),
    base = registry.get(system);
  const profile = composed
    ? composeModelProfile({ profile: { id: base.id, version: base.version } }, registry.list())
    : base;
  const document = createDocument(
    { id: "embedded-delivery", name: "Embedded delivery", profileId: system },
    profile,
  );
  const type = (kind: string) =>
    profile.nodeTypes.find(
      (type) => (type.systemId ?? profile.id) === system && (type.localTypeId ?? type.id) === kind,
    )!;
  const add = (id: string, kind: string, properties: Properties = {}) => {
    const entity: Entity = { id, type: type(kind).id, label: id, properties };
    document.entities[id] = entity;
    return entity;
  };
  const link = (
    id: string,
    sourceId: string,
    targetId: string,
    kind: string,
    properties: Properties = {},
  ) => {
    const edge = profile.edgeTypes.find(
      (type) => (type.systemId ?? profile.id) === system && (type.localTypeId ?? type.id) === kind,
    )!;
    document.relationships[id] = { id, type: edge.id, sourceId, targetId, properties };
  };
  return {
    document,
    profile,
    type,
    add,
    link,
    preview: (id: string) => deliveryEmbeddedContent(context(document, profile, id))!,
  };
}
function fact(content: EmbeddedContent, title: string, field: string): string | undefined {
  return content.sections
    .flatMap((section) => (section.kind === "facts" && section.title === title ? section.rows : []))
    .find((row) => row.label === field)?.value;
}
function table(content: EmbeddedContent, title: string) {
  return content.sections.find((section) => section.kind === "table" && section.title === title);
}

test("planning scope and phase summarize canonical schedules with unscheduled coverage and no source mutation", () => {
  const f = planningFixture("mindmap");
  f.scope("scope");
  f.add("phase", "phase", "scope", { owner: "Planner", description: "**Release scope**" });
  f.task("scheduled", { taskStartedAt: "2026-12-01T10:00:00Z" });
  f.task("unknown");
  f.attach("scheduled", "phase");
  f.attach("unknown", "phase");
  f.schedule("scheduled", "scope", "2026-12-04", "2026-12-06");
  f.add("milestone", "milestone", "scope", { date: "2026-12-10", state: "pending" });
  const before = structuredClone(f.document);
  const scope = deliveryEmbeddedContent(context(f.document, f.profile, "scope"))!;
  const phase = deliveryEmbeddedContent(context(f.document, f.profile, "phase"))!;
  assert.equal(fact(scope, "Scheduled descendants", "Coverage"), "2 / 3");
  assert.equal(fact(scope, "Scheduled descendants", "Start"), "2026-12-04");
  assert.equal(fact(scope, "Scheduled descendants", "Finish"), "2026-12-10");
  assert.equal(fact(scope, "Scheduled descendants", "Tasks"), "2");
  assert.equal(fact(phase, "Scheduled descendants", "Coverage"), "1 / 2");
  assert.equal(fact(phase, "Scheduled descendants", "Unscheduled items"), "1");
  assert.equal(fact(phase, "Scheduled descendants", "Finish"), "2026-12-06");
  assert.ok(
    phase.sections.some(
      (section) => section.kind === "markdown" && section.body === "**Release scope**",
    ),
  );
  assert.deepEqual(f.document, before);
});

test("planning synchronization previews use evidence-pinned decisions and expose stale inputs", () => {
  const f = planningFixture();
  f.scope("scope");
  f.add("gate", "syncpoint", "scope", { date: "2026-12-12", policy: "all" });
  f.task("task");
  f.attach("task", "scope");
  f.document.entities.gate!.metadata = {
    readinessInputs: [
      {
        targetType: "work_item",
        targetId: "source-task",
        required: true,
        decision: "accepted",
        evidence: "Reviewed source",
        pinnedTarget: planningTargetBinding(f.document.entities.task) as ObjectMetadata,
      },
    ],
  };
  const accepted = deliveryEmbeddedContent(context(f.document, f.profile, "gate"))!;
  assert.equal(fact(accepted, "Readiness", "State"), "satisfied");
  assert.equal(fact(accepted, "Readiness", "Accepted"), "1");
  f.document.entities.task.properties.sourceChecksum = "b".repeat(64);
  const changed = deliveryEmbeddedContent(context(f.document, f.profile, "gate"))!;
  assert.equal(fact(changed, "Readiness", "State"), "indeterminate");
  assert.equal(fact(changed, "Readiness", "Accepted"), "0");
  assert.equal(fact(changed, "Readiness", "Unknown or stale"), "1");
  const inputs = table(changed, "Readiness inputs");
  assert.ok(inputs?.kind === "table" && inputs.rows[0][2] === "stale");
});

test("estimation previews count semantic contributions once and distinguish zero, missing and partial totals", () => {
  const f = fixture("estimation", true);
  f.add("root", "root");
  f.add("task", "task");
  f.add("zero", "estimate", { optimistic: 0, mostLikely: 0, pessimistic: 0 });
  f.add("unknown", "estimate");
  f.add("note", "note", { kind: "assumption", description: "Zero is deliberate." });
  f.link("root-task", "root", "task", "parent-of");
  f.link("task-zero", "task", "zero", "parent-of");
  f.link("root-unknown", "root", "unknown", "parent-of");
  f.link("zero-note", "zero", "note", "parent-of");
  f.link("cross", "zero", "unknown", "relates");
  const before = structuredClone(f.document),
    root = f.preview("root"),
    zero = f.preview("zero"),
    missing = f.preview("unknown");
  assert.equal(fact(root, "Estimate coverage", "State"), "partial");
  assert.equal(fact(root, "Estimate coverage", "Contributions"), "2");
  assert.equal(fact(root, "Known subtotal (SP)", "Weighted"), "0");
  assert.equal(fact(root, "Total (SP)", "Weighted"), undefined);
  assert.equal(fact(zero, "Weighted estimate", "SP"), "0");
  assert.equal(fact(zero, "Estimate coverage", "State"), "complete");
  assert.equal(fact(missing, "Weighted estimate", "SP"), undefined);
  assert.equal(fact(missing, "Estimate coverage", "State"), "unestimated");
  assert.equal(table(zero, "Attached notes")?.kind, "table");
  assert.deepEqual(f.document, before);
});

test("estimation rollups reflect contribution changes and invalid triples do not become complete totals", () => {
  const f = fixture("estimation");
  f.add("root", "root");
  f.add("estimate", "estimate", { optimistic: 1, mostLikely: 2, pessimistic: 5 });
  f.link("edge", "root", "estimate", "parent-of");
  assert.equal(fact(f.preview("root"), "Total (SP)", "Weighted"), String(14 / 6));
  f.document.entities.estimate.properties = { optimistic: 4, mostLikely: 2, pessimistic: 1 };
  const invalid = f.preview("root");
  assert.equal(fact(invalid, "Estimate coverage", "State"), "invalid");
  assert.equal(fact(invalid, "Total (SP)", "Weighted"), undefined);
  assert.ok(table(invalid, "Estimation diagnostics"));
});

test("WBS preserves free-text windows and budget units while showing ordered owned children", () => {
  const f = fixture("wbs", true);
  f.add("account", "control-account", {
    wbsCode: "1",
    budgetAmount: 0,
    budgetCurrency: "EUR",
    plannedWindow: "2027 Q1",
    scope: "**Deliver**",
  });
  f.add("later", "work-package", {
    wbsCode: "1.10",
    owner: "Team B",
    effortHours: 2,
    status: "planned",
  });
  f.add("earlier", "work-package", {
    wbsCode: "1.2",
    owner: "Team A",
    effortHours: 0,
    status: "complete",
  });
  f.link("later-link", "account", "later", "decomposes");
  f.link("earlier-link", "account", "earlier", "decomposes");
  const preview = f.preview("account"),
    children = table(preview, "Child scope");
  assert.equal(fact(preview, "Properties", "Budget amount"), "0");
  assert.equal(fact(preview, "Properties", "Budget currency"), "EUR");
  assert.equal(fact(preview, "Properties", "Planned window"), "2027 Q1");
  assert.ok(children?.kind === "table");
  assert.deepEqual(
    children.rows.map((row) => row[1]),
    ["earlier", "later"],
  );
  assert.equal(JSON.stringify(preview).includes("Start date"), false);
});

test("SAFe templates retain authored false/zero, render selected prose and keep field contracts separate", () => {
  for (const [system, kinds] of Object.entries(DELIVERY_EMBEDDED_KINDS))
    assert.deepEqual(
      [...(MODELED_EMBEDDED_KINDS[system] ?? [])].sort(),
      [...kinds].sort(),
      `${system} menu capabilities match its provider`,
    );
  const f = fixture("safe", true);
  f.add("model", "aiModel", { provider: "Local", approved: false, evaluatedOn: "2026-12-01" });
  f.add("result", "keyResult", { actual: 0, target: 10, baseline: 0, unit: "items" });
  f.add("feature", "feature", {
    status: "Ready",
    benefitHypothesis: "**Faster delivery**",
    acceptanceCriteria: "- Evidence available",
    costOfDelay: 0,
    jobDuration: 1,
  });
  assert.equal(fact(f.preview("model"), "Properties", "Approved for use"), "No");
  assert.equal(fact(f.preview("result"), "Properties", "Actual"), "0");
  const feature = f.preview("feature");
  assert.ok(
    feature.sections.some(
      (section) => section.kind === "markdown" && section.body === "**Faster delivery**",
    ),
  );
  assert.ok(
    feature.sections.some(
      (section) => section.kind === "markdown" && section.body === "- Evidence available",
    ),
  );
  assert.equal(JSON.stringify(feature).includes("WSJF"), false);
  for (const kind of DELIVERY_EMBEDDED_KINDS.safe)
    assert.ok(f.type(kind), `Supported SAFe kind ${kind} exists in the actual vocabulary`);
});

test("ArchiMate detail cards show declared fields, local references and bounded member tables", () => {
  const f = fixture("archimate4", true),
    entity = f.add("requirement", "requirement");
  f.document.flexCardTypes = {
    requirements: {
      name: "Requirement details",
      version: 1,
      nodeTypes: [entity.type],
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          statement: { type: "string", title: "Requirement" },
          active: { type: "boolean" },
          count: { type: "number" },
          owner: { $ref: "#/definitions/owner" },
          attributes: {
            type: "array",
            items: {
              type: "object",
              properties: { name: { type: "string" }, required: { type: "boolean" } },
            },
          },
        },
        definitions: { owner: { type: "object", properties: { name: { type: "string" } } } },
      },
    },
  };
  entity.flex = [
    {
      type: "requirements",
      card: {
        statement: "**Keep source identity**",
        active: false,
        count: 0,
        secret: "UNDECLARED-CARD-FIELD",
        owner: { name: "Architect" },
        attributes: Array.from({ length: 30 }, (_, i) => ({
          name: `Field ${i}`,
          required: i % 2 === 0,
        })),
      },
    },
  ];
  entity.metadata = { privateNote: "UNSELECTED-METADATA" };
  entity.tags = { area: "Architecture" };
  const before = structuredClone(f.document),
    preview = f.preview("requirement");
  assert.ok(
    preview.sections.some(
      (section) => section.kind === "markdown" && section.body === "**Keep source identity**",
    ),
  );
  assert.equal(fact(preview, "Requirement details", "Active"), "No");
  assert.equal(fact(preview, "Requirement details", "Count"), "0");
  assert.equal(fact(preview, "Requirement details · Owner", "Name"), "Architect");
  const attributes = table(preview, "Requirement details · Attributes");
  assert.ok(attributes?.kind === "table");
  assert.equal(attributes.total, 30);
  assert.equal(attributes.rows.length, 24);
  assert.equal(JSON.stringify(preview).includes("UNDECLARED-CARD-FIELD"), false);
  assert.equal(JSON.stringify(preview).includes("UNSELECTED-METADATA"), false);
  assert.deepEqual(f.document, before);
});

test("ArchiMate ignores mismatched detail-card bindings and versions; relation labels stay directional", () => {
  const f = fixture("archimate4", true),
    requirement = f.add("requirement", "requirement"),
    goal = f.add("goal", "goal");
  f.document.flexCardTypes = {
    goalOnly: {
      version: 2,
      nodeTypes: [goal.type],
      schema: { type: "object", properties: { statement: { type: "string" } } },
    },
  };
  requirement.flex = [
    { type: "goalOnly", schemaVersion: 1, card: { statement: "SHOULD NOT RENDER" } },
  ];
  f.link("influence", "requirement", "goal", "influence");
  const preview = f.preview("requirement"),
    relationships = table(preview, "Related objects");
  assert.equal(JSON.stringify(preview).includes("SHOULD NOT RENDER"), false);
  assert.ok(preview.sections.some((section) => section.kind === "notice"));
  assert.ok(relationships?.kind === "table");
  assert.deepEqual(relationships.rows[0].slice(1, 3), ["Outgoing", "goal"]);
  assert.equal(
    deliveryEmbeddedContent({
      ...context(f.document, f.profile, "requirement"),
      kind: "andJunction",
    }),
    undefined,
  );
});
