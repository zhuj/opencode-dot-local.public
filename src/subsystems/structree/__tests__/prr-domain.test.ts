import { afterEach, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Schema } from "effect";
import {
  adr,
  base,
  fixture,
  project,
  releaseRelationsFixture,
  scenario,
} from "../../../../test/helpers/relations-fixture.ts";
import { createCoreRegistry } from "../../../registry.ts";
import {
  ADRSchema,
  FeatureSchema,
  PRRSchema,
  ScenarioAcceptanceCriteriaSchema,
  ScenarioSchema,
} from "../schemas/index.ts";

afterEach(releaseRelationsFixture);

const acceptance = {
  acceptedAt: "2026-11-09T09:00:00Z",
  source: { root: "project", path: "reviews/requirements.md", locator: "scope-1" },
} as const;

function prr(id = "offline-drafts") {
  return {
    ...base(id, "Offline draft requirements"),
    requirements: { scope: "Offline authoring of existing drafts", status: "proposed" as const },
    relations: { project: "p-1", partOf: null, dependsOn: [] },
  };
}

describe("project requirements record schema", () => {
  test("requires explicit scope, agreement state, and project ownership", () => {
    const input = prr();
    expect(Schema.decodeUnknownSync(PRRSchema)(input)).toEqual(input);
    for (const missing of [
      { ...input, requirements: undefined },
      { ...input, requirements: { status: "proposed" } },
      { ...input, requirements: { scope: "Offline authoring" } },
      { ...input, relations: { partOf: null, dependsOn: [] } },
      { ...input, relations: { ...input.relations, project: "" } },
    ]) {
      expect(() => Schema.decodeUnknownSync(PRRSchema)(missing)).toThrow();
    }
    expect(input.requirements).not.toHaveProperty("acceptedAt");
    expect(input.requirements).not.toHaveProperty("source");
  });

  test.each([
    ["empty", ""],
    ["blank", " \n\t"],
    ["too long", "x".repeat(2001)],
  ])("rejects %s scope", (_label, scope) => {
    const input = prr();
    expect(() =>
      Schema.decodeUnknownSync(PRRSchema)({
        ...input,
        requirements: { ...input.requirements, scope },
      }),
    ).toThrow();
  });

  test("acceptance requires the actual timestamp and source, independent of delivery", () => {
    const input = prr();
    const accepted = { ...input.requirements, status: "accepted" as const };
    for (const requirements of [
      accepted,
      { ...accepted, acceptedAt: acceptance.acceptedAt },
      { ...accepted, source: acceptance.source },
      { ...accepted, ...acceptance, acceptedAt: "2026-02-30T09:00:00Z" },
      { ...accepted, ...acceptance, source: { root: "project", path: "../outside.md" } },
    ]) {
      expect(() => Schema.decodeUnknownSync(PRRSchema)({ ...input, requirements })).toThrow();
    }
    const decoded = Schema.decodeUnknownSync(PRRSchema)({
      ...input,
      requirements: { ...accepted, ...acceptance },
    });
    expect(decoded.requirements).toEqual({ ...accepted, ...acceptance });
    expect(decoded).not.toHaveProperty("verification");
    expect(decoded).not.toHaveProperty("decision");
  });

  test.each(["proposed", "rejected", "superseded", "withdrawn"])(
    "preserves explicit provenance in %s records",
    (status) => {
      const input = prr();
      const requirements = { ...input.requirements, status, ...acceptance };
      expect(Schema.decodeUnknownSync(PRRSchema)({ ...input, requirements }).requirements).toEqual(
        requirements,
      );
    },
  );

  test("does not accept task or verification states as requirement agreement states", () => {
    const input = prr();
    for (const status of ["active", "completed", "passed", "released"]) {
      expect(() =>
        Schema.decodeUnknownSync(PRRSchema)({
          ...input,
          requirements: { ...input.requirements, status },
        }),
      ).toThrow();
    }
  });

  test("retains the existing downstream schemas when optional PRR links are absent", () => {
    const feature = {
      ...base("f-1", "Feature"),
      relations: { project: "p-1", commitment: { goals: [] } },
    };
    const criterion = {
      ...base("c-1", "Criterion"),
      relations: { scenario: "s-1", dependsOn: [] },
    };
    expect(Schema.decodeUnknownSync(FeatureSchema)(feature)).toEqual(feature);
    expect(Schema.decodeUnknownSync(ScenarioSchema)(scenario("s-1"))).toEqual(scenario("s-1"));
    expect(Schema.decodeUnknownSync(ADRSchema)(adr("a-1"))).toEqual(adr("a-1"));
    expect(Schema.decodeUnknownSync(ScenarioAcceptanceCriteriaSchema)(criterion)).toEqual(
      criterion,
    );
  });

  test("exports a strict wire schema with conditional acceptance and optional links", () => {
    const registry = createCoreRegistry();
    const input = prr();
    const encoded = registry.encode("prr", input);
    expect(encoded.createdAt).toBe("2026-10-15T12:00:00.000Z");
    expect(registry.decode("prr", JSON.parse(JSON.stringify(encoded)))).toEqual(input);
    expect(() =>
      registry.decode("prr", { ...encoded, decision: { status: "accepted" } }),
    ).toThrow();
    const schema = registry.jsonSchema("prr");
    expect(schema).toHaveProperty(
      "properties.requirements.allOf.0.if.properties.status.const",
      "accepted",
    );
    expect(schema).toHaveProperty("properties.requirements.allOf.0.then.required", [
      "acceptedAt",
      "source",
    ]);
    expect(schema).toHaveProperty("properties.relations.required", [
      "project",
      "partOf",
      "dependsOn",
    ]);
  });
});

