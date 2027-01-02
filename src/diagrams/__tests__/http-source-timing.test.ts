import "reflect-metadata";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelSnapshot } from "../contracts.js";
import type { SourcePerformanceEvent } from "../dot-local/performance.js";
import { startServer } from "../server/api.js";

for (const mode of ["default deferred", "immediate compatibility"] as const)
  test(`${mode}: filesystem-backed HTTP saves expose their actual phases, correlated timings and exact UTF-8 sizes`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "http-source-timing-"));
    const events: SourcePerformanceEvent[] = [];
    const app = await startServer({
      storagePaths: [join(directory, "storage")],
      port: 0,
      indexIdleMs: 60_000,
      ...(mode === "immediate compatibility" ? { deferIndex: false } : {}),
      onPerformance: (event) => {
        events.push(event);
      },
    });
    try {
      const [model] = await app.service.listModels();
      const base = await app.service.getModel(model!.id);
      const type = app.service
        .getModelProfile(base.document)
        .nodeTypes.find(
          (type) => type.systemId === "estimation" && type.localTypeId === "task",
        )!.id;
      const submit = () =>
        fetch(`${app.url}/api/models/${model!.id}/changes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
          body: JSON.stringify({
            expectedRevision: base.document.revision,
            expectedChecksum: base.checksum,
            operations: [
              {
                kind: "createEntity",
                entity: { id: "timed-task", type, label: "Zoë — Ω", properties: {} },
              },
            ],
          }),
        });
      events.length = 0;
      const response = await submit(),
        body = await response.text();
      expect(response.status).toBe(200);
      expect(Number(response.headers.get("x-diagram-response-bytes"))).toBe(
        Buffer.byteLength(body, "utf8"),
      );
      expect(Number(response.headers.get("content-length"))).toBe(Buffer.byteLength(body, "utf8"));
      expect(Buffer.byteLength(body, "utf8")).toBeGreaterThan(body.length);
      const timing = response.headers.get("server-timing")!;
      for (const stage of [
        "request",
        "model.queue",
        "source.lease",
        "observe.native",
        "transaction.read-set",
        "transaction.project-changes",
        "source.prepared-value",
        "source.commit",
        "response.json",
      ])
        expect(timing).toContain(`${stage};dur=`);
      expect(timing).not.toContain("source.parse;dur=");
      if (mode === "default deferred") {
        expect(timing).not.toContain("index.prepare;dur=");
        expect(timing).not.toContain("index.sync;dur=");
      } else expect(timing).toContain("index.sync;dur=");
      expect(timing.length).toBeLessThanOrEqual(4096);
      const requestId = response.headers.get("x-request-id");
      expect(requestId).toMatch(/^[a-f0-9-]{36}$/);
      const correlated = events.filter((event) => event.operationId === requestId);
      expect(correlated.some((event) => event.stage === "model.queue")).toBe(true);
      expect(correlated.some((event) => event.stage === "source.commit")).toBe(true);
      expect(correlated.some((event) => event.stage === "source.prepared-value")).toBe(true);
      expect(correlated.filter((event) => event.stage === "observe.native")).toHaveLength(2);
      expect(correlated.some((event) => event.stage === "index.sync")).toBe(
        mode === "immediate compatibility",
      );
      expect(
        correlated.every((event) => Number.isFinite(event.durationMs) && event.durationMs >= 0),
      ).toBe(true);
      const saved = JSON.parse(body) as ModelSnapshot;
      expect(saved.document.entities["timed-task"]!.label).toBe("Zoë — Ω");
      expect(saved.document.revision).toBe(base.document.revision + 1);
      expect(saved.persistence).toEqual({
        source: "committed",
        index: mode === "default deferred" ? "pending" : "fresh",
      });
      if (mode === "default deferred") {
        expect(saved.projectionEpoch).toBeUndefined();
        expect(saved.projectionGeneration).toBeUndefined();
      } else {
        expect(saved.projectionEpoch).toBe(base.projectionEpoch);
        expect(saved.projectionGeneration).toBeGreaterThan(base.projectionGeneration!);
      }
      expect((await app.service.getModel(model!.id)).checksum).toBe(saved.checksum);

      // A separate explicit query publishes the pending generation. Its derived
      // phases must not be charged to the already-completed save request.
      const beforeQuery = events.length;
      const query = await fetch(`${app.url}/api/storages/${model!.id}/index/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          table: "studio_nodes",
          columns: ["id", "label"],
          where: [{ field: "id", op: "eq", value: "timed-task" }],
        }),
      });
      expect(query.status).toBe(200);
      expect(await query.json()).toMatchObject({
        rows: [{ id: "timed-task", label: "Zoë — Ω" }],
        freshness: { revision: saved.document.revision, sourceFingerprint: saved.checksum },
      });
      if (mode === "default deferred") {
        const derived = events
          .slice(beforeQuery)
          .filter((event) => ["index.prepare", "index.sync"].includes(event.stage));
        expect(derived.map((event) => event.stage)).toEqual(["index.prepare", "index.sync"]);
        expect(derived.every((event) => event.operationId !== requestId)).toBe(true);
      }
      const indexed = await app.service.getModel(model!.id);
      expect(indexed.document).toEqual(saved.document);
      expect(indexed.checksum).toBe(saved.checksum);
      expect(indexed.projectionEpoch).toBe(base.projectionEpoch);
      expect(indexed.projectionGeneration).toBeGreaterThan(base.projectionGeneration!);

      const rejected = await submit(),
        errorBody = await rejected.text();
      expect(rejected.status).toBe(409);
      expect(rejected.headers.get("x-request-id")).not.toBe(requestId);
      expect(rejected.headers.get("server-timing")).toContain("response.json;dur=");
      expect(Number(rejected.headers.get("x-diagram-response-bytes"))).toBe(
        Buffer.byteLength(errorBody),
      );
      expect(Number(rejected.headers.get("content-length"))).toBe(Buffer.byteLength(errorBody));
      expect((await app.service.getModel(model!.id)).checksum).toBe(saved.checksum);
    } finally {
      await app.close();
      await rm(directory, { recursive: true, force: true });
    }
  }, 60000);
