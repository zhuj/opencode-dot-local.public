import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import { BaseObjectSchema } from "../../../lib/base-schema.ts";
import { createMcpServer } from "../../../mcp.ts";
import { registerWorkflowHostContext } from "../../workflows/workflow-profiles.ts";
import { structreeDefinitions } from "../registry.ts";

test("objects_trace is additive, source-fresh and available under strict read-only tools", async () => {
  await withObjectFieldsClient(
    async ({ client, framework }) => {
      await framework.create("project", fieldsObject("project", { id: "project" }));
      await framework.create(
        "feature",
        fieldsObject("feature", {
          id: "feature",
          relations: { project: "project", commitment: { goals: [] } },
        }),
      );
      await framework.create(
        "scenario",
        fieldsObject("scenario", {
          id: "scenario",
          relations: {
            project: "project",
            partOf: null,
            dependsOn: [],
            commitment: { features: ["feature"] },
          },
        }),
      );
      await framework.create(
        "scenario_acceptance_criteria",
        fieldsObject("scenario_acceptance_criteria", {
          id: "criterion",
          relations: { scenario: "scenario", dependsOn: [] },
        }),
      );
      await framework.create(
        "acceptance_test",
        fieldsObject("acceptance_test", {
          id: "acceptance",
          relations: { partOf: null, dependsOn: [], commitsTo: ["criterion"] },
          fileBindings: [{ root: "project", path: "tests/feature.test.ts", role: "test" }],
        }),
      );
      const tools = (await client.listTools()).tools;
      expect(tools.find((tool) => tool.name === "objects_trace")?.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
      expect(tools.some((tool) => tool.name === "objects_relations")).toBe(false);
      expect(tools.some((tool) => tool.name === "feature_create")).toBe(false);
      expect(tools.some((tool) => tool.name === "objects_fields_get")).toBe(true);
      const trace = await client.callTool({
        name: "objects_trace",
        arguments: { type: "feature", id: "feature" },
      });
      expect(trace.isError).not.toBe(true);
      expect(trace.structuredContent).toHaveProperty("testing.tests", [
        { type: "acceptance_test", id: "acceptance" },
      ]);
      expect(trace.structuredContent).toHaveProperty(
        "testing.files.0.path",
        "tests/feature.test.ts",
      );
      expect(trace.structuredContent).toHaveProperty("executionAssessed", false);
      expect(trace.structuredContent).toHaveProperty("complete", true);
      const source = await framework.get("acceptance_test", "acceptance");
      const filename = path.join(framework.config.root, source.path);
      const original = await readFile(filename, "utf8");
      const edited = original.replace(/commitsTo:\s*\n\s*- criterion/, "commitsTo: []");
      expect(edited).not.toBe(original);
      // Change source directly without updating the SQLite index.
      await writeFile(filename, edited);
      const fresh = await client.callTool({
        name: "objects_trace",
        arguments: { type: "feature", id: "feature", mode: "tests" },
      });
      expect(fresh.isError).not.toBe(true);
      expect(fresh.structuredContent).toHaveProperty("testing.tests", []);
      const invalid = await client.callTool({
        name: "objects_trace",
        arguments: { type: "feature", id: "feature", maxNodes: 251 },
      });
      expect(invalid.isError).toBe(true);
    },
    undefined,
    (framework) => {
      registerWorkflowHostContext(framework, {
        profile: "strict-read-only",
        config: framework.config,
        reconciliation: "none",
      });
      return createMcpServer(framework);
    },
    { strictReadOnly: true },
  );
});

test("an experiment run traces to its investigated criteria without counting as a test", async () => {
  await withObjectFieldsClient(async ({ client, framework }) => {
    await framework.create("project", fieldsObject("project", { id: "project" }));
    await framework.create(
      "scenario",
      fieldsObject("scenario", {
        id: "scenario",
        relations: {
          project: "project",
          partOf: null,
          dependsOn: [],
          commitment: { features: [] },
        },
      }),
    );
    await framework.create(
      "scenario_acceptance_criteria",
      fieldsObject("scenario_acceptance_criteria", {
        id: "criterion",
        relations: { scenario: "scenario", dependsOn: [] },
      }),
    );
    const procedure = {
      setup: "Use the fixed sample input.",
      protocol: ["Run the import and inspect its output."],
      acceptanceCriteria: [{ id: "imports", text: "The input is imported once." }],
    };
    const experiment = await client.callTool({
      name: "experiment_create",
      arguments: {
        object: fieldsObject("experiment", {
          id: "experiment",
          relations: { project: "project", scenarioAcceptanceCriteria: ["criterion"] },
          procedure,
        }),
      },
    });
    expect(experiment.isError).not.toBe(true);
    const run = await client.callTool({
      name: "experiment_run_create",
      arguments: {
        object: fieldsObject("experiment_run", {
          id: "run-1",
          relations: { experiment: "experiment" },
          procedure,
          runAt: "2026-11-25T10:00:00Z",
          report: "The importer produced two outputs.",
          verdict: "failed",
          criterionResults: [{ criterionId: "imports", status: "failed" }],
        }),
      },
    });
    expect(run.isError).not.toBe(true);
    expect(run.structuredContent).toHaveProperty("object.verdict", "failed");
    const purpose = await client.callTool({
      name: "objects_trace",
      arguments: { type: "experiment_run", id: "run-1", mode: "purpose" },
    });
    expect(purpose.isError).not.toBe(true);
    expect(purpose.structuredContent).toHaveProperty(
      "purpose.results",
      expect.arrayContaining([
        { type: "experiment", id: "experiment" },
        { type: "scenario_acceptance_criteria", id: "criterion" },
      ]),
    );
    const tests = await client.callTool({
      name: "objects_trace",
      arguments: { type: "scenario_acceptance_criteria", id: "criterion", mode: "tests" },
    });
    expect(tests.isError).not.toBe(true);
    expect(tests.structuredContent).toHaveProperty("nodes", [
      expect.objectContaining({ type: "scenario_acceptance_criteria", id: "criterion" }),
    ]);
    expect(tests.structuredContent).toHaveProperty("testing.tests", []);
  });
});

test("a same-named custom schema never advertises canonical object tracing", async () => {
  const canonical = structreeDefinitions.find((definition) => definition.name === "feature");
  if (!canonical) throw new Error("Missing feature fixture definition");
  await withObjectFieldsClient(
    async ({ client }) => {
      expect((await client.listTools()).tools.some((tool) => tool.name === "objects_trace")).toBe(
        false,
      );
    },
    [{ ...canonical, schema: BaseObjectSchema, relations: [] }],
  );
});
