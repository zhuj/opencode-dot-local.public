import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPlanningModel,
  planningKind,
  planningTargetBinding,
} from "../../subsystems/progress/planning/model.ts";
import { planningDisplayProperties } from "../../subsystems/progress/planning-display.ts";
import type { JsonValue } from "../contracts.js";
import { nativeDotLocalProfiles } from "../dot-local/catalog.js";
import {
  planningAttachOperations,
  planningAttachTaskOperations,
  planningUpdateNodeOperations,
} from "../planning-operations.js";
import { planningFixture, planningNativeEntity } from "./planning-fixtures.js";

test("native planning entities classify per kind and partial natives are excluded", () => {
  const f = planningFixture();
  for (const kind of ["scope", "phase", "milestone", "syncpoint"] as const) {
    const entity = planningNativeEntity(f.profile, kind, `native-${kind}`);
    assert.equal(planningKind(entity, f.profile), kind, kind);
  }
  const partial = planningNativeEntity(f.profile, "milestone", "native-partial", {
    sourcePartial: true,
  });
  assert.equal(planningKind(partial, f.profile), undefined);
  const progress = nativeDotLocalProfiles.find((profile) => profile.id === "progress")!;
  for (const name of [
    "planning_scope",
    "planning_phase",
    "planning_milestone",
    "planning_sync_point",
  ])
    assert.ok(
      progress.nodeTypes.some((type) => type.id === name),
      `source-free progress profile declares ${name}`,
    );
});

test("mixed legacy and native hierarchy retains edges and builds one model", () => {
  const f = planningFixture();
  f.scope("legacy-scope");
  f.native("phase", "native-phase");
  f.native("milestone", "native-milestone", { date: "2026-12-03" });
  f.apply(
    planningAttachOperations(f.document, f.profile, {
      entityId: "native-phase",
      parentId: "legacy-scope",
      relationshipId: "contains-legacy-native-phase",
    }),
  );
  f.apply(
    planningAttachOperations(f.document, f.profile, {
      entityId: "native-milestone",
      parentId: "native-phase",
      relationshipId: "contains-native-native-milestone",
    }),
  );
  const model = buildPlanningModel(f.document, f.profile, { scopeId: "legacy-scope" });
  assert.equal(model.valid, true, JSON.stringify(model.diagnostics));
  assert.deepEqual(
    model.rows.map((row) => [row.id, row.kind]),
    [
      ["legacy-scope", "scope"],
      ["native-phase", "phase"],
      ["native-milestone", "milestone"],
    ],
  );
  assert.equal(model.rows[2]!.startDate, "2026-12-03");
  // The task-specific wrapper keeps its narrower contract.
  assert.throws(() =>
    planningAttachTaskOperations(f.document, f.profile, {
      taskId: "native-milestone",
      parentId: "legacy-scope",
      relationshipId: "attach-native-as-task",
    }),
  );
});

