import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import {
  dependentRules,
  downstreamRules,
  experimentContext,
  experimentIncoming,
  hierarchyTypes,
  incoming,
  nativeAnchor,
  nativeTypes,
  out,
  ownedRules,
  ownershipRules,
  prerequisiteRules,
  purposeRules,
  sourceLinks,
  traceDepth,
} from "./shared.js";

export const changeImpact: PrefillRecipe = {
  id: "structree.change-impact",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Recorded dependents and change review scope",
  description:
    "Walk incoming dependencies and explicit traceability from a changed native record. This identifies records to review, not proven effects. Owner and rationale context never expand into unrelated sibling work.",
  parameters: [
    nativeAnchor("start", "Changed record", nativeTypes),
    traceDepth,
    toggle(
      "includeTests",
      "Include related verification records",
      "Include recorded test specifications and supporting test links.",
    ),
    toggle(
      "includeExperiments",
      "Include related experiments and runs",
      "Include investigations explicitly referring to a reached record and their runs.",
    ),
    toggle(
      "includeHierarchy",
      "Include recorded child records",
      "Treat incoming partOf links as additional bounded review scope, without changing containment.",
      false,
    ),
    toggle(
      "includeContext",
      "Include direct owner, purpose and prerequisites",
      "Add one outgoing context hop after the impact walk; context cannot become a fresh impact frontier.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "impact",
      from: "start",
      depth: "depth",
      rules: [
        ...downstreamRules,
        ...dependentRules,
        ...ownedRules,
        ...experimentIncoming,
        ...hierarchyTypes.map((type) => incoming(type, "partOf", type, "includeHierarchy")),
      ],
    },
    {
      id: "context",
      from: "impact",
      when: "includeContext",
      rules: [
        ...purposeRules,
        ...ownershipRules,
        ...prerequisiteRules,
        ...experimentContext,
        out("experiment_run", "experiment", "experiment"),
      ],
    },
  ],
  documentation: sourceLinks,
};
