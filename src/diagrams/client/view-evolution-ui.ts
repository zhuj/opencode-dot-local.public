import type { DiagramView, ModelSnapshot, Operation, Profile, ViewSource } from "../contracts.js";
import type {
  ViewMembershipDecision,
  ViewReconciliationActivity,
  ViewReconciliationApplied,
  ViewReconciliationDifference,
  ViewReconciliationPlan,
  ViewReconciliationReceipt,
  ViewReconciliationRequest,
  ViewUpdatePolicy,
} from "../view-evolution/contracts.js";
import { resolveViewGeneration, sourceRecipeStatus } from "../view-evolution/state.js";
import { viewPrefillRecipes } from "../view-prefill/index.js";
import { viewPreview } from "./diagram-preview.js";
import { formatDialogLocalTime } from "./dialog-date.js";
import { openViewSourcesDialog } from "./dynamic-view-ui.js";
import { createUuid } from "./id.js";
import { describeError } from "./request-errors.js";
import {
  type MembershipChoice,
  membershipChoice,
  viewReviewFingerprint,
  viewReviewMatchesPlan,
  withMembershipChoice,
} from "./view-evolution-state.js";
import { openViewPrefillDialog } from "./view-prefill-ui.js";
import "./view-evolution-ui.css";

export interface ViewEvolutionUIOptions {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  batch?: boolean;
  initialTab?: "sources";
  currentSnapshot(): ModelSnapshot | undefined;
  currentProfile(): Profile | undefined;
  request<T>(path: string, method?: string, body?: unknown, signal?: AbortSignal): Promise<T>;
  submit(operations: Operation[], before: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  onApplied(before: ModelSnapshot, after: ModelSnapshot, label: string): Promise<void>;
  onClosed?(): void;
}
export interface ViewEvolutionDialog {
  close(): void;
  observe(snapshot: ModelSnapshot): void;
}
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
};
const hint = (text: string) => node("small", text, "view-update-hint");
const button = (text: string, action: () => void, primary = false) => {
  const result = node("button", text, `button ${primary ? "primary" : "secondary"}`);
  result.type = "button";
  result.addEventListener("click", action);
  return result;
};
const field = (text: string, control: HTMLElement) => {
  const label = node("label", text);
  label.append(control);
  return label;
};
const policyLabels: Record<ViewUpdatePolicy, string> = {
  "legacy-on-open": "Refresh on open (existing behavior)",
  manual: "Manual contents",
  review: "Review updates",
  automatic: "Update automatically",
};
const actionLabels: Record<ViewReconciliationDifference["action"], string> = {
  add: "Add",
  remove: "Remove from view",
  retain: "Keep",
  support: "Membership changed",
  exclude: "Excluded",
  hidden: "Hidden by view type",
  retarget: "Reconnect",
  move: "Move",
};

