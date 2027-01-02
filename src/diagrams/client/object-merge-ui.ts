import type { ModelSnapshot, Profile } from "../contracts.js";
import type {
  EquivalenceClass,
  ObjectMergeConflict,
  ObjectMergeResolution,
  ObjectMergeResolutions,
} from "../object-merge/contracts.js";
import type { ObjectMergeApplyResult, ObjectMergePlan } from "../object-merge/service.js";
import { viewPreview } from "./diagram-preview.js";
import { createUuid } from "./id.js";
import { createJqEditor, type JqEditor, type JqEditorValidation } from "./jq-editor.js";
import { markdownElement } from "./markdown-ui.js";
import {
  mergeGroupProblem,
  ObjectMergePreviewFence,
  type ObjectMergePreviewTicket,
  objectMergeCandidateGroups,
  parseMergeCustomValue,
} from "./object-merge-state.js";
import { ApiError, describeError } from "./request-errors.js";
import { typeSelectOptions } from "./type-select-options.js";
import "./object-merge-ui.css";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
import { isConceptType } from "./object-conversion-state.js";

export interface ObjectMergeUIOptions {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  selectedEntityIds?: string[];
  currentSnapshot(): ModelSnapshot | undefined;
  request<T>(
    path: string,
    method?: "GET" | "POST" | "PUT" | "DELETE",
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T>;
  onApplied(result: ObjectMergeApplyResult): Promise<void>;
  onConvert?(entityIds: string[], mode: ObjectConversionMode): Promise<void>;
  onClosed?(): void;
}
export interface ObjectMergeDialog {
  close(): void;
  observe(snapshot: ModelSnapshot): void;
}
interface ClassesResult {
  classes: EquivalenceClass[];
  total: number;
  nextOffset: number | null;
}
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
};
const hint = (text: string) => node("small", text, "object-merge-hint");
const control = (text: string, action: () => void, primary = false) => {
  const button = node("button", text, `button ${primary ? "primary" : "secondary"}`);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
};
const field = (label: string, input: HTMLElement, description?: string) => {
  const result = node("label", label);
  result.append(input);
  if (description) result.append(hint(description));
  return result;
};
const section = (label: string, description?: string) => {
  const result = node("section", "", "object-merge-section");
  result.append(node("h3", label));
  if (description) result.append(node("p", description));
  return result;
};
const valueText = (value: unknown) =>
  value === undefined
    ? "Not set"
    : typeof value === "string"
      ? value || "(empty text)"
      : JSON.stringify(value, null, 2);
const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
const openDialogs = new WeakMap<HTMLDialogElement, ObjectMergeDialog>();

