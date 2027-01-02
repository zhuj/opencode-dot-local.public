import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { ObjectFacade } from "../../lib/types.ts";
import { DomainError } from "../contracts.js";
import { createDocument } from "../domain.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import { registerDiagramTools } from "../mcp.js";
import { ProfileRegistry } from "../profiles.js";
import { ModelService } from "../service.js";
import { checksumDocument } from "../storage.js";

const checksum = "a".repeat(64);
const path = "/fixture/private-card.md";
const candidate = { occurrenceId: "card", width: 460 };

function fixture(mounted: boolean) {
  const denied = (): never => {
    throw new Error("Unexpected write or other operation");
  };
  const registry = new ProfileRegistry();
  const baseline = registry.get("dot-local", "1.1.0");
  const profile = {
    ...baseline,
    viewTypes: [
      ...(baseline.viewTypes ?? []),
      { id: "filter-test", label: "Filter test", nodeTypes: [] },
      { id: "table-test", label: "Table test", renderer: "table" as const },
    ],
  };
  const document = createDocument({ id: "measurement-test", name: "Measurement" }, profile);
  const view = document.views.main;
  view.layout = { structreeMarkdown: "show" };
  document.entities.feature = {
    id: "feature",
    label: "Test Feature",
    type: "feature",
    properties: { sourceId: "native-feature", sourceType: "feature", sourceChecksum: checksum },
  };
  view.nodes.card = { id: "card", entityId: "feature", x: 0, y: 0, width: 220, height: 100 };
  const reads: string[][] = [];
  const source: SourceObject = {
    id: "native-feature",
    entityId: "feature",
    type: "feature",
    body: `${"Private narrative 読む 👋 ".repeat(25)}\n\n- First item\n- Second item`,
    object: {},
    path,
    checksum,
    partial: false,
  };
  let failure: Error | undefined;
  const repository = {
    async get(id: string) {
      expect(id).toBe(document.id);
      return { document: structuredClone(document), checksum: checksumDocument(document) };
    },
    async getSource(...address: string[]) {
      reads.push(address);
      if (failure) throw failure;
      return structuredClone(source);
    },
    resolveModelProfile: () => profile,
    create: denied,
    list: denied,
    transact: denied,
  };
  // Exercise the storage gate without opening actual mounts or databases.
  if (mounted) Object.setPrototypeOf(repository, DotLocalRepository.prototype);
  const service = new ModelService(repository, registry);
  const facade: ObjectFacade = {
    definitions: [],
    create: denied,
    get: denied,
    update: denied,
    delete: denied,
    list: denied,
    search: denied,
    relations: denied,
    resync: denied,
    status: denied,
    close: denied,
  };
  const client = new Client({ name: "measurement-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "measurement-test", version: "1" });
      registerDiagramTools(mcp, facade, { diagram: async () => service });
      return mcp;
    },
    { transport: serverTransport },
  );
  const review = (measurement?: object, viewId = "main") =>
    client.callTool({
      name: "diagram_review_layout",
      arguments: {
        modelId: document.id,
        viewId,
        ...(measurement ? { measureStructreeCard: measurement } : {}),
      },
    });
  return {
    document,
    view,
    reads,
    source,
    review,
    client,
    connect: () => client.connect(clientTransport),
    failSource: (error: Error) => {
      failure = error;
    },
    async close() {
      await client.close();
      await server.close();
      await service.close();
    },
  };
}

async function withReview(
  run: (harness: ReturnType<typeof fixture>) => Promise<void>,
  mounted = true,
) {
  const harness = fixture(mounted);
  try {
    await harness.connect();
    await run(harness);
  } finally {
    await harness.close();
  }
}

test("read-only MCP review is unchanged by default and measures one width deterministically", async () => {
  await withReview(async ({ document, reads, review, client }) => {
    const before = structuredClone(document);
    const tools = (await client.listTools()).tools;
    expect(
      tools.find(({ name }) => name === "diagram_review_layout")?.annotations?.readOnlyHint,
    ).toBe(true);
    const plain = await review();
    expect(plain.isError).not.toBe(true);
    expect(plain.structuredContent).not.toHaveProperty("measurement");
    expect(reads).toEqual([]);

    const narrow = await review({ ...candidate, width: 150 });
    const wide = await review(candidate);
    expect(wide.isError).not.toBe(true);
    if (
      !wide.structuredContent ||
      typeof wide.structuredContent !== "object" ||
      !("measurement" in wide.structuredContent)
    )
      throw new Error("Missing measurement");
    const { measurement, ...reviewReport } = wide.structuredContent;
    expect(plain.structuredContent).toEqual(reviewReport);
    expect(measurement).toMatchObject({
      status: "estimated",
      occurrenceId: "card",
      current: { width: 220, height: 100, fit: "overflow" },
      candidate: { width: 460, fit: "fits", preferredHeight: expect.any(Number) },
      source: { checksum },
      basis: { truncated: false, excluded: expect.any(Array) },
    });
    const preferredHeight = (content: unknown) => {
      if (
        content &&
        typeof content === "object" &&
        "measurement" in content &&
        content.measurement &&
        typeof content.measurement === "object" &&
        "candidate" in content.measurement &&
        content.measurement.candidate &&
        typeof content.measurement.candidate === "object" &&
        "preferredHeight" in content.measurement.candidate &&
        typeof content.measurement.candidate.preferredHeight === "number"
      )
        return content.measurement.candidate.preferredHeight;
      throw new Error("Missing preferred height");
    };
    expect(preferredHeight(narrow.structuredContent)).toBeGreaterThan(
      preferredHeight(wide.structuredContent),
    );
    expect((await review(candidate)).structuredContent).toEqual(wide.structuredContent);
    expect(reads).toEqual(Array(3).fill([document.id, "feature", "native-feature"]));
    expect(document).toEqual(before);
    expect(JSON.stringify(wide)).not.toContain("Private narrative");
    expect(JSON.stringify(wide)).not.toContain(path);
  });
});