/** Checking is read-only. Only an explicit Apply consumes the server's guarded plan. */
export function openViewEvolution(options: ViewEvolutionUIOptions): ViewEvolutionDialog {
  let base = options.snapshot,
    plan: ViewReconciliationPlan | undefined,
    plannedFingerprint = "";
  let focused = options.viewId,
    comparison: "current" | "proposed" | "difference" = "difference";
  let activeTab: "contents" | "placement" | "issues" | "sources" | "history" =
    options.initialTab ?? "contents";
  let busy = false,
    closed = false,
    closeRequested = false,
    stale = false,
    sequence = 0,
    request: AbortController | undefined;
  let nested: { close(): void } | undefined;
  const selected = new Set(
    options.batch
      ? Object.values(base.document.views)
          .filter((view) => view.sources?.length)
          .map((view) => view.id)
          .slice(0, 64)
      : [focused],
  );
  const decisions: Record<string, ViewMembershipDecision> = {},
    sources: Record<string, ViewSource[]> = {};
  const previousFocus = document.activeElement;
  const lifetime = new AbortController();
  const dialog = node("dialog", "", "view-evolution-dialog");
  dialog.id = "view-evolution-dialog";
  const header = node("header", "", "view-update-heading");
  const title = node("h2", "Review view updates");
  title.id = "view-update-title";
  dialog.setAttribute("aria-labelledby", title.id);
  header.append(
    node("span", "MODEL STUDIO · VIEW CONTENTS", "view-update-eyebrow"),
    title,
    node("p", "Review changes to view references. Shared model objects are never deleted here."),
  );
  const status = node("p", "", "view-update-status");
  status.setAttribute("role", "status");
  status.dataset.testid = "view-update-status";
  const body = node("div", "", "view-update-body");
  const controls = node("div", "", "view-update-controls");
  const viewSelect = node("select");
  viewSelect.setAttribute("aria-label", "Review view");
  viewSelect.dataset.testid = "view-update-view";
  const placement = node("select");
  placement.setAttribute("aria-label", "Placement of changes");
  placement.dataset.testid = "view-update-placement";
  placement.append(
    new Option("Place new objects", "place-new"),
    new Option("Preserve positions", "preserve"),
    new Option("Arrange affected area", "arrange-affected"),
    new Option("Rebuild layout", "rebuild"),
  );
  const initialPlacement = resolveViewGeneration(
    base.document.views[focused] ?? { id: focused, name: "", nodes: {}, edges: {} },
  ).placement;
  placement.value =
    initialPlacement === "review-affected"
      ? "arrange-affected"
      : initialPlacement === "review-full"
        ? "rebuild"
        : "place-new";
  const check = button("Check updates", () => void preview());
  check.dataset.testid = "view-update-check";
  controls.append(field("View", viewSelect), field("Placement", placement), check);
  const batch = node("details", "", "view-update-scope");
  batch.open = !!options.batch;
  const batchSummary = node("summary");
  const batchList = node("div", "", "view-update-scope-list");
  batch.append(batchSummary, batchList);
  const stage = node("section", "", "view-update-comparison");
  const comparisonControls = node("div", "", "view-update-segments");
  comparisonControls.setAttribute("aria-label", "Compare view states");
  const picture = node("div", "", "view-update-picture");
  picture.tabIndex = 0;
  picture.setAttribute("aria-label", "Read-only view comparison; the editor camera is unchanged");
  let zoom = 1;
  for (const state of ["current", "proposed", "difference"] as const) {
    const control = button(state[0].toUpperCase() + state.slice(1), () => {
      comparison = state;
      renderComparison();
    });
    control.dataset.comparison = state;
    comparisonControls.append(control);
  }
  const zoomControls = node("div", "", "view-update-zoom");
  zoomControls.append(
    button("−", () => {
      zoom = Math.max(1, zoom - 0.25);
      renderComparison();
    }),
    button("+", () => {
      zoom = Math.min(4, zoom + 0.25);
      renderComparison();
    }),
  );
  zoomControls.firstElementChild?.setAttribute("aria-label", "Zoom comparison out");
  zoomControls.lastElementChild?.setAttribute("aria-label", "Zoom comparison in");
  comparisonControls.append(zoomControls);
  const legend = node(
    "p",
    "Green: added · Red: removed · Blue: changed · Pins protect placement; Keep manually protects membership.",
    "view-update-legend",
  );
  stage.append(comparisonControls, picture, legend);
  const tabs = node("div", "", "view-update-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Update details");
  const detail = node("section", "", "view-update-detail");
  detail.id = "view-update-detail";
  detail.setAttribute("role", "tabpanel");
  for (const [id, text] of [
    ["contents", "Contents"],
    ["placement", "Placement"],
    ["issues", "Issues"],
    ["sources", "Sources & policy"],
    ["history", "History"],
  ] as const) {
    const tab = button(text, () => {
      activeTab = id;
      renderDetail();
    });
    tab.dataset.updateTab = id;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", detail.id);
    tabs.append(tab);
  }
  const summary = node("div", "", "view-update-counts");
  summary.dataset.testid = "view-update-counts";
  const review = node("div", "", "view-update-review");
  review.append(summary, tabs, detail);
  const columns = node("div", "", "view-update-columns");
  columns.append(stage, review);
  body.append(controls, batch, columns);
  const footer = node("footer", "", "view-update-actions");
  const cancel = button("Skip for now", () => {
    if (!busy || request) {
      request?.abort();
      dialog.close();
    }
  });
  const apply = button("Apply updates", () => void applyPlan(), true);
  apply.dataset.testid = "view-update-apply";
  const footerNote = hint("Checking and changing choices do not save anything.");
  footer.append(footerNote, cancel, apply);
  dialog.append(header, status, body, footer);
  document.body.append(dialog);

  const current = () => {
    const value = options.currentSnapshot();
    if (!value || value.document.id !== base.document.id)
      throw new Error("The active model changed. Reopen this review.");
    return value;
  };
  const fail = (message: string) => {
    status.textContent = message;
    status.dataset.state = "error";
  };
  const selectedIds = () => [...selected];
  const focusedPlan = () => plan?.views.find((view) => view.viewId === focused);
  const readyViews = () =>
    plan?.views.filter(
      (view) => selected.has(view.viewId) && view.status === "ready" && view.operations.length,
    ) ?? [];
  function setBusy(value: boolean): void {
    busy = value;
    body.inert = value;
    cancel.disabled = value && !request;
    dialog.setAttribute("aria-busy", String(value));
    updateApply();
    if (!value && closeRequested && dialog.open) dialog.close();
  }
  function updateApply(): void {
    const count = readyViews().length;
    apply.disabled = busy || stale || !plan || !count || Date.parse(plan.expiresAt) <= Date.now();
    apply.textContent = count > 1 ? `Apply updates to ${count} views` : "Apply updates";
  }
  function invalidate(message = "Choices changed. Check updates to review a new proposal."): void {
    request?.abort();
    sequence++;
    stale = true;
    status.textContent = message;
    status.dataset.state = "stale";
    dialog.dataset.reviewState = "stale";
    updateApply();
  }
  function renderScope(): void {
    const views = Object.values(base.document.views).filter(
      (view) => view.sources?.length || selected.has(view.id),
    );
    viewSelect.replaceChildren(
      ...views
        .filter((view) => selected.has(view.id))
        .map((view) => new Option(view.name, view.id)),
    );
    if (!selected.has(focused)) focused = selectedIds()[0] ?? views[0]?.id ?? "";
    viewSelect.value = focused;
    batchSummary.textContent = `${selected.size} ${selected.size === 1 ? "view selected" : "views selected"} · choose affected views`;
    batchList.replaceChildren();
    for (const view of views) {
      const checkbox = node("input");
      checkbox.type = "checkbox";
      checkbox.checked = selected.has(view.id);
      checkbox.dataset.reviewViewId = view.id;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked && selected.size >= 64) {
          checkbox.checked = false;
          fail("Review at most 64 views at a time.");
          return;
        }
        if (checkbox.checked) selected.add(view.id);
        else selected.delete(view.id);
        invalidate();
        renderScope();
        render();
      });
      const item = node("label");
      item.append(checkbox, document.createTextNode(view.name));
      const itemPlan = plan?.views.find((value) => value.viewId === view.id);
      if (itemPlan)
        item.append(
          hint(
            itemPlan.status === "blocked"
              ? "Needs attention · unchanged"
              : `${itemPlan.counts.addedNodes + itemPlan.counts.addedEdges} added · ${itemPlan.counts.removedNodes + itemPlan.counts.removedEdges} removed`,
          ),
        );
      batchList.append(item);
    }
  }
  function renderComparison(): void {
    for (const control of comparisonControls.querySelectorAll<HTMLButtonElement>(
      "[data-comparison]",
    ))
      control.setAttribute("aria-pressed", String(control.dataset.comparison === comparison));
    const item = focusedPlan(),
      before = item?.before ?? base.document.views[focused],
      after = item?.after ?? before;
    if (!before || !after) {
      picture.replaceChildren(node("p", "Choose a saved view."));
      return;
    }
    const union: DiagramView = {
      ...after,
      nodes: { ...before.nodes, ...after.nodes },
      edges: { ...before.edges, ...after.edges },
    };
    // Endpoint closure stays explicit even when a relationship was removed or retargeted.
    union.edges = Object.fromEntries(
      Object.entries(union.edges).filter(
        ([, edge]) => union.nodes[edge.sourceOccurrenceId] && union.nodes[edge.targetOccurrenceId],
      ),
    );
    const model = (view: DiagramView) => ({
      ...base.document,
      views: { ...base.document.views, [focused]: view },
    });
    const unionPreview = viewPreview(
      model(union),
      options.currentProfile() ?? options.profile,
      focused,
      undefined,
      { nodeLimit: 2000, edgeLimit: 4000 },
    );
    const sharedBox = unionPreview.querySelector("svg")?.getAttribute("viewBox");
    const rendered =
      comparison === "difference"
        ? unionPreview
        : viewPreview(
            model(comparison === "current" ? before : after),
            options.currentProfile() ?? options.profile,
            focused,
            undefined,
            { nodeLimit: 2000, edgeLimit: 4000 },
          );
    const svg = rendered.querySelector("svg");
    if (svg) {
      if (sharedBox) svg.setAttribute("viewBox", sharedBox);
      svg.style.width = `${zoom * 100}%`;
      svg.style.minHeight = `${320 * zoom}px`;
    }
    if (comparison === "difference")
      for (const change of item?.differences ?? []) {
        if (change.action === "retain" || change.action === "hidden" || change.action === "exclude")
          continue;
        const attribute =
          change.kind === "node" ? "data-preview-entity" : "data-preview-relationship";
        for (const group of rendered.querySelectorAll<SVGElement>(`[${attribute}]`))
          if (group.getAttribute(attribute) === change.objectId)
            group.dataset.updateAction = change.action;
      }
    picture.replaceChildren(rendered);
  }
  function choiceRow(change: ViewReconciliationDifference): HTMLElement {
    const row = node("article", "", "view-update-change");
    row.dataset.action = change.action;
    row.dataset.updateObject = change.objectId;
    row.dataset.updateKind = change.kind;
    const heading = node("div", "", "view-update-change-heading");
    heading.append(
      node("span", actionLabels[change.action], "view-update-badge"),
      node("strong", change.label),
    );
    row.append(heading);
    row.append(
      hint(
        `${change.kind === "node" ? "Object" : "Relationship"} · ${change.objectId}${change.occurrenceId ? ` · placement ${change.occurrenceId}` : ""}`,
      ),
    );
    const evidence = node("details", "", "view-update-evidence");
    evidence.append(node("summary", "Why included / changed"));
    for (const reason of change.reasons) {
      const line = node(
        "p",
        `${reason.sourceName ? `${reason.sourceName}: ` : ""}${reason.message}`,
      );
      if (reason.relatedIds?.length)
        line.append(
          hint(
            `Related: ${reason.relatedIds.map((id) => base.document.entities[id]?.label || id).join(", ")}`,
          ),
        );
      evidence.append(line);
    }
    row.append(evidence);
    if (change.canKeep || change.canExclude || change.action === "exclude") {
      const choice = node("select");
      choice.setAttribute("aria-label", `Membership of ${change.label}`);
      choice.dataset.membershipObject = change.objectId;
      choice.append(
        new Option(
          change.action === "remove"
            ? "Remove from view"
            : change.action === "exclude"
              ? "Keep excluded"
              : "Follow source rules",
          "source",
        ),
      );
      if (change.canKeep) choice.append(new Option("Keep manually", "keep"));
      if (change.canExclude) choice.append(new Option("Exclude from this view", "exclude"));
      if (change.action === "exclude")
        choice.append(new Option("Allow source inclusion again", "unexclude"));
      const value = membershipChoice(decisions[focused] ?? {}, change.kind, change.objectId);
      if (![...choice.options].some((option) => option.value === value))
        choice.append(
          new Option(
            value === "keep"
              ? "Keep manually"
              : value === "exclude"
                ? "Exclude from this view"
                : "Allow source inclusion again",
            value,
          ),
        );
      choice.value = value;
      choice.addEventListener("change", () => {
        decisions[focused] = withMembershipChoice(
          decisions[focused] ?? {},
          change.kind,
          change.objectId,
          choice.value as MembershipChoice,
        );
        invalidate();
      });
      row.append(choice);
    }
    return row;
  }
  function renderSources(): void {
    const view = base.document.views[focused];
    if (!view) return;
    const generation = resolveViewGeneration(view);
    const settings = node("section", "", "view-update-settings");
    settings.append(node("h3", "Update policy"));
    const support = [
      ...Object.values(generation.support.nodes),
      ...Object.values(generation.support.edges),
    ];
    settings.append(
      hint(
        `${support.filter((value) => value.manual).length} manual references · ${support.filter((value) => !value.manual).length} generated references · ${generation.overrides.excludedEntityIds.length + generation.overrides.excludedRelationshipIds.length} excluded objects or relationships`,
      ),
    );
    const policy = node("select");
    policy.dataset.testid = "view-update-policy";
    policy.setAttribute("aria-label", "Update policy");
    for (const [id, label] of Object.entries(policyLabels))
      if (id !== "legacy-on-open" || generation.policy === "legacy-on-open")
        policy.append(new Option(label, id));
    policy.value = generation.policy;
    const paused = node("input");
    paused.type = "checkbox";
    paused.checked = !!generation.paused;
    paused.dataset.testid = "view-update-paused";
    const pauseLabel = node("label", "", "view-update-checkbox");
    pauseLabel.append(paused, document.createTextNode("Pause generated updates"));
    settings.append(
      policy,
      hint(
        "Automatic updates are an explicit opt-in. They place new objects and preserve existing geometry. Review remains available for every change.",
      ),
      pauseLabel,
      button(
        "Save policy",
        () =>
          void saveSettings([
            {
              kind: "setViewGeneration",
              viewId: focused,
              policy: policy.value as ViewUpdatePolicy,
              paused: paused.checked,
            },
          ]),
      ),
    );
    settings.append(
      button(
        "Keep current contents as manual",
        () => void saveSettings([{ kind: "materializeView", viewId: focused }]),
      ),
      hint(
        "Converting to manual keeps every current reference and its placement. The saved query remains available as a reusable template.",
      ),
    );
    detail.append(settings);
    const definitions = sources[focused] ?? view.sources ?? [];
    detail.append(node("h3", `Saved sources · ${definitions.length}`));
    for (const source of definitions) {
      const card = node("article", "", "view-update-source");
      const attached = sourceRecipeStatus(source);
      card.append(
        node("strong", source.name || source.id),
        hint(
          `${source.enabled === false ? "Disabled" : "Enabled"}${source.recipe ? ` · Recipe v${source.recipe.version}${attached === "detached" ? " · Expression edited independently" : ""}` : " · Custom source"}`,
        ),
      );
      if (source.recipe && attached === "attached") {
        const installed = viewPrefillRecipes(
          options.currentProfile() ?? options.profile,
          view.viewTypeId ?? "general",
        ).find((value) => value.id === source.recipe?.id);
        if (installed)
          card.append(
            button(
              installed.version === source.recipe.version
                ? "Adjust parameters…"
                : `Review installed recipe v${installed.version}…`,
              () => {
                nested?.close();
                nested = openViewPrefillDialog({
                  snapshot: base,
                  profile: options.currentProfile() ?? options.profile,
                  viewId: focused,
                  source,
                  currentSnapshot: options.currentSnapshot,
                  currentProfile: options.currentProfile,
                  apply: async (operations) => {
                    const update = operations.find(
                      (operation) => operation.kind === "setViewSources",
                    );
                    if (update?.kind === "setViewSources") {
                      const changed = update.sources.find((value) => value.id === source.id);
                      if (changed)
                        sources[focused] = definitions.map((value) =>
                          value.id === source.id ? changed : value,
                        );
                    }
                    invalidate(
                      "Source settings changed. Check updates to compare their effect before saving.",
                    );
                    renderDetail();
                    return true;
                  },
                });
              },
            ),
          );
      }
      const definition = node("details");
      definition.append(node("summary", "Parameters and query"));
      if (source.recipe)
        definition.append(node("pre", JSON.stringify(source.recipe.parameters, null, 2)));
      definition.append(
        node(
          "pre",
          source.expression ??
            JSON.stringify(
              { nodeFilters: source.nodeFilters, edgeFilters: source.edgeFilters },
              null,
              2,
            ),
        ),
      );
      card.append(definition);
      detail.append(card);
    }
    detail.append(
      button("Edit source queries…", () => {
        nested?.close();
        nested = openViewSourcesDialog({
          snapshot: base,
          profile: options.currentProfile() ?? options.profile,
          viewId: focused,
          viewName: view.name,
          sources: definitions,
          saveLabel: "Review source changes",
          save: (updated) => {
            sources[focused] = updated;
            invalidate("Source definitions changed. Check updates before applying them.");
            renderDetail();
            return true;
          },
        });
      }),
    );
    if (sources[focused])
      detail.append(
        button("Discard source changes", () => {
          delete sources[focused];
          invalidate();
          renderDetail();
        }),
      );
  }
  async function renderHistory(): Promise<void> {
    const host = node("div");
    detail.append(host);
    host.append(hint("Loading saved update receipts…"));
    try {
      const activities = await options.request<ViewReconciliationActivity[]>(
        `/api/models/${encodeURIComponent(base.document.id)}/view-updates/history?limit=50`,
        "GET",
        undefined,
        lifetime.signal,
      );
      if (closed || !host.isConnected) return;
      host.replaceChildren(
        hint(
          "Saved activity includes automatic updates and survives a browser reload. Undo checks for conflicting edits before restoring view references and placement.",
        ),
      );
      const relevant = activities.filter((activity) => activity.viewIds.includes(focused));
      if (!relevant.length) host.append(node("p", "No saved updates for this view yet."));
      for (const activity of relevant) {
        const card = node("article", "", "view-update-source");
        card.append(
          node(
            "strong",
            `${activity.automatic ? "Automatic" : "Reviewed"} view update${activity.outcome === "pending" ? " · confirmation pending" : ""}`,
          ),
          hint(
            activity.outcome === "pending"
              ? `${formatDialogLocalTime(activity.recordedAt)} · base revision ${activity.baseRevision}`
              : `${formatDialogLocalTime(activity.recordedAt)} · revision ${activity.baseRevision} → ${activity.revision}`,
          ),
          hint(activity.viewIds.map((id) => base.document.views[id]?.name ?? id).join(", ")),
        );
        if (activity.outcome === "pending")
          card.append(
            hint(
              "The outcome is not confirmed. Check its recovery receipt before retrying or undoing this update.",
            ),
          );
        const inspect = button(
          activity.outcome === "pending" ? "Check saved outcome" : "Inspect saved change",
          () =>
            void (async () => {
              inspect.disabled = true;
              try {
                const receipt = await options.request<ViewReconciliationReceipt | null>(
                  `/api/models/${encodeURIComponent(base.document.id)}/view-updates/history?receiptId=${encodeURIComponent(activity.requestId)}`,
                  "GET",
                  undefined,
                  lifetime.signal,
                );
                if (!receipt)
                  throw new Error(
                    activity.outcome === "pending"
                      ? "The update still needs recovery. Nothing has been retried or undone."
                      : "This receipt is no longer available.",
                  );
                if (closed || !card.isConnected) return;
                const pictures = node("div", "", "view-update-history-pictures");
                for (const [label, snapshot] of [
                  ["Before update", receipt.before],
                  ["After update", receipt.after],
                ] as const) {
                  const view = snapshot.document.views[focused];
                  if (!view) continue;
                  const panel = node("section");
                  panel.append(
                    hint(label),
                    viewPreview(
                      snapshot.document,
                      options.currentProfile() ?? options.profile,
                      focused,
                      undefined,
                      { nodeLimit: 2000, edgeLimit: 4000 },
                    ),
                  );
                  pictures.append(panel);
                }
                card.append(
                  pictures,
                  hint(
                    "Undo requires these views to still match the saved result. It restores their prior contents and placement, while unrelated model edits stay in place.",
                  ),
                  button("Undo this update", () => void revertReceipt(activity.requestId)),
                );
                inspect.remove();
              } catch (error) {
                if (!closed) {
                  card.append(node("p", describeError(error), "view-update-error"));
                  inspect.disabled = false;
                }
              }
            })(),
        );
        card.append(inspect);
        host.append(card);
      }
    } catch (error) {
      if (!closed && host.isConnected)
        host.replaceChildren(node("p", describeError(error), "view-update-error"));
    }
  }
  async function revertReceipt(receiptId: string): Promise<void> {
    if (busy) return;
    try {
      current();
      setBusy(true);
      const result = await options.request<ViewReconciliationApplied>(
        `/api/models/${encodeURIComponent(base.document.id)}/view-updates/revert`,
        "POST",
        { receiptId, requestId: createUuid() },
      );
      await options.onApplied(
        result.receipt.before,
        result.receipt.after,
        "undo saved view update",
      );
      base = result.snapshot;
      plan = undefined;
      stale = false;
      status.textContent = "Saved update undone. The editor Undo command can restore it again.";
      status.dataset.state = "applied";
      render();
    } catch (error) {
      fail(describeError(error));
    } finally {
      setBusy(false);
    }
  }
  function renderDetail(): void {
    for (const tab of tabs.querySelectorAll<HTMLButtonElement>("[data-update-tab]")) {
      const active = tab.dataset.updateTab === activeTab;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    detail.replaceChildren();
    const item = focusedPlan();
    if (activeTab === "history") {
      void renderHistory();
      return;
    }
    if (activeTab === "sources") {
      renderSources();
      return;
    }
    if (!item) {
      detail.append(node("p", "Check updates to compare source matches with the saved view."));
      return;
    }
    if (activeTab === "placement") {
      detail.append(
        node("h3", "Geometry impact"),
        node(
          "p",
          `${item.counts.movedNodes} existing nodes move. ${item.counts.changedRoutes} connection routes change.`,
        ),
        hint(
          `Total displacement ${Math.round(item.counts.totalDisplacement)} px · largest move ${Math.round(item.counts.maxDisplacement)} px.`,
        ),
        node(
          "p",
          "Place new objects is the default. Arrange affected area and Rebuild layout are explicit choices. Pinned nodes and manual connection routes remain protected.",
        ),
      );
      return;
    }
    if (activeTab === "issues") {
      if (item.error) detail.append(node("p", item.error.message, "view-update-error"));
      for (const warning of item.warnings) detail.append(node("p", warning, "view-update-warning"));
      if (!item.error && !item.warnings.length)
        detail.append(node("p", "No issues reported by this check."));
      const consequence = node("input");
      consequence.type = "checkbox";
      consequence.checked = !!decisions[focused]?.removeIncidentManualEdges;
      const label = node("label", "", "view-update-checkbox");
      label.append(
        consequence,
        document.createTextNode(
          "Allow removal of manual connection placements incident to excluded nodes",
        ),
      );
      consequence.addEventListener("change", () => {
        decisions[focused] = {
          ...decisions[focused],
          removeIncidentManualEdges: consequence.checked,
        };
        invalidate();
      });
      detail.append(
        label,
        hint(
          "Only view placements are removed. Their shared relationships remain in the model. Review the new plan before applying.",
        ),
      );
      return;
    }
    if (item.status === "blocked") {
      detail.append(
        node(
          "p",
          item.error?.message ?? "This view needs attention before it can be updated.",
          "view-update-error",
        ),
        hint(
          "Saved contents remain available. Repair the source in Sources & policy, then check again.",
        ),
      );
      return;
    }
    const changes = item.differences.filter((change) => change.action !== "retain");
    if (!changes.length) detail.append(node("p", "No membership or placement changes are needed."));
    for (const change of changes) detail.append(choiceRow(change));
    const retained = item.differences.filter((change) => change.action === "retain");
    if (retained.length) {
      const unchanged = node("details", "", "view-update-retained");
      unchanged.append(
        node("summary", `${retained.length} retained references · inspect why`),
        ...retained.map(choiceRow),
      );
      detail.append(unchanged);
    }
  }
  function render(): void {
    const item = focusedPlan();
    summary.replaceChildren();
    if (item) {
      summary.append(
        node(
          "span",
          `${item.counts.addedNodes} objects + ${item.counts.addedEdges} relationships added`,
        ),
        node("span", `${item.counts.removedNodes + item.counts.removedEdges} removed`),
        node("span", `${item.counts.intentChanges} membership decisions`),
      );
      if (sources[focused]) summary.append(node("span", "Source settings changed"));
    }
    renderComparison();
    renderDetail();
    updateApply();
  }
  async function preview(): Promise<void> {
    if (busy || closed) return;
    if (!selected.size) {
      fail("Choose at least one view to review.");
      return;
    }
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const token = ++sequence;
    try {
      base = current();
      setBusy(true);
      status.textContent = "Checking source matches and placement…";
      status.dataset.state = "checking";
      dialog.dataset.reviewState = "checking";
      const fingerprint = viewReviewFingerprint(base, selectedIds());
      const input: ViewReconciliationRequest = {
        viewIds: selectedIds(),
        expectedRevision: base.document.revision,
        expectedChecksum: base.checksum,
        placement: placement.value as ViewReconciliationRequest["placement"],
        decisions,
        sources,
      };
      const result = await options.request<ViewReconciliationPlan>(
        `/api/models/${encodeURIComponent(base.document.id)}/view-updates/preview`,
        "POST",
        input,
        controller.signal,
      );
      if (closed || token !== sequence) return;
      if (
        fingerprint !== viewReviewFingerprint(current(), selectedIds()) ||
        !viewReviewMatchesPlan(base, result)
      ) {
        invalidate(
          "The saved model and displayed view no longer match this check. Resolve pending edits, then check updates again.",
        );
        return;
      }
      plan = result;
      plannedFingerprint = fingerprint;
      stale = false;
      const blocked = plan.views.filter((view) => view.status === "blocked").length;
      status.textContent = blocked
        ? `${blocked} ${blocked === 1 ? "view needs" : "views need"} attention. Ready views can be applied independently.`
        : "Check complete. Review the proposal before applying.";
      status.dataset.state = blocked ? "issues" : "ready";
      dialog.dataset.reviewState = "ready";
      renderScope();
      render();
    } catch (error) {
      if (!closed && token === sequence && !controller.signal.aborted) {
        stale = true;
        fail(describeError(error));
        dialog.dataset.reviewState = "error";
      }
    } finally {
      if (request === controller) {
        request = undefined;
        setBusy(false);
      }
    }
  }
  async function saveSettings(operations: Operation[]): Promise<void> {
    if (busy) return;
    try {
      const before = current();
      setBusy(true);
      const next = await options.submit(operations, before);
      if (!next || closed) return;
      base = next;
      plan = undefined;
      invalidate("Policy saved. Check updates to review the current sources.");
      renderScope();
      render();
    } catch (error) {
      fail(describeError(error));
    } finally {
      setBusy(false);
    }
  }
  async function applyPlan(): Promise<void> {
    if (busy || stale || !plan || !readyViews().length) return;
    try {
      if (plannedFingerprint !== viewReviewFingerprint(current(), selectedIds())) {
        invalidate("The model or view changed after this check. Check updates again.");
        return;
      }
      setBusy(true);
      status.textContent = "Applying reviewed updates…";
      const result = await options.request<ViewReconciliationApplied>(
        `/api/models/${encodeURIComponent(base.document.id)}/view-updates/apply`,
        "POST",
        {
          planId: plan.id,
          requestId: createUuid(),
          viewIds: readyViews().map((view) => view.viewId),
        },
      );
      await options.onApplied(result.receipt.before, result.receipt.after, "reviewed view updates");
      base = result.snapshot;
      plan = undefined;
      stale = false;
      for (const id of result.receipt.viewIds) {
        delete decisions[id];
        delete sources[id];
      }
      status.textContent = result.receipt.changed
        ? "View updates applied. Use Undo in the editor to restore the exact previous contents and placement."
        : "The reviewed views are already current.";
      status.dataset.state = "applied";
      dialog.dataset.reviewState = "applied";
      cancel.textContent = "Done";
      renderScope();
      render();
    } catch (error) {
      stale = true;
      fail(`${describeError(error)} Check updates again before retrying.`);
      dialog.dataset.reviewState = "stale";
    } finally {
      setBusy(false);
    }
  }
  viewSelect.addEventListener("change", () => {
    focused = viewSelect.value;
    render();
  });
  placement.addEventListener("change", () => invalidate());
  tabs.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const values = ["contents", "placement", "issues", "sources", "history"] as const;
    activeTab =
      values[
        (values.indexOf(activeTab) + (event.key === "ArrowRight" ? 1 : values.length - 1)) %
          values.length
      ];
    renderDetail();
    tabs.querySelector<HTMLButtonElement>(`[data-update-tab="${activeTab}"]`)?.focus();
  });
  dialog.addEventListener("cancel", (event) => {
    if (busy && !request) {
      event.preventDefault();
      closeRequested = true;
    } else request?.abort();
  });
  dialog.addEventListener("close", () => {
    closed = true;
    lifetime.abort();
    request?.abort();
    nested?.close();
    dialog.remove();
    options.onClosed?.();
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
  });
  renderScope();
  render();
  dialog.showModal();
  void preview();
  return {
    close() {
      if (busy && !request) closeRequested = true;
      else {
        request?.abort();
        dialog.close();
      }
    },
    observe(snapshot) {
      if (closed || !plan || busy || stale) return;
      if (
        snapshot.document.id !== base.document.id ||
        viewReviewFingerprint(snapshot, selectedIds()) !== plannedFingerprint
      )
        invalidate(
          "The model or view changed after this check. Your choices are kept; check updates again.",
        );
    },
  };
}
