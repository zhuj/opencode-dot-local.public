import type { AgentContext, AgentProposal } from "../agent/contracts.js";
import type { AgentProposalOverlay } from "../agent/proposal-overlay-contracts.js";
import type { PreparedChangeDetails } from "../contracts.js";
import { agentSourceLink } from "./agent-source-link.js";
import { agentOriginLabel } from "./agent-workspace-state.js";
import { AgentHttpError } from "./agent-workspace-transport.js";
import { formatDialogDate } from "./dialog-date.js";

type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
interface Detail {
  proposal: AgentProposal;
  details?: PreparedChangeDetails;
  previewError?: { code: string; message: string };
}
interface ApplyIdentity {
  requestId: string;
  expectedVersion: number;
  reviewDigest: string;
}
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
};
const button = (text: string, action: () => void | Promise<void>) => {
  const element = node("button", text, "button secondary compact");
  element.type = "button";
  element.addEventListener("click", () => {
    void action();
  });
  return element;
};
const names: Record<AgentProposal["state"], string> = {
  pending: "Ready for review",
  applying: "Applying exact batch",
  applied: "Source committed",
  rejected: "Rejected in editor",
  outdated: "Source changed",
  expired: "Preview expired",
  unavailable: "Preview unavailable",
  outcome_unknown: "Outcome unknown",
};
export const AGENT_PROPOSAL_ATTENTION = new Set<AgentProposal["state"]>([
  "pending",
  "applying",
  "outcome_unknown",
]);