test("MCP advertises finite numeric width bounds and rejects literal Infinity", async () => {
  await withReview(async ({ client, reads, review }) => {
    expect((await review({ ...candidate, width: "Infinity" })).isError).toBe(true);
    expect(reads).toEqual([]);
    const { tools } = await client.listTools();
    expect(tools.find(({ name }) => name === "diagram_review_layout")?.inputSchema).toMatchObject({
      properties: {
        measureStructreeCard: {
          properties: { width: { type: "number", exclusiveMinimum: 0, maximum: 1_000_000 } },
        },
      },
    });
  });
});

test("hidden, filtered, non-graph, and ineligible cards do not trigger source reads", async () => {
  await withReview(async ({ document, view, reads, review }) => {
    async function unavailable(reason: string, viewId?: string) {
      const result = await review(candidate, viewId);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        measurement: { status: "unavailable", reason },
      });
      expect(reads).toEqual([]);
    }
    view.layout = { structreeMarkdown: "hide" };
    view.nodeHints = { card: { viewReferenceDisplay: "embed" } };
    await unavailable("markdown-hidden");
    view.layout.structreeMarkdown = "per-node";
    view.nodeHints.card.viewReferenceDisplay = "card";
    await unavailable("markdown-hidden");
    view.layout.structreeMarkdown = "show";
    view.viewTypeId = "filter-test";
    await unavailable("occurrence-not-visible");
    view.viewTypeId = "table-test";
    await unavailable("unsupported-view");
    await unavailable("unsupported-view", "@all");
    view.viewTypeId = "general";
    document.entities.feature.properties.sourceType = "prr";
    await unavailable("unsupported-source");
    document.entities.feature.properties.sourceType = "feature";
    expect((await review({ ...candidate, width: 1_000_001 })).isError).toBe(true);
    expect((await review({ ...candidate, width: 0 })).isError).toBe(true);
    expect(reads).toEqual([]);
    view.layout.structreeMarkdown = "per-node";
    view.nodeHints.card.viewReferenceDisplay = "embed";
    expect((await review(candidate)).structuredContent).toMatchObject({
      measurement: { status: "estimated" },
    });
    expect(reads).toHaveLength(1);
  });
});

test("denied, missing, mismatched, stale, partial, and unverified bodies are not measured", async () => {
  await withReview(async ({ document, source, review, failSource, reads }) => {
    async function unavailable(reason: string, details?: object) {
      const result = await review(candidate);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        measurement: { status: "unavailable", reason, ...details },
      });
      expect(JSON.stringify(result)).not.toContain(path);
      expect(JSON.stringify(result)).not.toContain("Private narrative");
    }
    source.entityId = "other-entity";
    await unavailable("source-identity-mismatch");
    source.entityId = "feature";
    source.checksum = "b".repeat(64);
    await unavailable("source-stale", { source: { checksum: source.checksum } });
    source.checksum = checksum;
    source.partial = true;
    await unavailable("source-partial", { source: { checksum } });
    failSource(new DomainError("NOT_FOUND", path, [], 404));
    await unavailable("source-not-found");
    failSource(new DomainError("FORBIDDEN", path, [], 403));
    await unavailable("source-denied");
    document.entities.feature.properties.sourcePartial = true;
    await unavailable("source-partial");
    delete document.entities.feature.properties.sourcePartial;
    delete document.entities.feature.properties.sourceChecksum;
    await unavailable("source-version-unverified");
    expect(reads).toHaveLength(5);
  });
});

test("non-mounted storage cannot supply a Structree Markdown body", async () => {
  await withReview(async ({ review, reads }) => {
    expect((await review(candidate)).structuredContent).toMatchObject({
      measurement: { status: "unavailable", reason: "unsupported-storage" },
    });
    expect(reads).toEqual([]);
  }, false);
});

test("a bounded prefix cannot report candidate fit for the entire body", async () => {
  await withReview(async ({ source, review }) => {
    source.body = `~~~\n${"手👋x".repeat(6_000)}`;
    expect((await review(candidate)).structuredContent).toMatchObject({
      measurement: {
        status: "estimated",
        candidate: { width: candidate.width, fit: "indeterminate" },
        basis: { truncated: true },
      },
    });
  });
});

test("a narrow code block can overflow horizontally even after increasing height", async () => {
  await withReview(async ({ source, review }) => {
    source.body = "~~~\n漢字を読む\n~~~";
    expect((await review({ ...candidate, width: 60 })).structuredContent).toMatchObject({
      measurement: {
        status: "estimated",
        candidate: { width: 60, fit: "overflow", estimatedHorizontalOverflow: true },
      },
    });
  });
});
