import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDocument } from "../domain.js";
import { StructuredIndex } from "../dot-local/structured-index.js";
import { ProfileRegistry } from "../profiles.js";

test("a Studio database cannot be opened as the cache for another model", async () => {
  const directory = await mkdtemp(join(tmpdir(), "studio-ownership-"));
  try {
    const path = join(directory, "studio.sqlite");
    const index = new StructuredIndex({ path, modelId: "alpha" });
    try {
      const profile = new ProfileRegistry().get("universal");
      const document = createDocument(
        { id: "alpha", name: "Alpha", profileId: profile.id },
        profile,
      );
      index.sync({ document, profile, sources: [], sourceFingerprint: "alpha" });
    } finally {
      index.close();
    }
    assert.throws(() => new StructuredIndex({ path, modelId: "beta" }), {
      code: "structured_index_model",
    });
    const reopened = new StructuredIndex({ path, modelId: "alpha" });
    try {
      assert.equal(reopened.query({ table: "studio_views" }).status.modelId, "alpha");
    } finally {
      reopened.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