describe("project requirements sources and traceability", () => {
  test("stores multiple scoped records in one project and round-trips the authoritative body", async () => {
    const { framework } = await fixture();
    await framework.create("project", project("p-1"));
    const body =
      "# Problem\n\nAuthors lose draft edits offline.\n\n## Requirements\n\nREQ-1: Preserve local edits.\n";
    const created = await framework.create("prr", prr(), body);
    const second = await framework.create("prr", {
      ...prr("online-sync"),
      requirements: { scope: "Synchronize drafts after reconnecting", status: "proposed" },
    });
    expect(created.path).toMatch(/prrs\/offline-drafts\.md$/u);
    expect(second.object.id).toBe("online-sync");
    expect((await framework.get("prr", "offline-drafts")).body).toBe(body);
    expect(await readFile(path.join(framework.config.root, created.path), "utf8")).toContain(
      "REQ-1: Preserve local edits.",
    );
    expect((await framework.get("prr", "offline-drafts")).object).toHaveProperty(
      "requirements.status",
      "proposed",
    );
  });

  test("reports project ownership and downstream impact without conflating supersession", async () => {
    const { framework } = await fixture();
    await framework.create("project", project("p-1"));
    await framework.create("prr", prr());
    await framework.create("prr", {
      ...prr("offline-drafts-v2"),
      relations: { ...prr().relations, supersedes: ["offline-drafts"] },
    });
    await framework.create("feature", {
      ...base("f-1", "Feature"),
      relations: {
        project: "p-1",
        commitment: { goals: [], requirements: ["offline-drafts"] },
      },
    });
    await framework.create(
      "scenario",
      scenario("s-1", { commitment: { features: ["f-1"], requirements: ["offline-drafts"] } }),
    );
    await framework.create("scenario_acceptance_criteria", {
      ...base("c-1", "Criterion"),
      relations: { scenario: "s-1", dependsOn: [], requirements: ["offline-drafts"] },
    });
    await framework.create(
      "adr",
      adr("a-1", { commitment: { scenarios: ["s-1"], requirements: ["offline-drafts"] } }),
    );

    const impact = await framework.relations({
      type: "prr",
      id: "offline-drafts",
      mode: "impact",
      depth: 1,
      edgeKinds: ["justifies", "relates"],
    });
    expect(impact.affected.map((node) => `${node.type}:${node.id}`).sort()).toEqual([
      "adr:a-1",
      "feature:f-1",
      "scenario:s-1",
      "scenario_acceptance_criteria:c-1",
    ]);
    const history = await framework.relations({
      type: "prr",
      id: "offline-drafts",
      mode: "neighbors",
      direction: "incoming",
      edgeKinds: ["relates"],
    });
    expect(history.edges.map((edge) => edge.from.id)).toEqual(["offline-drafts-v2"]);
    const ownership = await framework.relations({
      type: "prr",
      id: "offline-drafts",
      mode: "neighbors",
      direction: "outgoing",
      edgeKinds: ["owns"],
    });
    expect(ownership.edges.map((edge) => `${edge.to.type}:${edge.to.id}`)).toEqual(["project:p-1"]);
    expect((await framework.get("prr", "offline-drafts")).object).toHaveProperty(
      "requirements.status",
      "proposed",
    );
  });
});
