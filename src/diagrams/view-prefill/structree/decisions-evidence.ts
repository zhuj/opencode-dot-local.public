import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import {
  implementationRules,
  incoming,
  nativeAnchor,
  out,
  prerequisiteRules,
  sourceLinks,
  testChain,
  traceDepth,
  verificationRules,
} from "./shared.js";

export const decisionsEvidence: PrefillRecipe = {
  id: "structree.decisions-evidence",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Decision commitments, implementation and test records",
  description:
    "Review an ADR’s direct requirement/scenario commitments, the implementation records that cite it, and linked test specifications. Source citations and test bindings remain authored evidence; this view does not run or certify them.",
  parameters: [
    nativeAnchor("decision", "Architecture decision", ["adr"]),
    traceDepth,
    toggle(
      "includeChildren",
      "Include child decisions",
      "Follow incoming ADR partOf links within the depth limit.",
      false,
    ),
    toggle(
      "includePurpose",
      "Include direct requirements and scenarios",
      "Show the selected decisions’ commitments without expanding unrelated decisions that share them.",
    ),
    toggle(
      "includeTests",
      "Include linked verification records",
      "Trace tests for included implementation and direct scenario criteria; links are not passing results.",
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Add one hop of ADR/implementation/test dependencies after the main walk.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "decisions",
      from: "decision",
      depth: "depth",
      when: "includeChildren",
      rules: [incoming("adr", "partOf", "adr")],
    },
    {
      id: "implementation",
      from: "decisions",
      depth: "depth",
      rules: [...implementationRules, ...verificationRules],
    },
    {
      id: "purpose",
      from: "decisions",
      when: "includePurpose",
      rules: [
        out("adr", "commitment.requirements", "prr"),
        out("adr", "commitment.scenarios", "scenario"),
      ],
    },
    {
      id: "criteria",
      from: "purpose",
      when: "includeTests",
      rules: [
        incoming("scenario_acceptance_criteria", "scenario", "scenario"),
        incoming("scenario_acceptance_criteria", "requirements", "prr"),
      ],
    },
    ...testChain("criteria"),
    {
      id: "prerequisites",
      from: "implementation",
      when: "includeDependencies",
      rules: prerequisiteRules,
    },
  ],
  documentation: sourceLinks,
};
