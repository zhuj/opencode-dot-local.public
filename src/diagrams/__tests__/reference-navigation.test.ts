import assert from "node:assert/strict";
import test from "node:test";
import {
  assertReferencedView,
  readReferencedModel,
  referenceNavigationAddress,
} from "../client/reference-navigation.js";
import type { ModelSnapshot } from "../contracts.js";
import { createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";

const profile = new ProfileRegistry().get("universal");
function fixture(id = "remote"): ModelSnapshot {
  const document = createDocument({ id, name: id }, profile);
  document.views.detail = { id: "detail", name: "Detail", nodes: {}, edges: {} };
  document.views.dynamic = {
    id: "dynamic",
    name: "Dynamic",
    nodes: {},
    edges: {},
    sources: [{ id: "current" }],
  };
  return { document, checksum: `${id}-initial` };
}

test("explicit reference addresses require both a canonical owner and a view, including All model", () => {
  assert.deepEqual(referenceNavigationAddress("remote", "@all"), {
    modelId: "remote",
    viewId: "@all",
  });
  assert.deepEqual(referenceNavigationAddress("remote", "detail"), {
    modelId: "remote",
    viewId: "detail",
  });
  for (const [modelId, viewId] of [
    [undefined, "detail"],
    ["remote", undefined],
    ["", "detail"],
    ["remote", ""],
    ["../remote", "detail"],
  ])
    assert.throws(
      () => referenceNavigationAddress(modelId, viewId),
      /referenced view address.*invalid/,
    );
});

test("local, external, dynamic and All model references return the exact fresh observation and mounted profile", async () => {
  for (const modelId of ["local", "remote"]) {
    const snapshot = fixture(modelId),
      before = structuredClone(snapshot);
    const observation = { snapshot, profile };
    const reads: string[] = [];
    for (const viewId of ["detail", "dynamic", "@all"]) {
      const actual = await readReferencedModel({ modelId, viewId }, async (id) => {
        reads.push(id);
        return observation;
      });
      assert.equal(actual, observation, "The atomic profile/snapshot pair must be retained.");
    }
    assert.deepEqual(
      reads,
      [modelId, modelId, modelId],
      "Each explicit open refreshes the canonical target.",
    );
    assert.deepEqual(snapshot, before);
  }
});

test("fresh reads accept restored views and reject a subsequently deleted view instead of reopening cached content", async () => {
  const cached = fixture(),
    address = { modelId: "remote", viewId: "restored" };
  const restored = structuredClone(cached);
  restored.document.views.restored = { id: "restored", name: "Restored", nodes: {}, edges: {} };
  const deleted = structuredClone(restored);
  delete deleted.document.views.restored;
  const before = [cached, restored, deleted].map((value) => structuredClone(value));
  let latest = restored,
    reads = 0;
  const read = async () => {
    reads++;
    return { snapshot: latest };
  };
  assert.equal((await readReferencedModel(address, read))?.snapshot, restored);
  latest = deleted;
  await assert.rejects(
    readReferencedModel(address, read),
    /Referenced view "remote\/restored" was not found\./,
  );
  assert.equal(reads, 2);
  assert.deepEqual(
    [cached, restored, deleted],
    before,
    "Validation must not modify source snapshots.",
  );
});

test("missing targets never borrow a same-ID view or All model from another owner", async () => {
  const local = fixture("local");
  for (const viewId of ["detail", "@all"]) {
    const address = { modelId: "remote", viewId };
    assert.throws(
      () => assertReferencedView(local.document, address),
      new RegExp(`Referenced model "remote".*remote/${viewId}`),
    );
    await assert.rejects(
      readReferencedModel(address, async () => ({ snapshot: local })),
      /Referenced model "remote"/,
    );
  }
  await assert.rejects(
    readReferencedModel({ modelId: "local", viewId: "absent" }, async () => ({ snapshot: local })),
    /Referenced view "local\/absent" was not found\./,
  );
});

test("read failures preserve the exact address and leave the caller on its current canvas", async () => {
  const current = fixture("local"),
    failure = new Error("Model was not found.");
  let displayed = current;
  await assert.rejects(
    async () => {
      const next = await readReferencedModel(
        { modelId: "missing", viewId: "detail" },
        async (): Promise<{ snapshot: ModelSnapshot }> => {
          throw failure;
        },
      );
      if (next) displayed = next.snapshot;
    },
    (error) =>
      error instanceof Error &&
      error.cause === failure &&
      /missing\/detail.*Model was not found/.test(error.message),
  );
  assert.equal(displayed, current);
});

test("superseded reference reads cannot navigate or surface an obsolete failure", async () => {
  for (const fail of [false, true]) {
    let active = true;
    let complete!: () => void;
    const gate = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const pending = readReferencedModel(
      { modelId: "remote", viewId: "detail" },
      async () => {
        await gate;
        if (fail) throw new Error("Obsolete failure");
        return { snapshot: fixture("wrong-owner") };
      },
      () => active,
    );
    active = false;
    complete();
    assert.equal(await pending, undefined);
  }
  let reads = 0;
  assert.equal(
    await readReferencedModel(
      { modelId: "remote", viewId: "detail" },
      async () => {
        reads++;
        return { snapshot: fixture() };
      },
      () => false,
    ),
    undefined,
  );
  assert.equal(reads, 0);
});
