import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { createGraphQuerySnapshot, type GraphQueryResult } from "../graph-query.js";
import {
  allowsEdgeType,
  allowsNodeType,
  entityCaption,
  relationshipCaption,
} from "../projections.js";
import { createQueryRunner } from "../query-runner.js";
import { createJqEditor, type JqEditor } from "./jq-editor.js";
import { LatestQueryTask } from "./query-task.js";
import { createSearchableChecklist } from "./searchable-checklist.js";
import { enhanceSearchableSelect } from "./searchable-select.js";
import {
  checkedExpansionSelection,
  compileViewExpansion,
  expansionAdditions,
  expansionDraftToJq,
  viewExpansionDraft,
} from "./view-expansion-state.js";
import { assertPrefillPreviewCurrent } from "./view-prefill-state.js";
import "./view-expansion-ui.css";

export interface ViewExpansionDialogOptions {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  anchorIds: string[];
  currentSnapshot(): ModelSnapshot | undefined;
  currentProfile(): Profile | undefined;
  apply(operations: Operation[], base: ModelSnapshot): Promise<boolean>;
  onClosed?(): void;
}

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  className = "",
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
};
const button = (label: string, run: () => void, className = "button secondary") => {
  const node = element("button", label, className);
  node.type = "button";
  node.addEventListener("click", run);
  return node;
};
const hint = (text: string) => element("p", text, "view-expansion-hint");
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const catalogToken = (profile: Profile) => JSON.stringify(profile);

