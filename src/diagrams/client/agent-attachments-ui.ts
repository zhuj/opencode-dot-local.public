import type { AgentContext, AgentDiagramAttachment } from "../agent/contracts.js";
import { agentSourceLink } from "./agent-source-link.js";
import { agentOriginLabel } from "./agent-workspace-state.js";
import { formatDialogLocalTime } from "./dialog-date.js";

export const AGENT_SELECTION_MIME = "application/x-dot-local-selection+json";
export const AGENT_VIEW_MIME = "application/x-glsp-view-reference";
export type AgentContextReference = Pick<AgentContext, "modelId" | "viewId"> &
  Partial<Pick<AgentContext, "nodeIds" | "edgeIds" | "freshness" | "scope">>;
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
export function agentSnapshotCaption(snapshot: Record<string, unknown>): string {
  const graph = snapshot.graph as
    | {
        nodes?: unknown[];
        edges?: unknown[];
        boundary?: unknown[];
        counts?: { nodes?: number; edges?: number; boundary?: number };
        truncated?: boolean;
        propertiesMayBeTruncated?: boolean;
      }
    | undefined;
  const preview = snapshot.preview as { omittedNodes?: number; omittedEdges?: number } | undefined;
  if (!graph) return "";
  const parts = [
    `Captured ${graph.nodes?.length ?? 0}/${graph.counts?.nodes ?? graph.nodes?.length ?? 0} nodes and ${graph.edges?.length ?? 0}/${graph.counts?.edges ?? graph.edges?.length ?? 0} edges.`,
  ];
  if (graph.truncated) parts.push("This is a bounded excerpt; some source content is omitted.");
  if ((graph.counts?.boundary ?? 0) > (graph.boundary?.length ?? 0))
    parts.push(
      `${graph.boundary?.length ?? 0}/${graph.counts?.boundary} boundary connections included.`,
    );
  if (preview?.omittedNodes || preview?.omittedEdges)
    parts.push(
      `The image omits ${preview.omittedNodes ?? 0} nodes and ${preview.omittedEdges ?? 0} edges from the captured graph.`,
    );
  if (graph.propertiesMayBeTruncated) parts.push("Property details may be shortened.");
  return parts.join(" ");
}
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const value = document.createElement(tag);
  value.textContent = text;
  value.className = className;
  return value;
};
const button = (text: string, action: () => void | Promise<void>) => {
  const value = node("button", text, "button secondary compact");
  value.type = "button";
  value.addEventListener("click", () => {
    void action();
  });
  return value;
};

export function readAgentDiagramReference(raw: string): AgentContextReference {
  if (raw.length > 128_000) throw new Error("The dragged selection is too large.");
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object") throw new Error("This is not a diagram selection.");
  const reference = value as Record<string, unknown>;
  if (
    typeof reference.modelId !== "string" ||
    !reference.modelId ||
    reference.modelId.length > 500 ||
    typeof reference.viewId !== "string" ||
    !reference.viewId ||
    reference.viewId.length > 500
  )
    throw new Error("The dragged selection has no valid source view.");
  for (const key of ["nodeIds", "edgeIds"])
    if (
      reference[key] !== undefined &&
      (!Array.isArray(reference[key]) ||
        (reference[key] as unknown[]).length > 1000 ||
        !(reference[key] as unknown[]).every((id) => typeof id === "string" && id.length <= 500))
    )
      throw new Error("The dragged selection contains invalid object references.");
  return {
    modelId: reference.modelId,
    viewId: reference.viewId,
    nodeIds: (reference.nodeIds as string[] | undefined) ?? [],
    edgeIds: (reference.edgeIds as string[] | undefined) ?? [],
    freshness: "latest",
  };
}

