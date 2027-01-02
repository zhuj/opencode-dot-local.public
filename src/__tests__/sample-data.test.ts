import { expect, test } from "bun:test";
import { safeSampleData } from "../../examples/safe-sample-data.ts";
import { sampleData } from "../../examples/sample-data.ts";
import { withObjectFieldsClient } from "../../test/helpers/object-fields-fixture.ts";
import { coreDefinitions, createCoreRegistry } from "../registry.ts";
import {
  rankSafeWsjf,
  readSafeOutcomeHistory,
  readSafePiBoard,
  safeDefinitions,
  validateSafe,
} from "../subsystems/safe/index.ts";

const allSamples = [...sampleData, ...safeSampleData];

test("seed examples cover planning types without fabricating measured observations and satisfy the full schemas", () => {
  const sampleTypes: readonly string[] = sampleData.map((sample) => sample.type);
  const safeTypes: readonly string[] = safeDefinitions.map((definition) => definition.name);
  expect(sampleTypes).toEqual(
    coreDefinitions
      .map((definition) => definition.name)
      .filter((name) => !safeTypes.includes(name)),
  );
  const optInTypes: readonly string[] = [...new Set(safeSampleData.map((sample) => sample.type))];
  expect(optInTypes).toEqual(safeTypes.filter((name) => name !== "safe_observation"));
  expect(optInTypes).not.toContain("safe_observation");
  const registry = createCoreRegistry();
  for (const sample of allSamples) {
    const encoded = registry.encode(sample.type, sample.object);
    expect(registry.decode(sample.type, encoded)).toEqual(sample.object);
    expect(sample.body.trim().length).toBeGreaterThan(0);
  }
});

test("seed examples persist through ordinary create and duplicate runs preserve existing source", async () => {
  await withObjectFieldsClient(async ({ framework }) => {
    const revisions = new Map<string, string>();
    for (const sample of allSamples) {
      const created = await framework.create(sample.type, sample.object, sample.body);
      revisions.set(created.path, created.checksum);
    }
    for (const sample of allSamples) {
      await expect(framework.create(sample.type, sample.object, sample.body)).rejects.toMatchObject(
        { code: "ALREADY_EXISTS" },
      );
      const stored = await framework.get(sample.type, sample.object.id);
      expect(revisions.get(stored.path)).toBe(stored.checksum);
      expect(stored.object).toEqual(sample.object);
      expect(stored.body).toBe(sample.body);
    }
    const memory = await framework.get("memory", "example-memory");
    expect(memory.path).toBe("memories/example-memory.md");
    expect(memory.object).toHaveProperty("category", "architecture");
    expect(memory.object).toHaveProperty("status", "draft");

    const validation = await validateSafe(framework, { projectId: "example-project" });
    expect(validation).toMatchObject({ complete: true, valid: true, findings: [] });
    const board = await readSafePiBoard(framework, { piId: "example-pi" });
    expect(board.pi).toMatchObject({ mode: "hybrid" });
    const keyResult = board.records.find(({ id }) => id === "example-recovery-key-result");
    expect(keyResult).toMatchObject({
      kind: "key-result",
      metric: { unit: "minutes", target: 15 },
    });
    expect(keyResult).not.toHaveProperty("metric.actual");
    const history = await readSafeOutcomeHistory(framework, {
      objectiveId: "example-recovery-key-result",
    });
    expect(history.records).toBeEmpty();
    expect(history.metric).toMatchObject({ unit: "minutes", target: 15 });
    const ranking = await rankSafeWsjf(framework, {
      piId: "example-pi",
      cohort: "example-art-feature-estimates",
    });
    expect(ranking.records).toMatchObject([
      { target: { type: "feature", id: "example-feature" }, score: 3.5, rank: 1 },
    ]);
  });
});
