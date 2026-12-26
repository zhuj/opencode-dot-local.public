import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import { incoming, nativeAnchor, out, sourceLinks, traceDepth } from "./shared.js";

export const contractsInterfaces: PrefillRecipe = {
  id: "structree.contracts-interfaces",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Contract, interfaces and data responsibilities",
  description:
    "Inspect a native contract or interface with its recorded interfaces, entities, decisions and test specifications. Shared interfaces do not pull in other contracts unless direct consumers are explicitly requested.",
  parameters: [
    nativeAnchor("contract", "Contract or interface", ["contract", "interface"]),
    traceDepth,
    toggle(
      "includeParts",
      "Include structural parts",
      "Follow incoming contract/interface/entity partOf links within the same bounded trace.",
    ),
    toggle(
      "includeDecisions",
      "Include supporting decisions and purpose",
      "Add direct ADR commitments, then their direct scenario/requirements references.",
    ),
    toggle(
      "includeTests",
      "Include directly linked test specifications",
      "Show tests for included interfaces/entities and their related acceptance records.",
    ),
    toggle(
      "includeConsumers",
      "Include other direct consumers",
      "Add contracts explicitly listed by included interfaces/entities; do not expand those contracts.",
      false,
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Add one hop of recorded contract, interface or entity dependencies.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "implementation",
      from: "contract",
      depth: "depth",
      rules: [
        incoming("interface", "usedBy", "contract"),
        incoming("entity", "usedBy", "contract"),
        incoming("entity", "usedIn", "interface"),
        ...["contract", "interface", "entity"].map((type) =>
          incoming(type, "partOf", type, "includeParts"),
        ),
      ],
    },
    {
      id: "decisions",
      from: "implementation",
      when: "includeDecisions",
      rules: ["contract", "interface", "entity"].map((type) => out(type, "commitsTo", "adr")),
    },
    {
      id: "purpose",
      from: "decisions",
      when: "includeDecisions",
      rules: [
        out("adr", "commitment.scenarios", "scenario"),
        out("adr", "commitment.requirements", "prr"),
      ],
    },
    {
      id: "tests",
      from: "implementation",
      when: "includeTests",
      rules: [
        incoming("unit_test", "commitsTo", "entity"),
        incoming("scenario_test", "commitsTo", "interface"),
      ],
    },
    {
      id: "relatedTests",
      from: "tests",
      when: "includeTests",
      rules: [
        out("unit_test", "relatesTo", "scenario_test"),
        out("scenario_test", "relatesTo", "acceptance_test"),
      ],
    },
    {
      id: "testCriteria",
      from: "relatedTests",
      when: "includeTests",
      rules: [
        out("scenario_test", "relatesTo", "acceptance_test"),
        out("acceptance_test", "commitsTo", "scenario_acceptance_criteria"),
      ],
    },
    {
      id: "acceptanceCriteria",
      from: "testCriteria",
      when: "includeTests",
      rules: [out("acceptance_test", "commitsTo", "scenario_acceptance_criteria")],
    },
    {
      id: "consumers",
      from: "implementation",
      when: "includeConsumers",
      rules: [out("interface", "usedBy", "contract"), out("entity", "usedBy", "contract")],
    },
    {
      id: "prerequisites",
      from: "implementation",
      when: "includeDependencies",
      rules: ["contract", "interface", "entity"].map((type) => out(type, "dependsOn", type)),
    },
  ],
  documentation: sourceLinks,
};
