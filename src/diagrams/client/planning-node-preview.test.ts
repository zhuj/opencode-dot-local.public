import { describe, expect, test } from "bun:test";
import { planningKind } from "../../subsystems/progress/planning/vocabulary.ts";
import type { PlanningNodeCreateRequest } from "../../subsystems/progress/requests.ts";
import type { Profile } from "../contracts.js";
import { nativeId } from "../dot-local/source-identities.js";
import {
  isValidPlanningNodeSlug,
  planningNodePreview,
  planningNodeSlugFromTitle,
} from "./planning-node-preview.js";

const nativeType = (localTypeId: string) => ({
  id: `progress-${localTypeId}`,
  label: localTypeId,
  shape: "rect" as const,
  color: "#123456",
  sourceKind: "dot-local" as const,
  systemId: "progress",
  localTypeId,
  properties: {
    status: { type: "string" as const, label: "Status" },
    title: { type: "string" as const, label: "Title" },
    owner: { type: "string" as const, label: "Owner" },
    description: { type: "string" as const, label: "Description" },
    date: { type: "string" as const, label: "Date" },
    horizonStart: { type: "string" as const, label: "Horizon start" },
    horizonFinish: { type: "string" as const, label: "Horizon finish" },
    statusDate: { type: "string" as const, label: "Status date" },
    evidence: { type: "string" as const, label: "Evidence" },
    policy: { type: "enum" as const, label: "Policy" },
    quorum: { type: "number" as const, label: "Quorum" },
  },
});
const profile: Profile = {
  id: "planning",
  version: "1.0.0",
  label: "Planning",
  description: "",
  constraints: [],
  edgeTypes: [],
  nodeTypes: [
    nativeType("planning_scope"),
    nativeType("planning_phase"),
    nativeType("planning_milestone"),
    nativeType("planning_sync_point"),
  ],
};

const base: PlanningNodeCreateRequest = {
  requestId: "request-1",
  type: "planning_phase",
  name: "Phase-One",
  title: "Phase One",
  owner: "Ada",
  description: "Build phase",
};

describe("native planning node optimistic preview", () => {
  test("uses the exact native identity and planning classification for every kind", () => {
    const cases = [
      ["planning_scope", "scope", { horizonStart: "2026-01-01", horizonFinish: "2026-12-31" }],
      ["planning_phase", "phase", {}],
      ["planning_milestone", "milestone", { date: "2026-06-01" }],
      ["planning_sync_point", "syncpoint", { date: "2026-06-02", policy: "quorum", quorum: 2 }],
    ] as const;
    for (const [type, kind, extra] of cases) {
      const expected = { ...base, type, ...extra };
      const { entity, operations } = planningNodePreview(expected, profile);
      expect(entity.id).toBe(nativeId(type, "phase-one"));
      expect(entity.properties.sourceType).toBe(type);
      expect(entity.properties.sourceId).toBe("phase-one");
      expect(entity.properties.sourcePartial).toBe(false);
      expect(planningKind(entity, profile)).toBe(kind);
      expect(operations).toEqual([{ kind: "createEntity", entity }]);
      expect(Object.hasOwn(entity.properties, "sourceChecksum")).toBe(false);
    }
  });

  test("picks kind fields and derives milestone state and syncpoint default policy", () => {
    const scope = planningNodePreview(
      { ...base, type: "planning_scope", horizonStart: "2026-01-01", statusDate: "2026-06-01" },
      profile,
    );
    expect(scope.entity.properties).toMatchObject({
      horizonStart: "2026-01-01",
      statusDate: "2026-06-01",
      owner: "Ada",
      description: "Build phase",
      status: "planned",
    });
    const milestone = planningNodePreview(
      { ...base, type: "planning_milestone", date: "2026-06-01", evidence: "done" },
      profile,
    );
    expect(milestone.entity.properties).toMatchObject({
      date: "2026-06-01",
      evidence: "done",
      state: "pending",
    });
    const point = planningNodePreview({ ...base, type: "planning_sync_point" }, profile);
    expect(point.entity.properties.policy).toBe("all");
    expect(Object.hasOwn(point.entity.properties, "quorum")).toBe(false);
    const quorum = planningNodePreview(
      { ...base, type: "planning_sync_point", policy: "quorum", quorum: 3 },
      profile,
    );
    expect(quorum.entity.properties).toMatchObject({ policy: "quorum", quorum: 3 });
  });

  test("requires a reserved slug and an actual native planning type", () => {
    expect(() => planningNodePreview({ ...base, name: undefined }, profile)).toThrow(
      "stable planning node slug",
    );
    expect(() => planningNodePreview(base, { ...profile, nodeTypes: [] })).toThrow(
      "unavailable in this model",
    );
  });

  test("derives and validates dialog slugs", () => {
    expect(planningNodeSlugFromTitle("Phase One: Build!")).toBe("phase-one-build");
    expect(planningNodeSlugFromTitle("  A  B  ")).toBe("a-b");
    expect(isValidPlanningNodeSlug("phase-one")).toBe(true);
    for (const slug of ["", "-phase", "phase-", "phase--one", "Phase One", "a/b", "../x"])
      expect(isValidPlanningNodeSlug(slug)).toBe(false);
  });
});
