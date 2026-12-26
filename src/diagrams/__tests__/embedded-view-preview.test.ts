import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import test from "node:test";
import { DomainError, type Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { embeddedViewPreviewBudget } from "../preview-policy.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { viewPreviewApi } from "../server/view-preview-api.js";
import type { ModelService } from "../service.js";
import {
  type ReferencedTargetRenderer,
  referencedViewPreview,
  renderReferencedTarget,
  renderViewSvg,
} from "../svg-preview.js";
import { viewReferenceId } from "../view-references.js";

function fixture() {
  const profile = new ProfileRegistry().get("universal"),
    ref = viewReferenceId("embed", "detail"),
    back = viewReferenceId("embed", "main");
  const document = applyOperations(
    createDocument({ id: "embed", name: "Embed" }, profile),
    profile,
    [
      { kind: "createView", viewId: "detail", name: "Detail" },
      {
        kind: "createEntity",
        entity: { id: "target", type: "concept", label: "<script>unsafe</script>", properties: {} },
      },
      ...[
        [ref, "detail"],
        [back, "main"],
      ].map(([id, viewId]) => ({
        kind: "createEntity" as const,
        entity: { id, type: "view", label: viewId, properties: { modelId: "embed", viewId } },
      })),
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "wrapper", entityId: ref, x: 20, y: 10, width: 400, height: 280 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "detail",
        occurrence: { id: "target-node", entityId: "target", x: 10, y: 15, width: 180, height: 80 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "detail",
        occurrence: { id: "back-reference", entityId: back, x: 220, y: 15, width: 150, height: 80 },
      },
      {
        kind: "updateViewLayout",
        viewId: "main",
        nodeHints: { wrapper: { viewReferenceDisplay: "embed" } },
      },
      {
        kind: "updateViewLayout",
        viewId: "detail",
        nodeHints: { "back-reference": { viewReferenceDisplay: "embed" } },
      },
    ],
  );
  return { profile, document, ref, back, snapshot: { document, checksum: "b".repeat(64) } };
}
function nativeFixture() {
  const f = fixture();
  f.profile.viewTypes = [
    ...(f.profile.viewTypes ?? []),
    { id: "class-test", label: "Class", renderer: "class" },
  ];
  f.document.views.detail.viewTypeId = "class-test";
  return f;
}
function responseCapture() {
  const result = { status: 0, headers: {} as Record<string, string>, body: "" };
  const response = {
    setHeader(name: string, value: string) {
      result.headers[name] = value;
    },
    writeHead(status: number, headers: Record<string, string>) {
      result.status = status;
      Object.assign(result.headers, headers);
    },
    end(body: string) {
      result.body = body;
    },
  } as unknown as ServerResponse;
  return { result, response };
}
test("SVG rendering without randomUUID retains embedded previews and isolates clip IDs across renders", () => {
  const f = fixture(),
    view = projectView(f.document, f.profile, "main"),
    before = structuredClone(f.snapshot);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");
  let outputs: string[];
  try {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    assert.equal(typeof globalThis.crypto.randomUUID, "undefined");
    assert.equal(typeof globalThis.crypto.getRandomValues, "function");
    outputs = [
      renderViewSvg(f.snapshot, f.profile, view).svg,
      renderViewSvg(f.snapshot, f.profile, view).svg,
    ];
  } finally {
    if (descriptor) Object.defineProperty(globalThis.crypto, "randomUUID", descriptor);
    else Reflect.deleteProperty(globalThis.crypto, "randomUUID");
  }
  const ids = outputs.map((svg) => {
    assert.ok(
      svg.includes("<image"),
      "Nested view previews still render without the secure-context API.",
    );
    const clips = [...svg.matchAll(/<clipPath\b[^>]*id="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(clips.length, 2);
    for (const id of clips) assert.ok(svg.includes(`clip-path="url(#${id})"`));
    return clips;
  });
  assert.equal(new Set(ids.flat()).size, 4, "Two exports may coexist without clip ID collisions.");
  assert.deepEqual(f.snapshot, before, "Rendering must not mutate the model.");
});
test("inline references project one bounded isolated scene; nested references remain cards and target objects never become outer occurrences", () => {
  const f = fixture(),
    before = structuredClone(f.document),
    target = f.document.entities[f.ref];
  const preview = referencedViewPreview(f.snapshot, f.profile, "main", target);
  assert.equal(preview.state, "ready");
  assert.ok(preview.href?.startsWith("data:image/svg+xml"));
  const svg = decodeURIComponent(preview.href!.split(",").slice(1).join(","));
  assert.ok(svg.includes("&lt;script&gt;unsafe&lt;/script&gt;"));
  assert.equal(svg.includes("<script>"), false);
  assert.equal(svg.includes("<image"), false, "Depth one prevents A→B→A recursive embedding.");
  assert.equal(
    svg.includes("data-embed-panel="),
    false,
    "Nested references remain cards without an empty preview panel.",
  );
  assert.ok(new TextEncoder().encode(svg).byteLength <= 24 * 1024);
  const view = projectView(f.document, f.profile, "main"),
    graph = projectDiagram(f.snapshot, view, f.profile);
  assert.deepEqual(
    graph.children.map((child) => child.id),
    ["node:wrapper"],
  );
  assert.equal(graph.children[0].args?.embedded, true);
  assert.equal(graph.children[0].args?.entityId, f.ref);
  assert.equal(
    graph.children[0].children.length,
    0,
    "Target ports and IDs are not editable descendants in the outer model.",
  );
  assert.ok(renderViewSvg(f.snapshot, f.profile, view).svg.includes("<image"));
  assert.deepEqual(
    f.document,
    before,
    "Rendering never materializes target content, query membership or geometry.",
  );
});
test("self references, unavailable targets and external targets have explicit read-only states", () => {
  const f = fixture();
  assert.equal(
    referencedViewPreview(f.snapshot, f.profile, "main", f.document.entities[f.back]).state,
    "cycle",
  );
  const unknown = {
    ...f.document.entities[f.ref],
    properties: { modelId: "embed", viewId: "missing" },
  };
  assert.equal(referencedViewPreview(f.snapshot, f.profile, "main", unknown).state, "unavailable");
  const external = {
    ...f.document.entities[f.ref],
    properties: { modelId: "external-model", viewId: "external-view" },
  };
  const preview = referencedViewPreview(f.snapshot, f.profile, "main", external);
  assert.equal(preview.state, "external");
  const url = new URL(preview.href!, "http://127.0.0.1");
  assert.equal(url.pathname, "/api/models/external-model/view-preview");
  assert.equal(url.searchParams.get("viewId"), "external-view");
  assert.equal(
    referencedViewPreview(f.snapshot, f.profile, "main", external, false).href,
    undefined,
  );
});
test("every referenced-view occurrence beyond the former 64 cap renders its preview", () => {
  const f = fixture(),
    main = f.document.views.main,
    cache = new DiagramProjectionCache();
  assert.equal(embeddedViewPreviewBudget(), Infinity);
  assert.equal(embeddedViewPreviewBudget(true), 0, "Embedded scenes stay terminal");
  f.document.entities.note = {
    id: "note",
    type: "annotation",
    label: "A note",
    properties: { text: "**Authored content**" },
  };
  // Content embeds are independent of referenced-view previews.
  main.nodes = { note: { id: "note", entityId: "note", x: 0, y: 0, width: 300, height: 200 } };
  main.nodeHints = { note: { viewReferenceDisplay: "embed" } };
  const references = 80;
  for (let i = 0; i < references; i++) {
    const id = `reference-${i}`;
    main.nodes[id] = { id, entityId: f.ref, x: i * 420, y: 300, width: 400, height: 280 };
    main.nodeHints[id] = { viewReferenceDisplay: "embed" };
  }
  const view = projectView(f.document, f.profile, "main");
  const graph = projectDiagram(f.snapshot, view, f.profile, cache);
  assert.equal(
    graph.children.filter((node) => node.args?.embedState === "ready").length,
    references,
    "Occurrences beyond the former cap render instead of showing a budget placeholder",
  );
  const last = graph.children.find((node) => node.id === "node:reference-79")!;
  assert.equal(last.args?.embedState, "ready");
  assert.ok(last.args?.embedHref, "The last occurrence carries its preview image");
  assert.equal(
    graph.children.find((node) => node.id === "node:note")?.args?.embeddedKind,
    "content",
  );
  const output = renderViewSvg(f.snapshot, f.profile, view, 16 * 1024 * 1024);
  assert.equal(
    (output.svg.match(/<image\b/g) ?? []).length,
    references,
    "SVG and canvas render every referenced view",
  );
  assert.doesNotMatch(output.svg, /Preview budget reached/);
  delete main.nodes["reference-0"];
  delete main.nodeHints["reference-0"];
  const refreshed = projectDiagram(
    f.snapshot,
    projectView(f.document, f.profile, "main"),
    f.profile,
    cache,
  );
  assert.equal(
    refreshed.children.filter((node) => node.args?.embedState === "ready").length,
    references - 1,
  );
});
test("embedded target scenes never render nested view, Markdown, or structured-content embeddings", async () => {
  const f = fixture(),
    detail = f.document.views.detail;
  f.profile.nodeTypes.push({
    id: "native-memory",
    localTypeId: "memory",
    systemId: "memory",
    sourceKind: "dot-local",
    label: "Memory",
    shape: "document",
    color: "#52657c",
  });
  f.document.entities.memory = {
    id: "memory",
    type: "native-memory",
    label: "Knowledge",
    properties: { sourceType: "memory", sourceId: "knowledge", sourceChecksum: "a".repeat(64) },
  };
  f.document.entities.note = {
    id: "note",
    type: "annotation",
    label: "A note",
    properties: { text: "**Authored content**" },
  };
  f.document.entities.external = {
    id: "external",
    type: "view",
    label: "Other model",
    properties: { modelId: "other", viewId: "main" },
  };
  for (const [index, id] of ["memory", "note", "external"].entries()) {
    detail.nodes[id] = { id, entityId: id, x: index * 380, y: 300, width: 360, height: 240 };
    detail.nodeHints![id] = { viewReferenceDisplay: "embed" };
  }
  const before = structuredClone(f.document),
    view = projectView(f.document, f.profile, "detail");
  const direct = projectDiagram(f.snapshot, view, f.profile);
  assert.equal(
    direct.children.filter((node) => node.args?.embedded === true).length,
    4,
    "The authored target has active embeddings when opened normally",
  );
  const assertTerminal = (svg: string) => {
    assert.equal(
      /<image\b|<foreignObject\b|data-embed-panel=|data-content-embed=|\/api\/models\//.test(svg),
      false,
      "An embedded scene has no embedded content or resources of its own",
    );
    assert.match(svg, /Knowledge/);
    assert.match(svg, /Other model/);
  };
  const local = referencedViewPreview(f.snapshot, f.profile, "main", f.document.entities[f.ref]);
  assert.equal(local.state, "ready");
  assertTerminal(decodeURIComponent(local.href!.split(",").slice(1).join(",")));
  assertTerminal(
    renderViewSvg(f.snapshot, f.profile, view, 128 * 1024, {}, { embedded: true }).svg,
  );
  const captured = responseCapture();
  const service = {
    getModel: async () => f.snapshot,
    getModelProfile: () => f.profile,
  } as unknown as ModelService;
  await viewPreviewApi(
    service,
    { method: "GET" } as IncomingMessage,
    captured.response,
    new URL("http://127.0.0.1/api/models/embed/view-preview?viewId=detail"),
  );
  assert.equal(captured.result.headers["X-Preview-State"], "ready");
  const targetHref = /<image\b[^>]*href="([^"]+)"/.exec(captured.result.body)?.[1];
  assert.ok(targetHref);
  assertTerminal(decodeURIComponent(targetHref.split(",").slice(1).join(",")));
  assert.deepEqual(
    f.document,
    before,
    "The terminal preview policy does not rewrite authored display hints",
  );
});
test("existing native targets retain a bounded disclosed graph preview when their specialized renderer fails", () => {
  const f = nativeFixture(),
    before = structuredClone(f.document);
  let failures = 0;
  const renderTarget: ReferencedTargetRenderer = (snapshot, profile, view, maxBytes) =>
    renderReferencedTarget(snapshot, profile, view, maxBytes, () => {
      failures++;
      throw new Error("Specialized renderer failed");
    });
  const preview = referencedViewPreview(
    f.snapshot,
    f.profile,
    "main",
    f.document.entities[f.ref],
    true,
    renderTarget,
  );
  assert.equal(preview.state, "ready");
  assert.match(preview.caption, /^Graph projection · Revision /);
  assert.equal(failures, 1, "A failed native scene falls back once without retrying its renderer");
  const svg = decodeURIComponent(preview.href!.split(",").slice(1).join(","));
  assert.match(svg, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.equal(
    svg.includes("<image"),
    false,
    "Graph fallback still keeps nested references as cards",
  );
  assert.ok(new TextEncoder().encode(svg).byteLength <= 24 * 1024);
  assert.deepEqual(
    f.document,
    before,
    "Fallback uses the same source and membership without writes",
  );
});
test("preview failures do not claim that existing local or all-object views are missing", () => {
  const f = fixture();
  const fail: ReferencedTargetRenderer = () => {
    throw new Error("No available renderer");
  };
  const renderFailure = referencedViewPreview(
    f.snapshot,
    f.profile,
    "main",
    f.document.entities[f.ref],
    true,
    fail,
  );
  assert.deepEqual(renderFailure, {
    state: "unavailable",
    caption: "Preview unavailable · Open referenced view",
  });
  const all = { ...f.document.entities[f.ref], properties: { modelId: "embed", viewId: "@all" } };
  assert.equal(
    referencedViewPreview(f.snapshot, f.profile, "main", all, true, fail).caption,
    renderFailure.caption,
  );
  f.document.views.detail.viewTypeId = "removed-view-type";
  assert.equal(
    referencedViewPreview(f.snapshot, f.profile, "main", f.document.entities[f.ref]).caption,
    renderFailure.caption,
    "An existing view with an unavailable projection type is not a missing target",
  );
  const missing = {
    ...f.document.entities[f.ref],
    properties: { modelId: "embed", viewId: "missing" },
  };
  assert.equal(
    referencedViewPreview(f.snapshot, f.profile, "main", missing, true, fail).caption,
    "Target view unavailable · Open referenced view",
  );
  const invalid = { ...f.document.entities[f.ref], properties: { viewId: "../invalid" } };
  assert.match(
    referencedViewPreview(f.snapshot, f.profile, "main", invalid).caption,
    /^Invalid view reference/,
  );
});
test("external preview responses distinguish a missing target, a failed preview and a successful graph fallback", async () => {
  const f = nativeFixture(),
    before = structuredClone(f.document);
  const service = {
    getModel: async () => f.snapshot,
    getModelProfile: () => f.profile,
  } as unknown as ModelService;
  const request = { method: "GET" } as IncomingMessage;
  const url = new URL("http://127.0.0.1/api/models/embed/view-preview?viewId=detail");
  const fail: ReferencedTargetRenderer = () => {
    throw new Error("No available renderer");
  };
  const failed = responseCapture();
  assert.equal(await viewPreviewApi(service, request, failed.response, url, fail), true);
  assert.equal(failed.result.status, 200);
  assert.equal(failed.result.headers["X-Preview-Reason"], "preview-failed");
  assert.match(failed.result.body, /Preview unavailable/);
  assert.match(failed.result.body, /Open referenced view/);
  assert.equal(failed.result.body.includes("Target view is unavailable"), false);
  const missing = responseCapture();
  await viewPreviewApi(
    service,
    request,
    missing.response,
    new URL("http://127.0.0.1/api/models/embed/view-preview?viewId=missing"),
    fail,
  );
  assert.equal(missing.result.headers["X-Preview-Reason"], "target-missing");
  assert.match(missing.result.body, /Target view is unavailable/);
  const fallback = responseCapture();
  const renderTarget: ReferencedTargetRenderer = (snapshot, profile, view, maxBytes) =>
    renderReferencedTarget(snapshot, profile, view, maxBytes, () => {
      throw new Error("Specialized renderer failed");
    });
  await viewPreviewApi(service, request, fallback.response, url, renderTarget);
  assert.equal(fallback.result.headers["X-Preview-State"], "ready");
  assert.equal(fallback.result.headers["X-Preview-Renderer"], "graph-fallback");
  assert.match(fallback.result.body, /Graph projection · Revision /);
  assert.equal(fallback.result.body.includes("unavailable"), false);
  assert.deepEqual(f.document, before);
  f.document.views.detail.viewTypeId = "removed-view-type";
  const projectionFailure = responseCapture();
  await viewPreviewApi(service, request, projectionFailure.response, url);
  assert.equal(projectionFailure.result.headers["X-Preview-Reason"], "preview-failed");
});
test("external preview placeholders preserve non-404 read and access failures", async () => {
  const f = fixture(),
    request = { method: "GET" } as IncomingMessage;
  const url = new URL("http://127.0.0.1/api/models/embed/view-preview?viewId=detail");
  for (const error of [
    new DomainError("NOT_FOUND", "Access denied", [], 403),
    new DomainError("SOURCE_READ_FAILED", "Read failed", [], 503),
    new Error("Read failed"),
  ]) {
    const captured = responseCapture();
    const service = {
      getModel: async () => {
        throw error;
      },
      getModelProfile: () => f.profile,
    } as unknown as ModelService;
    await assert.rejects(
      viewPreviewApi(service, request, captured.response, url),
      (actual) => actual === error,
    );
    assert.equal(
      captured.result.status,
      0,
      "Read/access errors must reach the normal API error handler",
    );
  }
  const missing = responseCapture();
  const missingService = {
    getModel: async () => {
      throw new DomainError("MODEL_NOT_FOUND", "Model missing", [], 404);
    },
  } as unknown as ModelService;
  await viewPreviewApi(missingService, request, missing.response, url);
  assert.equal(missing.result.headers["X-Preview-Reason"], "target-missing");
  const profileError = new DomainError("PROFILE_ACCESS_DENIED", "Profile access denied", [], 403),
    profileFailure = responseCapture();
  const profileService = {
    getModel: async () => f.snapshot,
    getModelProfile: () => {
      throw profileError;
    },
  } as unknown as ModelService;
  await assert.rejects(
    viewPreviewApi(profileService, request, profileFailure.response, url),
    (actual) => actual === profileError,
  );
  assert.equal(profileFailure.result.status, 0);
});
test("embedded view exports keep the original shell and icon around an inset canvas-colored rounded preview", () => {
  const f = fixture();
  const profile = {
    ...f.profile,
    nodeTypes: f.profile.nodeTypes.map((type) =>
      type.special === "view"
        ? { ...type, fill: "#10213A", color: "#DAE9FF", icon: "memory" }
        : type,
    ),
  };
  const view = projectView(f.document, profile, "main");
  const before = structuredClone(f.document);
  const output = renderViewSvg(f.snapshot, profile, view).svg;
  assert.match(output, /<rect\b[^>]*fill="#10213A"[^>]*stroke="#DAE9FF"/);
  assert.ok(
    output.includes('data-general-part="glyph-memory"'),
    "The source icon survives embedding",
  );
  assert.ok(
    output.includes('fill="#F8FAFC" data-general-caption="title"'),
    "The header keeps readable contrast",
  );
  const titleY = Number(
    /<text\b[^>]*y="([^"]+)"[^>]*data-general-caption="title"/.exec(output)?.[1],
  );
  const imageY = Number(/<image\b[^>]*y="([^"]+)"/.exec(output)?.[1]);
  assert.ok(Number.isFinite(titleY) && titleY < imageY, "Title is above the embedded diagram");
  const attributes = (tag: string) =>
    Object.fromEntries(
      [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]),
    );
  const panels = [...output.matchAll(/<rect\b[^>]*data-embed-panel="true"[^>]*>/g)];
  assert.equal(panels.length, 1, "Only the visible panel carries the panel marker");
  const panel = attributes(panels[0]![0]);
  assert.equal(
    panel.fill,
    "#f8faff",
    "The inner panel matches the view working area independently of the dark node fill",
  );
  assert.equal(panel.stroke, "none");
  assert.equal(panel["pointer-events"], "none");
  assert.ok(Number(panel.rx) > 0 && Number(panel.ry) > 0, "The content panel has rounded corners");
  assert.ok(titleY < Number(panel.y), "The original title stays above the panel");
  const clips = [...output.matchAll(/<clipPath\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/clipPath>/g)];
  const panelClip = clips.find((clip) => {
    const rect = /<rect\b[^>]*>/.exec(clip[2]!);
    if (!rect) return false;
    const bounds = attributes(rect[0]);
    return ["x", "y", "width", "height", "rx", "ry"].every((key) => bounds[key] === panel[key]);
  });
  assert.ok(panelClip, "Caption and image use a rounded clip matching the visible panel");
  assert.equal(panelClip[2]!.includes("data-embed-panel"), false);
  assert.equal(
    clips.length,
    2,
    "The original outer-shell clip remains separate from the inner panel clip",
  );
  const innerStart = output.indexOf(`<g clip-path="url(#${panelClip[1]})">`);
  assert.ok(innerStart >= 0);
  const inner = output.slice(innerStart, output.indexOf("</g>", innerStart));
  const captionTag = /<text\b[^>]*data-embed-caption="type"[^>]*>/.exec(inner)?.[0];
  const imageTag = /<image\b[^>]*>/.exec(inner)?.[0];
  assert.ok(
    captionTag && imageTag,
    "Both revision caption and diagram image are inside the rounded clip",
  );
  const caption = attributes(captionTag),
    image = attributes(imageTag);
  assert.equal(
    caption.fill,
    "#172B4D",
    "Caption contrast follows the light inner panel rather than the dark outer shell",
  );
  assert.equal(Number(caption.x), Number(panel.x) + 8);
  assert.equal(Number(caption.y), Number(panel.y) + 18);
  assert.equal(Number(image.x), Number(panel.x) + 8);
  assert.equal(Number(image.y), Number(panel.y) + 24);
  assert.equal(Number(image.width), Number(panel.width) - 16);
  assert.equal(Number(image.height), Number(panel.height) - 32);
  assert.equal(image["pointer-events"], "none");
  assert.equal(
    inner.includes("Read-only preview"),
    false,
    "The footer stays outside the inner content clip",
  );
  const footer = [
    ...output.matchAll(/<text\b[^>]*data-embed-caption="type"[^>]*>[\s\S]*?<\/text>/g),
  ].find((text) => text[0].includes("Read-only preview"));
  assert.ok(footer);
  assert.equal(
    attributes(footer[0]).fill,
    "#F8FAFC",
    "Footer contrast still follows the original dark node shell",
  );
  assert.ok(Number(attributes(footer[0]).y) > Number(panel.y) + Number(panel.height));
  assert.deepEqual(f.document, before, "Appearance is a read-only projection");
});
test("display choices are strict occurrence hints, independent for repeated references and immutable canonical target pointers", () => {
  const f = fixture(),
    before = structuredClone(f.document.entities[f.ref]);
  const operations: Operation[] = [
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "second", entityId: f.ref, x: 500, y: 0, width: 150, height: 80 },
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { second: { viewReferenceDisplay: "card", containerOccurrenceId: "wrapper" } },
    },
  ];
  const updated = applyOperations(f.document, f.profile, operations);
  assert.equal(updated.views.main.nodeHints?.wrapper.viewReferenceDisplay, "embed");
  assert.equal(updated.views.main.nodeHints?.second.viewReferenceDisplay, "card");
  assert.deepEqual(updated.entities[f.ref], before);
  assert.throws(() =>
    applyOperations(updated, f.profile, [
      { kind: "updateEntity", entityId: f.ref, properties: { viewReferenceDisplay: "embed" } },
    ]),
  );
});
test("native modeling targets use their own scene, while other specialized targets disclose a graph fallback", () => {
  const f = fixture(),
    view = projectView(f.document, f.profile, "detail");
  f.profile.viewTypes = [
    { id: "class-test", label: "Class", renderer: "class" },
    { id: "planning-test", label: "Plan", renderer: "planning" },
  ];
  view.viewTypeId = "class-test";
  const native = renderReferencedTarget(f.snapshot, f.profile, view);
  assert.equal(native.renderer, "class");
  assert.ok(native.svg.includes("modeling-card"));
  view.viewTypeId = "planning-test";
  assert.equal(renderReferencedTarget(f.snapshot, f.profile, view).renderer, "graph-fallback");
});