/** The card applies a trusted prepared batch. It does not control the runtime's other write capabilities. */
export function createAgentProposalsUI(options: {
  request: Request;
  records(): AgentProposal[];
  namespace(): string;
  refresh(): Promise<void>;
  navigate(context: AgentContext): void | Promise<void>;
  report(error: unknown): void;
  announce(message: string): void;
  showProposalOverlay?(value: AgentProposalOverlay): void | Promise<void>;
  overlayGeneration?(): number;
}) {
  const element = node("details", "", "agent-proposals agent-support-section");
  element.setAttribute("aria-label", "Prepared change proposals");
  element.hidden = true;
  const summary = node("summary"),
    summaryText = node("span", "", "agent-section-summary");
  const attentionBadge = node("span", "", "agent-section-badge");
  attentionBadge.hidden = true;
  summary.append(node("strong", "Prepared changes"), attentionBadge, summaryText);
  const content = node("div", "", "agent-section-body");
  element.append(summary, content);
  const cards = new Map<
    string,
    {
      element: HTMLElement;
      state: HTMLElement;
      counts: HTMLElement;
      model: HTMLElement;
      receipt: HTMLElement;
      error: HTMLElement;
      inspect: HTMLButtonElement;
    }
  >();
  const more = node(
    "p",
    "Showing 50 prepared changes. Export the session for all retained records.",
    "agent-help",
  );
  const pending = new Map<string, ApplyIdentity>();
  let storageRead = false,
    signature = "",
    dialog: HTMLDialogElement | undefined,
    dialogId = "",
    dialogVersion = -1,
    disposed = false;
  let dialogEpoch = 0,
    busy = false,
    refreshDialog: (() => Promise<void>) | undefined;
  const storageKey = () => `dot-local:agent-proposal-apply:${options.namespace()}`;
  function loadIdentities() {
    if (storageRead || !options.namespace()) return;
    storageRead = true;
    try {
      const values: unknown = JSON.parse(sessionStorage.getItem(storageKey()) ?? "[]");
      if (Array.isArray(values))
        for (const entry of values.slice(-50)) {
          if (
            !Array.isArray(entry) ||
            typeof entry[0] !== "string" ||
            !entry[1] ||
            typeof entry[1] !== "object"
          )
            continue;
          const input = entry[1] as Partial<ApplyIdentity>;
          if (
            typeof input.requestId === "string" &&
            typeof input.reviewDigest === "string" &&
            Number.isSafeInteger(input.expectedVersion)
          )
            pending.set(entry[0], input as ApplyIdentity);
        }
    } catch {
      /* Server proposal state remains authoritative if browser storage is unavailable. */
    }
  }
  function persist() {
    try {
      sessionStorage.setItem(storageKey(), JSON.stringify([...pending].slice(-50)));
    } catch {
      /* The live identity remains stable until reload. */
    }
  }
  function settled(value: AgentProposal) {
    if (!["pending", "applying", "outcome_unknown"].includes(value.state)) {
      pending.delete(value.id);
      persist();
    }
  }
  function render() {
    if (disposed) return;
    loadIdentities();
    const records = options.records();
    const next = JSON.stringify(
      records.map((value) => [
        value.id,
        value.version,
        value.state,
        value.updatedAt,
        value.modelId,
        value.prepared.summary.operationCount,
        value.prepared.summary.totalChanges,
        value.receipt?.revision,
        value.projection?.status,
        value.error?.message,
      ]),
    );
    if (signature === next) return;
    signature = next;
    element.hidden = !records.length;
    const latest = [...records].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const reviewCount = records.filter((value) => value.state === "pending").length;
    const applyingCount = records.filter((value) => value.state === "applying").length;
    const unknownCount = records.filter((value) => value.state === "outcome_unknown").length;
    attentionBadge.textContent = [
      ...(reviewCount ? [`${reviewCount} review`] : []),
      ...(applyingCount ? [`${applyingCount} applying`] : []),
      ...(unknownCount ? [`${unknownCount} unknown`] : []),
    ].join(" · ");
    attentionBadge.hidden = !attentionBadge.textContent;
    attentionBadge.title = [
      ...(reviewCount ? [`${reviewCount} need${reviewCount === 1 ? "s" : ""} review`] : []),
      ...(applyingCount ? [`${applyingCount} applying`] : []),
      ...(unknownCount ? [`${unknownCount} outcome${unknownCount === 1 ? "" : "s"} unknown`] : []),
    ].join(" · ");
    attentionBadge.setAttribute("aria-label", attentionBadge.title);
    summaryText.textContent = [
      String(records.length),
      ...(latest
        ? [
            `Latest: ${names[latest.state]}`,
            `${latest.prepared.summary.operationCount} ${latest.prepared.summary.operationCount === 1 ? "operation" : "operations"}`,
          ]
        : []),
    ].join(" · ");
    summaryText.title = summaryText.textContent;
    element.dataset.attention = String(reviewCount + applyingCount + unknownCount > 0);
    // The disclosure, cards and actions survive polling so keyboard focus and open state stay put.
    const focused = content.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : undefined;
    const visible = [...records]
      .sort(
        (a, b) =>
          Number(AGENT_PROPOSAL_ATTENTION.has(b.state)) -
            Number(AGENT_PROPOSAL_ATTENTION.has(a.state)) || b.updatedAt.localeCompare(a.updatedAt),
      )
      .slice(0, 50);
    for (const [index, value] of visible.entries()) {
      settled(value);
      let card = cards.get(value.id);
      if (!card) {
        const article = node("article", "", "agent-proposal-card");
        article.dataset.proposalId = value.id;
        const heading = node("header", "", "agent-proposal-card-heading"),
          state = node("strong"),
          counts = node("span");
        heading.append(state, counts);
        card = {
          element: article,
          state,
          counts,
          model: node("small", "", "agent-proposal-meta"),
          receipt: node("small", "", "agent-proposal-receipt"),
          error: node("p", "", "agent-proposal-error"),
          inspect: button("", () => inspect(value.id)),
        };
        article.append(heading, card.model, card.receipt, card.error, card.inspect);
        cards.set(value.id, card);
      }
      card.element.dataset.state = value.state;
      card.state.textContent = names[value.state];
      card.counts.textContent = `${value.prepared.summary.operationCount} operations · ${value.prepared.summary.totalChanges} changes`;
      card.model.textContent = value.modelId;
      card.model.title = `Model: ${value.modelId}`;
      card.receipt.hidden = !value.receipt;
      card.receipt.textContent = value.receipt
        ? `Revision ${value.receipt.revision}${value.projection?.status === "fresh" ? "" : ` · Projection ${value.projection?.status ?? "unknown"}`}`
        : "";
      card.error.hidden = !value.error;
      card.error.textContent = value.error?.message ?? "";
      card.inspect.textContent =
        value.state === "applied" ? "Inspect committed receipt" : "Review prepared changes";
      if (content.children[index] !== card.element)
        content.insertBefore(card.element, content.children[index] ?? null);
    }
    const retained = new Set(visible.map((value) => value.id));
    for (const [id, card] of cards)
      if (!retained.has(id)) {
        card.element.remove();
        cards.delete(id);
      }
    if (records.length > 50) content.append(more);
    else more.remove();
    if (focused && document.activeElement !== focused) {
      if (focused.isConnected) focused.focus({ preventScroll: true });
      else if (!element.hidden) summary.focus({ preventScroll: true });
    }
    const selected = records.find((value) => value.id === dialogId);
    if (dialog?.open && selected && selected.version !== dialogVersion && !busy)
      void refreshDialog?.();
  }
  async function inspect(proposalId: string) {
    loadIdentities();
    dialog?.close();
    const previous = document.activeElement;
    const currentDialog = node("dialog", "", "agent-proposal-dialog");
    dialog = currentDialog;
    dialogId = proposalId;
    const heading = node("h3", "Review prepared changes"),
      content = node("div", "", "agent-proposal-detail"),
      status = node("p", "", "agent-help");
    status.setAttribute("role", "status");
    const actions = node("div", "", "agent-card-actions");
    currentDialog.append(
      heading,
      content,
      status,
      actions,
      button("Close review", () => currentDialog.close()),
    );
    currentDialog.addEventListener(
      "close",
      () => {
        currentDialog.remove();
        if (dialog === currentDialog) {
          dialog = undefined;
          dialogId = "";
          dialogEpoch++;
          refreshDialog = undefined;
        }
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      },
      { once: true },
    );
    document.body.append(currentDialog);
    currentDialog.showModal();
    let value: AgentProposal | undefined,
      loaded: Detail | undefined,
      nextOffset: number | null = null;
    let operations: Array<{
        index: number;
        value: NonNullable<PreparedChangeDetails["operations"]>[number];
      }> = [],
      oversized = false;
    async function load(append = false) {
      const epoch = ++dialogEpoch;
      status.textContent = "Loading trusted prepared batch…";
      try {
        const offset = append ? (nextOffset ?? 0) : 0;
        const result = await options.request<Detail>(
          `/proposals/${encodeURIComponent(proposalId)}?offset=${offset}&limit=20&maxBytes=65536`,
        );
        if (disposed || dialog !== currentDialog || epoch !== dialogEpoch) return;
        if (append && loaded && result.proposal.reviewDigest !== loaded.proposal.reviewDigest)
          throw new Error(
            "This batch changed while paging. Close and reopen the review before applying.",
          );
        loaded = result;
        value = result.proposal;
        dialogVersion = value.version;
        settled(value);
        const pageOperations = (result.details?.operations ?? []).map((operation, index) => ({
          index: (result.details?.page?.offset ?? offset) + index,
          value: operation,
        }));
        operations = append ? [...operations, ...pageOperations] : pageOperations;
        nextOffset = result.details?.page?.nextOffset ?? null;
        oversized = (append && oversized) || !!result.details?.page?.oversizedOperation;
        status.textContent = result.previewError?.message ?? "";
        show();
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : String(error);
        show();
      }
    }
    function show() {
      if (!value || !loaded) return;
      heading.textContent = `${names[value.state]} · ${value.modelId}`;
      content.replaceChildren();
      actions.replaceChildren();
      const prepared = value.prepared;
      content.append(
        node(
          "p",
          `Applies the entire prepared batch to model ${value.modelId}, including any affected views. The originating view is context, not a write boundary.`,
          "agent-proposal-scope",
        ),
      );
      if (value.context)
        content.append(
          node("p", `Prompt submitted from ${agentOriginLabel(value.context)}.`),
          agentSourceLink("Open proposal origin", value.context, options.navigate, options.report),
        );
      content.append(
        node(
          "p",
          `${prepared.summary.operationCount} operations · ${prepared.summary.totalChanges} changes · base revision ${prepared.expectedRevision} → proposed revision ${prepared.proposedRevision}`,
        ),
      );
      if (value.receipt) {
        const receipt = node("section", "", "agent-proposal-committed");
        receipt.append(
          node("h4", `Source committed · revision ${value.receipt.revision}`),
          node(
            "p",
            `Committed receipt ${value.receipt.requestId} · ${formatDialogDate(value.receipt.recordedAt)}`,
          ),
          node("code", value.receipt.checksum),
        );
        const projection = value.projection?.status ?? "unknown";
        receipt.append(
          node(
            "p",
            projection === "fresh"
              ? "Projection is fresh for this committed change."
              : `Projection is ${projection}. The committed source receipt remains valid while the editor projection catches up.`,
          ),
        );
        content.append(receipt);
      }
      if (value.error)
        content.append(
          node("p", `${value.error.code}: ${value.error.message}`, "agent-proposal-warning"),
        );
      if (["outdated", "expired", "unavailable"].includes(value.state))
        content.append(
          node(
            "p",
            "This batch cannot be applied here. Ask the runtime to prepare a fresh batch for the current source.",
            "agent-proposal-warning",
          ),
        );
      if (value.state === "outcome_unknown" || value.state === "applying")
        content.append(
          node(
            "p",
            "Do not submit another Apply. Reconcile reads the existing source receipt using the original apply identity.",
            "agent-proposal-warning",
          ),
        );
      const summary = node("table"),
        body = node("tbody");
      summary.append(body);
      for (const change of prepared.summary.changes) {
        const row = node("tr");
        row.append(
          node("td", change.action),
          node("td", change.kind),
          node("td", change.label ?? change.id),
          node("td", change.fields?.join(", ") ?? ""),
        );
        body.append(row);
      }
      if (body.childElementCount) content.append(summary);
      if (prepared.summary.omittedChanges)
        content.append(
          node(
            "p",
            `${prepared.summary.omittedChanges} additional changes are omitted from this compact summary. Exact operations are paged below.`,
          ),
        );
      const provenance = node("details");
      provenance.append(
        node("summary", "Exact batch identity"),
        node(
          "pre",
          JSON.stringify(
            {
              id: value.id,
              changeSetId: value.changeSetId,
              reviewDigest: value.reviewDigest,
              expectedChecksum: prepared.expectedChecksum,
              proposedChecksum: prepared.proposedChecksum,
              operationsDigest: prepared.operationsDigest,
              validationDigest: prepared.validationDigest,
              expiresAt: prepared.expiresAt,
            },
            null,
            2,
          ),
        ),
      );
      content.append(provenance);
      const exact = node("section", "", "agent-proposal-operations");
      exact.append(
        node(
          "h4",
          `Exact operations · ${operations.length} of ${prepared.summary.operationCount} shown`,
        ),
      );
      for (const operation of operations) {
        const item = node("details");
        item.append(
          node("summary", `Operation ${operation.index + 1}`),
          node("pre", JSON.stringify(operation.value, null, 2)),
        );
        exact.append(item);
      }
      if (oversized)
        exact.append(
          node(
            "p",
            "An operation exceeds the exact-preview budget and has not been shown. Apply is unavailable in this review; inspect the full batch through the host before proceeding.",
            "agent-proposal-warning",
          ),
        );
      if (nextOffset !== null) {
        const more = button("Load more exact operations", () => load(true));
        more.disabled = busy || operations.length >= 1000;
        exact.append(more);
      }
      content.append(exact);
      if (options.showProposalOverlay) {
        const preview = button("Preview on canvas", showOverlay);
        preview.disabled = busy;
        actions.append(preview);
      }
      if (value.state === "pending" && !loaded.previewError && loaded.details) {
        const apply = button(
          `${pending.has(value.id) ? "Retry exact Apply" : "Apply"} all ${prepared.summary.operationCount} operations to ${value.modelId}`,
          () => act("apply"),
        );
        apply.classList.add("primary");
        apply.disabled = busy || oversized;
        actions.append(apply);
      }
      if (
        ["pending", "outdated", "expired", "unavailable"].includes(value.state) &&
        !pending.has(value.id)
      ) {
        const reject = button("Reject prepared batch", () => act("reject"));
        reject.disabled = busy;
        actions.append(reject);
      }
      const reconcile = button("Reconcile receipt", () => act("reconcile"));
      reconcile.disabled = busy;
      actions.append(reconcile);
      content.append(
        node(
          "p",
          "The runtime keeps its configured access. Rejecting this editor proposal does not revoke runtime permissions or undo committed changes.",
          "agent-help",
        ),
      );
    }
    async function showOverlay() {
      if (busy || !options.showProposalOverlay) return;
      const generation = options.overlayGeneration?.();
      busy = true;
      show();
      status.textContent = "Loading the captured proposal and affected views…";
      try {
        const capture = await options.request<AgentProposalOverlay>(
          `/proposals/${encodeURIComponent(proposalId)}/overlay`,
        );
        if (disposed || dialog !== currentDialog || !currentDialog.open) return;
        if (options.overlayGeneration?.() !== generation) {
          status.textContent =
            "The editor changed while this preview was loading. Open the preview again to continue.";
          return;
        }
        // The dialog's close event restores focus. Open the canvas layer afterwards
        // so that delayed focus restoration cannot strand Escape on the old button.
        const closed = new Promise<void>((resolve) =>
          currentDialog.addEventListener("close", () => resolve(), { once: true }),
        );
        currentDialog.close();
        await closed;
        if (!disposed && options.overlayGeneration?.() === generation)
          await options.showProposalOverlay(capture);
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : String(error);
        options.report(error);
      } finally {
        busy = false;
        if (dialog === currentDialog) show();
      }
    }
    async function act(action: "apply" | "reject" | "reconcile") {
      if (!value || busy) return;
      busy = true;
      show();
      status.textContent =
        action === "apply" ? "Applying this exact prepared batch…" : "Checking proposal state…";
      try {
        let input: unknown = {};
        if (action === "apply") {
          const identity = pending.get(value.id) ?? {
            requestId: crypto.randomUUID(),
            expectedVersion: value.version,
            reviewDigest: value.reviewDigest,
          };
          if (identity.reviewDigest !== value.reviewDigest)
            throw new Error(
              "The saved Apply identity belongs to another batch. Reconcile the existing receipt before reviewing a replacement.",
            );
          pending.set(value.id, identity);
          persist();
          input = identity;
        } else if (action === "reject")
          input = { requestId: crypto.randomUUID(), expectedVersion: value.version };
        value = await options.request<AgentProposal>(
          `/proposals/${encodeURIComponent(proposalId)}/${action}`,
          input,
        );
        settled(value);
        options.announce(`${names[value.state]} for model ${value.modelId}.`);
        await options.refresh();
      } catch (error) {
        if (
          action === "apply" &&
          error instanceof AgentHttpError &&
          error.status >= 400 &&
          error.status < 500 &&
          ![408, 429].includes(error.status)
        ) {
          pending.delete(proposalId);
          persist();
        }
        status.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        busy = false;
        await load();
      }
    }
    refreshDialog = () => load();
    await load();
  }
  return {
    element,
    render,
    inspect,
    dispose() {
      disposed = true;
      dialogEpoch++;
      dialog?.close();
      element.remove();
    },
  };
}