test("native rows and gate diagnostics reach parity with legacy equivalents modulo ids", () => {
  // Both sides carry native deps/readiness in entity metadata (document
  // precedes/requires edges are ignored now); the left side keeps legacy
  // diagram kinds/source props, the right side uses native source kinds.
  const legacy = planningFixture();
  legacy.scope("s");
  legacy.add("m", "milestone", "s", {
    date: "2026-12-03",
    state: "reached",
    evidence: "done",
    sourceType: "planning_milestone",
    sourceId: "source-m",
    sourceChecksum: "b".repeat(64),
    sourcePartial: false,
  });
  legacy.add("g", "syncpoint", "s", { date: "2026-12-04", policy: "quorum", quorum: 1 });
  legacy.apply([
    {
      kind: "updateEntity",
      entityId: "g",
      metadata: {
        readinessInputs: [
          {
            targetType: "planning_milestone",
            targetId: "source-m",
            required: true,
            decision: "accepted",
            evidence: "ok",
            pinnedTarget: planningTargetBinding(
              legacy.document.entities.m!,
            ) as unknown as JsonValue,
          },
        ],
      },
    },
  ]);
  const legacyModel = buildPlanningModel(legacy.document, legacy.profile);

  const f = planningFixture();
  f.scope("s");
  f.native("milestone", "nm", {
    date: "2026-12-03",
    status: "completed",
    evidence: "done",
    state: "reached",
    owner: "planner-a",
    description: "Native milestone",
  });
  f.native(
    "syncpoint",
    "ng",
    { date: "2026-12-04", policy: "quorum", quorum: 1 },
    {
      readinessInputs: [
        {
          targetType: "planning_milestone",
          targetId: "source-nm",
          required: true,
          decision: "accepted",
          evidence: "ok",
          pinnedTarget: planningTargetBinding(f.document.entities.nm!) as unknown as JsonValue,
        },
      ],
    },
  );
  f.apply(
    planningAttachOperations(f.document, f.profile, {
      entityId: "nm",
      parentId: "s",
      relationshipId: "contains-s-nm",
    }),
  );
  f.apply(
    planningAttachOperations(f.document, f.profile, {
      entityId: "ng",
      parentId: "s",
      relationshipId: "contains-s-ng",
    }),
  );
  const nativeModel = buildPlanningModel(f.document, f.profile);
  assert.equal(nativeModel.valid, true, JSON.stringify(nativeModel.diagnostics));
  const shape = (model: typeof legacyModel) =>
    model.rows.map((row) => ({
      kind: row.kind,
      startDate: row.startDate,
      finishDate: row.finishDate,
      summary: row.summary,
      coverage: row.coverage,
      gate: row.gate
        ? { state: row.gate.state, policy: row.gate.policy, threshold: row.gate.threshold }
        : undefined,
    }));
  assert.deepEqual(shape(nativeModel), shape(legacyModel));
  assert.deepEqual(
    nativeModel.diagnostics.map((issue) => issue.code),
    legacyModel.diagnostics.map((issue) => issue.code),
  );
  const milestone = nativeModel.rows.find((row) => row.id === "nm")!;
  assert.equal(milestone.properties.owner, "planner-a");

  // A changed native source checksum makes the pinned decision stale.
  f.apply([
    { kind: "updateEntity", entityId: "nm", properties: { sourceChecksum: "c".repeat(64) } },
  ]);
  const stale = buildPlanningModel(f.document, f.profile);
  const gate = stale.rows.find((row) => row.id === "ng")!.gate!;
  assert.equal(gate.clauses[0]!.state, "stale");
  assert.ok(stale.diagnostics.some((issue) => issue.code === "planning_stale_decision"));
});

test("synthesized precedes links reach structural parity across legacy and native kinds", () => {
  const build = (native: boolean) => {
    const f = planningFixture();
    f.scope("s");
    if (native) {
      f.native("milestone", "m", { date: "2026-12-03" });
      f.attachAny("m", "s");
    } else {
      f.add("m", "milestone", "s", {
        date: "2026-12-03",
        sourceType: "planning_milestone",
        sourceId: "source-m",
        sourceChecksum: "b".repeat(64),
        sourcePartial: false,
      });
    }
    f.task("t", undefined, {
      planningDependencies: [
        { targetType: "planning_milestone", targetId: "source-m", type: "SS", lagDays: 1 },
      ],
    });
    f.attach("t", "s");
    f.schedule("t", "s", "2026-12-01", "2026-12-02");
    return buildPlanningModel(f.document, f.profile);
  };
  const legacyModel = build(false);
  const nativeModel = build(true);
  const shape = (model: typeof legacyModel) => ({
    links: model.links
      .filter((link) => link.kind === "precedes")
      .map((link) => ({
        kind: link.kind,
        dependency: link.dependency,
        lagDays: link.lagDays,
        boundary: link.boundary,
      })),
    diagnostics: model.diagnostics.map((issue) => issue.code),
    rows: model.rows.map((row) => [row.kind, row.startDate, row.finishDate]),
  });
  assert.deepEqual(shape(nativeModel), shape(legacyModel));
  assert.equal(
    nativeModel.links.find((link) => link.kind === "precedes")!.id,
    "native-dep:t:planning_milestone:source-m:SS",
  );
});

