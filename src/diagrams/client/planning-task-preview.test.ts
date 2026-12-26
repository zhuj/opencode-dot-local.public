import { describe, expect, test } from "bun:test";
import { planningKind } from "../../subsystems/progress/planning/vocabulary.ts";
import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { nativeId } from "../dot-local/source-identities.js";
import { planningProfile } from "../packs/planning.js";
import {
  planningAttachTaskOperations,
  planningSetScheduleOperations,
} from "../planning-operations.js";
import { OptimisticEdits } from "./optimistic-edits.js";
import { planningTaskPreview } from "./planning-task-preview.js";

const profile: Profile = {
  id: "planning",
  version: "1.0.0",
  label: "Planning",
  description: "",
  constraints: [],
  edgeTypes: [],
  nodeTypes: [
    {
      id: "progress-work-item",
      label: "Work item",
      shape: "rect",
      color: "#123456",
      sourceKind: "dot-local",
      systemId: "progress",
      localTypeId: "work_item",
      properties: {
        status: { type: "string", label: "Status" },
        title: { type: "string", label: "Title" },
        owner: { type: "string", label: "Owner" },
      },
    },
  ],
};
const request: TaskCreateRequest = {
  requestId: "request-123",
  name: "Task-123",
  queueId: "Queue-A",
  title: "Build the thing",
  description: "It works",
  owner: "Ada",
};

describe("native task optimistic preview", () => {
  test("uses the exact native source identity and recognized planning type before confirmation", () => {
    const { entity, operations } = planningTaskPreview(request, profile);
    expect(entity.id).toBe(nativeId("work_item", "task-123"));
    expect(entity.properties).toMatchObject({
      sourceType: "work_item",
      sourceId: "task-123",
      sourcePartial: false,
      taskQueueId: "queue-a",
      taskKind: "task",
      taskOwner: "Ada",
      status: "planned",
      taskStartedAt: null,
      taskCompletedAt: null,
    });
    expect(planningKind(entity, profile)).toBe("task");
    expect(operations).toEqual([{ kind: "createEntity", entity }]);
  });
  test("does not invent source evidence or completion fields, and is stable across retries", () => {
    const first = planningTaskPreview(request, profile),
      second = planningTaskPreview(structuredClone(request), profile);
    expect(first).toEqual(second);
    expect(Object.hasOwn(first.entity.properties, "sourceChecksum")).toBe(false);
    expect(Object.hasOwn(first.entity.properties, "sourcePath")).toBe(false);
    expect(Object.hasOwn(first.entity.properties, "createdAt")).toBe(false);
    expect(first.entity.properties.taskDeadline).toBeNull();
  });
  test("requires a reserved task identity and an actual native work-item type", () => {
    expect(() => planningTaskPreview({ ...request, name: undefined }, profile)).toThrow(
      "stable task name",
    );
    expect(() => planningTaskPreview(request, { ...profile, nodeTypes: [] })).toThrow(
      "canonical task type",
    );
  });
  test("membership and schedule remain queued while native identity gains its confirmed source metadata", () => {
    const composed: Profile = {
      ...planningProfile,
      nodeTypes: [...planningProfile.nodeTypes, ...profile.nodeTypes],
    };
    const initial: ModelSnapshot = {
      checksum: "initial",
      document: {
        schemaVersion: 1,
        id: "model",
        name: "Model",
        revision: 0,
        profile: { id: composed.id, version: composed.version },
        entities: { scope: { id: "scope", type: "scope", label: "Scope", properties: {} } },
        relationships: {},
        views: {
          main: {
            id: "main",
            name: "Main",
            nodes: {
              scope: { id: "scope", entityId: "scope", x: 0, y: 0, width: 172, height: 62 },
            },
            edges: {},
          },
        },
      },
    };
    const edits = new OptimisticEdits({ snapshot: initial, profile: composed });
    const preview = planningTaskPreview(request, composed);
    edits.enqueue("native", preview.operations);
    edits.sending("native");
    edits.enqueue(
      "membership",
      planningAttachTaskOperations(edits.state.snapshot.document, composed, {
        taskId: preview.entity.id,
        parentId: "scope",
        relationshipId: "member",
        viewId: "main",
      }),
    );
    edits.enqueue(
      "schedule",
      planningSetScheduleOperations(edits.state.snapshot.document, composed, {
        taskId: preview.entity.id,
        scopeId: "scope",
        relationshipId: "schedule",
        startDate: "2026-12-16",
        finishDate: "2026-12-18",
        viewId: "main",
      }),
    );
    expect(edits.prepare("membership")).toBeUndefined();
    expect(edits.state.snapshot.document.relationships.schedule.properties.startDate).toBe(
      "2026-12-16",
    );
    const confirmed = {
      ...initial,
      checksum: "native-confirmed",
      document: {
        ...initial.document,
        entities: {
          ...initial.document.entities,
          [preview.entity.id]: {
            ...preview.entity,
            properties: {
              ...preview.entity.properties,
              sourceChecksum: "confirmed-by-native-writer",
              sourcePath: "work-items/task-123.md",
            },
          },
        },
      },
    };
    edits.confirm("native", confirmed);
    expect(edits.prepare("membership")).toBeDefined();
    expect(
      edits.state.snapshot.document.entities[preview.entity.id].properties.sourceChecksum,
    ).toBe("confirmed-by-native-writer");
    expect(edits.state.snapshot.document.relationships.member.targetId).toBe(preview.entity.id);
    expect(edits.state.snapshot.document.relationships.schedule.properties.finishDate).toBe(
      "2026-12-18",
    );
  });
});
