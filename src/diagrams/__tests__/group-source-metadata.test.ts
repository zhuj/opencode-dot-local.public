import assert from "node:assert/strict";
import test from "node:test";
import { createNativeSourceCatalog } from "../../app/source-catalog.js";
import { structreeDefinitions } from "../../subsystems/structree/registry.js";
import { composeModelProfile } from "../composition.js";
import { containerRelationOwner } from "../container-membership.js";
import { liveSourceProfiles } from "../dot-local/live-profiles.js";

test("native ownership carries exact registry direction through custom profiles and composition", () => {
  const catalog = createNativeSourceCatalog(structreeDefinitions);
  const definitions = catalog.definitions.map((definition) => ({
    ...definition,
    group: "project" as const,
  }));
  const profiles = liveSourceProfiles(definitions),
    source = profiles.find((profile) => profile.id === "project-sources")!;
  const profile = composeModelProfile(
    { profile: { id: source.id, version: source.version } },
    profiles,
  );
  for (const definition of definitions)
    for (const relation of definition.relations) {
      const type = profile.edgeTypes.find((type) => type.localTypeId === relation.edgeId)!;
      const owner = relation.kind === "contains" || relation.kind === "owns" ? "target" : undefined;
      assert.equal(type.containment, owner, relation.edgeId);
      assert.equal(
        containerRelationOwner(type, {
          id: "test",
          type: type.id,
          sourceId: "child",
          targetId: "parent",
          properties: {},
        }),
        owner,
      );
    }
});
