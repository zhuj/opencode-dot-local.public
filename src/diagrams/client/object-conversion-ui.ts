import type { ModelSnapshot, NodeType, Profile, PropertySpec, Scalar } from "../contracts.js";
import { isDotLocalSourceType, isRetiredDotLocalType } from "../dot-local/catalog.js";
import type {
  ObjectConversionMode,
  ObjectConversionNodeOverride,
  ObjectConversionRelationshipMapping,
  ObjectConversionRequest,
} from "../object-conversion/contracts.js";
import type { ObjectConversionPlan, ObjectMergeApplyResult } from "../object-merge/service.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import { viewPreview } from "./diagram-preview.js";
import { createUuid } from "./id.js";
import { isConceptType, objectConversionTargets } from "./object-conversion-state.js";
import { ObjectMergePreviewFence, type ObjectMergePreviewTicket } from "./object-merge-state.js";
import { ApiError, describeError } from "./request-errors.js";
import { enhanceSearchableSelect } from "./searchable-select.js";
import { typeSelectOptions } from "./type-select-options.js";
import "./object-merge-ui.css";
import "./object-conversion-ui.css";

export interface ObjectConversionUIOptions {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
  selectedEntityIds: string[];
  mode?: ObjectConversionMode;
  currentSnapshot(): ModelSnapshot | undefined;
  request<T>(
    path: string,
    method?: "GET" | "POST" | "PUT" | "DELETE",
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T>;
  onApplied(result: ObjectMergeApplyResult, plan: ObjectConversionPlan): Promise<void>;
  onMerge?(entityIds: string[]): Promise<void>;
  onClosed?(): void;
}
export interface ObjectConversionDialog {
  close(): void;
  observe(snapshot: ModelSnapshot): void;
}
type RelationshipDraft = Omit<ObjectConversionRelationshipMapping, "typeId"> & { typeId?: string };
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
};
const hint = (text: string) => node("small", text, "object-merge-hint");
const button = (text: string, action: () => void, primary = false) => {
  const element = node("button", text, `button ${primary ? "primary" : "secondary"}`);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
};
const field = (label: string, input: HTMLElement, description?: string) => {
  const element = node("label", label);
  element.append(input);
  if (description) element.append(hint(description));
  return element;
};
const section = (title: string, description?: string) => {
  const element = node("section", "", "object-merge-section");
  element.append(node("h3", title));
  if (description) element.append(node("p", description));
  return element;
};
const dataText = (value: unknown) =>
  value === undefined ? "Not set" : JSON.stringify(value, null, 2);
const openDialogs = new WeakMap<HTMLDialogElement, ObjectConversionDialog>();

