import { expect, test } from "bun:test";
import { FrameworkError } from "../errors.ts";
import type { ScanResult } from "../filesystem.ts";
import {
  createSearchSourceReader,
  searchSourceObservation,
  verifiedSearchSource,
} from "../search-source-verification.ts";
import type { PartialSourceDocument, SourceDocument } from "../types.ts";

function document(id: string, archivedAt?: Date): SourceDocument {
  return {
    key: `record:${id}`,
    type: "record",
    path: `${id}.md`,
    checksum: id,
    body: "body",
    raw: "raw",
    json: {},
    object: {
      id,
      name: id,
      title: id,
      description: "",
      createdAt: new Date(0),
      updatedAt: new Date(0),
      retiredAt: null,
      ...(archivedAt === undefined ? {} : { archivedAt }),
      tags: {},
      metadata: {},
    },
  };
}

function scan(overrides: Partial<ScanResult> = {}): ScanResult {
  return {
    documents: [],
    conflictedKeys: [],
    issues: [],
    complete: true,
    scanned: 0,
    ...overrides,
  };
}

const unexpectedGet = (): never => {
  throw new Error("The phase reader must not fall back to per-ID reads for an authoritative scan.");
};

test("scan omissions retain qualified positive reads, never false absence", async () => {
  const complete = document("complete");
  const hidden = document("archived", new Date(0));
  const observed = searchSourceObservation(
    "record",
    scan({
      documents: [complete, hidden],
      issues: [{ path: "other.md", code: "PATH", message: "untrusted detail" }],
    }),
  );
  expect(observed.lookup("not-observed")).toEqual({ kind: "incomplete" });
  expect(observed.lookup("archived")).toEqual({ kind: "missing" });
  expect(observed.lookup("complete")).toMatchObject({
    kind: "found",
    source: {
      assurance: {
        complete: false,
        identity: "unverified",
        issues: [{ code: "PATH", message: "Source scan reported an issue." }],
      },
    },
  });
  const read = createSearchSourceReader({
    get: unexpectedGet,
    async observeSearchSources() {
      return observed;
    },
  });
  expect(await verifiedSearchSource(read, { ...complete, id: "complete" })).toBeUndefined();
});

test("one phase resolves partial sources and conflicts without presenting them to the scorer", async () => {
  const valid = document("valid");
  const conflict = document("conflict");
  const partial: PartialSourceDocument = {
    ...document("partial"),
    partial: true,
    object: { id: "partial" },
    json: {},
    issues: [],
    identity: { source: "filename", id: "partial", type: "record" },
  };
  const observations: string[] = [];
  const read = createSearchSourceReader({
    get: unexpectedGet,
    async observeSearchSources(type) {
      observations.push(type);
      return searchSourceObservation(
        type,
        scan({
          documents: [valid, partial],
          conflictedKeys: [conflict.key],
          conflictedDocuments: [conflict, { ...conflict, path: "duplicate.md" }],
        }),
      );
    },
  });
  const hit = { type: "record", id: "partial", path: partial.path, checksum: partial.checksum };
  expect(await read("record", "conflict")).toEqual({ kind: "ambiguous" });
  expect(await read("record", "partial")).toMatchObject({
    kind: "found",
    source: { partial: true },
  });
  expect(await verifiedSearchSource(read, hit)).toBeUndefined();
  expect(await verifiedSearchSource(read, { ...valid, id: "valid" })).toMatchObject({
    path: valid.path,
  });
  expect(observations).toEqual(["record"]);
});

test("a failed observation is reused only within its phase and cancellation is not an omission", async () => {
  let observations = 0;
  const facade = {
    get: unexpectedGet,
    observeSearchSources() {
      observations++;
      throw new FrameworkError("SCAN", "unreadable source");
    },
  };
  const read = createSearchSourceReader(facade);
  const confirmation = createSearchSourceReader(facade);
  expect(await Promise.all([read("record", "one"), read("record", "two")])).toEqual([
    { kind: "incomplete" },
    { kind: "incomplete" },
  ]);
  expect(observations).toBe(1);
  expect(await confirmation("record", "one")).toEqual({ kind: "incomplete" });
  expect(observations).toBe(2);

  const controller = new AbortController();
  const cancelled = createSearchSourceReader(
    {
      get: unexpectedGet,
      async observeSearchSources(type, signal) {
        expect(signal).toBe(controller.signal);
        controller.abort();
        return searchSourceObservation(type, scan());
      },
    },
    controller.signal,
  );
  await expect(cancelled("record", "one")).rejects.toMatchObject({ name: "AbortError" });
});

test("custom facades fall back to per-ID reads but must return the requested identity", async () => {
  const source = document("one");
  const ids: string[] = [];
  const read = createSearchSourceReader({
    async get(_type, id) {
      ids.push(id);
      if (id === "missing") throw new FrameworkError("NOT_FOUND", "not found");
      return source;
    },
  });
  expect(await verifiedSearchSource(read, { ...source, id: "one" })).toMatchObject({
    path: source.path,
  });
  expect(await verifiedSearchSource(read, { ...source, id: "wrong" })).toBeUndefined();
  expect(await read("record", "missing")).toEqual({ kind: "missing" });
  expect(ids).toEqual(["one", "wrong", "missing"]);
});