export function openObjectMerge(options: ObjectMergeUIOptions): ObjectMergeDialog {
  const previous = document.activeElement;
  const existing = document.querySelector<HTMLDialogElement>("#object-merge-dialog");
  if (existing?.open && openDialogs.has(existing)) {
    existing.focus();
    return openDialogs.get(existing)!;
  }
  const dialog = node("dialog", "", "object-merge-dialog");
  dialog.id = "object-merge-dialog";
  dialog.setAttribute("aria-labelledby", "object-merge-title");
  dialog.dataset.mergeState = "choosing";
  const shell = node("div", "", "object-merge-shell");
  const header = node("header", "", "object-merge-header"),
    heading = node("div");
  const title = node("h2", "Equivalence & merge");
  title.id = "object-merge-title";
  heading.append(
    title,
    node(
      "p",
      "Link equivalent identities, or combine duplicate objects of the same type. Review properties, relationships and every affected view before saving.",
    ),
  );
  const close = control("Close", () => requestClose());
  close.setAttribute("aria-label", "Close equivalence and merge");
  header.append(heading, close);
  const body = node("div", "", "object-merge-body"),
    setup = node("details", "", "object-merge-section");
  setup.open = true;
  setup.append(node("summary", "1. Choose objects and a survivor"));
  const chooser = node("div");
  setup.append(chooser);
  const review = node("section");
  review.dataset.testid = "object-merge-review";
  review.hidden = true;
  const status = node(
    "p",
    "Choose objects to preview without changing model objects.",
    "object-merge-status",
  );
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const footer = node("footer", "", "object-merge-footer"),
    actions = node("div", "", "object-merge-actions");
  const cancel = control("Cancel", () => requestClose());
  cancel.dataset.testid = "object-merge-cancel";
  const previewButton = control("Preview merge", () => {
    void preview(lastKind);
  });
  previewButton.dataset.testid = "object-merge-preview";
  const apply = control(
    "Apply merge",
    () => {
      void applyPlan();
    },
    true,
  );
  apply.dataset.testid = "object-merge-apply";
  apply.disabled = true;
  apply.hidden = true;
  actions.append(cancel, previewButton, apply);
  footer.append(status, actions);
  body.append(setup, review);
  shell.append(header, body, footer);
  dialog.append(shell);
  document.body.append(dialog);
  const lifetime = new AbortController(),
    fence = new ObjectMergePreviewFence();
  const modelId = options.snapshot.document.id,
    modelPath = `/api/models/${encodeURIComponent(modelId)}`;
  let live = options.snapshot,
    classes: EquivalenceClass[] = [],
    classesTotal = 0,
    classesOffset: number | null = null;
  const initialIds = [...new Set(options.selectedEntityIds ?? [])].filter(
    (id) => !!live.document.entities[id],
  );
  let mode: "selected" | "class" | "choose" = initialIds.length ? "selected" : "choose";
  let classMemberId = "",
    typeId = "",
    search = "",
    members = [...initialIds],
    survivorId = initialIds[0] ?? "";
  let busy = false,
    applying = false,
    closed = false,
    closeRequested = false,
    previewRequest: AbortController | undefined;
  let applyUncertain = false;
  let plan: ObjectMergePlan | undefined,
    ticket: ObjectMergePreviewTicket | undefined,
    applyRequestId: string | undefined;
  let resolutions: ObjectMergeResolutions = {},
    customInputs = new Map<string, { text: string; format: "text" | "json" }>();
  const queryEditors = new Map<string, JqEditor>();
  const queryValidation = (validation: JqEditorValidation) => {
    for (const editor of queryEditors.values())
      if (editor.element.isConnected) editor.setValidation(validation);
  };
  const invalidCustom = new Set<string>();
  let interacted = false;
  let lastKind: "merge" | "join" | "detach" = "merge";
  const label = (id: string, document = live.document) => document.entities[id]?.label || id;
  const message = (text: string, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  const current = () => options.currentSnapshot();
  const guard = () => ({
    expectedRevision: live.document.revision,
    expectedChecksum: live.checksum,
  });
  const classFor = () => classes.find((value) => value.memberIds.includes(classMemberId));
  const availableIds = () =>
    mode === "selected"
      ? initialIds.filter((id) => !!live.document.entities[id])
      : mode === "class"
        ? (classFor()?.memberIds.filter((id) => !!live.document.entities[id]) ?? [])
        : Object.keys(live.document.entities);
  const filteredIds = () =>
    availableIds().filter((id) => !typeId || live.document.entities[id]?.type === typeId);
  const syncButtons = () => {
    const problem = mergeGroupProblem(live.document, members, survivorId);
    previewButton.disabled = busy || invalidCustom.size > 0 || (!!problem && lastKind === "merge");
    previewButton.textContent =
      lastKind === "merge"
        ? Object.keys(resolutions).length
          ? "Preview with resolutions"
          : "Preview merge"
        : "Preview equivalence";
    apply.disabled =
      busy || !plan?.canApply || !ticket || (!applyUncertain && !fence.current(ticket, current()));
    apply.hidden = !plan;
    if (applyUncertain) apply.textContent = "Check or retry apply";
  };
  const lock = (value: boolean) => {
    busy = value;
    dialog.setAttribute("aria-busy", String(value));
    for (const input of dialog.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
    >("input, select, textarea, button")) {
      if (input === close || input === cancel) continue;
      if (value) {
        input.dataset.disabledBefore = String(input.disabled);
        input.disabled = true;
      } else if (input.dataset.disabledBefore !== undefined) {
        input.disabled = input.dataset.disabledBefore === "true";
        delete input.dataset.disabledBefore;
      }
    }
    syncButtons();
  };
  function invalidate(
    text = "Choices changed. Preview again before applying.",
    clearResolutions = false,
  ): void {
    interacted = true;
    fence.invalidate();
    previewRequest?.abort();
    ticket = undefined;
    applyRequestId = undefined;
    applyUncertain = false;
    queryValidation({
      state: "idle",
      message: "Choices changed · validate with the merge preview.",
    });
    if (clearResolutions) {
      resolutions = {};
      customInputs.clear();
      invalidCustom.clear();
      review.hidden = true;
      plan = undefined;
      lastKind = "merge";
    }
    dialog.dataset.mergeState = "choosing";
    message(text);
    syncButtons();
  }
  function chooseGroup(): void {
    const candidates = filteredIds();
    members = mode === "choose" ? members.filter((id) => candidates.includes(id)) : candidates;
    survivorId = members.includes(survivorId) ? survivorId : (members[0] ?? "");
    invalidate(
      "Preview this group to review its properties, relationships and view references.",
      true,
    );
    renderChooser();
  }
  function renderChooser(): void {
    chooser.replaceChildren();
    const fields = node("div", "", "object-merge-fields");
    const origin = node("select");
    origin.dataset.testid = "object-merge-origin";
    if (initialIds.length)
      origin.add(new Option(`Canvas selection (${initialIds.length} objects)`, "selected"));
    if (classes.length) origin.add(new Option("Existing equivalence class", "class"));
    origin.add(new Option("Choose model objects", "choose"));
    origin.value = mode;
    origin.addEventListener("change", () => {
      mode = origin.value as typeof mode;
      search = "";
      if (mode === "class" && !classFor()) classMemberId = classes[0]?.memberIds[0] ?? "";
      const groups = objectMergeCandidateGroups(live.document, options.profile, availableIds());
      typeId = mode === "choose" ? "" : groups.length === 1 ? groups[0].typeId : "";
      members = mode === "choose" ? [] : filteredIds();
      survivorId = members[0] ?? "";
      invalidate("Choose the identities to review.", true);
      renderChooser();
    });
    fields.append(field("Start from", origin));
    if (mode === "class") {
      const select = node("select");
      select.dataset.testid = "object-merge-class";
      for (const value of classes)
        select.add(
          new Option(
            `${value.memberIds
              .slice(0, 3)
              .map((id) => label(id))
              .join(
                " · ",
              )}${value.memberIds.length > 3 ? ` · +${value.memberIds.length - 3}` : ""}`,
            value.memberIds[0],
          ),
        );
      select.value = classMemberId;
      select.addEventListener("change", () => {
        classMemberId = select.value;
        typeId = "";
        search = "";
        chooseGroup();
      });
      fields.append(
        field(
          "Equivalent identities",
          select,
          classesTotal > classes.length
            ? `${classes.length} of ${classesTotal} classes loaded. Use an object from the canvas to open its class directly.`
            : "Equivalence can connect objects with different types. Merging requires one exact type.",
        ),
      );
    }
    const type = node("select");
    type.dataset.testid = "object-merge-type";
    type.add(new Option("All types · link equivalence or choose one type to merge", ""));
    const candidateGroups = objectMergeCandidateGroups(
      live.document,
      options.profile,
      availableIds(),
    );
    type.append(
      ...typeSelectOptions(
        candidateGroups.map((group) => {
          const registered = options.profile.nodeTypes.find((value) => value.id === group.typeId);
          return registered ?? { id: group.typeId, label: group.typeId };
        }),
        { kind: "node", fallbackSystemLabel: options.profile.label },
      ),
    );
    const candidateCounts = new Map(
      candidateGroups.map((group) => [group.typeId, group.memberIds.length]),
    );
    for (const option of type.options)
      if (candidateCounts.has(option.value))
        option.text += ` (${candidateCounts.get(option.value)})`;
    if (![...type.options].some((option) => option.value === typeId)) typeId = "";
    type.value = typeId;
    type.addEventListener("change", () => {
      typeId = type.value;
      search = "";
      chooseGroup();
    });
    fields.append(field("Candidate type", type));
    const survivor = node("select");
    survivor.dataset.testid = "object-merge-survivor";
    survivor.add(new Option("Choose the surviving object", ""));
    for (const id of members) survivor.add(new Option(`${label(id)} · ${id}`, id));
    survivor.value = members.includes(survivorId) ? survivorId : "";
    survivor.addEventListener("change", () => {
      survivorId = survivor.value;
      invalidate("Survivor changed. Preview its merged values again.", true);
    });
    fields.append(
      field(
        "Surviving identity",
        survivor,
        "This object keeps its ID. Other identities become aliases; every affected view is included in the preview.",
      ),
    );
    chooser.append(fields);
    if (mode === "class" && classesOffset !== null) {
      const more = control("Load more equivalence classes", () => {
        if (classesOffset !== null) void loadClasses(classesOffset);
      });
      more.disabled = busy;
      chooser.append(more);
    }
    const searchInput = node("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search object labels or IDs";
    searchInput.value = search;
    searchInput.setAttribute("aria-label", "Search merge candidates");
    searchInput.dataset.testid = "object-merge-search";
    const list = node("div", "", "object-merge-objects");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Objects in this action");
    const count = hint("");
    const paintList = () => {
      list.replaceChildren();
      const all = filteredIds().filter(
        (id) => !search || `${label(id)} ${id}`.toLowerCase().includes(search.toLowerCase()),
      );
      const visible = all.slice(0, 200);
      for (const id of visible) {
        const checkbox = node("input");
        checkbox.type = "checkbox";
        checkbox.checked = members.includes(id);
        checkbox.dataset.mergeMember = id;
        checkbox.addEventListener("change", () => {
          members = checkbox.checked
            ? [...new Set([...members, id])]
            : members.filter((value) => value !== id);
          if (!members.includes(survivorId)) survivorId = members[0] ?? "";
          invalidate("Group changed. Preview again before applying.", true);
          renderChooser();
        });
        const text = node("span");
        text.append(
          node("strong", label(id)),
          hint(
            `${options.profile.nodeTypes.find((value) => value.id === live.document.entities[id].type)?.label ?? live.document.entities[id].type} · ${id}`,
          ),
        );
        const row = node("label", "", "object-merge-choice");
        row.append(checkbox, text);
        list.append(row);
      }
      if (!all.length) list.append(node("p", "No matching objects."));
      count.textContent = `${members.length} selected${all.length > visible.length ? ` · showing ${visible.length} of ${all.length}; narrow the search` : ""}`;
    };
    searchInput.addEventListener("input", () => {
      search = searchInput.value;
      paintList();
    });
    paintList();
    chooser.append(searchInput, list, count);
    const related = classes.filter((value) => value.memberIds.some((id) => members.includes(id)));
    if (related.length) {
      const membership = node("div", "", "object-merge-class");
      membership.dataset.testid = "object-merge-membership";
      membership.append(node("strong", "Recorded equivalence"));
      for (const value of related)
        membership.append(node("p", value.memberIds.map((id) => label(id)).join(" · ")));
      chooser.append(membership);
    }
    const problem = mergeGroupProblem(live.document, members, survivorId);
    if (problem) chooser.append(node("p", problem, "object-merge-notice"));
    const equivalence = node("div", "", "object-merge-actions");
    const join = control("Preview linking as equivalent", () => {
      void preview("join");
    });
    join.dataset.testid = "object-equivalence-join";
    join.disabled = members.length < 2;
    const detach = control("Preview detaching from equivalence", () => {
      void preview("detach");
    });
    detach.dataset.testid = "object-equivalence-detach";
    detach.disabled = !members.length || !related.length;
    equivalence.append(join, detach);
    chooser.append(
      equivalence,
      hint(
        "Linking or detaching changes only is-the-same relationships. It does not combine or delete objects.",
      ),
    );
    if (options.onConvert) {
      const conversion = node("div", "", "object-merge-actions");
      const concepts = members.filter((id) =>
        isConceptType(options.profile, live.document.entities[id]?.type ?? ""),
      );
      const convert = control("Convert concept types…", () => {
        requestClose();
        void options.onConvert!(concepts, "in-place");
      });
      convert.dataset.testid = "object-merge-convert";
      convert.disabled = !concepts.length;
      const generate = control("Generate equivalent concepts…", () => {
        requestClose();
        void options.onConvert!([...members], "equivalent-concept");
      });
      generate.dataset.testid = "object-merge-generate-concepts";
      generate.disabled = !members.length;
      conversion.append(convert, generate);
      chooser.append(
        conversion,
        hint(
          "Convert concepts to a common type, then continue to a separate merge preview. Each conversion validates all model views before saving.",
        ),
      );
    }
    syncButtons();
  }

  async function preview(kind: "merge" | "join" | "detach"): Promise<void> {
    if (busy || closed || invalidCustom.size) return;
    const observed = current();
    if (!observed || observed.document.id !== modelId) {
      message("This model is no longer open.", true);
      return;
    }
    live = observed;
    if (kind === "merge") {
      const problem = mergeGroupProblem(live.document, members, survivorId);
      if (problem) {
        message(problem, true);
        return;
      }
    }
    lastKind = kind;
    previewRequest?.abort();
    const controller = new AbortController();
    previewRequest = controller;
    const attempt = fence.begin(live);
    ticket = undefined;
    applyRequestId = undefined;
    lock(true);
    message("Preparing the review preview…");
    dialog.dataset.mergeState = "previewing";
    queryValidation({
      state: "checking",
      message: "Checking the replacement query in the proposed merge…",
    });
    try {
      const request =
        kind === "merge"
          ? {
              ...guard(),
              groups: [
                { survivorId, memberIds: [...members], requireEquivalence: mode === "class" },
              ],
              resolutions,
            }
          : { ...guard(), action: kind, memberIds: [...members], resolutions };
      const result = await options.request<ObjectMergePlan>(
        `${modelPath}/${kind === "merge" ? "object-merge" : "equivalence"}/preview`,
        "POST",
        request,
        AbortSignal.any([controller.signal, lifetime.signal]),
      );
      if (closed || controller.signal.aborted) return;
      if (!fence.current(attempt, current())) {
        message("The model changed while previewing. Preview again.");
        queryValidation({
          state: "idle",
          message: "The model changed during validation. Preview again.",
        });
        return;
      }
      plan = result;
      ticket = attempt;
      renderPlan(result);
      setup.open = false;
      review.hidden = false;
      queryValidation(
        result.canApply
          ? { state: "valid", message: "The replacement query passed the merge preview." }
          : {
              state: "idle",
              message: "Review the query conflicts and merge diagnostics below before applying.",
            },
      );
      dialog.dataset.mergeState = result.canApply
        ? "ready"
        : result.changed
          ? "conflicts"
          : "unchanged";
      message(
        result.canApply
          ? "Preview ready. Review all affected records and views before applying."
          : result.unresolvedConflictIds.length || !result.valid
            ? "Resolve the conflicts or blockers below, then preview again."
            : "These objects already have the requested state. No changes are needed.",
      );
      review.scrollIntoView({ block: "start" });
    } catch (error) {
      if (!controller.signal.aborted && !closed) {
        plan = undefined;
        ticket = undefined;
        message(describeError(error), true);
        dialog.dataset.mergeState = "error";
        queryValidation({ state: "idle", message: `Preview failed: ${describeError(error)}` });
      }
    } finally {
      if (previewRequest === controller) previewRequest = undefined;
      if (!closed) lock(false);
    }
  }

  function renderPlan(result: ObjectMergePlan): void {
    queryEditors.clear();
    review.replaceChildren();
    renderPlanContents(result);
  }

  function renderPlanContents(result: ObjectMergePlan): void {
    const before = result.before.document,
      after = result.proposed;
    const heading = node(
      "h3",
      result.kind === "merge" ? "2. Review the merge" : "2. Review equivalence changes",
    );
    review.append(heading);
    apply.textContent = result.kind === "merge" ? "Apply merge" : "Apply equivalence changes";
    if (result.kind === "merge")
      for (const group of result.groups)
        review.append(
          node(
            "p",
            `${group.memberIds
              .filter((id) => id !== group.survivorId)
              .map((id) => label(id, before))
              .join(", ")} → ${label(group.survivorId, before)}. The survivor keeps its identity.`,
          ),
        );
    const removed = Object.keys(before.entities).filter((id) => !after.entities[id]);
    const relationships = [
      ...new Set([...Object.keys(before.relationships), ...Object.keys(after.relationships)]),
    ].filter((id) => !equal(before.relationships[id], after.relationships[id]));
    const affectedViews = [
      ...new Set([...Object.keys(before.views), ...Object.keys(after.views)]),
    ].filter((id) => !equal(before.views[id], after.views[id]));
    const sourceChanges = result.changes.filter((change) => change.kind === "source");
    const counts = node("div", "", "object-merge-counts");
    counts.dataset.testid = "object-merge-counts";
    for (const text of [
      `${removed.length} duplicate identities combined`,
      `${relationships.length} relationships changed`,
      `${affectedViews.length} affected views`,
      `${sourceChanges.length} saved query changes`,
    ])
      counts.append(node("span", text));
    review.append(counts);
    for (const warning of result.warnings) review.append(node("p", warning, "object-merge-notice"));
    if (result.diagnostics.length) {
      const issues = section("Issues to review");
      issues.dataset.testid = "object-merge-issues";
      for (const diagnostic of result.diagnostics) {
        const text = node(
          "p",
          `${diagnostic.severity === "error" ? "Blocked" : "Notice"} · ${diagnostic.message}`,
          "object-merge-notice",
        );
        if (diagnostic.severity === "error") text.setAttribute("role", "alert");
        issues.append(text);
      }
      review.append(issues);
    }
    if (result.conflicts.length) {
      const conflicts = section(
        "Choose how to combine conflicting values",
        "Nothing is silently discarded. Each choice is included in the next preview.",
      );
      conflicts.dataset.testid = "object-merge-conflicts";
      for (const conflict of result.conflicts) conflicts.append(conflictControl(conflict));
      const check = control("Preview chosen resolutions", () => {
        void preview(lastKind);
      });
      check.dataset.testid = "object-merge-check-resolutions";
      conflicts.append(check);
      review.append(conflicts);
    }
    const columns = node("div", "", "object-merge-columns");
    const canvases = section(
      "Affected views",
      "Occurrences are redirected to surviving identities. Existing placements are retained unless the plan explicitly coalesces a duplicate reference.",
    );
    const views = affectedViews.length
      ? affectedViews
      : before.views[options.viewId]
        ? [options.viewId]
        : Object.keys(before.views).slice(0, 1);
    if (views.length) {
      const controls = node("div", "", "object-merge-canvas-controls"),
        select = node("select");
      select.dataset.testid = "object-merge-view";
      for (const id of views)
        select.add(new Option(after.views[id]?.name ?? before.views[id]?.name ?? id, id));
      select.value = views.includes(options.viewId) ? options.viewId : views[0];
      const surface = node("div", "", "object-merge-preview");
      surface.setAttribute("aria-label", "Read-only merge view preview");
      let showProposed = true;
      const currentButton = control("Current", () => {
        showProposed = false;
        paint();
      });
      const proposedButton = control("Proposed", () => {
        showProposed = true;
        paint();
      });
      const paint = () => {
        const document = showProposed ? after : before;
        currentButton.setAttribute("aria-pressed", String(!showProposed));
        proposedButton.setAttribute("aria-pressed", String(showProposed));
        surface.replaceChildren(
          document.views[select.value]
            ? viewPreview(document, options.profile, select.value, undefined, {
                nodeLimit: 500,
                edgeLimit: 1000,
              })
            : node("p", "This view does not exist in this state."),
        );
      };
      select.addEventListener("change", paint);
      controls.append(field("View", select), currentButton, proposedButton);
      canvases.append(controls, surface);
      paint();
    } else canvases.append(node("p", "No saved view contents change."));
    const effects = section("Relationships, references and sources");
    effects.dataset.testid = "object-merge-effects";
    const list = node("ul", "", "object-merge-effects");
    let limit = 100;
    const more = control("Show more changes", () => {
      limit += 100;
      paintEffects();
    });
    const paintEffects = () => {
      list.replaceChildren();
      for (const change of result.changes.slice(0, limit)) {
        const item = node("li");
        const name =
          change.kind === "entity"
            ? label(change.id, before)
            : change.kind === "view"
              ? (before.views[change.id]?.name ?? after.views[change.id]?.name ?? change.id)
              : change.viewId
                ? `${before.views[change.viewId]?.name ?? change.viewId}${change.sourceId ? ` · ${change.sourceId}` : ""}`
                : change.id;
        item.append(node("strong", `${change.action} · ${name}`), node("span", change.message));
        if (change.kind === "relationship") {
          const a = before.relationships[change.id],
            b = after.relationships[change.id];
          const universal = options.profile.edgeTypes.find(
            (type) => type.id === (b?.type ?? a?.type),
          )?.universalKind;
          const connector = universal === "is-the-same" || universal === "relates" ? "↔" : "→";
          if (a)
            item.append(
              hint(
                `Current: ${label(a.sourceId, before)} ${connector} ${label(a.targetId, before)}`,
              ),
            );
          if (b)
            item.append(
              hint(
                `Proposed: ${label(b.sourceId, after)} ${connector} ${label(b.targetId, after)}`,
              ),
            );
        }
        list.append(item);
      }
      more.hidden = result.changes.length <= limit;
      more.textContent = `Show more changes (${Math.min(limit, result.changes.length)} of ${result.changes.length})`;
      if (!result.changes.length) list.append(node("li", "No persisted changes."));
    };
    paintEffects();
    effects.append(list, more);
    columns.append(canvases, effects);
    review.append(columns);
    renderNativeImpacts(result);
    if (result.kind === "merge") {
      const values = node("details", "", "object-merge-section");
      values.append(node("summary", "Combined survivor values"));
      for (const group of result.groups) {
        const entity = after.entities[group.survivorId];
        if (!entity) continue;
        values.append(
          node("h4", entity.label || entity.id),
          node("pre", JSON.stringify(entity, null, 2)),
        );
      }
      review.append(values);
    }
  }

  function renderNativeImpacts(result: ObjectMergePlan): void {
    const compare = (
      label: string,
      before: unknown,
      after: unknown,
      markdown = false,
    ): HTMLElement => {
      const details = node("details", "", "object-merge-comparison");
      details.append(node("summary", label));
      let rendered = false;
      details.addEventListener("toggle", () => {
        if (!details.open || rendered) return;
        rendered = true;
        const columns = node("div", "", "object-merge-values");
        for (const [heading, value] of [
          ["Current", before],
          ["Proposed", after],
        ] as const) {
          const pane = node("div", "", "object-merge-value");
          pane.append(node("h4", heading));
          if (markdown && typeof value === "string") {
            pane.append(markdownElement(value, `${heading} Markdown body`));
            const source = node("details");
            source.append(node("summary", "Exact Markdown source"), node("pre", value));
            pane.append(source);
          } else pane.append(node("pre", value === null ? "Removed" : valueText(value)));
          columns.append(pane);
        }
        details.append(columns);
      });
      return details;
    };
    const sources = result.nativeChanges ?? [];
    if (sources.length) {
      const native = section(
        `Native source changes (${sources.length})`,
        "These are the source records and complete Markdown bodies included in this save. Deletion follows the source lifecycle.",
      );
      native.dataset.testid = "object-merge-native-changes";
      for (const change of sources) {
        const item = node("details", "", "object-merge-comparison");
        item.dataset.nativeChange = change.id;
        item.append(
          node("summary", `${change.action} · ${change.type} / ${change.id}`),
          hint(change.path),
          compare("Properties and links", change.before, change.after),
          compare("Markdown body", change.bodyBefore, change.bodyAfter, true),
        );
        native.append(item);
      }
      review.append(native);
    }
    if (result.retainedViewChanges?.length) {
      const retained = section(
        `Stored view updates (${result.retainedViewChanges.length})`,
        "Retained view records and saved queries are remapped along with the live model.",
      );
      retained.dataset.testid = "object-merge-retained-views";
      for (const change of result.retainedViewChanges)
        retained.append(compare(change.viewId, change.before, change.after));
      review.append(retained);
    }
    if (result.peerChanges?.length) {
      const peers = section(
        `Other affected models (${result.peerChanges.length})`,
        "Native identities are shared. The same save updates references in each model listed below.",
      );
      peers.dataset.testid = "object-merge-peer-changes";
      for (const peer of result.peerChanges) {
        const details = node("details", "", "object-merge-comparison");
        details.dataset.peerModel = peer.modelId;
        details.append(
          node(
            "summary",
            `${peer.before.document.name} · ${peer.viewChanges.length} stored views · ${peer.effects.length} changes`,
          ),
        );
        const effects = node("ul", "", "object-merge-effects");
        for (const effect of peer.effects)
          effects.append(node("li", `${effect.action} · ${effect.message}`));
        details.append(effects);
        for (const change of peer.viewChanges)
          details.append(
            compare(
              peer.before.document.views[change.viewId]?.name ?? change.viewId,
              change.before,
              change.after,
            ),
          );
        details.append(
          compare("Complete model state", peer.before.document, peer.proposed.document),
        );
        peers.append(details);
      }
      review.append(peers);
    }
  }

  function conflictControl(conflict: ObjectMergeConflict): HTMLElement {
    const row = node("section", "", "object-merge-conflict");
    row.dataset.mergeConflict = conflict.id;
    row.dataset.resolved = String(conflict.resolved);
    row.append(
      node(
        "h4",
        `${conflict.kind === "source" ? "Saved query" : conflict.kind === "native" ? "Native source" : conflict.kind === "relationship" ? "Relationship" : "Value"} · ${conflict.path.join(" › ") || label(conflict.objectId)}`,
      ),
      node("p", conflict.message),
    );
    if (conflict.viewId)
      row.append(
        hint(
          `View: ${live.document.views[conflict.viewId]?.name ?? conflict.viewId}${conflict.sourceId ? ` · query ${conflict.sourceId}` : ""}`,
        ),
      );
    const values = node("div", "", "object-merge-values");
    for (const candidate of conflict.values) {
      const value = node("div", "", "object-merge-value");
      value.append(
        node("strong", candidate.label ?? label(candidate.memberId)),
        node("pre", candidate.present ? valueText(candidate.value) : "Not set"),
      );
      values.append(value);
    }
    row.append(values);
    if (!conflict.allowedChoices.length) {
      row.append(hint("Resolve this issue in the source or model before previewing again."));
      return row;
    }
    const select = node("select");
    select.dataset.mergeResolution = conflict.id;
    select.setAttribute("aria-label", `Resolution for ${conflict.path.join(" ") || conflict.code}`);
    select.add(new Option("Choose a resolution", ""));
    const names: Record<Exclude<ObjectMergeResolution["choice"], "member">, string> = {
      value: "Use a custom value",
      omit: "Leave this value unset",
      retain: "Keep this item",
      drop: "Remove this relationship or reference",
      "replace-expression": "Replace the query with a reviewed expression",
      "retain-source": "Keep this query unchanged",
      "materialize-source": "Keep current contents and remove this query",
    };
    for (const choice of conflict.allowedChoices) {
      if (choice === "member")
        conflict.values.forEach((candidate, index) =>
          select.add(
            new Option(
              candidate.memberId === "merge-combined-bodies"
                ? "Combine all Markdown bodies"
                : `Use ${candidate.label ?? label(candidate.memberId)}${candidate.present ? "" : " (not set)"}`,
              `member:${index}`,
            ),
          ),
        );
      else select.add(new Option(names[choice], choice));
    }
    const existing = resolutions[conflict.id] ?? conflict.resolution;
    select.value =
      existing?.choice === "member"
        ? `member:${conflict.values.findIndex((value) => value.memberId === existing.memberId)}`
        : (existing?.choice ?? "");
    const custom = node("div");
    const paintCustom = () => {
      queryEditors.delete(conflict.id);
      custom.replaceChildren();
      if (select.value !== "value" && select.value !== "replace-expression") return;
      const example = conflict.values.find((value) => value.present)?.value;
      const initialExpression =
        conflict.viewId && conflict.sourceId
          ? live.document.views[conflict.viewId]?.sources?.find(
              (source) => source.id === conflict.sourceId,
            )?.expression
          : undefined;
      const state = customInputs.get(conflict.id) ?? {
        text:
          existing?.choice === "value"
            ? typeof existing.value === "string"
              ? existing.value
              : JSON.stringify(existing.value, null, 2)
            : existing?.choice === "replace-expression"
              ? existing.expression
              : select.value === "replace-expression"
                ? (initialExpression ?? "")
                : typeof example === "string"
                  ? example
                  : JSON.stringify(example ?? null, null, 2),
        format:
          typeof (existing?.choice === "value" ? existing.value : example) === "string"
            ? ("text" as const)
            : ("json" as const),
      };
      customInputs.set(conflict.id, state);
      const jq =
        select.value === "replace-expression"
          ? createJqEditor({
              label: "Replacement query",
              value: state.text,
              rows: 7,
              help: "Edit the full jq graph selection. Return one object with nodeIds and edgeIds arrays. Validate checks it as part of the proposed merge.",
              onValidate: () => {
                void preview(lastKind);
              },
            })
          : undefined;
      const input = jq?.input ?? node("textarea");
      input.value = state.text;
      input.spellcheck = false;
      input.dataset.mergeCustom = conflict.id;
      if (jq) queryEditors.set(conflict.id, jq);
      const format = node("select");
      format.append(new Option("Text", "text"), new Option("JSON value", "json"));
      format.value = state.format;
      const error = node("p", "", "object-merge-notice");
      error.hidden = true;
      error.setAttribute("role", "alert");
      const saveValue = () => {
        state.text = input.value;
        state.format = format.value === "text" ? "text" : "json";
        invalidCustom.delete(conflict.id);
        try {
          resolutions[conflict.id] =
            select.value === "replace-expression"
              ? { choice: "replace-expression", expression: state.text }
              : { choice: "value", value: parseMergeCustomValue(state.text, state.format) };
          if (select.value === "replace-expression" && !state.text.trim())
            throw new Error("Enter the full replacement query expression.");
          error.hidden = true;
        } catch (failure) {
          delete resolutions[conflict.id];
          invalidCustom.add(conflict.id);
          error.textContent = describeError(failure);
          error.hidden = false;
        }
        invalidate();
      };
      input.addEventListener("input", saveValue);
      format.addEventListener("change", saveValue);
      if (select.value === "value")
        custom.append(
          field(
            "Custom value format",
            format,
            "Use Text for a literal string. Use JSON for typed numbers, booleans, arrays or objects.",
          ),
        );
      custom.append(jq?.element ?? field("Custom value", input), error);
      if (!existing || existing.choice !== select.value) saveValue();
    };
    select.addEventListener("change", () => {
      invalidCustom.delete(conflict.id);
      delete resolutions[conflict.id];
      if (select.value.startsWith("member:")) {
        const candidate = conflict.values[Number(select.value.slice(7))];
        if (candidate)
          resolutions[conflict.id] = { choice: "member", memberId: candidate.memberId };
      } else if (
        ["omit", "retain", "drop", "retain-source", "materialize-source"].includes(select.value)
      )
        resolutions[conflict.id] = { choice: select.value } as ObjectMergeResolution;
      invalidate();
      paintCustom();
    });
    row.append(field("Resolution", select), custom);
    paintCustom();
    return row;
  }

  async function applyPlan(): Promise<void> {
    if (busy || closed || !plan || !ticket) return;
    const reviewed = plan;
    if (!applyUncertain && !fence.current(ticket, current())) {
      invalidate("The model changed after this preview. Preview again before applying.");
      return;
    }
    if (!reviewed.canApply) return;
    if (!applyUncertain && Date.parse(reviewed.expiresAt) <= Date.now()) {
      invalidate("This preview expired. Preview again before applying.");
      return;
    }
    applyRequestId ??= createUuid();
    const requestId = applyRequestId;
    applying = true;
    lock(true);
    dialog.dataset.mergeState = "applying";
    message("Applying the reviewed plan…");
    try {
      const result = await options.request<ObjectMergeApplyResult>(
        `${modelPath}/${reviewed.kind === "merge" ? "object-merge" : "equivalence"}/apply`,
        "POST",
        { planId: reviewed.planId, requestId },
      );
      await options.onApplied(result);
      live = current()?.document.id === modelId ? current()! : result.snapshot;
      applyUncertain = false;
      fence.invalidate();
      ticket = undefined;
      plan = undefined;
      review.replaceChildren();
      setup.hidden = true;
      const done = node("div", "", "object-merge-applied");
      done.append(
        node("h3", reviewed.kind === "merge" ? "Objects merged" : "Equivalence updated"),
        node(
          "p",
          result.native
            ? result.projection && result.projection.status !== "fresh"
              ? "The native source changes were saved. The diagram projection is catching up. Reload this model when it finishes; the merge does not need to be applied again."
              : "The native source changes were saved. The current view keeps its camera; all affected references were updated."
            : "The reviewed changes were saved across the model and its views. You can undo this change from the editor.",
        ),
      );
      review.append(done);
      review.hidden = false;
      previewButton.hidden = true;
      apply.hidden = true;
      cancel.textContent = "Done";
      dialog.dataset.mergeState = "applied";
      message(
        result.replayed
          ? "The same request was already applied. Its saved receipt was recovered."
          : "Changes saved.",
      );
    } catch (error) {
      applyUncertain = !(error instanceof ApiError && error.status < 500);
      if (!applyUncertain) {
        fence.invalidate();
        ticket = undefined;
        applyRequestId = undefined;
      }
      message(
        `${describeError(error)}${ticket ? " Retry apply uses the same request ID to recover the exact result safely." : " Preview again before applying."}`,
        true,
      );
      dialog.dataset.mergeState = "error";
    } finally {
      applying = false;
      if (!closed) {
        lock(false);
        if (closeRequested) dialog.close();
      }
    }
  }

  function requestClose(): void {
    if (applying) {
      closeRequested = true;
      message("Finishing the save before closing…");
      return;
    }
    previewRequest?.abort();
    dialog.close();
  }
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    requestClose();
  });
  dialog.addEventListener("close", () => {
    closed = true;
    lifetime.abort();
    previewRequest?.abort();
    dialog.remove();
    options.onClosed?.();
    if (previous instanceof HTMLElement && previous.isConnected)
      previous.focus({ preventScroll: true });
  });
  renderChooser();
  dialog.showModal();
  close.focus({ preventScroll: true });
  async function loadClasses(offset = 0): Promise<void> {
    try {
      const result = await options.request<ClassesResult>(
        `${modelPath}/equivalence/classes?limit=100&offset=${offset}`,
        "GET",
        undefined,
        lifetime.signal,
      );
      if (closed) return;
      classes = offset ? [...classes, ...result.classes] : result.classes;
      classesTotal = result.total;
      classesOffset = result.nextOffset;
      let existingClass =
        initialIds.length === 1
          ? classes.find((value) => value.memberIds.includes(initialIds[0]))
          : undefined;
      if (!interacted && initialIds.length === 1 && !existingClass && classesOffset !== null) {
        const found = await options.request<{ class: EquivalenceClass }>(
          `${modelPath}/equivalence/classes/${encodeURIComponent(initialIds[0])}`,
          "GET",
          undefined,
          lifetime.signal,
        );
        existingClass = found.class;
        if (existingClass && !classes.some((value) => value.id === existingClass?.id))
          classes.push(existingClass);
      }
      if (!interacted && existingClass) {
        mode = "class";
        classMemberId = existingClass.memberIds[0];
        typeId = live.document.entities[initialIds[0]]?.type ?? "";
        members = filteredIds();
        survivorId = initialIds[0];
      }
      if (!busy && !plan) renderChooser();
    } catch (error) {
      if (!closed)
        message(
          `Equivalence classes could not be loaded. You can still choose objects directly. ${describeError(error)}`,
          true,
        );
    }
  }
  void loadClasses();
  const handle: ObjectMergeDialog = {
    close: requestClose,
    observe(next) {
      if (closed || applying || applyUncertain) return;
      if (next.document.id !== modelId) {
        requestClose();
        return;
      }
      if (ticket && !fence.current(ticket, next))
        invalidate("The model changed after this preview. Preview again before applying.");
    },
  };
  openDialogs.set(dialog, handle);
  return handle;
}
