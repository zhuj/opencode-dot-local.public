import assert from "node:assert/strict";
import test from "node:test";
import {
  loadModelProfile,
  rebaseModelConflict,
  sameDiagramProfileInputs,
} from "../client/profile-load.js";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";

const profile = new ProfileRegistry().get("universal");
const document = createDocument({ id: "sample", name: "Sample", profileId: profile.id }, profile);

test("reloads a mismatched preloaded snapshot and returns only a matching profile", async () => {
  const initial = { document, checksum: "before" };
  const next = { document, checksum: "after" };
  let snapshotReads = 0;
  const loaded = await loadModelProfile(
    async () => {
      snapshotReads++;
      return next;
    },
    async () => ({ revision: document.revision, checksum: next.checksum, profile }),
    initial,
  );
  assert.equal(snapshotReads, 1);
  assert.deepEqual(loaded, { snapshot: next, profile });
});

test("rejects repeated revision mismatches even when checksums match", async () => {
  const snapshot = { document, checksum: "unchanged" };
  let snapshotReads = 0;
  let profileReads = 0;
  await assert.rejects(
    loadModelProfile(
      async () => {
        snapshotReads++;
        return snapshot;
      },
      async () => {
        profileReads++;
        return { revision: document.revision + 1, checksum: snapshot.checksum, profile };
      },
    ),
    /model changed while loading its profile/i,
  );
  assert.equal(snapshotReads, 3);
  assert.equal(profileReads, 3);
});

test("a 409 refresh installs the newly available type before rebasing and retrying", async () => {
  const before = { document, checksum: "before" };
  const type = { ...profile.nodeTypes[0], id: "dot-local:safe_portfolio" };
  const latestProfile = { ...profile, nodeTypes: [...profile.nodeTypes, type] };
  const latest: ModelSnapshot = {
    checksum: "latest",
    document: {
      ...document,
      revision: document.revision + 1,
      entities: {
        portfolio: { id: "portfolio", type: type.id, label: "Portfolio", properties: {} },
      },
    },
  };
  let displayed = before;
  let displayedProfile: Profile = profile;
  let reads = 0;
  const attempted: string[] = [];
  const post = async (expectedChecksum: string, _operations: Operation[]) => {
    attempted.push(expectedChecksum);
    return expectedChecksum === latest.checksum ? 200 : 409;
  };
  const operations: Operation[] = [{ kind: "createView", viewId: "planning", name: "Planning" }];
  assert.equal(await post(before.checksum, operations), 409);

  const retry = await rebaseModelConflict({
    current: () => ({ snapshot: displayed, sequence: 0 }),
    readLatest: () =>
      loadModelProfile(
        async () => (++reads === 1 ? before : latest),
        async () => ({
          revision: latest.document.revision,
          checksum: latest.checksum,
          profile: latestProfile,
        }),
      ),
    accept: (next) => {
      displayed = next.snapshot;
      displayedProfile = next.profile ?? profile;
    },
    rebase: (snapshot) => {
      assert.equal(snapshot.checksum, latest.checksum);
      assert.ok(
        displayedProfile.nodeTypes.some(
          ({ id }) => id === snapshot.document.entities.portfolio.type,
        ),
      );
      return operations;
    },
  });
  assert.ok(retry);
  assert.equal(await post(retry.snapshot.checksum, retry.operations), 200);
  assert.deepEqual(attempted, ["before", "latest"]);
  assert.equal(reads, 2);
});

test("a competing observation wins over a delayed matched conflict read", async () => {
  const before = { document, checksum: "before" };
  const competing = { document, checksum: "competing" };
  let current = { snapshot: before, sequence: 0 };
  const retry = await rebaseModelConflict({
    current: () => current,
    readLatest: async () => {
      current = { snapshot: competing, sequence: 1 };
      return { snapshot: { document, checksum: "delayed" }, profile };
    },
    accept: () => assert.fail("a delayed observation must not be installed"),
    rebase: (snapshot) => {
      assert.equal(snapshot, competing);
      return [];
    },
  });
  assert.equal(retry?.snapshot, competing);
});

test("a layout receipt can reuse its profile, unlike removal of a historical type reference", () => {
  const before = {
    ...document,
    entities: {
      portfolio: {
        id: "portfolio",
        type: "dot-local:safe_portfolio",
        label: "Portfolio",
        properties: {},
      },
    },
  };
  assert.ok(
    sameDiagramProfileInputs(before, {
      ...before,
      revision: before.revision + 1,
      allLayout: { nodes: { portfolio: { x: 10, y: 20, width: 30, height: 40 } }, edges: {} },
    }),
  );
  assert.ok(!sameDiagramProfileInputs(before, { ...before, entities: {} }));
});

test("estimation add/delete reuses mounted vocabulary but changes to native types and pins still reload", () => {
  const mounted = {
    id: "mindmap",
    version: "1.0.0",
    label: "Mixed",
    nodeTypes: [{ id: "estimation:task", systemId: "estimation" }],
    edgeTypes: [{ id: "estimation:parent-of", systemId: "estimation" }],
  } as Profile;
  const added = {
    ...document,
    entities: {
      ...document.entities,
      estimate: {
        id: "estimate",
        type: "estimation:task",
        label: "Work",
        properties: {},
      },
    },
    relationships: {
      ...document.relationships,
      parent: {
        id: "parent",
        type: "estimation:parent-of",
        sourceId: "root",
        targetId: "estimate",
        properties: {},
      },
    },
  };
  assert.equal(sameDiagramProfileInputs(document, added, mounted), true);
  assert.equal(sameDiagramProfileInputs(added, document, mounted), true);
  assert.equal(
    sameDiagramProfileInputs(document, added),
    false,
    "No mounted profile means no fast path.",
  );
  assert.equal(
    sameDiagramProfileInputs(
      added,
      { ...added, profile: { ...added.profile, version: "99.0.0" } },
      mounted,
    ),
    false,
  );
  assert.equal(
    sameDiagramProfileInputs(
      added,
      {
        ...added,
        entities: {
          ...added.entities,
          estimate: { ...added.entities.estimate, type: "dot-local:safe_portfolio" },
        },
      },
      mounted,
    ),
    false,
  );
});

test("General creation and deletion reuse the mounted Universal vocabulary without a profile read", () => {
  const added = {
    ...document,
    entities: {
      ...document.entities,
      concept: { id: "concept", type: "concept", label: "New concept", properties: {} },
    },
  };
  assert.equal(sameDiagramProfileInputs(document, added, profile), true);
  assert.equal(sameDiagramProfileInputs(added, document, profile), true);
  assert.equal(sameDiagramProfileInputs(document, added), false);
  assert.equal(
    sameDiagramProfileInputs(
      document,
      { ...added, systems: [{ id: "mindmap", version: "1.0.0" }] },
      profile,
    ),
    false,
  );
  assert.equal(
    sameDiagramProfileInputs(
      document,
      {
        ...added,
        entities: {
          historical: {
            id: "historical",
            type: "dot-local:safe_portfolio",
            label: "Retained reference",
            properties: {},
          },
        },
      },
      profile,
    ),
    false,
  );
});
