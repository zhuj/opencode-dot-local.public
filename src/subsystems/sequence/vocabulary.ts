import type { NotationVocabulary } from "../base/notation.ts";

export const SEQUENCE_SYSTEM_ID = "sequence";
export const SEQUENCE_VERSION = "0.1.0";
export const SEQUENCE_NODE_KINDS = [
  "interaction",
  "lifeline",
  "event",
  "execution",
  "fragment",
  "operand",
] as const;
export type SequenceNodeKind = (typeof SEQUENCE_NODE_KINDS)[number];
export const SEQUENCE_EDGE_KINDS = [
  "has-lifeline",
  "contains",
  "has-operand",
  "on-lifeline",
  "execution-on",
  "starts-at",
  "finishes-at",
  "precedes",
  "message",
  "typed-by",
  "represents",
  "executes",
] as const;
export type SequenceEdgeKind = (typeof SEQUENCE_EDGE_KINDS)[number];
export const SEQUENCE_OWNERSHIP_EDGES = ["has-lifeline", "contains", "has-operand"] as const;

export const sequenceVocabulary: NotationVocabulary = {
  id: "sequence",
  version: "0.1.0",
  label: "Ordered interaction",
  description:
    "Canonical ordered interaction objects, members and relations with source-owned validation.",
  dependencies: [
    {
      id: "archimate4",
      version: "4.0.0",
    },
    {
      id: "class",
      version: "0.1.0",
    },
    {
      id: "data-type",
      version: "0.1.0",
    },
    {
      id: "use-case",
      version: "0.1.0",
    },
  ],
  nodeReferences: [
    "archimate4:applicationComponent",
    "archimate4:businessActor",
    "archimate4:device",
    "archimate4:node",
    "archimate4:role",
    "archimate4:systemSoftware",
    "class:classifier",
    "class:operation",
    "data-type:alias",
    "data-type:collection",
    "data-type:enum",
    "data-type:record",
    "data-type:scalar",
    "data-type:union",
    "dot-local:safe_team",
    "use-case:actor",
  ],
  nodeTypes: [
    {
      id: "interaction",
      label: "Interaction",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        scenarioScope: {
          type: "string",
          label: "Chosen scenario/variant scope",
        },
        completeness: {
          type: "enum",
          label: "Specification state",
          options: ["partial", "complete"],
          default: "partial",
        },
      },
    },
    {
      id: "lifeline",
      label: "Lifeline role",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        roleName: {
          type: "string",
          label: "Role or instance name",
          required: true,
        },
        displayOrder: {
          type: "number",
          label: "Preferred display order only",
          integer: true,
          minimum: 0,
        },
      },
    },
    {
      id: "event",
      label: "Occurrence event",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        eventKind: {
          type: "enum",
          label: "Occurrence kind",
          options: ["send", "receive", "occurrence"],
          default: "send",
        },
        displayOrder: {
          type: "number",
          label: "Preferred display order only",
          integer: true,
          minimum: 0,
        },
      },
    },
    {
      id: "execution",
      label: "Execution span",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        displayOrder: {
          type: "number",
          label: "Preferred display order only",
          integer: true,
          minimum: 0,
        },
      },
    },
    {
      id: "fragment",
      label: "Combined or referenced fragment",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        operator: {
          type: "enum",
          label: "Operator",
          options: ["alt", "opt", "loop", "par", "critical", "ref"],
          default: "alt",
        },
        displayOrder: {
          type: "number",
          label: "Preferred display order only",
          integer: true,
          minimum: 0,
        },
        minIterations: {
          type: "number",
          label: "Minimum loop iterations",
          integer: true,
          minimum: 0,
          default: 0,
        },
        maxIterations: {
          type: "string",
          label: "Maximum loop iterations or *",
          default: "*",
        },
        referencedInteractionRef: {
          type: "string",
          label: "Referenced interaction for ref",
          format: "object-reference",
          required: false,
        },
      },
    },
    {
      id: "operand",
      label: "Fragment operand",
      properties: {
        description: {
          type: "string",
          label: "Description",
        },
        ordinal: {
          type: "number",
          label: "Authored member order",
          integer: true,
          minimum: 0,
          required: true,
          default: 0,
        },
        guard: {
          type: "string",
          label: "Authored guard",
        },
      },
    },
  ],
  edgeTypes: [
    {
      id: "has-lifeline",
      label: "Owns lifeline",
      sources: ["interaction"],
      targets: ["lifeline"],
      connections: [
        {
          source: "interaction",
          target: "lifeline",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "contains",
      label: "Owns interaction item",
      sources: ["interaction", "operand"],
      targets: ["event", "execution", "fragment"],
      connections: [
        {
          source: "interaction",
          target: "event",
        },
        {
          source: "interaction",
          target: "execution",
        },
        {
          source: "interaction",
          target: "fragment",
        },
        {
          source: "operand",
          target: "event",
        },
        {
          source: "operand",
          target: "execution",
        },
        {
          source: "operand",
          target: "fragment",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "has-operand",
      label: "Owns operand",
      sources: ["fragment"],
      targets: ["operand"],
      connections: [
        {
          source: "fragment",
          target: "operand",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      singleOwner: true,
    },
    {
      id: "on-lifeline",
      label: "Event occurs on",
      sources: ["event"],
      targets: ["lifeline"],
      connections: [
        {
          source: "event",
          target: "lifeline",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "execution-on",
      label: "Execution on",
      sources: ["execution"],
      targets: ["lifeline"],
      connections: [
        {
          source: "execution",
          target: "lifeline",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "starts-at",
      label: "Execution starts at",
      sources: ["execution"],
      targets: ["event"],
      connections: [
        {
          source: "execution",
          target: "event",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "finishes-at",
      label: "Execution finishes at",
      sources: ["execution"],
      targets: ["event"],
      connections: [
        {
          source: "execution",
          target: "event",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
    },
    {
      id: "precedes",
      label: "Occurrence precedes",
      sources: ["event"],
      targets: ["event"],
      connections: [
        {
          source: "event",
          target: "event",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      properties: {
        reason: {
          type: "string",
          label: "Reason for authored order",
        },
      },
      description:
        "Authored semantic partial order, independent of coordinates, source-file order and displayOrder.",
    },
    {
      id: "message",
      label: "Message",
      sources: ["lifeline"],
      targets: ["lifeline"],
      connections: [
        {
          source: "lifeline",
          target: "lifeline",
        },
      ],
      allowSelf: true,
      allowParallel: true,
      properties: {
        messageKind: {
          type: "enum",
          label: "Message kind",
          options: ["sync-call", "async-call", "async-signal", "reply"],
          default: "sync-call",
        },
        sendEventRef: {
          type: "string",
          label: "Send occurrence",
          format: "object-reference",
          required: true,
        },
        receiveEventRef: {
          type: "string",
          label: "Receive occurrence",
          format: "object-reference",
          required: true,
        },
        payloadTypeRef: {
          type: "string",
          label: "Optional shared payload type",
          format: "object-reference",
          required: false,
        },
        signatureRef: {
          type: "string",
          label: "Optional operation signature",
          format: "object-reference",
          required: false,
        },
        replyToMessageRef: {
          type: "string",
          label: "Optional canonical call message for reply",
          format: "object-reference",
          required: false,
        },
      },
    },
    {
      id: "typed-by",
      label: "Lifeline role typed by",
      sources: ["lifeline"],
      targets: ["class:classifier"],
      connections: [
        {
          source: "lifeline",
          target: "class:classifier",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
      description: "Classifier of the role, not identity of a runtime instance.",
    },
    {
      id: "represents",
      label: "Role represents participant",
      sources: ["lifeline"],
      targets: [
        "use-case:actor",
        "archimate4:businessActor",
        "archimate4:role",
        "archimate4:applicationComponent",
        "archimate4:node",
        "archimate4:device",
        "archimate4:systemSoftware",
        "dot-local:safe_team",
      ],
      connections: [
        {
          source: "lifeline",
          target: "use-case:actor",
        },
        {
          source: "lifeline",
          target: "archimate4:businessActor",
        },
        {
          source: "lifeline",
          target: "archimate4:role",
        },
        {
          source: "lifeline",
          target: "archimate4:applicationComponent",
        },
        {
          source: "lifeline",
          target: "archimate4:node",
        },
        {
          source: "lifeline",
          target: "archimate4:device",
        },
        {
          source: "lifeline",
          target: "archimate4:systemSoftware",
        },
        {
          source: "lifeline",
          target: "dot-local:safe_team",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
      description:
        "A role references its retained canonical subject; multiple roles may intentionally reference the same subject.",
    },
    {
      id: "executes",
      label: "Execution refers to operation",
      sources: ["execution"],
      targets: ["class:operation"],
      connections: [
        {
          source: "execution",
          target: "class:operation",
        },
      ],
      allowSelf: false,
      allowParallel: false,
      maxOutgoing: 1,
      description: "Specification of executed behavior, not an observed successful run.",
    },
  ],
  constraints: [
    {
      kind: "forest",
      edgeTypes: ["has-lifeline", "contains", "has-operand"],
    },
    {
      kind: "acyclic",
      edgeTypes: ["precedes"],
    },
  ],
};
