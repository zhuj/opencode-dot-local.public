import { bpmnVocabulary } from "../../subsystems/bpmn/vocabulary.js";
import { objectReference } from "../../subsystems/object-reference-values.js";
import type { Entity, ModelDocument, ModelSnapshot, Profile, Relationship } from "../contracts.js";

export const entity = (
  id: string,
  type: string,
  properties: Entity["properties"] = {},
  label = id,
): Entity => ({ id, type, label, properties });
export const relation = (
  id: string,
  type: string,
  sourceId: string,
  targetId: string,
  properties: Relationship["properties"] = {},
  label = id,
): Relationship => ({ id, type, sourceId, targetId, label, properties });
export function fixture(
  nodes: Entity[],
  edges: Relationship[] = [],
  id = "model",
): { snapshot: ModelSnapshot; profile: Profile } {
  const document: ModelDocument = {
    schemaVersion: 1,
    id,
    name: "Export fixture",
    revision: 3,
    profile: { id: "mixed", version: "1.0.0" },
    systems: [
      { id: "bpmn", version: bpmnVocabulary.version },
      ...["use-case", "data-type", "class", "sequence", "er"].map((id) => ({
        id,
        version: "0.1.0",
      })),
    ],
    entities: Object.fromEntries(nodes.map((node) => [node.id, node])),
    relationships: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
    views: {},
  };
  const identity = (type: string) => ({
    systemId: type.slice(0, type.indexOf(":")),
    localTypeId: type.slice(type.indexOf(":") + 1),
  });
  const profile: Profile = {
    id: "mixed",
    version: "1.0.0",
    label: "Fixture",
    description: "Mermaid export fixture",
    constraints: [],
    systems: document.systems,
    nodeTypes: [...new Set(nodes.map((node) => node.type))].map((id) => ({
      id,
      label: id,
      shape: "rect" as const,
      color: "#334455",
      ...identity(id),
      ...(id === "universal:view" ? { special: "view" as const } : {}),
      ...(id === "progress:work_item" ? { sourceKind: "dot-local" as const } : {}),
    })),
    edgeTypes: [...new Set(edges.map((edge) => edge.type))].map((id) => ({
      id,
      label: id,
      ...identity(id),
      sources: [...new Set(nodes.map((node) => node.type))],
      targets: [...new Set(nodes.map((node) => node.type))],
    })),
  };
  return { snapshot: { document, checksum: "a".repeat(64) }, profile };
}
export function mermaidFixtures() {
  const flowchart = fixture(
    [
      entity(
        "a",
        "archimate4:applicationComponent",
        { detail: 'A "quoted" [bracket] & <script>\nend; click n call()' },
        '设计 end "quoted"',
      ),
      entity("b", "progress:work_item"),
    ],
    [relation("ab", "universal:custom", "a", "b", { verb: "implements" }, "implements | <x>")],
  );
  const usecase = fixture(
    [
      entity("actor", "use-case:actor", {}, "Customer"),
      entity("order", "use-case:use-case", {}, "Place order"),
      entity("pay", "use-case:use-case", {}, "Pay"),
      entity("system", "use-case:system-boundary", {}, "Store"),
    ],
    [
      relation("part", "use-case:participates-in", "actor", "order"),
      relation("scope", "use-case:in-scope", "order", "system"),
      relation("scope-pay", "use-case:in-scope", "pay", "system"),
      relation("include", "use-case:includes", "order", "pay"),
    ],
  );
  const classModel = fixture(
    [
      entity("order", "class:classifier", {}, "Order"),
      entity("base", "class:classifier", { classifierKind: "interface" }, "Entity"),
      entity("name", "class:property", { ordinal: 0 }, "display name"),
      entity("string", "data-type:scalar", { scalarKind: "string" }, "String"),
      entity("save", "class:operation", { ordinal: 1 }, "save"),
    ],
    [
      relation("owns", "class:owns-property", "order", "name"),
      relation("type", "class:property-type", "name", "string"),
      relation("operation", "class:owns-operation", "order", "save"),
      relation("inherits", "class:realizes", "order", "base"),
    ],
  );
  const er = fixture(
    [
      entity("customer", "er:entity", {}, "Customer"),
      entity("order", "er:entity", {}, "Order"),
      entity("id", "er:attribute", { ordinal: 0 }, "id"),
      entity("uuid", "data-type:scalar", { scalarKind: "uuid" }, "UUID"),
    ],
    [
      relation("owns", "er:owns-attribute", "customer", "id"),
      relation("type", "er:attribute-type", "id", "uuid"),
      relation(
        "places",
        "er:relationship",
        "customer",
        "order",
        { sourceLower: 1, sourceUpper: "1", targetLower: 0, targetUpper: "*", identifying: false },
        "places",
      ),
    ],
  );
  const sequence = fixture(
    [
      entity("interaction", "sequence:interaction"),
      entity("client", "sequence:lifeline", { displayOrder: 0, roleName: "Client" }, "Client"),
      entity("server", "sequence:lifeline", { displayOrder: 1, roleName: "Server" }, "Server"),
      entity("send", "sequence:event", { displayOrder: 0, eventKind: "send" }),
      entity("receive", "sequence:event", { displayOrder: 1, eventKind: "receive" }),
    ],
    [
      relation("client-role", "sequence:has-lifeline", "interaction", "client"),
      relation("server-role", "sequence:has-lifeline", "interaction", "server"),
      relation("send-owner", "sequence:contains", "interaction", "send"),
      relation("receive-owner", "sequence:contains", "interaction", "receive"),
      relation("send-role", "sequence:on-lifeline", "send", "client"),
      relation("receive-role", "sequence:on-lifeline", "receive", "server"),
      relation(
        "call",
        "sequence:message",
        "client",
        "server",
        {
          sendEventRef: objectReference({ type: "node:sequence:event", id: "send" }),
          receiveEventRef: objectReference({ type: "node:sequence:event", id: "receive" }),
          messageKind: "sync-call",
        },
        "Submit order",
      ),
    ],
  );
  const gantt = fixture(
    [
      entity("release", "planning:scope"),
      entity(
        "work",
        "progress:work_item",
        {
          sourceType: "work_item",
          sourceId: "native-work",
          taskQueueId: "queue",
          sourcePartial: false,
        },
        "Implement order",
      ),
      entity(
        "milestone",
        "planning:milestone",
        { date: "2026-12-10", state: "pending" },
        "Release",
      ),
    ],
    [
      relation("contains-work", "planning:contains", "release", "work"),
      relation("contains-event", "planning:contains", "release", "milestone"),
      relation("schedule", "planning:schedules", "release", "work", {
        startDate: "2026-12-01",
        finishDate: "2026-12-03",
      }),
    ],
  );
  const mindmap = fixture(
    [entity("root", "mindmap:topic"), entity("child", "mindmap:topic")],
    [relation("branch", "mindmap:parent-of", "root", "child")],
  );
  const kanban = fixture([
    entity("a", "progress:work_item", { status: "todo" }),
    entity("b", "progress:work_item", { status: "doing" }),
  ]);
  const swimlane = fixture(
    [
      entity("process", "bpmn:process"),
      entity("pool", "bpmn:participant", { processId: "process" }, "Customer"),
      entity("task", "bpmn:task", { processId: "process" }, "Submit"),
      entity("other", "bpmn:participant", {}, "Provider"),
    ],
    [relation("message", "bpmn:message-flow", "task", "other")],
  );
  return {
    flowchart,
    sequence,
    class: classModel,
    er,
    gantt,
    mindmap,
    kanban,
    "use-case": usecase,
    swimlane,
  };
}

