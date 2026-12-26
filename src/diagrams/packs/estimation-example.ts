import type { EstimationNodeKind } from "../../subsystems/estimation/vocabulary.js";
import type { Operation, Profile, Properties } from "../contracts.js";

/** An illustrative shared graph, seen as a mind map in one view and nodes/edges in another. */
export function estimationExampleOperations(profile: Profile): Operation[] {
  const nodeType = (kind: EstimationNodeKind) => {
    const type = profile.nodeTypes.find(
      (type) =>
        (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === kind,
    );
    if (!type) throw new Error(`The estimation example requires estimation:${kind}`);
    return type.id;
  };
  const edgeType = (kind: string) => {
    const type = profile.edgeTypes.find(
      (type) =>
        (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === kind,
    );
    if (!type) throw new Error(`The estimation example requires estimation:${kind}`);
    return type.id;
  };
  const treeType = profile.viewTypes?.find(
    (type) =>
      (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === "tree",
  );
  if (!treeType) throw new Error("The estimation example requires the estimation tree view");
  const operations: Operation[] = [
    { kind: "renameView", viewId: "main", name: "Estimation tree" },
    { kind: "setViewType", viewId: "main", viewTypeId: treeType.id },
    {
      kind: "createView",
      viewId: "graph",
      name: "The same estimation as a graph",
      viewTypeId: "general",
    },
  ];
  const entityIds: string[] = [];
  const relationshipIds: string[] = [];
  const nextOrder = new Map<string, number>();
  function node(
    id: string,
    kind: EstimationNodeKind,
    label: string,
    parent?: string,
    properties: Properties = {},
  ) {
    entityIds.push(id);
    operations.push({
      kind: "createEntity",
      entity: { id, type: nodeType(kind), label, properties },
    });
    if (parent) {
      const edgeId = `parent-${id}`;
      const order = nextOrder.get(parent) ?? 0;
      nextOrder.set(parent, order + 1);
      relationshipIds.push(edgeId);
      operations.push({
        kind: "createRelationship",
        relationship: {
          id: edgeId,
          type: edgeType("parent-of"),
          sourceId: parent,
          targetId: id,
          properties: { order },
        },
      });
    }
  }
  function allocation(
    id: string,
    parent: string,
    label: string,
    points?: [number, number, number],
  ) {
    node(`${id}-role`, "role", label, parent);
    node(
      `${id}-estimate`,
      "estimate",
      "Estimate",
      `${id}-role`,
      points ? { optimistic: points[0], mostLikely: points[1], pessimistic: points[2] } : {},
    );
  }
  node("release", "root", "Estimation workspace");
  node("define", "section", "Stage 1 · Define", "release");
  node("build", "section", "Stage 2 · Implement", "release");
  node("share", "section", "Stage 3 · Share", "release");
  node("improve", "section", "Stage 4 · Improve", "release");

  node("requirements", "task", "Agree on scope", "define");
  allocation("scope-analysis", "requirements", "analysis", [1, 2, 4]);
  node("interaction", "task", "Design keyboard and mouse flow", "define");
  allocation("interaction-analysis", "interaction", "analysis", [2, 3, 5]);
  node("scope-note", "note", "Assumption: the shared graph remains authoritative", "define", {
    kind: "assumption",
  });

  node("editor-category", "category", "Editor", "build");
  node("tree-editor", "task", "Render and edit the tree", "editor-category");
  allocation("tree-coding", "tree-editor", "coding", [3, 5, 8]);
  node("exports", "task", "Export JSON and YAML", "build");
  allocation("export-coding", "exports", "coding", [1, 2, 3]);
  node("mcp", "task", "Expose focused MCP tools", "build");
  allocation("mcp-coding", "mcp", "coding", [2, 3, 5]);

  node("documentation", "task", "Write the user guide", "share");
  allocation("docs-analysis", "documentation", "analysis", [1, 2, 3]);
  node("release-notes", "task", "Prepare release notes", "share");
  allocation("release-admin", "release-notes", "administration", [0, 1, 2]);
  node("feedback", "task", "Try with a real project", "improve");
  allocation("feedback-analysis", "feedback", "analysis", [1, 2, 5]);
  node("follow-up", "task", "Plan follow-up improvements", "improve");
  allocation("follow-up-analysis", "follow-up", "analysis");
  node("feedback-note", "note", "To do: estimate after the first feedback session", "follow-up", {
    kind: "todo",
  });

  for (const [id, kind, sourceId, targetId] of [
    ["implementation-dependency", "depends-on", "tree-editor", "interaction"],
    ["release-requirement", "requires", "release-notes", "documentation"],
    ["export-mcp-link", "relates", "exports", "mcp"],
  ]) {
    relationshipIds.push(id);
    operations.push({
      kind: "createRelationship",
      relationship: {
        id,
        type: edgeType(kind),
        sourceId,
        targetId,
        properties: {},
      },
    });
  }
  for (const viewId of ["main", "graph"])
    operations.push({
      kind: "includeObjects",
      viewId,
      entityIds,
      relationshipIds,
      includeRelations: true,
    });
  operations.push({
    kind: "updateViewLayout",
    viewId: "main",
    nodeHints: {
      define: { branchSide: "right" },
      build: { branchSide: "right" },
      share: { branchSide: "left" },
      improve: { branchSide: "left" },
    },
  });
  return operations;
}
