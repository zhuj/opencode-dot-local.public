import {
  type EstimationNodeKind,
  estimationDocumentation,
  estimationVocabulary,
} from "../../subsystems/estimation/vocabulary.ts";
import type { NodeType, Profile } from "../contracts.js";
import { NODE_FAMILIES } from "../node-style.js";

export * from "../../subsystems/estimation/vocabulary.ts";

const appearance: Record<
  EstimationNodeKind,
  Pick<NodeType, "shape" | "color" | "fill" | "group" | "icon">
> = {
  root: { shape: "rounded", ...NODE_FAMILIES.scope, icon: "folder", group: "Scope" },
  section: { shape: "rounded", ...NODE_FAMILIES.scope, icon: "layers", group: "Scope" },
  task: { shape: "rect", ...NODE_FAMILIES.work, icon: "task", group: "Work" },
  category: { shape: "rounded", ...NODE_FAMILIES.coordination, icon: "layers", group: "Work" },
  role: { shape: "rounded", ...NODE_FAMILIES.systems, icon: "person", group: "Work" },
  estimate: { shape: "rect", ...NODE_FAMILIES.assurance, icon: "chart", group: "Estimates" },
  note: { shape: "document", ...NODE_FAMILIES.direction, icon: "note", group: "Notes" },
};

export const estimationProfile: Profile = {
  ...estimationVocabulary,
  nodeTypes: estimationVocabulary.nodeTypes.map((type) => ({
    ...type,
    ...appearance[type.id as EstimationNodeKind],
  })),
  edgeTypes: estimationVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: type.id === "parent-of" ? "#7b8798" : type.id === "relates" ? "#826c9b" : "#986a32",
    lineStyle: type.id === "parent-of" ? "solid" : "dashed",
    targetMarker: type.id === "parent-of" || type.id === "relates" ? "none" : "open-arrow",
    group: type.id === "parent-of" ? "Estimation hierarchy" : "Cross-links",
  })),
  viewTypes: [
    {
      id: "tree",
      label: "Estimation tree",
      group: "Estimation",
      documentation: estimationDocumentation,
      purpose: "Estimate decomposed scope while retaining unknown values and shared identities.",
      renderer: "estimation",
      interaction: "hierarchy",
      description:
        "Edit estimation scope as a two-sided mind map. Every item remains an ordinary graph node; only parent-of edges contribute to totals.",
      nodeTypes: estimationVocabulary.nodeTypes.map((type) => type.id),
      edgeTypes: estimationVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};

export function estimationViewType(profile: Profile): string | undefined {
  return profile.viewTypes?.find(
    (type) =>
      (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === "tree",
  )?.id;
}

export function isEstimationView(profile: Profile, viewTypeId: string | undefined): boolean {
  if (viewTypeId === undefined) return false;
  const renderer = profile.viewTypes?.find((type) => type.id === viewTypeId)?.renderer;
  return (
    renderer === "estimation" ||
    (renderer === undefined && estimationViewType(profile) === viewTypeId)
  );
}
