import { describe, expect, test } from "bun:test";
import { Schema } from "effect";
import { BaseObjectSchema } from "../lib/base-schema.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import type { ObjectDefinition } from "../lib/types.ts";
import { coreDefinitions } from "../registry.ts";

/**
 * The approved relation model, written out independently of the implementation so a
 * declaration that is moved to another kind, target type or cardinality is caught.
 */
const APPROVED: readonly string[] = [
  "project|partOf|contains|project|one",
  "project_goal|project|owns|project|one",
  "project_goal|partOf|contains|project_goal|one",
  "prr|project|owns|project|one",
  "prr|partOf|contains|prr|one",
  "prr|dependsOn|depends|prr|many",
  "prr|supersedes|relates|prr|many",
  "prr|commitment.goals|justifies|project_goal|many",
  "feature|project|owns|project|one",
  "feature|commitment.goals|justifies|project_goal|many",
  "feature|commitment.requirements|justifies|prr|many",
  "scenario|project|owns|project|one",
  "scenario|partOf|contains|scenario|one",
  "scenario|dependsOn|depends|scenario|many",
  "scenario|commitment.features|justifies|feature|many",
  "scenario|commitment.requirements|justifies|prr|many",
  "scenario_acceptance_criteria|scenario|owns|scenario|one",
  "scenario_acceptance_criteria|dependsOn|depends|scenario_acceptance_criteria|many",
  "scenario_acceptance_criteria|requirements|justifies|prr|many",
  "experiment|project|owns|project|one",
  "experiment|goals|relates|project_goal|many",
  "experiment|features|relates|feature|many",
  "experiment|scenarios|relates|scenario|many",
  "experiment|scenarioAcceptanceCriteria|relates|scenario_acceptance_criteria|many",
  "experiment_run|experiment|owns|experiment|one",
  "adr|commitment.scenarios|justifies|scenario|many",
  "adr|commitment.requirements|justifies|prr|many",
  "adr|partOf|contains|adr|one",
  "adr|dependsOn|depends|adr|many",
  "contract|partOf|contains|contract|one",
  "contract|dependsOn|depends|contract|many",
  "contract|commitsTo|justifies|adr|many",
  "interface|partOf|contains|interface|one",
  "interface|dependsOn|depends|interface|many",
  "interface|usedBy|uses|contract|many",
  "interface|commitsTo|justifies|adr|many",
  "entity|partOf|contains|entity|one",
  "entity|dependsOn|depends|entity|many",
  "entity|usedBy|uses|contract|many",
  "entity|usedIn|uses|interface|many",
  "entity|commitsTo|justifies|adr|many",
  "unit_test|partOf|contains|unit_test|one",
  "unit_test|dependsOn|depends|unit_test|many",
  "unit_test|relatesTo|relates|scenario_test|many",
  "unit_test|commitsTo|justifies|entity|many",
  "scenario_test|partOf|contains|scenario_test|one",
  "scenario_test|dependsOn|depends|scenario_test|many",
  "scenario_test|relatesTo|relates|acceptance_test|many",
  "scenario_test|commitsTo|justifies|interface|many",
  "acceptance_test|partOf|contains|acceptance_test|one",
  "acceptance_test|dependsOn|depends|acceptance_test|many",
  "acceptance_test|commitsTo|justifies|scenario_acceptance_criteria|many",
  "memory|buildsOn|depends|memory|many",
  "memory|supersedes|relates|memory|many",
  "memory|contradicts|relates|memory|many",
  "memory|relatedTo|relates|memory|many",
  "memory|implements|justifies|memory|many",
  "memory|constrains|relates|memory|many",
  "memory|motivatedBy|justifies|memory|many",
  "memory|validatedBy|justifies|memory|many",
  "work_item|parent|relates|work_item|one",
  "work_item|dependencies|depends|work_item|many",
  "planning_milestone|dependencies|depends|work_item|many",
  "planning_sync_point|dependencies|depends|work_item|many",
  "task_queue|project|owns|project|one",
  "safe_portfolio|projects|relates|project|many",
  "safe_value_stream|portfolio|owns|safe_portfolio|one",
  "safe_art|valueStream|owns|safe_value_stream|one",
  "safe_art|project|owns|project|one",
  "safe_team|art|owns|safe_art|one",
  "safe_team|queues|relates|task_queue|many",
  "safe_pi|art|owns|safe_art|one",
  "safe_iteration|pi|owns|safe_pi|one",
  "safe_objective|pi|owns|safe_pi|one",
  "safe_objective|portfolio|owns|safe_portfolio|one",
  "safe_objective|art|owns|safe_art|one",
  "safe_objective|team|owns|safe_team|one",
  "safe_objective|parent|contains|safe_objective|one",
  "safe_objective|goals|justifies|project_goal|many",
  "safe_objective|features|relates|feature|many",
  "safe_objective|workItems|relates|work_item|many",
  "safe_objective|decisions|relates|adr|many",
  "safe_objective|unitTests|relates|unit_test|many",
  "safe_objective|scenarioTests|relates|scenario_test|many",
  "safe_objective|acceptanceTests|relates|acceptance_test|many",
  "safe_observation|objective|owns|safe_objective|one",
  "safe_observation|followUpWorkItems|relates|work_item|many",
  "safe_risk|pi|owns|safe_pi|one",
  "safe_risk|team|owns|safe_team|one",
  "safe_risk|decisions|relates|adr|many",
  "safe_risk|mitigationWorkItems|relates|work_item|many",
  "safe_assignment|pi|owns|safe_pi|one",
  "safe_assignment|team|owns|safe_team|one",
  "safe_assignment|iteration|owns|safe_iteration|one",
  "safe_assignment|feature|relates|feature|one",
  "safe_assignment|workItem|relates|work_item|one",
  "safe_assignment|objectives|relates|safe_objective|many",
  "safe_capability|valueStream|owns|safe_value_stream|one",
  "safe_capability|features|relates|feature|many",
  "safe_capability|goals|justifies|project_goal|many",
];