export function sequenceFragmentFixture() {
  const base = mermaidFixtures().sequence;
  const nodes = Object.values(base.snapshot.document.entities),
    edges = Object.values(base.snapshot.document.relationships).filter(
      (edge) => !["send-owner", "receive-owner"].includes(edge.id),
    );
  nodes.push(
    entity("alternative", "sequence:fragment", { operator: "alt", displayOrder: 0 }),
    entity("accepted", "sequence:operand", { ordinal: 0, guard: "Accepted" }),
    entity("rejected", "sequence:operand", { ordinal: 1, guard: "Rejected" }),
    entity("other-send", "sequence:event", { eventKind: "send" }),
    entity("other-receive", "sequence:event", { eventKind: "receive" }),
  );
  edges.push(
    relation("fragment-owner", "sequence:contains", "interaction", "alternative"),
    relation("first-operand", "sequence:has-operand", "alternative", "accepted"),
    relation("second-operand", "sequence:has-operand", "alternative", "rejected"),
    relation("send-owner", "sequence:contains", "accepted", "send"),
    relation("receive-owner", "sequence:contains", "accepted", "receive"),
    relation("other-send-owner", "sequence:contains", "rejected", "other-send"),
    relation("other-receive-owner", "sequence:contains", "rejected", "other-receive"),
    relation("other-send-role", "sequence:on-lifeline", "other-send", "client"),
    relation("other-receive-role", "sequence:on-lifeline", "other-receive", "server"),
    relation(
      "other-call",
      "sequence:message",
      "client",
      "server",
      {
        sendEventRef: objectReference({ type: "node:sequence:event", id: "other-send" }),
        receiveEventRef: objectReference({ type: "node:sequence:event", id: "other-receive" }),
        messageKind: "async-signal",
      },
      "Report rejection",
    ),
  );
  return fixture(nodes, edges);
}
