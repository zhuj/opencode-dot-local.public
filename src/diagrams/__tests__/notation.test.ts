import assert from "node:assert/strict";
import test from "node:test";
import { createBpmnConnectionCheck, validateBpmn } from "../../subsystems/bpmn/validation.js";
import { bpmnVocabulary } from "../../subsystems/bpmn/vocabulary.js";
import { validateDfd } from "../../subsystems/dfd/validation.js";
import { dfdVocabulary } from "../../subsystems/dfd/vocabulary.js";
import { wbsVocabulary } from "../../subsystems/wbs/vocabulary.js";
import { bpmnProfile } from "../packs/bpmn.js";
import * as bpmnRules from "../packs/bpmn-validation.js";
import { dfdProfile } from "../packs/dfd.js";
import * as dfdRules from "../packs/dfd-validation.js";
import { wbsProfile } from "../packs/wbs.js";

test("notation profiles add presentation without changing the authored vocabulary", () => {
  for (const [vocabulary, profile] of [
    [bpmnVocabulary, bpmnProfile],
    [dfdVocabulary, dfdProfile],
    [wbsVocabulary, wbsProfile],
  ] as const) {
    const { nodeTypes, edgeTypes, viewTypes, ...metadata } = profile;
    assert(viewTypes?.length);
    assert.deepEqual(vocabulary, {
      ...metadata,
      nodeTypes: nodeTypes.map(({ shape, color, fill, group, icon, ...type }) => type),
      edgeTypes: edgeTypes.map(
        ({ color, group, lineStyle, sourceMarker, targetMarker, ...type }) => type,
      ),
    });
  }
  assert.deepEqual(wbsVocabulary.constraints, [{ kind: "forest", edgeTypes: ["decomposes"] }]);
  assert.equal(wbsVocabulary.edgeTypes[0].maxIncoming, 1);
});

test("BPMN sequence flows cannot cross an authored process boundary", () => {
  assert.equal(bpmnRules.createBpmnConnectionCheck, createBpmnConnectionCheck);
  assert.equal(bpmnRules.validateBpmn, validateBpmn);
  const document = {
    entities: {
      a: { id: "a", type: "process", properties: {} },
      b: { id: "b", type: "process", properties: {} },
      source: { id: "source", type: "task", properties: { processId: "a" } },
      peer: { id: "peer", type: "task", properties: { processId: "a" } },
      target: { id: "target", type: "task", properties: { processId: "b" } },
    },
    relationships: {
      flow: {
        id: "flow",
        type: "sequence-flow",
        sourceId: "source",
        targetId: "target",
        properties: {},
      },
    },
  };
  const check = createBpmnConnectionCheck(document, bpmnVocabulary);
  assert.equal(check("sequence-flow", "source", "peer"), undefined);
  const message = "Sequence Flow cannot cross a Process or Sub-Process boundary.";
  assert.equal(check("sequence-flow", "source", "target"), message);
  const diagnostics = [
    {
      code: "bpmn_invalid_connection",
      severity: "error",
      message,
      elementIds: ["flow", "source", "target"],
    },
  ];
  assert.deepEqual(validateBpmn(document, bpmnVocabulary), diagnostics);

  const origin = <T extends { id: string }>(type: T) => ({
    ...type,
    id: `bpmn:${type.id}`,
    systemId: "bpmn",
    localTypeId: type.id,
  });
  const composed = {
    ...dfdVocabulary,
    systems: [{ id: "bpmn", version: "1.0.0" }],
    nodeTypes: [...dfdVocabulary.nodeTypes, ...bpmnVocabulary.nodeTypes.map(origin)],
    edgeTypes: [...dfdVocabulary.edgeTypes, ...bpmnVocabulary.edgeTypes.map(origin)],
  };
  const namespaced = {
    entities: Object.fromEntries(
      Object.entries(document.entities).map(([id, entity]) => [
        id,
        {
          ...entity,
          type: `bpmn:${entity.type}`,
        },
      ]),
    ),
    relationships: { flow: { ...document.relationships.flow, type: "bpmn:sequence-flow" } },
  };
  assert.equal(
    createBpmnConnectionCheck(namespaced, composed)("bpmn:sequence-flow", "source", "target"),
    message,
  );
  assert.deepEqual(validateBpmn(namespaced, composed), diagnostics);
});

test("DFD validates payload captions against the model-local type origin", () => {
  assert.equal(dfdRules.validateDfd, validateDfd);
  const composed = {
    id: "wbs",
    edgeTypes: [{ id: "dfd:flow", systemId: "dfd", localTypeId: "data-flow" }, { id: "data-flow" }],
  };
  const document = {
    relationships: {
      valid: { id: "valid", type: "dfd:flow", properties: { data: "Order details" } },
      invalid: { id: "invalid", type: "dfd:flow", properties: { data: "Order\ndetails" } },
      foreign: { id: "foreign", type: "data-flow", properties: { data: "" } },
    },
  };
  assert.deepEqual(validateDfd(document, composed), [
    {
      code: "dfd_data_caption",
      severity: "error",
      elementIds: ["invalid"],
      message: "Data carried must be a nonblank single line of at most 256 characters.",
    },
  ]);
});