test("a native dependency on an absent target warns and synthesizes no link", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("t", undefined, {
    planningDependencies: [
      { targetType: "planning_milestone", targetId: "source-ghost", type: "FS", lagDays: 0 },
    ],
  });
  f.attach("t", "s");
  const model = buildPlanningModel(f.document, f.profile);
  assert.equal(
    model.links.some((link) => link.kind === "precedes"),
    false,
  );
  assert.equal(
    model.boundaryNodes.some((node) => node.properties.sourceId === "source-ghost"),
    false,
  );
  assert.ok(
    model.diagnostics.some(
      (issue) =>
        issue.code === "planning_missing_dependency_target" && issue.severity === "warning",
    ),
  );
  assert.equal(model.valid, true);
});

test("a synthesized native dependency cycle is a validation error", () => {
  const f = planningFixture();
  f.scope("s");
  f.task("a", undefined, {
    planningDependencies: [
      { targetType: "work_item", targetId: "source-b", type: "FS", lagDays: 0 },
    ],
  });
  f.task("b");
  f.attach("a", "s");
  f.attach("b", "s");
  const document = structuredClone(f.document);
  document.entities.b!.metadata = {
    planningDependencies: [
      { targetType: "work_item", targetId: "source-a", type: "FS", lagDays: 0 },
    ],
  };
  const model = buildPlanningModel(document, f.profile);
  assert.ok(model.diagnostics.some((issue) => issue.code === "planning_cycle"));
  assert.equal(model.valid, false);
});

test("native milestone evidence validation uses the derived reached state", () => {
  const f = planningFixture();
  f.scope("s");
  // Derived state "reached" without evidence is rejected by document validation.
  assert.throws(() =>
    f.native("milestone", "nm", { date: "2026-12-03", status: "completed", state: "reached" }),
  );
  f.native("milestone", "nm", {
    date: "2026-12-03",
    status: "completed",
    state: "reached",
    evidence: "done",
  });
  f.apply(
    planningAttachOperations(f.document, f.profile, {
      entityId: "nm",
      parentId: "s",
      relationshipId: "contains-s-nm",
    }),
  );
  assert.equal(buildPlanningModel(f.document, f.profile).valid, true);
});

test("native update operations reject with source-tool guidance", () => {
  const f = planningFixture();
  f.scope("s");
  f.native("milestone", "nm", { date: "2026-12-03" });
  assert.throws(
    () =>
      planningUpdateNodeOperations(f.document, f.profile, {
        nodeId: "nm",
        properties: { date: "2026-12-05" },
      }),
    /planning_milestone_update.*source editor/u,
  );
});

test("planning display projection picks native fields and derives milestone state", () => {
  const decoded = {
    owner: "planner-a",
    description: "Scope desc",
    status: "completed",
    date: "2026-12-03",
    horizonStart: "2026-01-01",
    horizonFinish: "2026-12-31",
    statusDate: "2026-06-01",
    policy: "quorum",
    quorum: 2,
    evidence: "done",
    relations: { parent: null },
  };
  assert.deepEqual(planningDisplayProperties("planning_scope", decoded), {
    owner: "planner-a",
    description: "Scope desc",
    status: "completed",
    horizonStart: "2026-01-01",
    horizonFinish: "2026-12-31",
    statusDate: "2026-06-01",
  });
  assert.deepEqual(planningDisplayProperties("planning_milestone", decoded), {
    owner: "planner-a",
    description: "Scope desc",
    status: "completed",
    date: "2026-12-03",
    evidence: "done",
    state: "reached",
  });
  assert.equal(
    planningDisplayProperties("planning_milestone", { ...decoded, status: "planned" }).state,
    "pending",
  );
  assert.deepEqual(planningDisplayProperties("planning_sync_point", decoded), {
    owner: "planner-a",
    description: "Scope desc",
    status: "completed",
    date: "2026-12-03",
    policy: "quorum",
    quorum: 2,
  });
  assert.deepEqual(planningDisplayProperties("work_item", decoded), {});
  assert.deepEqual(planningDisplayProperties("planning_phase", null), {});
});
