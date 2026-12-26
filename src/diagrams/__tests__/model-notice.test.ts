import assert from "node:assert/strict";
import test from "node:test";
import {
  isMatchedPendingReceipt,
  type ModelNotice,
  parseModelNotice,
  snapshotFromNotice,
} from "../client/model-notice.js";
import type { ModelSnapshot } from "../contracts.js";
import { snapshotVersion } from "../snapshot-order.js";

function fixture(): { base: ModelSnapshot; fresh: ModelNotice } {
  const base: ModelSnapshot = {
    checksum: "source",
    projectionEpoch: "cache",
    projectionGeneration: 4,
    persistence: { source: "committed", index: "pending" },
    document: {
      schemaVersion: 1,
      id: "m",
      name: "Model",
      revision: 7,
      profile: { id: "mindmap", version: "1" },
      entities: { a: { id: "a", type: "topic", label: "A", properties: {} } },
      relationships: {},
      views: {},
    },
  };
  return {
    base,
    fresh: {
      modelId: "m",
      checksum: "source",
      revision: 7,
      projectionEpoch: "cache",
      projectionGeneration: 5,
      persistence: { source: "committed", index: "fresh" },
    },
  };
}

test("index freshness events retain the document cache without a model fetch", () => {
  const { base, fresh } = fixture(),
    notice = parseModelNotice(JSON.parse(JSON.stringify(fresh)))!;
  const next = snapshotFromNotice(base, notice)!;
  assert(next);
  assert.equal(next.document, base.document);
  assert.equal(next.document.entities.a, base.document.entities.a);
  assert.equal(next.persistence?.index, "fresh");
  assert.equal(next.projectionGeneration, 5);
  assert.equal(base.persistence?.index, "pending");
  assert.equal(
    snapshotFromNotice(next, { ...fresh, persistence: { source: "committed", index: "pending" } }),
    next,
    "An out-of-order pending hint cannot downgrade a fresh receipt at the same generation.",
  );
});

test("new source data, cache epochs, stale generations and incomplete events require reconciliation", () => {
  const { base, fresh } = fixture();
  for (const changed of [
    { checksum: "other" },
    { modelId: "other" },
    { revision: 8 },
    { projectionEpoch: "replaced" },
    { projectionGeneration: 3 },
    { projectionGeneration: undefined },
  ])
    assert.equal(snapshotFromNotice(base, { ...fresh, ...changed }), undefined);
  const legacy = parseModelNotice({ modelId: "m", checksum: "source", revision: 7 });
  assert(legacy);
  assert.equal(snapshotFromNotice(base, legacy), undefined);
});

test("malformed event metadata is not installed in the cache", () => {
  const { fresh } = fixture();
  for (const value of [
    null,
    [],
    {},
    { ...fresh, revision: -1 },
    { ...fresh, projectionGeneration: Infinity },
    { ...fresh, projectionEpoch: 12 },
    { ...fresh, persistence: { source: "committed", index: "unknown" } },
    {
      ...fresh,
      persistence: { source: "committed", index: "fresh", error: { message: "invalid" } },
    },
  ])
    assert.equal(parseModelNotice(value), undefined);
});

test("a matched durable source receipt needs no reread and later freshness uses the real prior SQL anchor", () => {
  const { base, fresh } = fixture();
  base.persistence = { source: "committed", index: "fresh" };
  const receipt: ModelSnapshot = {
    document: { ...base.document, revision: 8 },
    checksum: "next-source",
    persistence: { source: "committed", index: "pending" },
  };
  assert(isMatchedPendingReceipt(base, base.checksum, receipt, true));
  assert(
    !isMatchedPendingReceipt({ ...base, checksum: "newer-source" }, base.checksum, receipt, true),
  );
  assert(
    !isMatchedPendingReceipt(base, base.checksum, { ...receipt, persistence: undefined }, true),
  );
  assert(
    !isMatchedPendingReceipt(base, base.checksum, receipt, false),
    "A superseded request cannot resurrect an ABA rollback to the same checksum.",
  );
  const notice = { ...fresh, checksum: receipt.checksum, revision: 8 };
  assert.equal(
    snapshotFromNotice(receipt, notice),
    undefined,
    "An initial unsequenced load has no trusted prior cache epoch.",
  );
  const indexed = snapshotFromNotice(receipt, notice, snapshotVersion(base))!;
  assert(indexed);
  assert.equal(indexed.document, receipt.document);
  assert.equal(indexed.projectionGeneration, 5);
  assert.equal(
    receipt.projectionGeneration,
    undefined,
    "Pending source data must not claim an old SQL generation.",
  );
  assert.equal(
    snapshotFromNotice(receipt, { ...notice, projectionGeneration: 4 }, snapshotVersion(base)),
    undefined,
  );
  assert.equal(
    snapshotFromNotice(receipt, { ...notice, projectionEpoch: "recreated" }, snapshotVersion(base)),
    undefined,
  );
  const reconciled = snapshotFromNotice(base, { ...fresh, persistence: undefined });
  assert.equal(
    reconciled?.projectionGeneration,
    5,
    "Same-checksum repairs without a write envelope still advance ordering.",
  );
  assert.equal(reconciled?.document, base.document);
});
