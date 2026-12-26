import { expect, test } from "bun:test";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";

test("capabilities distinguish a clean probe, misplaced records and a mixed collection without importing", async () => {
  await withObjectFieldsClient(async ({ client, directory, framework }) => {
    const capabilities = async (detail: string) => {
      const { structuredContent } = await client.callTool({
        name: "dot_local_capabilities",
        arguments: { detail },
      });
      if (!structuredContent || typeof structuredContent !== "object") throw new Error("No report");
      if (!("sourceVisibility" in structuredContent)) throw new Error("No placement observation");
      return structuredContent.sourceVisibility;
    };
    const listed = async () =>
      (await client.callTool({ name: "objects_list", arguments: { type: "project" } }))
        .structuredContent;
    const first = await capabilities("summary");
    expect(first).toMatchObject({ state: "no-nesting-detected", probeComplete: true, count: 0 });
    const nested = path.join(directory, "objects/objects/projects");
    await mkdir(nested, { recursive: true });
    await writeFile(path.join(nested, "foreign.md"), "untrusted source");
    const warning = await capabilities("full");
    expect(warning).toMatchObject({
      state: "incomplete",
      count: 1,
      locations: [{ directory: "objects/projects", count: 1 }],
      revision: expect.any(String),
      nextAction: expect.stringContaining("preview-placement"),
    });
    expect(await listed()).toMatchObject({ total: 0, complete: true });
    await framework.create("project", fieldsObject("project"), "control");
    expect(await listed()).toMatchObject({ total: 1, complete: true });
    expect(await capabilities("summary")).toEqual(warning);
    expect(await readdir(nested)).toEqual(["foreign.md"]);
  });
});
