import type { ModelSnapshot, Profile } from "../contracts.js";
import { viewReferenceAddress } from "../view-references.js";
import { adaptMermaid, recommendedTarget } from "./adapters.js";
import {
  type ExportArtifact,
  type ExportContext,
  type ExportManifest,
  type GraphIR,
  MERMAID_PROFILES,
  type MermaidExportRequest,
  type MermaidExportResult,
  type MermaidTarget,
} from "./contracts.js";
import { emitMermaid, validateGeneratedSource } from "./emitters.js";
import { exportLimits, parseMermaidRequest } from "./request.js";
import { diagnostic, resolveExportScope } from "./scope.js";
import { byteLength, compare, exportSymbol, jsonText } from "./symbols.js";

interface Part {
  name: string;
  snapshot: ModelSnapshot;
  profile: Profile;
  graph: GraphIR;
  request: MermaidExportRequest;
  companion?: unknown;
}
const markdownText = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/`/g, "\\`")
    .replace(/[\r\n]/g, " ");

/** Pure, bounded compiler used by the browser, HTTP, and MCP. It never mutates its inputs or sources. */
export function compileMermaidExport(
  snapshot: ModelSnapshot,
  profile: Profile,
  input: MermaidExportRequest,
  context: ExportContext = {},
): MermaidExportResult {
  const request = parseMermaidRequest(input),
    limits = exportLimits(request);
  const targetProfile = MERMAID_PROFILES.find(
    (profile) => profile.id === (request.targetProfileId ?? "portable"),
  )!;
  const scope = resolveExportScope(snapshot, profile, request, context);
  const diagnostics = [...scope.diagnostics];
  const parts: Part[] = [
    { name: "diagram", snapshot, profile, graph: scope.graph, request, companion: scope.companion },
  ];
  const observations = new Map([[snapshot.document.id, snapshot]]);
  let blocked = scope.blocked;
  if (request.snapshot === "working")
    diagnostics.push(
      diagnostic(
        "WORKING_SNAPSHOT",
        "This export includes the current working content. The recorded checksum/revision identifies its last confirmed base, not its uncommitted content.",
        [],
        "warning",
      ),
    );
  else if (context.sync) {
    diagnostics.push(
      diagnostic(
        "WORKING_SNAPSHOT_REQUIRES_OPT_IN",
        'Pending working content requires snapshot:"working" or a separately loaded confirmed snapshot.',
        [],
        "error",
      ),
    );
    blocked = true;
  }
  const refsMode = request.references ?? "cards";
  const references = (part: Part, depth: number, ancestors: Set<string>) => {
    for (const reference of [...part.graph.nodes]) {
      const spec = part.profile.nodeTypes.find((type) => type.id === reference.type);
      if (
        spec?.special !== "view" &&
        !(reference.system === "universal" && reference.kind === "view")
      )
        continue;
      const address =
        reference.source && viewReferenceAddress(reference.source, part.snapshot.document.id);
      if (!address) {
        diagnostics.push(
          diagnostic(
            "REFERENCE_UNAVAILABLE",
            "A view-reference card has no valid addressed target.",
            [reference.id],
          ),
        );
        continue;
      }
      reference.label += ` · view ${address.modelId}/${address.viewId}`;
      if (refsMode === "cards") continue;
      const key = `${address.modelId}/${address.viewId}`;
      if (ancestors.has(key)) {
        diagnostics.push(
          diagnostic(
            "REFERENCE_CYCLE",
            "Recursive view expansion stops at a reference card.",
            [reference.id],
            "warning",
            "presentation",
          ),
        );
        continue;
      }
      if (depth >= limits.referenceDepth) {
        diagnostics.push(
          diagnostic(
            "REFERENCE_DEPTH_BOUND",
            "The explicit preview depth was reached; the target remains a reference card.",
            [reference.id],
            "info",
            "presentation",
          ),
        );
        continue;
      }
      const target =
        address.modelId === part.snapshot.document.id
          ? { snapshot: part.snapshot, profile: part.profile }
          : context.referencedModels?.get(address.modelId);
      if (!target) {
        diagnostics.push(
          diagnostic(
            "REFERENCE_UNAVAILABLE",
            "The addressed model was not supplied by the source resolver; the reference card remains.",
            [reference.id, address.modelId],
          ),
        );
        continue;
      }
      const childRequest: MermaidExportRequest = {
        ...request,
        source: { kind: "view", viewId: address.viewId },
        representation: "auto",
        snapshot: address.modelId === snapshot.document.id ? request.snapshot : "confirmed",
      };
      const childScope = resolveExportScope(target.snapshot, target.profile, childRequest);
      if (childScope.blocked) {
        diagnostics.push(
          diagnostic(
            "REFERENCE_UNAVAILABLE",
            "The referenced view could not be resolved completely; its card remains.",
            [reference.id, key],
          ),
        );
        continue;
      }
      observations.set(address.modelId, target.snapshot);
      const child: Part = {
        name: `reference-${parts.length}-${exportSymbol(address.modelId, "view", address.viewId).slice(1, 9)}`,
        ...target,
        graph: childScope.graph,
        request: childRequest,
        companion: childScope.companion,
      };
      diagnostics.push(...childScope.diagnostics);
      if (refsMode === "graph-preview-once") {
        const preferred = recommendedTarget(
          child.graph,
          child.snapshot,
          child.profile,
          child.request,
        );
        if (preferred !== "flowchart") {
          diagnostics.push(
            diagnostic(
              "CROSS_GRAMMAR_EMBED",
              `A ${preferred} target remains a reference card. Use document-sections to export its own diagram.`,
              [reference.id],
              "warning",
              "presentation",
            ),
          );
          continue;
        }
        const aliases = new Map<string, string>();
        for (const node of child.graph.nodes) {
          const occurrenceId = `${part.name}/${reference.symbol}/${node.occurrenceId ?? node.symbol}`;
          const alias = exportSymbol(node.modelId, "node", node.id, occurrenceId);
          aliases.set(node.symbol, alias);
          node.symbol = alias;
          node.occurrenceId = occurrenceId;
        }
        for (const edge of child.graph.edges) {
          edge.source = aliases.get(edge.source)!;
          edge.target = aliases.get(edge.target)!;
          edge.symbol = exportSymbol(edge.modelId, "edge", edge.id, reference.symbol);
        }
        part.graph.nodes.push(...child.graph.nodes);
        part.graph.edges.push(...child.graph.edges);
        part.graph.groups.push({
          id: exportSymbol(address.modelId, "view-preview", reference.symbol),
          label: `Read-only preview: ${reference.label}`,
          members: child.graph.nodes.map((node) => node.symbol),
          sourceId: reference.id,
        });
      } else {
        if (parts.length >= limits.diagrams) {
          diagnostics.push({
            ...diagnostic(
              "LIMIT_REQUIRES_SPLIT",
              "Reference expansion exceeds the declared diagram count. No truncated bundle was produced.",
              [reference.id],
              "error",
            ),
            action: "Use reference cards, reduce depth, or split the view bundle.",
          });
          blocked = true;
          continue;
        }
        parts.push(child);
        references(child, depth + 1, new Set([...ancestors, key]));
      }
    }
  };
  if (!blocked)
    references(
      parts[0],
      0,
      new Set(
        "viewId" in request.source && request.source.viewId
          ? [`${snapshot.document.id}/${request.source.viewId}`]
          : [],
      ),
    );
  const totalNodes = parts.reduce((sum, part) => sum + part.graph.nodes.length, 0),
    totalEdges = parts.reduce((sum, part) => sum + part.graph.edges.length, 0);
  if (totalNodes > limits.nodes || totalEdges > limits.edges) {
    diagnostics.push(
      diagnostic(
        "LIMIT_REQUIRES_SPLIT",
        `Complete expanded export has ${totalNodes} node appearances and ${totalEdges} relationships, exceeding ${limits.nodes}/${limits.edges}.`,
        [],
        "error",
      ),
    );
    blocked = true;
  }

  const artifacts: ExportArtifact[] = [];
  const allGraphs: GraphIR[] = [];
  if (!blocked)
    for (const part of parts) {
      let target: MermaidTarget =
        part.request.representation && part.request.representation !== "auto"
          ? part.request.representation
          : recommendedTarget(part.graph, part.snapshot, part.profile, part.request);
      if (!targetProfile.supportedTargets.includes(target)) {
        diagnostics.push({
          ...diagnostic(
            "TARGET_SYNTAX_UNAVAILABLE",
            `${target} is not declared by target profile ${targetProfile.id}; a portable typed flowchart is provided.`,
            [],
            "warning",
            "presentation",
          ),
          action: "Choose the pinned local runtime for supported native syntax.",
        });
        target = "flowchart";
      }
      const adapted = adaptMermaid(part.graph, target, part.snapshot, part.profile, part.request);
      diagnostics.push(...adapted.diagnostics);
      const body = emitMermaid(adapted.ir, adapted.target, part.request);
      for (const failure of validateGeneratedSource(body)) {
        diagnostics.push(diagnostic("INVALID_GENERATED_SYNTAX", failure, [], "error"));
        blocked = true;
      }
      artifacts.push({
        filename: `${part.name}.mmd`,
        mediaType: "text/vnd.mermaid",
        content: body,
        target: adapted.target,
      });
      allGraphs.push(adapted.ir.kind === "graph" ? adapted.ir : part.graph);
      for (const extra of adapted.extraGraphs ?? [])
        artifacts.push({
          filename: `${part.name}-${extra.name}.mmd`,
          mediaType: "text/vnd.mermaid",
          content: emitMermaid(extra.graph, "flowchart", part.request),
          target: "flowchart",
        });
      if (adapted.companion ?? part.companion)
        artifacts.push({
          filename: `${part.name}-data.json`,
          mediaType: "application/json",
          content: jsonText(adapted.companion ?? part.companion),
        });
    }
  const graphs = allGraphs.length ? allGraphs : parts.map((part) => part.graph);
  const nodes = graphs.flatMap((graph) => graph.nodes),
    edges = graphs.flatMap((graph) => graph.edges);
  if (nodes.length > limits.nodes || edges.length > limits.edges) {
    diagnostics.push(
      diagnostic(
        "LIMIT_REQUIRES_SPLIT",
        "Repeated appearances or lane aliases exceed the declared output budget. Choose canonical appearances or split the scope.",
        [],
        "error",
      ),
    );
    blocked = true;
  }
  const uniqueNodes = [
    ...new Map(
      nodes.filter((node) => !node.derived).map((node) => [`${node.modelId}\0${node.id}`, node]),
    ).values(),
  ].sort((a, b) => compare(a.modelId, b.modelId) || compare(a.id, b.id));
  const uniqueEdges = [
    ...new Map(edges.map((edge) => [`${edge.modelId}\0${edge.id}`, edge])).values(),
  ].sort((a, b) => compare(a.modelId, b.modelId) || compare(a.id, b.id));
  const assertion = (edge: (typeof uniqueEdges)[number]) => {
    const annotation = edge.sourceRecord.assertion;
    if (!annotation || request.includeEvidence) return annotation;
    return {
      origin: annotation.origin,
      reviewState: annotation.reviewState,
      qualifiers: annotation.qualifiers,
      validFrom: annotation.validFrom,
      validUntil: annotation.validUntil,
    };
  };
  if (uniqueEdges.some((edge) => edge.sourceRecord.assertion))
    diagnostics.push(
      diagnostic(
        "QUALIFIED_STATEMENTS",
        "Relationship review state, conditions, and validity intervals are retained in the source companion. A diagram arrow does not establish acceptance or workflow completion.",
        uniqueEdges.filter((edge) => edge.sourceRecord.assertion).map((edge) => edge.id),
        "info",
        "semantic-facts",
      ),
    );
  if ((request.includeSourceData ?? true) && !blocked)
    artifacts.push({
      filename: "sources.json",
      mediaType: "application/json",
      content: jsonText({
        schema: "dot-local.mermaid-sources.v1",
        canonicalAuthority: false,
        nodes: uniqueNodes.map((node) => ({
          modelId: node.modelId,
          id: node.id,
          type: node.type,
          label: node.source?.label ?? node.label,
          properties: node.properties,
          boundary: node.boundary,
          ...(request.includeEvidence && node.source
            ? { metadata: node.source.metadata, tags: node.source.tags, flex: node.source.flex }
            : {}),
        })),
        relationships: uniqueEdges.map((edge) => ({
          modelId: edge.modelId,
          id: edge.id,
          type: edge.type,
          sourceId: edge.sourceRecord.sourceId,
          targetId: edge.sourceRecord.targetId,
          sourcePortId: edge.sourceRecord.sourcePortId,
          targetPortId: edge.sourceRecord.targetPortId,
          label: edge.sourceRecord.label,
          properties: edge.properties,
          assertion: assertion(edge),
          ...(request.includeEvidence
            ? {
                metadata: edge.sourceRecord.metadata,
                tags: edge.sourceRecord.tags,
                flex: edge.sourceRecord.flex,
              }
            : {}),
        })),
        ...(request.source.kind === "query-result" && request.source.values
          ? { queryValues: request.source.values }
          : {}),
      }),
    });
  diagnostics.push(
    diagnostic(
      "PRESENTATION_PROJECTED",
      "Mermaid computes its own geometry. Original source identities and retained facts are mapped separately from labels and appearances.",
      [],
      "info",
      "presentation",
    ),
  );
  diagnostics.push(
    diagnostic(
      "INTERACTION_NOT_EXPORTED",
      "Source editing, workflow actions, live views, and owner validation do not become Mermaid interactions.",
      [],
      "info",
      "interaction",
    ),
  );
  if (
    request.fidelity === "require-supported-semantics" &&
    diagnostics.some(
      (item) =>
        item.severity !== "info" && (item.axis === "semantic-facts" || item.axis === "structure"),
    )
  ) {
    diagnostics.push(
      diagnostic(
        "FIDELITY_REQUIREMENT_UNMET",
        "This target would approximate the requested semantics or structure. Choose the typed flowchart with source companion or a narrower scope.",
        [],
        "error",
      ),
    );
    blocked = true;
  }
  const partial = diagnostics.some(
    (item) => item.code === "PARTIAL_OBSERVATION" || item.code === "REFERENCE_UNAVAILABLE",
  );
  const manifest: ExportManifest = {
    schema: "dot-local.mermaid-export.v1",
    exporterVersion: "1.0.0",
    targetProfile,
    requestedRepresentation: request.representation ?? "auto",
    sourceRefs: [
      ...uniqueNodes.map((node) => ({
        modelId: node.modelId,
        kind: "node" as const,
        id: node.id,
        type: node.type,
        ...(node.boundary ? { boundary: true } : {}),
      })),
      ...uniqueEdges.map((edge) => ({
        modelId: edge.modelId,
        kind: "edge" as const,
        id: edge.id,
        type: edge.type,
      })),
    ],
    sourceRevisions: [...observations]
      .sort(([a], [b]) => compare(a, b))
      .map(([modelId, value]) => ({
        modelId,
        revision: value.document.revision,
        checksum: value.checksum,
        snapshot:
          modelId === snapshot.document.id ? (request.snapshot ?? "confirmed") : "confirmed",
      })),
    observationConsistency:
      observations.size > 1 ? "nontransactional-multi-model" : "single-model-snapshot",
    scope: request.source,
    queryAndFilterParameters:
      request.source.kind === "query-result"
        ? { query: request.source.query, parameters: request.source.parameters }
        : request.source.kind === "visible-view"
          ? (request.source.filter ?? null)
          : null,
    symbolMap: [
      ...nodes.map((node) => ({
        symbol: node.symbol,
        modelId: node.modelId,
        sourceId: node.id,
        kind: node.derived ? ("value" as const) : ("node" as const),
        ...(node.occurrenceId ? { occurrenceId: node.occurrenceId } : {}),
      })),
      ...edges.map((edge) => ({
        symbol: edge.symbol,
        modelId: edge.modelId,
        sourceId: edge.id,
        kind: "edge" as const,
      })),
    ],
    occurrenceAliases: nodes
      .filter((node) => node.occurrenceId)
      .map((node) => ({
        symbol: node.symbol,
        sourceId: node.id,
        occurrenceId: node.occurrenceId!,
      })),
    files: [],
    diagnostics,
    completeness: blocked ? "blocked" : partial ? "partial" : "complete",
    verification: {
      structural: blocked ? "failed" : "passed",
      syntax: "not-run",
      render: "not-run",
      runtime: targetProfile.mermaidVersion,
      fullDomainConformance: false,
    },
    fidelity: {
      "semantic-facts": "annotated",
      structure: diagnostics.some((item) => item.axis === "structure" && item.severity !== "info")
        ? "projected"
        : "preserved",
      presentation: "projected",
      interaction: "not-exported",
    },
    ...(request.snapshot === "working"
      ? {
          sync: context.sync ?? {
            status: "unconfirmed",
            confirmed: { revision: snapshot.document.revision, checksum: snapshot.checksum },
          },
        }
      : {}),
    counts: {
      nodes: uniqueNodes.length,
      relationships: uniqueEdges.length,
      boundaryNodes: uniqueNodes.filter((node) => node.boundary).length,
      appearances: nodes.length,
    },
  };
  if (artifacts.filter((artifact) => artifact.target).length > limits.diagrams) {
    diagnostics.push(
      diagnostic(
        "LIMIT_REQUIRES_SPLIT",
        "Companion diagrams exceed the declared diagram budget.",
        [],
        "error",
      ),
    );
    blocked = true;
  }
  if (request.package === "markdown" || request.package === "bundle") {
    const markdown = [
      "# Mermaid export",
      "",
      ...artifacts
        .filter((artifact) => artifact.target)
        .flatMap((artifact) => [
          `## ${markdownText(artifact.filename)}`,
          "",
          "```mermaid",
          artifact.content.trimEnd(),
          "```",
          "",
        ]),
      "## Export diagnostics",
      "",
      ...diagnostics.map((item) => `- **${item.code}**: ${markdownText(item.message)}`),
      "",
      "See manifest.json and sources.json for identity, source observations, and retained source facts.",
      "",
    ].join("\n");
    artifacts.push({ filename: "export.md", mediaType: "text/markdown", content: markdown });
  }
  if (blocked) artifacts.length = 0;
  manifest.files = artifacts.map((artifact) => ({
    filename: artifact.filename,
    mediaType: artifact.mediaType,
    ...(artifact.target ? { target: artifact.target } : {}),
    bytes: byteLength(artifact.content),
  }));
  let manifestContent = jsonText(manifest);
  if (
    artifacts.reduce((sum, artifact) => sum + byteLength(artifact.content), 0) +
      byteLength(manifestContent) >
    limits.bytes
  ) {
    diagnostics.push({
      ...diagnostic(
        "LIMIT_REQUIRES_SPLIT",
        "The complete output exceeds the declared byte budget. No truncated files were returned.",
        [],
        "error",
      ),
      action: "Narrow scope, disable full source data, or increase the byte budget.",
    });
    blocked = true;
    artifacts.length = 0;
    manifest.files = [];
  }
  if (blocked) {
    manifest.completeness = "blocked";
    manifest.verification.structural = "failed";
  }
  manifestContent = jsonText(manifest);
  if (blocked && byteLength(manifestContent) > limits.bytes) {
    // A failure is not an excuse to echo an arbitrarily large query/result or
    // identity inventory. Retain counts, the primary observed revision and a
    // bounded explanation; no shortened diagram is ever labeled complete.
    const diagnosticsTotal = diagnostics.length;
    const errors = diagnostics
      .filter((item) => item.severity === "error")
      .slice(0, 3)
      .map((item) => ({
        ...item,
        message: item.message.slice(0, 384),
        elementIds: [],
        ...(item.action ? { action: item.action.slice(0, 256) } : {}),
      }));
    diagnostics.splice(0, diagnostics.length, ...errors);
    manifest.failureSummary = {
      reason: "output-budget",
      budgetBytes: limits.bytes,
      inventoriesOmitted: true,
      scopeParametersOmitted: true,
      diagnosticsTotal,
    };
    manifest.sourceRefs = [];
    manifest.symbolMap = [];
    manifest.occurrenceAliases = [];
    manifest.sourceRevisions = manifest.sourceRevisions
      .filter((source) => source.modelId === snapshot.document.id)
      .slice(0, 1);
    manifest.queryAndFilterParameters = null;
    delete manifest.sync;
    const scope = request.source;
    manifest.scope =
      scope.kind === "query-result"
        ? { kind: scope.kind }
        : scope.kind === "selection"
          ? { kind: scope.kind }
          : scope.kind === "visible-view"
            ? { kind: scope.kind, viewId: scope.viewId, nodeIds: [], edgeIds: [] }
            : scope;
    manifestContent = jsonText(manifest);
  }
  // The manifest lists payload files; excluding itself avoids a self-referential byte count.
  // The smallest requested budget might not fit even the failure manifest. The
  // structured bounded protocol summary still explains why there are no files.
  if (byteLength(manifestContent) <= limits.bytes)
    artifacts.push({
      filename: "manifest.json",
      mediaType: "application/json",
      content: manifestContent,
    });
  return {
    artifacts,
    manifest,
    diagnostics,
    completeness: manifest.completeness,
    verification: manifest.verification,
  };
}

/** Verification is attached only after the actual pinned runtime has parsed/rendered every diagram. */
export function recordMermaidVerification(
  result: MermaidExportResult,
  status: "passed" | "failed",
  render = false,
  message?: string,
  runtimeVersion?: string,
): MermaidExportResult {
  const output = structuredClone(result);
  if (runtimeVersion) output.verification.runtime = runtimeVersion;
  output.verification.syntax = status;
  if (render) output.verification.render = status;
  output.manifest.verification = output.verification;
  if (status === "failed") {
    output.diagnostics.push(
      diagnostic(
        "INVALID_GENERATED_SYNTAX",
        message?.slice(0, 2_048) ?? "The selected runtime rejected generated syntax.",
        [],
        "error",
      ),
    );
    output.completeness = "blocked";
    output.manifest.completeness = "blocked";
  }
  output.manifest.diagnostics = output.diagnostics;
  const manifest = output.artifacts.find((artifact) => artifact.filename === "manifest.json");
  if (manifest) manifest.content = jsonText(output.manifest);
  return output;
}
