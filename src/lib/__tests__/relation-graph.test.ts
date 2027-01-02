import { describe, expect, test } from "bun:test";
import { buildRelationGraph } from "../relation-graph.ts";
import type { ObjectDefinition, ReadDocument } from "../types.ts";

function document(type: string, id: string, relations: unknown): ReadDocument {
  const object = {
    id,
    name: id,
    title: id,
    description: "",
    createdAt: new Date("2026-12-02T12:00:00.000Z"),
    updatedAt: new Date("2026-12-02T12:00:00.000Z"),
    retiredAt: null,
    tags: {},
    metadata: {},
    relations,
  };
  return {
    key: `${type}:${id}`,
    type,
    object,
    body: "",
    path: `${type}/${id}.md`,
    checksum: "checksum",
    raw: "",
    json: {},
  } as unknown as ReadDocument;
}

const definitions = [
  {
    name: "work_item",
    directory: "work-items",
    description: "Work items.",
    schema: {} as never,
    relations: [
      { path: "dependencies", kind: "depends", targetType: "work_item", cardinality: "many" },
    ],
  },
  {
    name: "planning_milestone",
    directory: "planning-milestones",
    description: "Milestones.",
    schema: {} as never,
  },
] satisfies readonly ObjectDefinition[];

describe("typed envelope targets", () => {
  test("an envelope targetType wins over the descriptor when the id overlaps a work_item", () => {
    const graph = buildRelationGraph(
      [
        document("work_item", "holder", {
          dependencies: [
            { targetType: "planning_milestone", targetId: "shared", type: "FS", lagDays: 3 },
          ],
        }),
        document("work_item", "shared", {}),
        document("planning_milestone", "shared", {}),
      ],
      definitions,
    );
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]?.declaredType).toBe("planning_milestone");
    expect(graph.edges[0]?.actualType).toBe("planning_milestone");
    expect(graph.edges[0]?.to).toMatchObject({ type: "planning_milestone", id: "shared" });
    expect(graph.edges[0]?.toKey).toBe("planning_milestone:shared");
  });

  test("an envelope milestone ref with only a work_item owner targets the milestone type", () => {
    const graph = buildRelationGraph(
      [
        document("work_item", "holder", {
          dependencies: [
            { targetType: "planning_milestone", targetId: "shared", type: "FS", lagDays: 0 },
          ],
        }),
        document("work_item", "shared", {}),
      ],
      definitions,
    );
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]?.declaredType).toBe("planning_milestone");
    expect(graph.edges[0]?.actualType).toBeNull();
    expect(graph.edges[0]?.targetOwners).toBe(1);
    expect(graph.edges[0]?.to).toMatchObject({ type: "planning_milestone", id: "shared" });
    expect(graph.edges[0]?.toKey).toBe("planning_milestone:shared");
  });

  test("a bare string id with a sole milestone owner still resolves that owner", () => {
    const graph = buildRelationGraph(
      [
        document("work_item", "holder", { dependencies: ["shared"] }),
        document("planning_milestone", "shared", {}),
      ],
      definitions,
    );
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]?.declaredType).toBe("work_item");
    expect(graph.edges[0]?.actualType).toBe("planning_milestone");
    expect(graph.edges[0]?.to.type).toBe("planning_milestone");
  });

  test("a bare string id still resolves through the descriptor declared type", () => {
    const graph = buildRelationGraph(
      [
        document("work_item", "holder", { dependencies: ["shared"] }),
        document("work_item", "shared", {}),
        document("planning_milestone", "shared", {}),
      ],
      definitions,
    );
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]?.declaredType).toBe("work_item");
    expect(graph.edges[0]?.to.type).toBe("work_item");
  });
});
