import type { ModelSnapshot, Profile, ViewProjection } from "../contracts.js";
import { compileMermaidExport } from "../export/compiler.js";
import {
  type ExportSource,
  MERMAID_TARGETS,
  type MermaidExportRequest,
  type MermaidExportResult,
} from "../export/contracts.js";
import { jsonText } from "../export/symbols.js";
import { createGraphQuerySnapshot } from "../graph-query.js";
import { createQueryRunner } from "../query-runner.js";
import { mermaidPreviewDocument, renderMermaidExport } from "./mermaid-export-runtime.js";
import { readApiResponse } from "./request-errors.js";
import "./mermaid-export-ui.css";

export interface MermaidExportUIContext {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  projection(): ViewProjection | undefined;
  selection(): readonly string[];
  sync?(): unknown;
  report?(error: unknown): void;
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
};
const button = (text: string, action: () => void, className = "button secondary") => {
  const node = el("button", text, className);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
};
let openCount = 0;

/** Common shell entry point; all graph/specialized scopes call the same read-only export flow. */
export function openMermaidExport(context: MermaidExportUIContext): Promise<void> {
  const initial = context.snapshot(),
    profile = context.profile(),
    projection = context.projection();
  if (!initial || !profile) return Promise.resolve();
  return new Promise((resolve) => {
    const returnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const dialog = el("dialog", "", "mermaid-export-dialog");
    const id = `mermaid-export-${++openCount}`;
    dialog.setAttribute("aria-labelledby", `${id}-title`);
    const title = el("h2", "Export Mermaid");
    title.id = `${id}-title`;
    const intro = el(
      "p",
      "Export a reviewed source scope. Native diagram support depends on the target runtime; typed flowchart fallback preserves reusable source identities.",
    );
    const controls = el("div", "", "mermaid-export-controls");
    const field = (label: string, control: HTMLElement) => {
      const wrapper = el("label", label);
      control.setAttribute("aria-label", label);
      wrapper.append(control);
      controls.append(wrapper);
    };
    const select = (options: [string, string][], value: string) => {
      const node = el("select");
      for (const [id, label] of options) {
        const option = el("option", label);
        option.value = id;
        node.append(option);
      }
      node.value = value;
      return node;
    };
    const scope = select(
      [
        ["visible", "Current visible view"],
        ["saved", "Saved complete view"],
        ["selection", "Selection"],
        ["model", "Whole model"],
        ["query", "Query result"],
        ["estimation", "Estimation semantic scope"],
        ["planning", "Planning semantic scope"],
      ],
      context.selection().length ? "selection" : projection ? "visible" : "model",
    );
    const representation = select(
      [
        ["auto", "Auto — recommended representation"],
        ...MERMAID_TARGETS.map(
          (target) =>
            [
              target,
              target === "use-case"
                ? "Use case (beta)"
                : target === "swimlane"
                  ? "Swimlane (beta)"
                  : target,
            ] as [string, string],
        ),
      ],
      "auto",
    );
    const target = select(
      [
        ["local-12.4.1", "Pinned local Mermaid 12.4.1"],
        ["portable", "Portable flowchart subset"],
      ],
      "local-12.4.1",
    );
    const snapshotMode = select(
      [
        ["confirmed", "Confirmed source snapshot"],
        ["working", "Current working content + sync state"],
      ],
      "confirmed",
    );
    const references = select(
      [
        ["cards", "View references as cards"],
        ["graph-preview-once", "One-level compatible graph previews"],
        ["document-sections", "Separate referenced diagram sections"],
      ],
      "cards",
    );
    const appearances = select(
      [
        ["canonical", "One appearance per source"],
        ["preserve", "Preserve repeated appearances"],
      ],
      "canonical",
    );
    const lanes = select(
      [
        ["pool", "BPMN effective pool"],
        ["lane", "BPMN lane / pool"],
        ["status", "Authored status"],
        ["team", "Authored team"],
      ],
      "pool",
    );
    const rootId = el("input");
    rootId.placeholder = "Optional existing estimation root / planning scope ID";
    rootId.setAttribute("aria-label", "Semantic scope object ID");
    const members = el("input");
    members.type = "checkbox";
    members.checked = false;
    const props = el("input");
    props.type = "checkbox";
    props.checked = false;
    const evidence = el("input");
    evidence.type = "checkbox";
    evidence.checked = false;
    field("Scope", scope);
    field("Representation", representation);
    field("Target runtime", target);
    field("Snapshot", snapshotMode);
    field("References", references);
    field("Appearances", appearances);
    field("Lane meaning", lanes);
    field("Semantic root", rootId);
    const options = el("div", "", "mermaid-export-options");
    options.setAttribute("role", "group");
    options.setAttribute("aria-label", "Export options");
    const checkboxField = (label: string, control: HTMLInputElement) => {
      const wrapper = el("label", "", "check-label mermaid-export-checkbox");
      control.setAttribute("aria-label", label);
      wrapper.append(control, el("span", label));
      options.append(wrapper);
    };
    checkboxField("Expand owned fields / members explicitly", members);
    checkboxField("Show scalar properties in diagram labels", props);
    checkboxField("Include evidence / metadata in companion", evidence);
    controls.append(options);
    const query = el("textarea");
    query.rows = 4;
    query.value = "{nodeIds: [.nodes[].id], edgeIds: [.edges[].id]}";
    query.setAttribute("aria-label", "Export jq query");
    const parameters = el("textarea");
    parameters.rows = 2;
    parameters.value = "{}";
    parameters.setAttribute("aria-label", "Query parameters as JSON");
    const queryKind = select(
      [
        ["selection", "Graph selection"],
        ["json", "JSON values / table / scalar"],
      ],
      "selection",
    );
    queryKind.setAttribute("aria-label", "Query result kind");
    const queryPanel = el("section", "", "mermaid-export-query");
    queryPanel.append(
      el("label", "Read-only jq query"),
      queryKind,
      query,
      el("label", "Parameters (JSON object)"),
      parameters,
    );
    queryPanel.hidden = scope.value !== "query";
    const status = el(
      "p",
      "Choose scope and Preview export. Logical visibility includes off-screen objects; viewport culling does not remove them.",
      "mermaid-export-status",
    );
    status.setAttribute("role", "status");
    const file = select([], "");
    file.setAttribute("aria-label", "Export artifact");
    const viewMode = select(
      [
        ["preview", "Rendered preview"],
        ["source", "Source"],
        ["diagnostics", "Diagnostics and fidelity"],
      ],
      "preview",
    );
    viewMode.setAttribute("aria-label", "Export review panel");
    const panel = el("div", "", "mermaid-export-panel");
    const iframe = el("iframe");
    iframe.title = "Isolated Mermaid export preview";
    iframe.setAttribute("sandbox", "");
    const sourceText = el("textarea");
    sourceText.readOnly = true;
    sourceText.rows = 16;
    sourceText.setAttribute("aria-label", "Generated export source");
    const diagnostics = el("div", "", "mermaid-export-diagnostics");
    const review = el("div", "", "mermaid-export-review");
    review.append(file, viewMode);
    panel.append(iframe, sourceText, diagnostics);
    let result: MermaidExportResult | undefined,
      previews = new Map<string, string>(),
      controller: AbortController | undefined,
      generation = 0;
    const close = () => {
      controller?.abort();
      generation++;
      dialog.close();
      dialog.remove();
      if (returnFocus?.isConnected) returnFocus.focus();
      resolve();
    };
    const invalidate = () => {
      generation++;
      controller?.abort();
      result = undefined;
      previews.clear();
      preview.disabled = false;
      copy.disabled = download.disabled = bundle.disabled = true;
      status.textContent = "Settings changed. Preview again before exporting.";
      queryPanel.hidden = scope.value !== "query";
      renderPanel();
    };
    const selectedIds = () => {
      const nodeIds = new Set<string>(),
        edgeIds = new Set<string>();
      const occurrenceIds: string[] = [];
      const view = context.projection();
      for (const key of context.selection()) {
        const kind = key.slice(0, key.indexOf(":")),
          id = key.slice(key.indexOf(":") + 1);
        if (kind === "node" && view?.nodes[id]) {
          nodeIds.add(view.nodes[id].entityId);
          occurrenceIds.push(id);
        }
        if (kind === "edge" && view?.edges[id]) {
          edgeIds.add(view.edges[id].relationshipId);
          occurrenceIds.push(id);
        }
      }
      for (const edge of Object.values(view?.edges ?? {})) {
        const source = view?.nodes[edge.sourceOccurrenceId]?.entityId,
          target = view?.nodes[edge.targetOccurrenceId]?.entityId;
        if (source && target && nodeIds.has(source) && nodeIds.has(target))
          edgeIds.add(edge.relationshipId);
      }
      return { nodeIds: [...nodeIds], edgeIds: [...edgeIds], occurrenceIds };
    };
    const renderPanel = () => {
      const artifact = result?.artifacts.find((artifact) => artifact.filename === file.value);
      sourceText.value = artifact?.content ?? "";
      iframe.hidden = viewMode.value !== "preview";
      sourceText.hidden = viewMode.value !== "source";
      diagnostics.hidden = viewMode.value !== "diagnostics";
      const svg = artifact && previews.get(artifact.filename);
      iframe.srcdoc = svg
        ? mermaidPreviewDocument(svg)
        : "<!doctype html><p>Choose a diagram artifact for a rendered preview. Source and diagnostics remain available.</p>";
    };
    const readScope = (): ExportSource => {
      const view = context.projection();
      if (scope.value === "visible" && view)
        return {
          kind: "visible-view",
          viewId: view.id,
          nodeIds: [...new Set(Object.values(view.nodes).map((node) => node.entityId))],
          edgeIds: [...new Set(Object.values(view.edges).map((edge) => edge.relationshipId))],
          filter: { policy: "current-logical-projection" },
        };
      if (scope.value === "saved" && view) return { kind: "view", viewId: view.id };
      if (scope.value === "selection")
        return { kind: "selection", ...selectedIds(), ...(view ? { viewId: view.id } : {}) };
      if (scope.value === "estimation")
        return {
          kind: "estimation",
          ...(rootId.value.trim() ? { rootId: rootId.value.trim() } : {}),
        };
      if (scope.value === "planning")
        return {
          kind: "planning",
          ...(rootId.value.trim() ? { scopeId: rootId.value.trim() } : {}),
        };
      return { kind: "model" };
    };
    const run = async () => {
      const current = context.snapshot(),
        activeProfile = context.profile();
      if (!current || !activeProfile) return;
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal,
        token = ++generation;
      preview.disabled = true;
      copy.disabled = download.disabled = bundle.disabled = true;
      status.textContent = "Resolving the complete scope and generating export…";
      try {
        const request: MermaidExportRequest = {
          source: readScope(),
          representation: representation.value as MermaidExportRequest["representation"],
          targetProfileId: target.value as MermaidExportRequest["targetProfileId"],
          snapshot: snapshotMode.value as "confirmed" | "working",
          references: references.value as MermaidExportRequest["references"],
          occurrences: appearances.value as MermaidExportRequest["occurrences"],
          laneBy:
            representation.value === "kanban" && lanes.value === "pool"
              ? "status"
              : (lanes.value as MermaidExportRequest["laneBy"]),
          includeOwnedMembers: members.checked,
          includeProperties: props.checked,
          includeEvidence: evidence.checked,
          includeSourceData: true,
          package: "bundle",
        };
        if (snapshotMode.value === "confirmed") {
          const source =
            scope.value === "query"
              ? {
                  kind: "query",
                  expression: query.value,
                  parameters: JSON.parse(parameters.value),
                  resultKind: queryKind.value,
                }
              : request.source;
          const path = `/api/models/${encodeURIComponent(current.document.id)}/export/mermaid`;
          const response = await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
            body: JSON.stringify({ ...request, source }),
            signal,
          });
          result = await readApiResponse<MermaidExportResult>(response, { method: "POST", path });
        } else {
          if (scope.value === "query") {
            const runner = createQueryRunner();
            try {
              const values = await runner.run(
                createGraphQuerySnapshot(current.document, activeProfile),
                {
                  expression: query.value,
                  resultKind: queryKind.value as "selection" | "json",
                  parameters: JSON.parse(parameters.value),
                },
                { signal },
              );
              request.source = {
                kind: "query-result",
                nodeIds: values.selection?.nodeIds ?? [],
                edgeIds: values.selection?.edgeIds ?? [],
                ...(values.values ? { values: values.values } : {}),
                query: query.value,
                parameters: JSON.parse(parameters.value),
                complete: true,
                observationChecksum: current.checksum,
              };
            } finally {
              runner.dispose();
            }
          }
          result = compileMermaidExport(current, activeProfile, request, {
            projection: context.projection(),
            sync: context.sync?.() ?? {
              status: "working-content",
              confirmed: { revision: current.document.revision, checksum: current.checksum },
            },
          });
        }
        if (signal.aborted || token !== generation) return;
        status.textContent = "Parsing and rendering with the pinned local runtime…";
        const rendered = await renderMermaidExport(result, signal);
        if (signal.aborted || token !== generation) return;
        result = rendered.result;
        previews = rendered.previews;
        file.replaceChildren();
        for (const artifact of result.artifacts) {
          const option = el("option", artifact.filename);
          option.value = artifact.filename;
          file.append(option);
        }
        diagnostics.replaceChildren(
          el(
            "p",
            `Coverage: ${result.completeness}; objects ${result.manifest.counts.nodes}; relationships ${result.manifest.counts.relationships}; appearances ${result.manifest.counts.appearances}.`,
          ),
          el(
            "p",
            `Verification: structural ${result.verification.structural}, syntax ${result.verification.syntax}, render ${result.verification.render}. This is not a full domain-conformance claim.`,
          ),
        );
        for (const entry of result.diagnostics) {
          const item = el(
            "p",
            `${entry.severity.toUpperCase()} · ${entry.code}: ${entry.message}${entry.elementIds.length ? ` [${entry.elementIds.join(", ")}]` : ""}`,
          );
          diagnostics.append(item);
        }
        const summary = result.manifest.sourceRevisions
          .map((item) => `${item.modelId} r${item.revision} (${item.snapshot})`)
          .join("; ");
        status.textContent = `${result.completeness === "blocked" ? "Export needs attention" : "Export ready"} · ${summary} · ${result.diagnostics.filter((item) => item.severity !== "info").length} limitations. See diagnostics before sharing.`;
        copy.disabled = download.disabled = bundle.disabled = result.completeness === "blocked";
        if (result.completeness === "blocked") viewMode.value = "diagnostics";
        renderPanel();
      } catch (error) {
        if (!signal.aborted && token === generation) {
          status.textContent = error instanceof Error ? error.message : String(error);
          context.report?.(error);
        }
      } finally {
        if (token === generation) preview.disabled = false;
      }
    };
    const downloadFile = (name: string, content: string, type: string) => {
      const url = URL.createObjectURL(new Blob([content], { type }));
      const a = el("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    };
    const preview = button("Preview export", () => void run(), "button primary");
    const copy = button("Copy selected source", () => {
      const artifact = result?.artifacts.find((item) => item.filename === file.value);
      if (artifact)
        void navigator.clipboard
          .writeText(artifact.content)
          .then(() => {
            status.textContent = `${artifact.filename} copied.`;
          })
          .catch((error) => {
            status.textContent = "Clipboard unavailable. Select and copy the Source panel text.";
            context.report?.(error);
          });
    });
    const download = button("Download selected file", () => {
      const artifact = result?.artifacts.find((item) => item.filename === file.value);
      if (artifact) downloadFile(artifact.filename, artifact.content, artifact.mediaType);
    });
    const bundle = button("Download complete bundle (JSON)", () => {
      if (result)
        downloadFile(
          `${initial.document.id}-mermaid-bundle.json`,
          jsonText({
            schema: "dot-local.mermaid-bundle.v1",
            files: result.artifacts,
            manifest: result.manifest,
          }),
          "application/json",
        );
    });
    const fallback = button("Use portable flowchart", () => {
      target.value = "portable";
      representation.value = "flowchart";
      invalidate();
      void run();
    });
    copy.disabled = download.disabled = bundle.disabled = true;
    const footer = el("footer");
    footer.append(preview, copy, download, bundle, fallback, button("Close", close));
    for (const control of controls.querySelectorAll("input,select"))
      control.addEventListener("change", invalidate);
    query.addEventListener("input", invalidate);
    parameters.addEventListener("input", invalidate);
    queryKind.addEventListener("change", invalidate);
    file.addEventListener("change", renderPanel);
    viewMode.addEventListener("change", renderPanel);
    dialog.append(title, intro, controls, queryPanel, status, review, panel, footer);
    document.body.append(dialog);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      close();
    });
    dialog.showModal();
    scope.focus();
    renderPanel();
  });
}
