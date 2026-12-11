import type { NotationVocabulary } from "../../subsystems/base/notation.ts";
import { mindmapVocabulary } from "../../subsystems/mindmap/vocabulary.ts";
import type { NodeType, Profile } from "../contracts.js";
import { NODE_FAMILIES } from "../node-style.js";

type NodeStyle = Pick<NodeType, "shape" | "color" | "fill" | "icon">;

function style(
  vocabulary: NotationVocabulary,
  styles: Record<string, NodeStyle>,
  edgeColor: string,
): Profile {
  return {
    ...vocabulary,
    nodeTypes: vocabulary.nodeTypes.map(({ ports, ...node }) => ({
      ...node,
      ...styles[node.id],
      ...(ports ? { ports: ports.map((port) => ({ ...port, side: "right" as const })) } : {}),
    })),
    edgeTypes: vocabulary.edgeTypes.map((edge) => ({ ...edge, color: edgeColor })),
  };
}

export const mindmapProfile = style(
  mindmapVocabulary,
  {
    topic: { shape: "rounded", ...NODE_FAMILIES.systems, icon: "branch" },
  },
  "#598099",
);
