import assert from "node:assert/strict";
import test from "node:test";
import { fieldHelp } from "../client/field-information.js";
import { typeDescription, typeHelp } from "../type-help.js";

test("self-explanatory coordinates and unknown fields do not get a help button", () => {
  for (const name of ["X", "Node y", "Node width", "Height", "Joint 1 x", "Joint 12 y", "Other"])
    assert.equal(fieldHelp(name), undefined, name);
});

test("connection fields retain role-specific help, including the view-local port position", () => {
  assert.match(fieldHelp("Source port")?.summary ?? "", /outgoing/);
  assert.match(fieldHelp("Target port")?.summary ?? "", /incoming/);
  assert.match(fieldHelp("Side in this view")?.summary ?? "", /side/i);
  assert.match(fieldHelp("Position on side in this view (0–1)")?.summary ?? "", /order/i);
});

test("edge Info uses authored or catalog definitions, without generic filler", () => {
  const type = { id: "association", label: "Association", sources: [], targets: [] };
  assert.equal(typeDescription(type), undefined);
  const association = { ...type, systemId: "archimate4", description: " " };
  assert.match(typeDescription(association) ?? "", /general connection/);
  assert.equal(typeDescription({ ...association, description: " My text " }), "My text");
});

test("node Info uses the type definition, not examples or the generic help fallback", () => {
  const type = { id: "actor", label: "Actor", shape: "rect" as const, color: "#123456" };
  assert.equal(typeDescription(type), undefined);
  assert.equal(typeDescription({ ...type, description: "  " }), undefined);
  const actor = { ...type, systemId: "archimate4", localTypeId: "businessActor" };
  assert.match(typeDescription(actor) ?? "", /performing business behavior/);
  assert.equal(typeDescription(actor), typeHelp(actor, "node").summary);
  assert.equal(typeDescription({ ...actor, description: "  Our actor  " }), "Our actor");
  const note = { ...type, systemId: "universal", localTypeId: "annotation" };
  assert.match(typeDescription(note) ?? "", /shared note/);
});
