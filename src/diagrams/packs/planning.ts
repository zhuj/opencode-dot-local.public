import {
  type PlanningNodeKind,
  planningVocabulary,
} from "../../subsystems/progress/planning/vocabulary.ts";
import type { NodeType, Profile } from "../contracts.js";
import { planningTypeStyle } from "../planning-notation.js";

export * from "../../subsystems/progress/planning/vocabulary.ts";

const appearance: Record<PlanningNodeKind, Pick<NodeType, "group">> = {
  scope: { group: "Planning" },
  phase: { group: "Planning" },
  milestone: { group: "Events" },
  syncpoint: { group: "Events" },
};
export const planningProfile: Profile = {
  ...planningVocabulary,
  nodeTypes: planningVocabulary.nodeTypes.map(({ ports: _ports, ...type }) => ({
    ...type,
    ...appearance[type.id as PlanningNodeKind],
    ...planningTypeStyle({ systemId: "planning", localTypeId: type.id })!,
  })),
  edgeTypes: planningVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: type.id === "contains" ? "#64748b" : "#3d669b",
    lineStyle: type.id === "relates" ? "dashed" : "solid",
    targetMarker: type.id === "contains" ? "none" : "open-arrow",
  })),
  viewTypes: [
    {
      id: "gantt",
      label: "Planning Gantt",
      group: "Planning",
      purpose: "Schedule existing work and review dependencies and synchronization points.",
      renderer: "planning",
      interaction: "calendar",
      description:
        "Plan the same canonical tasks, phases, milestones and synchronization points on a calendar-day timeline.",
      nodeTypes: [
        ...planningVocabulary.nodeTypes.map((type) => type.id),
        ...planningVocabulary.nodeReferences!,
      ],
      edgeTypes: planningVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};
export const planningViewType = (profile: Profile): string | undefined =>
  profile.viewTypes?.find(
    (type) =>
      (type.systemId ?? profile.id) === "planning" && (type.localTypeId ?? type.id) === "gantt",
  )?.id;
export const isPlanningView = (profile: Profile, id: string | undefined): boolean =>
  id !== undefined &&
  (profile.viewTypes?.find((type) => type.id === id)?.renderer === "planning" ||
    (profile.viewTypes?.find((type) => type.id === id)?.renderer === undefined &&
      planningViewType(profile) === id));
