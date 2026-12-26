import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { MermaidExportResult } from "../export/contracts.js";
import { startServer } from "../server/api.js";

test("HTTP Mermaid route exports a complete frozen read without source writes and honors request guards", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mermaid-http-")),
    app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    let snapshot = await app.service.createModel({
      id: "export-http",
      name: "Export",
      profileId: "mindmap",
    });
    snapshot = await app.service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: { id: "topic", type: "topic", label: "Topic", properties: {} },
        },
      ],
    });
    const url = `${app.url}/api/models/export-http/export/mermaid`;
    const caps = (await (await fetch(`${app.url}/api/export/mermaid/capabilities`)).json()) as {
      targets: unknown[];
    };
    assert.equal(caps.targets.length, 9);
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({ source: { kind: "model" }, package: "bundle" }),
    });
    assert.equal(response.status, 200);
    const result = (await response.json()) as MermaidExportResult;
    assert.equal(result.completeness, "complete");
    assert(result.artifacts.some((file) => file.filename === "diagram.mmd"));
    assert.equal(result.manifest.sourceRevisions[0].checksum, snapshot.checksum);
    assert.equal(result.verification.syntax, "not-run");
    assert.deepEqual(await app.service.getModel("export-http"), snapshot);
    assert.equal((await fetch(url)).status, 405);
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
      403,
    );
    const invalid = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify({ source: { kind: "model" }, references: "unbounded" }),
    });
    assert.equal(invalid.status, 400);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
