import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { SvgExportResult } from "../export/svg.js";
import { startServer } from "../server/api.js";

test("HTTP SVG exports a frozen current view through existing request guards without source writes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "svg-export-http-")),
    app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    let snapshot = await app.service.createModel({
      id: "svg-http",
      name: "SVG HTTP",
      profileId: "mindmap",
    });
    snapshot = await app.service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: { id: "visible", type: "topic", label: "Visible topic", properties: {} },
        },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          occurrence: {
            id: "visible-node",
            entityId: "visible",
            x: 80,
            y: 60,
            width: 180,
            height: 90,
          },
        },
        {
          kind: "createEntity",
          entity: { id: "other", type: "topic", label: "Other view only", properties: {} },
        },
        { kind: "createView", viewId: "other-view", name: "Other" },
        {
          kind: "addNodeOccurrence",
          viewId: "other-view",
          occurrence: {
            id: "other-node",
            entityId: "other",
            x: 500,
            y: 60,
            width: 180,
            height: 90,
          },
        },
      ],
    });
    const url = `${app.url}/api/models/svg-http/export/svg`;
    const headers = { "Content-Type": "application/json", "X-Diagram-Client": "1" };
    const request = (body: unknown, customHeaders: Record<string, string> = headers) =>
      fetch(url, { method: "POST", headers: customHeaders, body: JSON.stringify(body) });
    const capabilities = (await (await fetch(`${app.url}/api/export/svg/capabilities`)).json()) as {
      readOnly: boolean;
      renderers: string[];
    };
    assert.equal(capabilities.readOnly, true);
    assert(capabilities.renderers.includes("graph"));
    const response = await request({ viewId: "main" });
    assert.equal(response.status, 200);
    const result = (await response.json()) as SvgExportResult;
    assert.equal(result.completeness, "complete");
    assert.equal(result.artifacts[0].filename, "svg-http-main.svg");
    assert(result.artifacts[0].content.includes("Visible topic"));
    assert(!result.artifacts[0].content.includes("Other view only"));
    assert.equal(result.manifest.model.checksum, snapshot.checksum);
    assert.equal(result.manifest.model.revision, snapshot.document.revision);
    assert.deepEqual(await app.service.getModel("svg-http"), snapshot);
    assert.equal((await fetch(url)).status, 405);
    assert.equal(
      (await request({ viewId: "main" }, { "Content-Type": "application/json" })).status,
      403,
    );
    assert.equal(
      (await request({ viewId: "main" }, { ...headers, Origin: "https://untrusted.example" }))
        .status,
      403,
    );
    assert.equal((await request({ viewId: "main", filename: "../outside.svg" })).status, 400);
    assert.equal((await request({ viewId: "main", snapshot: "working" })).status, 400);
    assert.equal((await request({ viewId: "missing" })).status, 404);
    assert.deepEqual(await app.service.getModel("svg-http"), snapshot);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
