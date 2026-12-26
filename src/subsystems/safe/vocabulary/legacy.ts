import { aiEdges, coreEdges, sharedAiEdges } from "./legacy-edges.ts";
import { aiNodes, coreNodes } from "./legacy-nodes.ts";
import type { SafeVocabulary } from "./types.ts";

export const safeCoreVocabulary: SafeVocabulary = {
  id: "safe-core",
  version: "1.0.0",
  label: "SAFe Core",
  description:
    "Model portfolios, delivery teams, work, planning, and value in the Core SAFe operating model.",
  nodeTypes: coreNodes,
  edgeTypes: coreEdges,
  constraints: [
    { kind: "acyclic", edgeTypes: ["organizes", "decomposesInto"] },
    { kind: "acyclic", edgeTypes: ["dependsOn"] },
    { kind: "acyclic", edgeTypes: ["nextStage"] },
  ],
};

export const safeAiVocabulary: SafeVocabulary = {
  id: "safe-ai",
  version: "1.0.0",
  label: "SAFe AI-Native",
  description:
    "Model outcome-driven work, AI-Native teams and workflows, evidence, and governance alongside Core SAFe delivery.",
  nodeTypes: [...coreNodes, ...aiNodes],
  edgeTypes: [...sharedAiEdges, ...aiEdges],
  constraints: [
    ...safeCoreVocabulary.constraints,
    { kind: "forest", edgeTypes: ["refinesOutcome"] },
  ],
};