describe("relation declarations", () => {
  test("every registered relation field is declared exactly as the model states", () => {
    const declared: string[] = [];
    for (const definition of coreDefinitions) {
      for (const descriptor of definition.relations ?? []) {
        declared.push(
          `${definition.name}|${descriptor.path}|${descriptor.kind}|${descriptor.targetType}|${descriptor.cardinality}`,
        );
      }
    }
    expect(declared.sort()).toEqual([...APPROVED].sort());
  });

  test("a relation field provided by a later union branch is accepted", () => {
    const definition = {
      name: "choice",
      directory: "choices",
      description: "A type whose members each provide their own relation field.",
      schema: Schema.Union([
        Schema.Struct({
          ...BaseObjectSchema.fields,
          relations: Schema.Struct({ left: Schema.Array(Schema.String) }),
        }),
        Schema.Struct({
          ...BaseObjectSchema.fields,
          relations: Schema.Struct({ right: Schema.Array(Schema.String) }),
        }),
      ]),
      relations: [{ path: "right", kind: "depends", targetType: "choice", cardinality: "many" }],
    } as unknown as ObjectDefinition;
    expect(() => new ObjectRegistry([definition])).not.toThrow();
  });

  test("a relation field provided by a later branch of a suspended union is accepted", () => {
    const definition = {
      name: "choice",
      directory: "choices",
      description: "A suspended union of members with their own relation field.",
      schema: Schema.suspend(() =>
        Schema.Union([
          Schema.Struct({
            ...BaseObjectSchema.fields,
            relations: Schema.Struct({ left: Schema.Array(Schema.String) }),
          }),
          Schema.Struct({
            ...BaseObjectSchema.fields,
            relations: Schema.Struct({ right: Schema.Array(Schema.String) }),
          }),
        ]),
      ),
      relations: [{ path: "right", kind: "depends", targetType: "choice", cardinality: "many" }],
    } as unknown as ObjectDefinition;
    expect(() => new ObjectRegistry([definition])).not.toThrow();
  });

  test("a recursive relation schema without descriptors is accepted", () => {
    interface RecursiveLinks {
      readonly targets: readonly string[];
      readonly next: RecursiveLinks | null;
    }
    const recursiveLinks: Schema.Codec<RecursiveLinks, RecursiveLinks, never, never> =
      Schema.suspend(() =>
        Schema.Struct({
          targets: Schema.Array(Schema.String),
          next: Schema.NullOr(recursiveLinks),
        }),
      );
    const definition = {
      name: "recursive_links",
      directory: "recursive-links",
      description: "A recursive relation object without graph descriptors.",
      schema: Schema.Struct({ ...BaseObjectSchema.fields, relations: recursiveLinks }),
    } as unknown as ObjectDefinition;
    expect(() => new ObjectRegistry([definition])).not.toThrow();

    const withDescriptor = {
      ...definition,
      relations: [
        {
          path: "targets",
          kind: "depends",
          targetType: "recursive_links",
          cardinality: "many",
        },
        {
          path: "next.next.targets",
          kind: "depends",
          targetType: "recursive_links",
          cardinality: "many",
        },
      ],
    } as unknown as ObjectDefinition;
    const registry = new ObjectRegistry([withDescriptor]);
    expect(() => registry.assertRelationTargets()).not.toThrow();
  });
});