/** A conversion is saved only from the exact server plan the user reviewed. */
export function openObjectConversion(options: ObjectConversionUIOptions): ObjectConversionDialog {
  const existing = document.querySelector<HTMLDialogElement>("#object-conversion-dialog");
  if (existing?.open && openDialogs.has(existing)) {
    existing.focus();
    return openDialogs.get(existing)!;
  }
  const previous = document.activeElement,
    lifetime = new AbortController(),
    fence = new ObjectMergePreviewFence();
  const modelId = options.snapshot.document.id,
    modelPath = `/api/models/${encodeURIComponent(modelId)}`;
  let live = options.snapshot;
  const members = [...new Set(options.selectedEntityIds)].filter(
    (id) => !!live.document.entities[id],
  );
  const allConcepts =
    members.length > 0 &&
    members.every((id) => isConceptType(options.profile, live.document.entities[id].type));
  let mode: ObjectConversionMode = allConcepts
    ? (options.mode ?? "in-place")
    : "equivalent-concept";
  const targets = objectConversionTargets(options.profile),
    concept = options.profile.nodeTypes.find((type) => isConceptType(options.profile, type.id));
  let targetTypeId = "",
    includeRelationships = mode !== "equivalent-concept";
  let nodeOverrides: Record<string, ObjectConversionNodeOverride> = {};
  const nodeDrafts = new Map<string, Record<string, ObjectConversionNodeOverride>>();
  const relationshipDrafts: Record<string, RelationshipDraft> = {},
    relationshipPropertyDrafts = new Map<string, RelationshipDraft["properties"]>();
  const invalidFields = new Set<string>();
  let busy = false,
    applying = false,
    closed = false,
    closeRequested = false,
    applyUncertain = false;
  let plan: ObjectConversionPlan | undefined,
    ticket: ObjectMergePreviewTicket | undefined,
    applyRequestId: string | undefined;
  let previewRequest: AbortController | undefined;
  const dialog = node("dialog", "", "object-merge-dialog object-conversion-dialog");
  dialog.id = "object-conversion-dialog";
  dialog.dataset.conversionState = "choosing";
  dialog.setAttribute("aria-labelledby", "object-conversion-title");
  const shell = node("div", "", "object-merge-shell"),
    header = node("header", "", "object-merge-header"),
    heading = node("div");
  const title = node("h2", "Concepts & specialized objects");
  title.id = "object-conversion-title";
  heading.append(
    title,
    node(
      "p",
      "Generate equivalent concepts, change concept types, or create specialized copies. Review the data, links and every affected view before saving.",
    ),
  );
  const close = button("Close", () => requestClose());
  close.setAttribute("aria-label", "Close concept conversion");
  header.append(heading, close);
  const body = node("div", "", "object-merge-body"),
    setup = node("details", "", "object-merge-section");
  setup.open = true;
  setup.append(node("summary", "1. Choose the result and link mappings"));
  const fields = node("div", "", "object-merge-fields"),
    modeSelect = node("select");
  modeSelect.dataset.testid = "object-conversion-mode";
  modeSelect.add(new Option("Generate equivalent concepts", "equivalent-concept"));
  for (const [value, label] of [
    ["in-place", "Convert concepts in place"],
    ["related", "Create related specialized copies"],
  ] as const) {
    const option = new Option(label, value);
    option.disabled = !allConcepts;
    modeSelect.add(option);
  }
  modeSelect.value = mode;
  fields.append(
    field(
      "Action",
      modeSelect,
      allConcepts
        ? undefined
        : "In-place conversion and specialized copies start from universal concepts. Any node can generate an equivalent concept.",
    ),
  );
  const targetSelect = node("select");
  targetSelect.dataset.testid = "object-conversion-target";
  targetSelect.add(new Option("Choose a specialized type", ""));
  targetSelect.append(
    ...typeSelectOptions(targets, { kind: "node", fallbackSystemLabel: options.profile.label }),
  );
  targetSelect.value = targetTypeId;
  const targetField = field(
    "Specialized node type",
    targetSelect,
    "Canonical modeled types from this model. Native source records keep their owning schemas.",
  );
  fields.append(targetField);
  enhanceSearchableSelect(targetSelect);
  const explanation = node("p", "", "object-conversion-explanation");
  explanation.dataset.testid = "object-conversion-explanation";
  const include = node("input");
  include.type = "checkbox";
  include.dataset.testid = "object-conversion-include-relationships";
  const includeLabel = field("Include connected links", include);
  includeLabel.className = "object-conversion-check";
  const scope = node("select");
  scope.dataset.testid = "object-conversion-placement";
  scope.add(new Option("All compatible views containing the sources", "all"));
  if (live.document.views[options.viewId])
    scope.add(new Option("This view, when compatible", "current"));
  const scopeField = field(
    "Place new objects in",
    scope,
    "Validation always checks the whole model. Incompatible views retain their original objects when creating copies.",
  );
  const placement = node("div", "", "object-merge-fields");
  placement.append(includeLabel, scopeField);
  const nodeFields = section("Selected objects"),
    relationshipFields = section("Connected links");
  setup.append(fields, explanation, placement, nodeFields, relationshipFields);
  const review = node("section");
  review.dataset.testid = "object-conversion-review";
  review.hidden = true;
  const status = node(
    "p",
    "Choose the result, then preview the full model before applying.",
    "object-merge-status",
  );
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const footer = node("footer", "", "object-merge-footer"),
    actions = node("div", "", "object-merge-actions");
  const cancel = button("Cancel", () => requestClose());
  cancel.dataset.testid = "object-conversion-cancel";
  const previewButton = button("Preview changes", () => {
    void preview();
  });
  previewButton.dataset.testid = "object-conversion-preview";
  const apply = button(
    "Apply reviewed changes",
    () => {
      void applyPlan();
    },
    true,
  );
  apply.dataset.testid = "object-conversion-apply";
  apply.disabled = true;
  apply.hidden = true;
  actions.append(cancel, previewButton, apply);
  footer.append(status, actions);
  body.append(setup, review);
  shell.append(header, body, footer);
  dialog.append(shell);
  document.body.append(dialog);
  const current = () => options.currentSnapshot();
  const label = (id: string, document = live.document) => document.entities[id]?.label || id;
  const typeLabel = (id: string, kind: "node" | "edge" = "node") => {
    const type = (kind === "node" ? options.profile.nodeTypes : options.profile.edgeTypes).find(
      (type) => type.id === id,
    );
    return `${type?.label ?? id}${type?.systemLabel ? ` · ${type.systemLabel}` : ""}`;
  };
  const targetType = (): NodeType | undefined =>
    mode === "equivalent-concept" ? concept : targets.find((type) => type.id === targetTypeId);
  const message = (text: string, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  const syncButtons = () => {
    setup.inert = busy || applyUncertain;
    previewButton.disabled =
      busy || !members.length || !targetType() || invalidFields.size > 0 || applyUncertain;
    apply.hidden = !plan;
    apply.disabled =
      busy || !plan?.canApply || !ticket || (!applyUncertain && !fence.current(ticket, current()));
    apply.textContent = applyUncertain ? "Check or retry apply" : "Apply reviewed changes";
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
    clearPlan = false,
  ): void {
    fence.invalidate();
    previewRequest?.abort();
    ticket = undefined;
    applyRequestId = undefined;
    applyUncertain = false;
    if (clearPlan) {
      plan = undefined;
      review.hidden = true;
    }
    dialog.dataset.conversionState = "choosing";
    message(text);
    syncButtons();
  }
  function propertyInput(
    key: string,
    spec: PropertySpec,
    value: Scalar | undefined,
    identity: string,
    write: (value: Scalar) => void,
  ): HTMLElement {
    let input: HTMLInputElement | HTMLSelectElement;
    if (spec.type === "boolean" || spec.type === "enum") {
      input = node("select");
      input.add(new Option("Not set", ""));
      const values = spec.type === "boolean" ? ["true", "false"] : (spec.options ?? []);
      for (const candidate of values) input.add(new Option(candidate, candidate));
      if (value !== undefined && value !== null && !values.includes(String(value)))
        input.add(new Option(`${value} (retained)`, String(value)));
      input.value = value === undefined || value === null ? "" : String(value);
    } else {
      input = node("input");
      input.type = spec.type === "number" ? "number" : "text";
      input.value = value === undefined || value === null ? "" : String(value);
      if (spec.type === "number") {
        input.step = spec.integer ? "1" : "any";
        if (spec.minimum !== undefined) input.min = String(spec.minimum);
        if (spec.maximum !== undefined) input.max = String(spec.maximum);
      } else {
        if (spec.minLength !== undefined) input.minLength = spec.minLength;
        if (spec.maxLength !== undefined) input.maxLength = spec.maxLength;
      }
    }
    input.dataset.conversionProperty = key;
    input.dataset.conversionOwner = identity;
    if (spec.required) input.setAttribute("aria-required", "true");
    input.addEventListener(input instanceof HTMLSelectElement ? "change" : "input", () => {
      invalidFields.delete(`${identity}:${key}`);
      if (
        spec.type === "number" &&
        (input.validity.badInput || (input.value !== "" && !Number.isFinite(Number(input.value))))
      )
        invalidFields.add(`${identity}:${key}`);
      else
        write(
          spec.type === "boolean"
            ? input.value === ""
              ? null
              : input.value === "true"
            : spec.type === "number"
              ? input.value === ""
                ? null
                : Number(input.value)
              : input.value,
        );
      input.setAttribute("aria-invalid", String(invalidFields.has(`${identity}:${key}`)));
      invalidate(
        invalidFields.size
          ? "Enter a valid number in the highlighted target field before previewing."
          : undefined,
      );
    });
    return field(`${spec.label}${spec.required ? " · required" : ""}`, input, spec.description);
  }
  function renderNodeFields(): void {
    nodeFields.replaceChildren(
      node("h3", `Selected objects · ${members.length}`),
      node(
        "p",
        "Matching source fields remain active on the target. Other source fields are retained in its conversion metadata, shown in the preview. These overrides never edit the originals in copy modes.",
      ),
    );
    const type = targetType();
    for (const id of members) {
      const source = live.document.entities[id];
      if (!source) continue;
      const row = node("details", "", "object-conversion-object");
      row.dataset.conversionSource = id;
      row.open = members.length === 1;
      row.append(
        node("summary", `${source.label || id} · ${typeLabel(source.type)}`),
        hint(`Source ID: ${id}`),
      );
      const grid = node("div", "", "object-merge-fields"),
        title = node("input");
      title.type = "text";
      title.value = nodeOverrides[id]?.label ?? source.label;
      title.dataset.conversionLabel = id;
      title.addEventListener("input", () => {
        nodeOverrides[id] ??= {};
        nodeOverrides[id].label = title.value;
        invalidate();
      });
      grid.append(field("Target label", title));
      for (const [key, spec] of Object.entries(type?.properties ?? {})) {
        const override = nodeOverrides[id]?.properties;
        const value =
          override && Object.hasOwn(override, key)
            ? override[key]
            : Object.hasOwn(source.properties, key)
              ? source.properties[key]
              : spec.default;
        grid.append(
          propertyInput(key, spec, value, `node:${id}`, (value) => {
            nodeOverrides[id] ??= {};
            nodeOverrides[id].properties ??= {};
            nodeOverrides[id].properties![key] = value;
          }),
        );
      }
      row.append(grid);
      const sourceData = node("details");
      sourceData.append(
        node("summary", "Retained source data"),
        node(
          "pre",
          dataText({
            properties: source.properties,
            ...(source.ports?.length ? { ports: source.ports } : {}),
          }),
        ),
      );
      row.append(sourceData);
      nodeFields.append(row);
    }
  }
  const incidentRelationships = () =>
    Object.values(live.document.relationships).filter(
      (relationship) =>
        (members.includes(relationship.sourceId) || members.includes(relationship.targetId)) &&
        !options.profile.edgeTypes.some(
          (type) => type.id === relationship.type && type.universalKind === "is-the-same",
        ),
    );
  const relationshipTypes = options.profile.edgeTypes.filter(
    (type) =>
      !isDotLocalSourceType(type) &&
      !isRetiredDotLocalType(type) &&
      !isLegacyStructreeType(type) &&
      type.universalKind !== "is-the-same",
  );
  function renderMappings(): void {
    relationshipFields.hidden = mode !== "in-place" && !includeRelationships;
    relationshipFields.replaceChildren(
      node("h3", "Connected links"),
      node(
        "p",
        mode === "in-place"
          ? "Every incident link must remain valid after the type change. Keep a compatible type, or explicitly map it to another relationship type."
          : "Copy incident links to the resulting objects while retaining the original links. Incompatible types require an explicit mapping.",
      ),
    );
    for (const relationship of incidentRelationships()) {
      const row = node("div", "", "object-conversion-link");
      row.dataset.conversionRelationship = relationship.id;
      row.append(
        node("strong", `${label(relationship.sourceId)} → ${label(relationship.targetId)}`),
        hint(`${typeLabel(relationship.type, "edge")} · ${relationship.id}`),
      );
      const mapped = plan?.relationshipChanges.find(
        (change) => change.sourceRelationshipId === relationship.id,
      );
      if (mapped?.requiresMapping) {
        const required = node(
          "p",
          "Choose an explicit link type for these converted endpoints.",
          "object-merge-notice",
        );
        required.setAttribute("role", "alert");
        row.append(required);
      }
      const select = node("select");
      select.dataset.conversionLinkType = relationship.id;
      select.setAttribute("aria-label", `Link type for ${relationship.id}`);
      select.add(new Option(`Keep ${typeLabel(relationship.type, "edge")} if valid`, ""));
      const candidates = mapped?.candidateTypeIds;
      const choices = relationshipTypes.filter(
        (type) =>
          !candidates?.length ||
          candidates.includes(type.id) ||
          type.id === relationshipDrafts[relationship.id]?.typeId,
      );
      select.append(
        ...typeSelectOptions(choices, { kind: "edge", fallbackSystemLabel: options.profile.label }),
      );
      select.value = relationshipDrafts[relationship.id]?.typeId ?? "";
      select.addEventListener("change", () => {
        const draft = (relationshipDrafts[relationship.id] ??= {});
        relationshipPropertyDrafts.set(
          `${relationship.id}:${draft.typeId || relationship.type}`,
          draft.properties,
        );
        draft.typeId = select.value || undefined;
        draft.properties = relationshipPropertyDrafts.get(
          `${relationship.id}:${draft.typeId || relationship.type}`,
        );
        for (const key of invalidFields)
          if (key.startsWith(`relationship:${relationship.id}:`)) invalidFields.delete(key);
        invalidate();
        renderMappings();
      });
      row.append(field("Target link type", select));
      enhanceSearchableSelect(select);
      const target = options.profile.edgeTypes.find(
        (type) => type.id === (relationshipDrafts[relationship.id]?.typeId || relationship.type),
      );
      const advanced = node("details");
      advanced.append(node("summary", "Link properties and ports"));
      const grid = node("div", "", "object-merge-fields");
      for (const [key, spec] of Object.entries(target?.properties ?? {})) {
        const draft = relationshipDrafts[relationship.id]?.properties;
        const value =
          draft && Object.hasOwn(draft, key)
            ? draft[key]
            : Object.hasOwn(relationship.properties, key)
              ? relationship.properties[key]
              : spec.default;
        grid.append(
          propertyInput(key, spec, value, `relationship:${relationship.id}`, (value) => {
            relationshipDrafts[relationship.id] ??= {};
            relationshipDrafts[relationship.id].properties ??= {};
            relationshipDrafts[relationship.id].properties![key] = value;
          }),
        );
      }
      for (const endpoint of ["source", "target"] as const) {
        const key = `${endpoint}PortId` as const,
          entity = live.document.entities[relationship[`${endpoint}Id`]];
        const type = members.includes(entity?.id)
          ? targetType()
          : options.profile.nodeTypes.find((type) => type.id === entity?.type);
        const ports = new Map(
          [...(type?.ports ?? []), ...(entity?.ports ?? [])].map((port) => [port.id, port]),
        );
        const port = node("select");
        port.dataset.conversionPort = `${relationship.id}:${endpoint}`;
        port.add(
          new Option(relationship[key] ? `Keep port ${relationship[key]}` : "Keep no port", ""),
        );
        port.add(new Option("No port", "@none"));
        for (const value of ports.values()) port.add(new Option(value.label || value.id, value.id));
        const selected = relationshipDrafts[relationship.id]?.[key];
        port.value = selected === null ? "@none" : (selected ?? "");
        port.addEventListener("change", () => {
          relationshipDrafts[relationship.id] ??= {};
          relationshipDrafts[relationship.id][key] =
            port.value === "@none" ? null : port.value || undefined;
          invalidate();
        });
        grid.append(field(`${endpoint === "source" ? "Source" : "Target"} port`, port));
      }
      advanced.append(
        grid,
        hint(
          "Source fields without a matching target field are retained in the link’s conversion metadata.",
        ),
        node("pre", dataText(relationship.properties)),
      );
      row.append(advanced);
      relationshipFields.append(row);
    }
    if (!incidentRelationships().length)
      relationshipFields.append(node("p", "These objects have no connected links to map."));
  }
  function renderMode(): void {
    const targetId = targetType()?.id ?? "";
    if (!nodeDrafts.has(targetId)) nodeDrafts.set(targetId, {});
    nodeOverrides = nodeDrafts.get(targetId)!;
    targetField.hidden = mode === "equivalent-concept";
    scopeField.hidden = mode === "in-place";
    include.checked = mode === "in-place" || includeRelationships;
    include.disabled = mode === "in-place";
    explanation.textContent =
      mode === "equivalent-concept"
        ? "Create one universal concept per selected object, linked by is-the-same. The source nodes and their data remain unchanged."
        : mode === "in-place"
          ? "Keep each concept’s identity and change its type. Validation checks its properties, connected links and all views; incompatible views block the conversion."
          : "Keep each original concept and create a specialized copy linked by is-the-same. Original nodes, links and view appearances remain intact.";
    invalidFields.clear();
    renderNodeFields();
    renderMappings();
    syncButtons();
  }
  modeSelect.addEventListener("change", () => {
    mode = modeSelect.value as ObjectConversionMode;
    includeRelationships = mode !== "equivalent-concept";
    invalidate(undefined, true);
    renderMode();
  });
  targetSelect.addEventListener("change", () => {
    targetTypeId = targetSelect.value;
    invalidate(undefined, true);
    renderMode();
  });
  include.addEventListener("change", () => {
    includeRelationships = include.checked;
    invalidate(undefined, true);
    renderMappings();
  });
  scope.addEventListener("change", () => invalidate());
  function request(): ObjectConversionRequest {
    const mappings = Object.fromEntries(
      Object.entries(relationshipDrafts)
        .filter(([, value]) => Object.values(value).some((value) => value !== undefined))
        .map(([id, value]) => [
          id,
          { ...value, typeId: value.typeId || live.document.relationships[id].type },
        ]),
    );
    return {
      expectedRevision: live.document.revision,
      expectedChecksum: live.checksum,
      mode,
      entityIds: members,
      ...(mode !== "equivalent-concept" ? { targetTypeId } : {}),
      nodeOverrides,
      relationshipMappings: mode === "in-place" || includeRelationships ? mappings : {},
      includeRelationships: mode === "in-place" || includeRelationships,
      ...(mode !== "in-place" && scope.value === "current" ? { viewId: options.viewId } : {}),
    };
  }
  async function preview(): Promise<void> {
    if (busy || closed || invalidFields.size || applyUncertain) return;
    const observed = current();
    if (!observed || observed.document.id !== modelId) {
      message("This model is no longer open.", true);
      return;
    }
    live = observed;
    previewRequest?.abort();
    const controller = new AbortController();
    previewRequest = controller;
    const attempt = fence.begin(live);
    ticket = undefined;
    applyRequestId = undefined;
    lock(true);
    dialog.dataset.conversionState = "previewing";
    message("Checking target data, connected links and all model views…");
    try {
      const result = await options.request<ObjectConversionPlan>(
        `${modelPath}/object-conversion/preview`,
        "POST",
        request(),
        AbortSignal.any([controller.signal, lifetime.signal]),
      );
      if (closed || controller.signal.aborted) return;
      if (!fence.current(attempt, current())) {
        message("The model changed while previewing. Preview again.");
        return;
      }
      plan = result;
      ticket = attempt;
      renderPlan(result);
      renderMappings();
      review.hidden = false;
      setup.open = !result.canApply;
      dialog.dataset.conversionState = result.canApply
        ? "ready"
        : result.changed
          ? "blocked"
          : "unchanged";
      message(
        result.canApply
          ? "Preview ready. Review the nodes, links and view impacts before applying."
          : !result.valid || result.unresolvedConflictIds.length
            ? "Resolve the blockers below, then preview again."
            : "The requested result already exists. No changes are needed.",
      );
      review.scrollIntoView({ block: "start" });
    } catch (error) {
      if (!closed && !controller.signal.aborted) {
        plan = undefined;
        ticket = undefined;
        message(describeError(error), true);
        dialog.dataset.conversionState = "error";
      }
    } finally {
      if (previewRequest === controller) previewRequest = undefined;
      if (!closed) lock(false);
    }
  }
  function table(headers: string[]): { element: HTMLTableElement; body: HTMLTableSectionElement } {
    const element = node("table", "", "object-conversion-table"),
      head = node("thead"),
      row = node("tr"),
      body = node("tbody");
    for (const title of headers) {
      const cell = node("th", title);
      cell.scope = "col";
      row.append(cell);
    }
    head.append(row);
    element.append(head, body);
    return { element, body };
  }
  function renderPlan(result: ObjectConversionPlan): void {
    review.replaceChildren(node("h3", "2. Review the proposed conversion"));
    const counts = node("div", "", "object-merge-counts");
    counts.dataset.testid = "object-conversion-counts";
    for (const text of [
      `${result.nodeChanges.length} node changes`,
      `${result.relationshipChanges.length} link changes`,
      `${result.affectedViews.length} affected views`,
    ])
      counts.append(node("span", text));
    review.append(counts);
    for (const warning of result.warnings) review.append(node("p", warning, "object-merge-notice"));
    if (result.diagnostics.length || result.unresolvedConflictIds.length) {
      const issues = section("Validation results");
      issues.dataset.testid = "object-conversion-diagnostics";
      for (const diagnostic of result.diagnostics) {
        const text = node(
          "p",
          `${diagnostic.severity === "error" ? "Blocked" : "Notice"} · ${diagnostic.message}`,
          "object-merge-notice",
        );
        text.dataset.diagnosticCode = diagnostic.code;
        if (diagnostic.severity === "error") text.setAttribute("role", "alert");
        text.append(
          hint(
            `${diagnostic.code}${diagnostic.elementIds.length ? ` · ${diagnostic.elementIds.join(", ")}` : ""}`,
          ),
        );
        issues.append(text);
      }
      for (const conflict of result.conflicts.filter((conflict) => !conflict.resolved))
        issues.append(node("p", conflict.message, "object-merge-notice"));
      review.append(issues);
    }
    const nodes = section("Node changes"),
      nodeTable = table(["Source", "Result", "Change"]);
    nodes.dataset.testid = "object-conversion-node-changes";
    for (const change of result.nodeChanges) {
      const row = node("tr"),
        source = node("td", label(change.sourceId, result.before.document)),
        target = node("td", change.label),
        action = node(
          "td",
          change.action === "create" ? "Create related identity" : "Change type in place",
        );
      source.append(hint(`${typeLabel(change.fromTypeId)} · ${change.sourceId}`));
      target.append(hint(`${typeLabel(change.toTypeId)} · ${change.targetId}`));
      const data = node("details");
      data.append(
        node("summary", "Review target data"),
        node("pre", dataText(result.proposed.entities[change.targetId])),
      );
      target.append(data);
      row.append(source, target, action);
      nodeTable.body.append(row);
    }
    nodes.append(nodeTable.element);
    review.append(nodes);
    const links = section("Relationship changes"),
      linkTable = table(["Endpoints", "Type mapping", "Change"]);
    links.dataset.testid = "object-conversion-link-changes";
    for (const change of result.relationshipChanges) {
      const row = node("tr"),
        endpoints = node(
          "td",
          `${label(change.sourceId, result.proposed)} → ${label(change.targetId, result.proposed)}`,
        ),
        mapping = node(
          "td",
          `${change.fromTypeId ? `${typeLabel(change.fromTypeId, "edge")} → ` : ""}${typeLabel(change.toTypeId, "edge")}`,
        );
      endpoints.append(hint(change.targetRelationshipId));
      if (change.requiresMapping) mapping.append(hint("Explicit mapping required"));
      const data = node("details");
      data.append(
        node("summary", "Review link data"),
        node("pre", dataText(result.proposed.relationships[change.targetRelationshipId])),
      );
      endpoints.append(data);
      row.append(
        endpoints,
        mapping,
        node(
          "td",
          change.equivalence
            ? "Link equivalent identities"
            : change.action === "create"
              ? "Create copy"
              : "Update existing link",
        ),
      );
      linkTable.body.append(row);
    }
    links.append(linkTable.element);
    if (!result.relationshipChanges.length) links.append(node("p", "No links change."));
    review.append(links);
    const views = section(
      "Affected views",
      "Validation covers every saved view in the model, including views that are not currently open.",
    );
    views.dataset.testid = "object-conversion-views";
    const impacts = table(["View", "Occurrences", "Result"]);
    for (const impact of result.affectedViews) {
      const row = node("tr");
      row.dataset.conversionView = impact.viewId;
      row.dataset.blocked = String(impact.blocked);
      const name = node("td", impact.name),
        state = node("td", impact.blocked ? "Blocked" : "Compatible");
      name.append(hint(impact.viewId));
      for (const message of impact.messages) state.append(node("p", message));
      if (impact.excludedEntityIds.length || impact.excludedRelationshipIds.length)
        state.append(
          hint(
            `Not placed here: ${[...impact.excludedEntityIds, ...impact.excludedRelationshipIds].join(", ")}`,
          ),
        );
      row.append(
        name,
        node(
          "td",
          `${impact.nodeOccurrenceIds.length} nodes · ${impact.edgeOccurrenceIds.length} links`,
        ),
        state,
      );
      impacts.body.append(row);
    }
    views.append(impacts.element);
    if (!result.affectedViews.length)
      views.append(
        node(
          "p",
          "No saved view placements change. The resulting objects remain available in All model.",
        ),
      );
    else {
      const select = node("select");
      select.dataset.testid = "object-conversion-preview-view";
      for (const impact of result.affectedViews) select.add(new Option(impact.name, impact.viewId));
      select.value = result.affectedViews.some((value) => value.viewId === options.viewId)
        ? options.viewId
        : result.affectedViews[0].viewId;
      const comparison = node("div", "", "object-conversion-view-comparison");
      const draw = () => {
        comparison.replaceChildren();
        for (const [title, document] of [
          ["Before", result.before.document],
          ["Proposed", result.proposed],
        ] as const) {
          const pane = node("div");
          pane.append(node("h4", title));
          const canvas = node("div", "", "object-merge-preview");
          try {
            canvas.append(viewPreview(document, options.profile, select.value));
          } catch {
            canvas.append(
              node(
                "p",
                "This proposed view has validation blockers. Review its diagnostics above.",
              ),
            );
          }
          pane.append(canvas);
          comparison.append(pane);
        }
      };
      select.addEventListener("change", draw);
      views.append(field("Compare a view", select), comparison);
      draw();
    }
    review.append(views);
    if (result.mergeGroups.length) {
      const merge = section(
        "Available merge groups",
        "After applying, Continue to merge opens a separate preview where you choose a survivor and resolve any data conflicts.",
      );
      for (const group of result.mergeGroups)
        merge.append(
          node(
            "p",
            `${typeLabel(group.canonicalType.typeId)} · ${group.memberIds.map((id) => label(id, result.proposed)).join(", ")}`,
          ),
        );
      review.append(merge);
    }
  }
  async function applyPlan(): Promise<void> {
    if (busy || closed || !plan || !ticket || !plan.canApply) return;
    const reviewed = plan;
    if (!applyUncertain && !fence.current(ticket, current())) {
      invalidate("The model changed after this preview. Preview again before applying.");
      return;
    }
    if (!applyUncertain && Date.parse(reviewed.expiresAt) <= Date.now()) {
      invalidate("This preview expired. Preview again before applying.");
      return;
    }
    applyRequestId ??= createUuid();
    applying = true;
    lock(true);
    dialog.dataset.conversionState = "applying";
    message("Applying the reviewed conversion…");
    try {
      const result = await options.request<ObjectMergeApplyResult>(
        `${modelPath}/object-conversion/apply`,
        "POST",
        { planId: reviewed.planId, requestId: applyRequestId },
      );
      await options.onApplied(result, reviewed);
      live = current()?.document.id === modelId ? current()! : result.snapshot;
      applyUncertain = false;
      fence.invalidate();
      ticket = undefined;
      plan = undefined;
      review.replaceChildren();
      setup.hidden = true;
      const done = node("div", "", "object-merge-applied");
      done.append(
        node("h3", "Conversion saved"),
        node(
          "p",
          `${reviewed.nodeChanges.length} node changes and ${reviewed.relationshipChanges.length} link changes were applied from the reviewed plan.`,
        ),
      );
      if (options.onMerge) {
        const groups = reviewed.mergeGroups.filter(
          (group) =>
            group.canonicalType.typeId === reviewed.targetTypeId &&
            group.memberIds.some((id) => reviewed.resultingEntityIds.includes(id)),
        );
        const choose = node("select");
        choose.dataset.testid = "object-conversion-merge-group";
        groups.forEach((group, index) =>
          choose.add(new Option(group.memberIds.map((id) => label(id)).join(" · "), String(index))),
        );
        if (groups.length) done.append(field("Equivalent objects to review", choose));
        const candidates = () =>
          [
            ...new Set(groups[Number(choose.value)]?.memberIds ?? reviewed.resultingEntityIds),
          ].filter((id) => !!live.document.entities[id]);
        const merge = button("Continue to merge…", () => {
          const ids = candidates();
          requestClose();
          void options.onMerge!(ids).catch((error) => {
            message(describeError(error), true);
          });
        });
        merge.dataset.testid = "object-conversion-continue-merge";
        merge.disabled = !candidates().length;
        done.append(
          node(
            "p",
            "A merge is a separate reviewed action. Choose a survivor and resolve its property and link conflicts before saving it.",
          ),
          merge,
        );
      }
      review.append(done);
      review.hidden = false;
      previewButton.hidden = true;
      cancel.textContent = "Done";
      dialog.dataset.conversionState = "applied";
      message(
        result.replayed
          ? "The saved receipt was recovered. This conversion was already applied."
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
        `${describeError(error)}${applyUncertain ? " Check or retry apply recovers the same request safely." : " Preview again before applying."}`,
        true,
      );
      dialog.dataset.conversionState = "error";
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
  renderMode();
  dialog.showModal();
  modeSelect.focus({ preventScroll: true });
  const handle: ObjectConversionDialog = {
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