/** Preview a bounded selection from the model, then add only its missing view references. */
export function openViewExpansionDialog(options: ViewExpansionDialogOptions): { close(): void } {
  const view = options.snapshot.document.views[options.viewId];
  if (!view) throw new Error("Open a saved view before expanding it.");
  const viewTypeId = view.viewTypeId ?? "general";
  const profileToken = catalogToken(options.profile);
  const nodeTypes = new Map(options.profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(options.profile.edgeTypes.map((type) => [type.id, type]));
  const allowedEdges = options.profile.edgeTypes.filter((type) =>
    allowsEdgeType(options.profile, viewTypeId, type.id),
  );
  const draft = viewExpansionDraft(
    options.anchorIds,
    allowedEdges.map((type) => type.id),
  );
  const previousFocus = document.activeElement;
  const dialog = element("dialog", "", "view-expansion-dialog");
  dialog.id = "view-expansion-dialog";
  const form = element("form");
  const header = element("header", "", "view-expansion-heading");
  const title = element("h2", `Expand ${view.name}`);
  title.id = "view-expansion-title";
  dialog.setAttribute("aria-labelledby", title.id);
  header.append(
    title,
    hint(
      "Add existing nodes and relationships from the model to this view. Start with the selected nodes, choose connections, and preview the additions.",
    ),
  );
  const body = element("div", "", "view-expansion-body");
  const status = element("p", "", "view-expansion-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.tabIndex = -1;
  status.hidden = true;
  const preview = element("section", "", "view-expansion-preview");
  preview.id = "view-expansion-preview";
  preview.setAttribute("aria-label", "Expansion preview");
  const task = new LatestQueryTask<GraphQueryResult>(),
    runner = createQueryRunner();
  let generation = 0,
    busy = false,
    saving = false,
    closed = false;
  let memo: JqEditor | undefined,
    activeTab: "builder" | "jq" = "builder";
  let prepared:
    | {
        base: ModelSnapshot;
        selection: ReturnType<typeof checkedExpansionSelection>;
        token: string;
      }
    | undefined;
  const apply = element("button", "Add to view", "button primary");
  apply.type = "submit";
  apply.id = "view-expansion-apply";
  const previewButton = button("Preview expansion", () => {
    if (busy) invalidate("Preview cancelled. Preview again when ready.");
    else void runPreview();
  });
  previewButton.id = "view-expansion-run";
  const cancel = button("Cancel", () => {
    if (!saving) dialog.close();
  });
  const sync = () => {
    apply.disabled =
      saving ||
      busy ||
      !prepared ||
      !expansionAdditions(prepared.base, options.viewId, prepared.selection).operations.length;
    previewButton.disabled = saving;
    previewButton.textContent = busy ? "Cancel preview" : "Preview expansion";
    cancel.disabled = saving;
  };
  const report = (text: string, error = false) => {
    status.textContent = text;
    status.hidden = !text;
    status.dataset.error = String(error);
    if (text && error) {
      status.focus({ preventScroll: true });
      status.scrollIntoView({ block: "nearest" });
    }
  };
  function invalidate(text = "Settings changed. Preview the expansion again."): void {
    generation++;
    task.cancel();
    busy = false;
    prepared = undefined;
    preview.dataset.state = "idle";
    preview.replaceChildren(hint(text));
    delete preview.dataset.addNodes;
    delete preview.dataset.addEdges;
    memo?.setValidation({ state: "idle", message: text });
    report("");
    sync();
    if (activeTab === "jq" && !draft.custom) renderTab();
  }

  const seedsDetails = element("details", "", "view-expansion-seeds");
  const seedsSummary = element("summary");
  const seedNames = element("p", "", "view-expansion-seed-names");
  const renderSeedNames = () => {
    seedsSummary.textContent = `Starting nodes · ${draft.seedIds.length} selected`;
    const labels = draft.seedIds.slice(0, 8).map((id) => {
      const node = options.snapshot.document.entities[id];
      return node
        ? entityCaption(node, nodeTypes.get(node.type), options.snapshot.document) || id
        : id;
    });
    seedNames.textContent = labels.length
      ? labels.join(" · ") +
        (draft.seedIds.length > 8 ? ` · and ${draft.seedIds.length - 8} more` : "")
      : "Choose starting nodes below, or use a custom jq query.";
  };
  const seedOptions = Object.values(options.snapshot.document.entities)
    .filter((node) => allowsNodeType(options.profile, viewTypeId, node.type))
    .map((node) => {
      const type = nodeTypes.get(node.type);
      return {
        value: node.id,
        title: entityCaption(node, type, options.snapshot.document) || node.id,
        path: [
          "Nodes",
          type?.systemLabel ?? type?.systemId ?? options.profile.label,
          type?.label ?? node.type,
        ],
        detail: node.id,
      };
    });
  const seedPicker = createSearchableChecklist({
    label: "Starting nodes",
    options: seedOptions,
    value: draft.seedIds,
    onChange(value) {
      draft.seedIds = value;
      renderSeedNames();
      invalidate();
    },
  });
  seedsDetails.append(
    seedsSummary,
    hint(
      "Change the starting selection or add other existing model nodes. Removing a starting node here keeps its current view placement.",
    ),
    seedPicker.element,
  );
  renderSeedNames();
  body.append(seedNames, seedsDetails);

  const tabs = element("div", "", "view-expansion-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Expansion query");
  const panel = element("section", "", "view-expansion-panel");
  panel.id = "view-expansion-panel";
  panel.setAttribute("role", "tabpanel");
  const builderTab = button("Builder", () => {
    activeTab = "builder";
    renderTab();
  });
  const jqTab = button("jq", () => {
    activeTab = "jq";
    renderTab();
  });
  for (const [control, name] of [
    [builderTab, "builder"],
    [jqTab, "jq"],
  ] as const) {
    control.id = `view-expansion-tab-${name}`;
    control.setAttribute("role", "tab");
    control.setAttribute("aria-controls", panel.id);
    control.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      activeTab = activeTab === "builder" ? "jq" : "builder";
      renderTab();
      (activeTab === "builder" ? builderTab : jqTab).focus();
    });
  }
  tabs.append(builderTab, jqTab);
  const field = (label: string, input: HTMLElement) => {
    const wrapper = element("label", "", "view-expansion-field");
    wrapper.append(element("span", label), input);
    return wrapper;
  };
  const select = (
    label: string,
    choices: readonly (readonly [string, string])[],
    value: string,
    change: (value: string) => void,
  ) => {
    const input = element("select");
    input.setAttribute("aria-label", label);
    input.append(...choices.map(([id, title]) => new Option(title, id)));
    input.value = value;
    input.addEventListener("change", () => {
      change(input.value);
      invalidate();
    });
    enhanceSearchableSelect(input);
    return field(label, input);
  };
  const number = (
    label: string,
    value: number,
    min: number,
    max: number,
    change: (value: number) => void,
  ) => {
    const input = element("input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.step = "1";
    input.value = String(value);
    input.required = true;
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => {
      change(input.valueAsNumber);
      invalidate();
    });
    return field(label, input);
  };
  const toJq = () => {
    try {
      expansionDraftToJq(
        options.currentSnapshot() ?? options.snapshot,
        options.profile,
        options.viewId,
        draft,
      );
      activeTab = "jq";
      invalidate("Builder copied to jq. Validate to preview its additions.");
      renderTab();
      memo?.focus();
    } catch (error) {
      report(message(error), true);
    }
  };
  function renderTab(): void {
    for (const [control, name] of [
      [builderTab, "builder"],
      [jqTab, "jq"],
    ] as const) {
      control.setAttribute("aria-selected", String(activeTab === name));
      control.tabIndex = activeTab === name ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", activeTab === "builder" ? builderTab.id : jqTab.id);
    panel.replaceChildren();
    memo = undefined;
    if (activeTab === "builder") {
      if (draft.custom)
        panel.append(
          hint("Custom jq controls this expansion. These builder settings are retained."),
          button("Use builder rules instead", () => {
            draft.custom = false;
            invalidate();
            renderTab();
            panel.querySelector<HTMLSelectElement>("select")?.focus();
          }),
        );
      const fields = element("fieldset", "", "view-expansion-builder");
      fields.disabled = draft.custom;
      fields.append(
        select(
          "Expansion mode",
          [
            ["neighbors", "Neighbors of starting nodes"],
            ["selection", "Selected nodes only"],
            ["paths", "Connect starting nodes"],
          ],
          draft.mode,
          (value) => {
            draft.mode = value as typeof draft.mode;
            renderTab();
            panel.querySelector<HTMLSelectElement>("select")?.focus();
          },
        ),
      );
      const traversal = element("div", "", "view-expansion-fields");
      if (draft.mode === "neighbors") {
        traversal.append(
          number("Incoming levels", draft.incomingDepth, 0, 12, (value) => {
            draft.incomingDepth = value;
          }),
          number("Outgoing levels", draft.outgoingDepth, 0, 12, (value) => {
            draft.outgoingDepth = value;
          }),
        );
        fields.append(
          traversal,
          hint(
            "Incoming and outgoing paths start independently from each starting node. Recorded arrow directions stay unchanged.",
          ),
        );
      } else if (draft.mode === "paths") {
        traversal.append(
          number("Maximum path length", draft.maxPathDepth, 1, 12, (value) => {
            draft.maxPathDepth = value;
          }),
        );
        fields.append(
          traversal,
          hint(
            "Connect the starting nodes with existing paths. Each step finds a shortest path to another starting node, following links in either direction.",
          ),
        );
      } else
        fields.append(
          hint("Add just the chosen existing nodes. No relationships or neighbors are discovered."),
        );
      if (draft.mode !== "selection") {
        const types = element("details", "", "view-expansion-types");
        types.open = true;
        const summary = element(
          "summary",
          `Relationship types · ${draft.edgeTypeIds.length} selected`,
        );
        const picker = createSearchableChecklist({
          label: "Relationship types",
          value: draft.edgeTypeIds,
          options: allowedEdges.map((type) => ({
            value: type.id,
            title: type.label,
            path: ["Relationships", type.systemLabel ?? type.systemId ?? options.profile.label],
            detail: type.id,
          })),
          onChange(value) {
            draft.edgeTypeIds = value;
            summary.textContent = `Relationship types · ${value.length} selected`;
            invalidate();
          },
        });
        types.append(summary, picker.element);
        fields.append(types);
        fields.append(
          select(
            "Connections to include",
            [
              ["traversed", "Only followed connections"],
              ["all", "All chosen connections between result nodes"],
            ],
            draft.edgeMode,
            (value) => {
              draft.edgeMode = value as typeof draft.edgeMode;
            },
          ),
        );
      }
      panel.append(fields, button("To jq", toJq));
    } else {
      let generated = "",
        problem = "";
      if (!draft.custom) {
        try {
          const copy = structuredClone(draft);
          expansionDraftToJq(
            options.currentSnapshot() ?? options.snapshot,
            options.profile,
            options.viewId,
            copy,
          );
          generated = copy.expression;
        } catch (error) {
          problem = message(error);
        }
      }
      panel.append(
        hint(
          draft.custom
            ? "Custom jq controls matching. Starting nodes are available as $selected; the result limits and current view types still apply."
            : "This is the builder’s generated jq. Choose To jq to edit it.",
        ),
      );
      memo = createJqEditor({
        label: "Expansion query (jq)",
        value: draft.custom ? draft.expression : generated,
        rows: 11,
        readOnly: !draft.custom,
        help: "Input is the loaded model graph (.nodes and .edges). $selected contains the chosen model node IDs. Return exactly one {nodeIds, edgeIds} object; relationship endpoints are included in the preview.",
        onChange(value) {
          draft.expression = value;
          invalidate();
        },
        onValidate() {
          if (!busy) void runPreview();
        },
      });
      panel.append(memo.element);
      if (!draft.custom) {
        const convert = button("To jq", toJq);
        convert.disabled = !!problem;
        panel.append(convert);
      }
      if (draft.previousExpression !== undefined)
        panel.append(
          button("Restore previous jq", () => {
            draft.expression = draft.previousExpression!;
            draft.previousExpression = undefined;
            draft.custom = true;
            invalidate();
            renderTab();
            memo?.focus();
          }),
        );
      if (problem) {
        memo.setValidation({ state: "error", message: problem });
      } else if (busy)
        memo.setValidation({ state: "checking", message: "Previewing the current expansion…" });
      else if (prepared)
        memo.setValidation({
          state: "valid",
          message: "Query ran successfully on the current model; additions are shown below.",
        });
    }
  }
  const limits = element("details", "", "view-expansion-limits");
  limits.append(element("summary", "Result limits"));
  const bounds = element("div", "", "view-expansion-fields");
  bounds.append(
    number("Maximum nodes", draft.maxNodes, 1, 500, (value) => {
      draft.maxNodes = value;
    }),
    number("Maximum relationships", draft.maxEdges, 0, 1000, (value) => {
      draft.maxEdges = value;
    }),
  );
  limits.append(
    hint(
      "Bounds apply to the full query result, including existing view members and relationship endpoints. A result above a bound is rejected before anything is added.",
    ),
    bounds,
  );
  body.append(tabs, panel, limits, status, preview);
  const actions = element("footer", "", "view-expansion-actions");
  actions.append(cancel, previewButton, apply);
  form.append(header, body, actions);
  dialog.append(form);
  document.body.append(dialog);

  function renderPreview(
    base: ModelSnapshot,
    selection: ReturnType<typeof checkedExpansionSelection>,
  ): void {
    const additions = expansionAdditions(base, options.viewId, selection);
    preview.dataset.state = "ready";
    const heading = element(
      "h3",
      additions.operations.length ? "Ready to expand" : "No additions needed",
    );
    heading.tabIndex = -1;
    preview.replaceChildren(
      heading,
      hint(
        `${additions.nodeIds.length} nodes and ${additions.edgeIds.length} relationships will be added. ${selection.nodeIds.length - additions.nodeIds.length} matching nodes and ${selection.edgeIds.length - additions.edgeIds.length} matching relationships are already in this view.`,
      ),
    );
    preview.dataset.addNodes = String(additions.nodeIds.length);
    preview.dataset.addEdges = String(additions.edgeIds.length);
    if (!additions.operations.length)
      preview.append(
        hint(
          selection.nodeIds.length || selection.edgeIds.length
            ? "All matching objects are already in the view. Change the settings to explore further."
            : "The query is valid but found no matching objects. Adjust the starting nodes, relationship types, or jq.",
        ),
      );
    const lists = element("div", "", "view-expansion-results");
    for (const [kind, ids] of [
      ["node", additions.nodeIds],
      ["edge", additions.edgeIds],
    ] as const) {
      if (!ids.length) continue;
      const details = element("details");
      details.open = ids.length <= 12;
      details.append(
        element("summary", `${kind === "node" ? "Nodes" : "Relationships"} to add (${ids.length})`),
      );
      const list = element("ul");
      for (const id of ids.slice(0, 80)) {
        const object =
          kind === "node" ? base.document.entities[id] : base.document.relationships[id];
        const type = (kind === "node" ? nodeTypes : edgeTypes).get(object.type);
        const label =
          kind === "node"
            ? entityCaption(base.document.entities[id], nodeTypes.get(object.type), base.document)
            : relationshipCaption(
                base.document.relationships[id],
                edgeTypes.get(object.type),
                options.profile.id,
              );
        const item = element("li");
        item.append(element("strong", label || id));
        if (kind === "edge") {
          const edge = base.document.relationships[id];
          const endpoint = (nodeId: string) => {
            const node = base.document.entities[nodeId];
            return entityCaption(node, nodeTypes.get(node.type), base.document) || nodeId;
          };
          item.append(hint(`${endpoint(edge.sourceId)} → ${endpoint(edge.targetId)}`));
        }
        item.append(hint(`${type?.label ?? object.type} · ${id}`));
        list.append(item);
      }
      details.append(list);
      if (ids.length > 80)
        details.append(hint(`Showing 80 of ${ids.length}; every reviewed match is included.`));
      lists.append(details);
    }
    preview.append(
      lists,
      hint(
        "Existing placements stay in place. New references are added once; shared model objects and saved source rules are preserved.",
      ),
    );
    heading.focus({ preventScroll: true });
    preview.scrollIntoView({ block: "start" });
  }

  async function runPreview(): Promise<void> {
    if (closed || saving || busy) return;
    invalidate("Preparing the expansion…");
    const attempt = generation;
    try {
      const base = options.currentSnapshot(),
        profile = options.currentProfile();
      if (
        !base ||
        base.document.id !== options.snapshot.document.id ||
        !base.document.views[options.viewId]
      )
        throw new Error(
          "The view is no longer available. Reopen Expand view in the current model.",
        );
      if (
        !profile ||
        catalogToken(profile) !== profileToken ||
        (base.document.views[options.viewId].viewTypeId ?? "general") !== viewTypeId
      )
        throw new Error(
          "The view type or type catalog changed. Reopen Expand view to review the available choices.",
        );
      const request = compileViewExpansion(base, profile, options.viewId, draft),
        token = JSON.stringify(request);
      busy = true;
      sync();
      preview.dataset.state = "running";
      preview.replaceChildren(hint("Evaluating existing model objects…"));
      memo?.setValidation({ state: "checking", message: "Running jq against the current model…" });
      const result = await task.run((signal) =>
        runner.run(createGraphQuerySnapshot(base.document, profile), request, { signal }),
      );
      if (!result || closed || attempt !== generation) return;
      assertPrefillPreviewCurrent(base, options.currentSnapshot());
      const currentProfile = options.currentProfile();
      if (!currentProfile || catalogToken(currentProfile) !== profileToken)
        throw new Error("The type catalog changed during preview. Reopen Expand view.");
      const selection = checkedExpansionSelection(
        base,
        profile,
        options.viewId,
        draft,
        result.selection,
      );
      prepared = { base, selection, token };
      renderPreview(base, selection);
      memo?.setValidation({
        state: "valid",
        message: "Query ran successfully on the current model; additions are shown below.",
      });
    } catch (error) {
      if (!closed && attempt === generation) {
        prepared = undefined;
        preview.dataset.state = "error";
        preview.replaceChildren(
          hint("Nothing has been added. Adjust the settings and preview again."),
        );
        report(message(error), true);
        memo?.setValidation({ state: "error", message: message(error) });
      }
    } finally {
      if (!closed && attempt === generation) {
        busy = false;
        sync();
      }
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (saving || busy || !prepared) return;
    void (async () => {
      const controls = [
        ...form.querySelectorAll<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
        >("input,select,textarea,button"),
      ];
      const enabled = controls.filter((control) => !control.disabled);
      try {
        const ready = prepared!,
          profile = options.currentProfile();
        assertPrefillPreviewCurrent(ready.base, options.currentSnapshot());
        if (!profile || catalogToken(profile) !== profileToken)
          throw new Error("The type catalog changed. Reopen Expand view.");
        if (
          JSON.stringify(compileViewExpansion(ready.base, profile, options.viewId, draft)) !==
          ready.token
        )
          throw new Error("The query settings changed. Preview again.");
        const additions = expansionAdditions(ready.base, options.viewId, ready.selection);
        if (!additions.operations.length) return;
        saving = true;
        dialog.setAttribute("aria-busy", "true");
        enabled.forEach((control) => {
          control.disabled = true;
        });
        sync();
        if (await options.apply(additions.operations, ready.base)) dialog.close();
        else
          invalidate(
            "The expansion was not confirmed. Preview the current view before trying again.",
          );
      } catch (error) {
        invalidate();
        report(message(error), true);
      } finally {
        saving = false;
        enabled.forEach((control) => {
          control.disabled = false;
        });
        dialog.setAttribute("aria-busy", "false");
        if (!closed) sync();
      }
    })();
  });
  dialog.addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    closed = true;
    generation++;
    task.dispose();
    runner.dispose();
    dialog.remove();
    options.onClosed?.();
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
  });
  renderTab();
  invalidate("Preview the expansion to see which existing objects will be added.");
  dialog.showModal();
  return {
    close() {
      if (!saving && !closed) dialog.close();
    },
  };
}