/** Only host-created SVG previews are displayed, as inert images rather than DOM markup. */
export function createAgentAttachmentsUI(options: {
  request: Request;
  resolve(reference?: AgentContextReference): Promise<AgentContext | undefined>;
  currentContext(): AgentContext | undefined;
  draft():
    | { id: string; ids: string[]; historical?: Record<string, string>; locked: boolean }
    | undefined;
  ensureDraft(): Promise<void>;
  changed(draftId: string, ids: string[], historical?: Record<string, string>): boolean;
  abandoned?(ids: string[]): void;
  navigate(context: AgentContext): void | Promise<void>;
  report(error: unknown): void;
  announce(message: string): void;
  statusChanged(): void;
}) {
  const element = node("section", "", "agent-attachments");
  element.setAttribute("aria-label", "Attached diagram excerpts");
  const list = node("div", "", "agent-attachment-list");
  element.append(list);
  const records = new Map<string, AgentDiagramAttachment>(),
    loading = new Set<string>(),
    errors = new Map<string, string>();
  const stale = new Set<string>();
  let signature = "",
    disposed = false,
    capturing = false;
  const lifetime = new AbortController();
  function preview(record: AgentDiagramAttachment): string | undefined {
    const value = record.snapshot.preview;
    const svg = value && typeof value === "object" && "svg" in value ? value.svg : undefined;
    return typeof svg === "string" && svg.length <= 2_000_000 ? svg : undefined;
  }
  function image(record: AgentDiagramAttachment) {
    const svg = preview(record);
    if (!svg)
      return node(
        "p",
        "A visual preview is unavailable; the saved excerpt is attached.",
        "agent-help",
      );
    const value = node("img");
    value.alt = `${record.label} from ${agentOriginLabel(record.context)}`;
    value.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return value;
  }
  async function load(id: string) {
    if (disposed || loading.has(id)) return;
    loading.add(id);
    try {
      records.set(
        id,
        await options.request<AgentDiagramAttachment>(`/attachments/${encodeURIComponent(id)}`),
      );
      errors.delete(id);
    } catch (error) {
      errors.set(id, error instanceof Error ? error.message : String(error));
    } finally {
      loading.delete(id);
      render();
    }
  }
  function expand(record: AgentDiagramAttachment) {
    const dialog = node("dialog", "", "agent-diagram-dialog"),
      previous = document.activeElement;
    const title = node("h3", record.label),
      source = node(
        "p",
        `${agentOriginLabel(record.context)} · saved revision ${record.context.revision} · ${formatDialogLocalTime(record.createdAt)}`,
        "agent-help",
      );
    const detail = node("details");
    detail.append(
      node("summary", "Snapshot provenance"),
      node(
        "pre",
        JSON.stringify(
          {
            id: record.id,
            context: record.context,
            digest: record.digest,
            sourceDigest: record.sourceDigest,
          },
          null,
          2,
        ),
      ),
    );
    const historical = record.use
      ? record.use.policy === "historical"
      : options.draft()?.historical?.[record.id] === record.digest;
    dialog.append(
      title,
      source,
      image(record),
      node("p", agentSnapshotCaption(record.snapshot), "agent-attachment-caption"),
      ...(historical
        ? [
            node(
              "p",
              "Historical baseline explicitly retained. Its content is evidence from the captured revision; guarded changes still require current source.",
              "agent-attachment-historical",
            ),
          ]
        : []),
      node(
        "p",
        "The source link opens the current saved view with the original selection. This preview remains the captured version.",
        "agent-help",
      ),
      detail,
      agentSourceLink(
        "Open original view",
        record.context,
        async (context) => {
          await options.navigate(context);
          dialog.close();
        },
        options.report,
      ),
      button("Close preview", () => dialog.close()),
    );
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
  }
  async function attach(reference?: AgentContextReference, replacingId?: string) {
    if (disposed || capturing) return;
    if (!options.draft()) await options.ensureDraft();
    const owner = options.draft();
    if (!owner || owner.locked) {
      options.report("Start an editable session draft before attaching a diagram.");
      return;
    }
    if (!replacingId && owner.ids.length >= 8) {
      options.report(
        "A prompt can include up to eight diagram excerpts. Remove one before attaching another.",
      );
      return;
    }
    capturing = true;
    render();
    options.statusChanged();
    options.announce("Capturing diagram excerpt…");
    try {
      const context = await options.resolve(reference);
      if (!context) throw new Error("Open a saved view before attaching a diagram excerpt.");
      const record = await options.request<AgentDiagramAttachment>("/attachments", {
        requestId: crypto.randomUUID(),
        context,
      });
      records.set(record.id, record);
      if (replacingId) stale.delete(replacingId);
      const historical = { ...owner.historical };
      if (replacingId) delete historical[replacingId];
      const retained = options.changed(
        owner.id,
        replacingId
          ? owner.ids.map((id) => (id === replacingId ? record.id : id))
          : [...owner.ids, record.id],
        historical,
      );
      if (!retained) {
        options.abandoned?.([record.id]);
        options.announce(
          "The draft was removed while capture completed. The unused excerpt is available for cleanup.",
        );
        return;
      }
      if (replacingId) options.abandoned?.([replacingId]);
      options.announce(`Attached ${record.label} from ${agentOriginLabel(record.context)}.`);
    } catch (error) {
      options.report(error);
    } finally {
      capturing = false;
      render();
      options.statusChanged();
    }
  }
  function render() {
    if (disposed) return;
    const draft = options.draft(),
      current = options.currentContext();
    const next = JSON.stringify([
      draft,
      current?.modelId,
      current?.checksum,
      capturing,
      (draft?.ids ?? []).map((id) => [id, records.get(id)?.digest, errors.get(id), stale.has(id)]),
    ]);
    if (signature === next) return;
    signature = next;
    list.replaceChildren();
    element.hidden = !capturing && !draft?.ids.length;
    element.dataset.busy = String(capturing);
    element.setAttribute("aria-busy", String(capturing));
    for (const id of draft?.ids ?? []) {
      const record = records.get(id),
        card = node("article", "", "agent-attachment-card");
      card.dataset.attachmentId = id;
      if (!record) {
        card.append(node("p", errors.get(id) ?? "Loading saved diagram excerpt…", "agent-help"));
        if (errors.has(id))
          card.append(
            button("Retry loading excerpt", async () => {
              errors.delete(id);
              await load(id);
            }),
          );
        else void load(id);
      } else {
        const changed =
          stale.has(id) ||
          (current?.modelId === record.context.modelId &&
            current.checksum !== record.context.checksum);
        card.append(
          image(record),
          node("strong", record.label),
          node(
            "small",
            `${agentOriginLabel(record.context)} · revision ${record.context.revision}`,
          ),
        );
        const caption = agentSnapshotCaption(record.snapshot);
        if (caption) card.append(node("p", caption, "agent-attachment-caption"));
        const historical = draft?.historical?.[id] === record.digest;
        if (historical)
          card.append(
            node(
              "p",
              "Historical baseline · captured version will be sent. Source changes do not replace this evidence.",
              "agent-attachment-historical",
            ),
          );
        else if (changed)
          card.append(
            node(
              "p",
              "The source model has changed. Refresh this excerpt, remove it, or explicitly keep its captured version for historical comparison.",
              "agent-attachment-stale",
            ),
          );
        card.append(
          button("Expand preview", () => expand(record)),
          agentSourceLink("Open original view", record.context, options.navigate, options.report),
        );
        const refresh = button("Refresh excerpt", () => attach(record.context, id));
        refresh.disabled = !!draft?.locked || capturing;
        card.append(refresh);
        const policy = button(
          historical
            ? "Require current source"
            : changed
              ? "Keep captured version"
              : "Use as historical baseline",
          () => {
            if (!draft || draft.locked || !draft.ids.includes(id)) return;
            const choices = { ...draft.historical };
            if (historical) delete choices[id];
            else choices[id] = record.digest;
            options.changed(draft.id, [...draft.ids], choices);
            options.announce(
              historical
                ? "This excerpt will require current source at Send."
                : "The captured version is explicitly retained as historical evidence.",
            );
            render();
          },
        );
        policy.disabled = !!draft?.locked || capturing;
        card.append(policy);
      }
      const remove = button("Remove excerpt", () => {
        if (draft && !draft.locked) {
          const choices = { ...draft.historical };
          delete choices[id];
          options.changed(
            draft.id,
            draft.ids.filter((value) => value !== id),
            choices,
          );
          options.abandoned?.([id]);
        }
      });
      remove.disabled = !!draft?.locked || capturing;
      card.append(remove);
      list.append(card);
    }
    const keep = new Set(draft?.ids ?? []);
    for (const id of records.keys()) {
      if (records.size <= 32) break;
      if (!keep.has(id)) records.delete(id);
    }
  }
  function bindDropTarget(target: HTMLElement) {
    const accepts = (event: DragEvent) =>
      [...(event.dataTransfer?.types ?? [])].some(
        (type) => type === AGENT_SELECTION_MIME || type === AGENT_VIEW_MIME,
      );
    target.addEventListener(
      "dragover",
      (event) => {
        if (!accepts(event)) return;
        event.preventDefault();
        target.classList.add("agent-drop-active");
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      },
      { signal: lifetime.signal },
    );
    target.addEventListener(
      "dragleave",
      (event) => {
        if (!(event.relatedTarget instanceof Node) || !target.contains(event.relatedTarget))
          target.classList.remove("agent-drop-active");
      },
      { signal: lifetime.signal },
    );
    target.addEventListener(
      "drop",
      (event) => {
        target.classList.remove("agent-drop-active");
        if (!accepts(event)) return;
        event.preventDefault();
        event.stopPropagation();
        try {
          const raw =
            event.dataTransfer?.getData(AGENT_SELECTION_MIME) ||
            event.dataTransfer?.getData(AGENT_VIEW_MIME) ||
            "";
          void attach(readAgentDiagramReference(raw));
        } catch (error) {
          options.report(error);
        }
      },
      { signal: lifetime.signal },
    );
  }
  return {
    element,
    render,
    attach,
    bindDropTarget,
    inspect: expand,
    get busy() {
      return capturing;
    },
    markStale() {
      for (const id of options.draft()?.ids ?? []) stale.add(id);
      render();
    },
    dispose() {
      disposed = true;
      lifetime.abort();
      element.remove();
    },
  };
}
