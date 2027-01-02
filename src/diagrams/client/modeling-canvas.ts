import "./modeling.css";
import {
  createModelingContext,
  DATA_DEFINITION_IDS,
  MODELING_SYSTEMS,
  type ModelingSystem,
  typeIdentity,
} from "../../subsystems/data-type/modeling-context.ts";
import { sequenceScope } from "../../subsystems/sequence/model.ts";
import type {
  Entity,
  ModelSnapshot,
  Operation,
  Profile,
  Properties,
  PropertySpec,
  Relationship,
  ViewProjection,
} from "../contracts.js";
import {
  erCreateForeignKeyOperations,
  erCreateKeyOperations,
  modelingAddNodeOperations,
  modelingIncludeScopeOperations,
  modelingLinkOperations,
  modelingOwnerEdges,
  modelingReference,
  modelingReorderMembersOperations,
  modelingSetSlotOperations,
  modelingTypeSlots,
  modelingUpdateLinkOperations,
  sequenceCreateFragmentOperations,
  sequenceCreateMessageOperations,
  sequenceOrderMessagesOperations,
} from "../modeling-operations.js";
import { buildModelingScene, type ModelingScene, modelingSceneSvg } from "../modeling-scene.js";
import { validateModeling } from "../packs/modeling.js";
import { projectView } from "../projections.js";
import { projectRelationObjects } from "../relation-objects.js";
import { isOlderSnapshot, snapshotVersion } from "../snapshot-order.js";
import { allowsEdgeType, allowsNodeType } from "../view-eligibility.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
import { iconButton, plusIcon, trashIcon } from "./icons.js";
import { createUuid } from "./id.js";
import type { IdleWorkScope } from "./idle-work.js";
import { planningRemoveViewObjectsOperations } from "./planning-view-operations.js";
import { applySyncMark, type PendingCanvasEdits } from "./special-canvas-sync.js";

export interface ModelingCanvasContext {
  snapshot: ModelSnapshot;
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  deleteEverywhere?(
    entityIds: string[],
    relationshipIds: string[],
    base: ModelSnapshot,
  ): Promise<ModelSnapshot | undefined>;
  openGraph(entityId?: string): void;
  report(error: unknown): void;
  idle?: IdleWorkScope;
}
export interface ModelingCanvas extends DiagramCanvas {
  readonly modeling: true;
  update(snapshot: ModelSnapshot, profile: Profile): void;
  createNode(typeId?: string): void;
  createRelationship(typeId?: string): void;
  editSelected(): void;
  finishEditing(): Promise<boolean>;
}
export function isModelingCanvas(canvas: DiagramCanvas | undefined): canvas is ModelingCanvas {
  return !!canvas && "modeling" in canvas && canvas.modeling === true;
}
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};
const button = (label: string, run: () => void, title = label) => {
  const result = el("button", "button secondary", label);
  result.type = "button";
  result.title = title;
  result.addEventListener("click", run);
  return result;
};
const field = (label: string, input: HTMLElement) => {
  input.setAttribute("aria-label", label);
  const result = el("label", "modeling-field");
  result.append(el("span", "", label), input);
  return result;
};
const textInput = (value = "") => {
  const result = el("input");
  result.value = value;
  return result;
};
const picker = (options: readonly [string, string][], value?: string) => {
  const result = el("select");
  result.append(...options.map(([id, label]) => new Option(label, id)));
  if (value !== undefined) result.value = value;
  return result;
};
const prettify = (text: string) => text.replaceAll("-", " ");
const roots: Record<ModelingSystem, string> = {
  "use-case": "system-boundary",
  "data-type": "record",
  class: "classifier",
  sequence: "interaction",
  er: "entity",
};

/** A source editor over the same graph identities. Layout is computed and never writes semantic order. */
export function createModelingCanvas(
  baseDiv: string,
  modelId: string,
  viewId: string,
  initialProfile: Profile,
  callbacks: CanvasCallbacks,
  context: ModelingCanvasContext,
): ModelingCanvas {
  const host = document.getElementById(baseDiv)!;
  host.classList.add("modeling-editor");
  let snapshot = context.snapshot,
    profile = initialProfile,
    projection: ViewProjection;
  let renderer: ModelingSystem = "class",
    scene: ModelingScene,
    disposed = false,
    zoom = 1;
  let selected: { id: string; edge: boolean } | undefined,
    scopeId: string | undefined,
    visible: Set<string> | undefined;
  let highlights = new Set<string>(),
    nodeKeys = new Map<string, string>(),
    edgeKeys = new Map<string, string>();
  let modal: HTMLDialogElement | undefined,
    modalPriorFocus: Element | undefined,
    pending: PendingCanvasEdits | undefined,
    rowMode = false,
    initialized = false;
  const header = el("div", "modeling-header"),
    title = el("strong"),
    scope = picker([]);
  scope.setAttribute("aria-label", "Sequence interaction");
  scope.addEventListener("change", () => {
    if (modal) {
      scope.value = scopeId ?? "";
      announce("Finish or cancel the open editor first.");
      return;
    }
    scopeId = scope.value;
    selected = undefined;
    render();
  });
  const diagramButton = button("Diagram", () => {
      rowMode = false;
      render();
    }),
    rowsButton = button("Rows", () => {
      rowMode = true;
      render();
    });
  header.append(
    title,
    scope,
    diagramButton,
    rowsButton,
    button("Fit", fit),
    button("All model ↗", () => {
      if (!modal) context.openGraph(selected && !selected.edge ? selected.id : undefined);
    }),
  );
  const toolbar = el("div", "modeling-toolbar");
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Model editing");
  const addKind = picker([]);
  addKind.setAttribute("aria-label", "Node kind");
  toolbar.append(
    addKind,
    button("Add node", () => openNode(addKind.value)),
    button("Relationship…", () => openLink()),
    button("Edit", editSelected),
    button(
      "↑",
      () => void reorder(-1),
      "Move the selected member earlier in its canonical collection",
    ),
    button(
      "↓",
      () => void reorder(1),
      "Move the selected member later in its canonical collection",
    ),
    button("Include scope", () => void includeScope()),
    button("Remove from view", () => void removeSelection()),
  );
  const specialized = el("div", "modeling-toolbar");
  const viewport = el("div", "modeling-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("aria-label", "Model view");
  const content = el("div", "modeling-content");
  viewport.append(content);
  const status = el("div", "modeling-status");
  status.setAttribute("aria-live", "polite");
  const diagnostics = el("details", "modeling-diagnostics"),
    diagnosticTitle = el("summary"),
    diagnosticBody = el("ul");
  diagnostics.append(diagnosticTitle, diagnosticBody);
  host.replaceChildren(header, toolbar, specialized, viewport, status, diagnostics);
  const newId = () => `n-${createUuid()}`,
    newEdgeId = () => `r-${createUuid()}`;
  function announce(message: string) {
    status.textContent = message;
    callbacks.message(message, "info");
  }
  function currentContext() {
    return createModelingContext(snapshot.document, profile);
  }
  function options(
    items: readonly { id: string; label?: string }[],
    blank?: string,
  ): [string, string][] {
    return [
      ...(blank !== undefined ? [["", blank] as [string, string]] : []),
      ...items.map((item) => [item.id, item.label || item.id] as [string, string]),
    ];
  }
  function accept(next: ModelSnapshot | undefined) {
    if (next && !isOlderSnapshot(next, snapshot)) {
      snapshot = next;
      render();
    }
    return !!next;
  }
  async function submit(operations: Operation[], base = snapshot): Promise<boolean> {
    if (!operations.length) return true;
    try {
      return accept(await context.submit(operations, base));
    } catch (error) {
      context.report(error);
      throw error;
    }
  }
  function decorate() {
    for (const element of content.querySelectorAll<HTMLElement | SVGElement>(
      "[data-entity-id],[data-relationship-id]",
    )) {
      const edge = element.hasAttribute("data-relationship-id"),
        id = element.getAttribute(edge ? "data-relationship-id" : "data-entity-id")!;
      const key = (edge ? edgeKeys : nodeKeys).get(id);
      element.classList.toggle("is-selected", selected?.id === id && selected.edge === edge);
      element.classList.toggle("is-highlighted", !!key && highlights.has(key));
      applySyncMark(
        element,
        (edge ? pending?.marks.relationships.get(id) : pending?.marks.entities.get(id)) ??
          pending?.marks.occurrences.get(viewId)?.get(key?.slice(5) ?? ""),
      );
    }
  }
  function choose(id: string, edge = false, notify = true) {
    selected = { id, edge };
    decorate();
    const key = (edge ? edgeKeys : nodeKeys).get(id);
    if (notify) callbacks.selection(key ? [key] : []);
    const item = edge ? snapshot.document.relationships[id] : snapshot.document.entities[id];
    if (item) status.textContent = `${item.label || id} · ${currentContext().canonical(item)}`;
  }
  function renderRows(entityIds: ReadonlySet<string>, relationshipIds: ReadonlySet<string>) {
    const table = el("table", "modeling-table"),
      head = el("thead"),
      row = el("tr");
    for (const label of ["Object", "Kind", "Owner / endpoints", "Details"])
      row.append(el("th", "", label));
    head.append(row);
    table.append(head);
    const body = el("tbody"),
      ctx = currentContext();
    const sceneNodes = new Map(scene.nodes.map((node) => [node.id, node]));
    const append = (item: Entity | Relationship, edge: boolean, owner: string, detail: string) => {
      const tr = el("tr");
      tr.tabIndex = 0;
      tr.setAttribute(edge ? "data-relationship-id" : "data-entity-id", item.id);
      tr.append(
        el("td", "", item.label || item.id),
        el("td", "", ctx.canonical(item)),
        el("td", "", owner),
        el("td", "", detail),
      );
      body.append(tr);
    };
    for (const item of ctx.nodes)
      if (entityIds.has(item.id)) {
        if (
          renderer === "sequence" &&
          scopeId &&
          sequenceScope(ctx, item.id).root?.id !== scopeId &&
          ctx.canonical(item).startsWith("sequence:")
        )
          continue;
        const parent = ctx.parent(item.id, Object.values(modelingOwnerEdges));
        append(
          snapshot.document.entities[item.id],
          false,
          parent?.label ?? "",
          sceneNodes.get(item.id)?.detail ?? "",
        );
      }
    for (const edge of ctx.edges)
      if (
        relationshipIds.has(edge.id) &&
        !Object.values(modelingOwnerEdges).includes(ctx.canonical(edge))
      ) {
        if (
          renderer === "sequence" &&
          scopeId &&
          ctx.canonical(edge).startsWith("sequence:") &&
          sequenceScope(ctx, edge.sourceId).root?.id !== scopeId
        )
          continue;
        append(
          snapshot.document.relationships[edge.id],
          true,
          `${snapshot.document.entities[edge.sourceId]?.label ?? edge.sourceId} → ${snapshot.document.entities[edge.targetId]?.label ?? edge.targetId}`,
          Object.entries(edge.properties)
            .filter(([key]) => !key.endsWith("Ref"))
            .map(([key, value]) => `${key}: ${value}`)
            .join(" · "),
        );
      }
    table.append(body);
    content.replaceChildren(table);
  }
  function render() {
    if (disposed) return;
    projection = projectView(snapshot.document, profile, viewId);
    const viewType = profile.viewTypes?.find((item) => item.id === projection.viewTypeId);
    if (viewType?.renderer && (MODELING_SYSTEMS as readonly string[]).includes(viewType.renderer))
      renderer = viewType.renderer as ModelingSystem;
    if (!initialized) {
      rowMode = ["dictionary", "contract", "ledger", "keys", "coverage"].includes(
        viewType?.localTypeId ?? viewType?.id?.split(":").at(-1) ?? "",
      );
      initialized = true;
    }
    nodeKeys = new Map(
      Object.values(projection.nodes).map((item) => [item.entityId, `node:${item.id}`]),
    );
    edgeKeys = new Map(
      Object.values(projection.edges).map((item) => [item.relationshipId, `edge:${item.id}`]),
    );
    const entityIds = new Set(
      [...nodeKeys].filter(([, key]) => !visible || visible.has(key)).map(([id]) => id),
    );
    const relationshipIds = new Set(
      [...edgeKeys]
        .filter(([id, key]) => {
          const edge = snapshot.document.relationships[id];
          return (
            (!visible || visible.has(key)) &&
            edge &&
            entityIds.has(edge.sourceId) &&
            entityIds.has(edge.targetId)
          );
        })
        .map(([id]) => id),
    );
    const ctx = currentContext();
    if (renderer === "sequence") {
      const choices = ctx.of("sequence", "interaction").filter((item) => entityIds.has(item.id));
      if (!choices.some((item) => item.id === scopeId)) scopeId = choices[0]?.id;
      scope.replaceChildren(...options(choices).map(([id, label]) => new Option(label, id)));
      scope.value = scopeId ?? "";
    }
    scope.hidden = renderer !== "sequence";
    title.textContent = viewType?.label ?? prettify(renderer);
    const previous = addKind.value;
    const ownTypes = profile.nodeTypes.filter(
      (type) =>
        typeIdentity(profile, type).startsWith(`${renderer}:`) &&
        type.sourceKind !== "dot-local" &&
        allowsNodeType(profile, projection.viewTypeId, type.id),
    );
    addKind.replaceChildren(...ownTypes.map((type) => new Option(type.label, type.id)));
    addKind.value = ownTypes.some((item) => item.id === previous)
      ? previous
      : (ownTypes.find(
          (type) => (type.localTypeId ?? type.id.split(":").at(-1)) === roots[renderer],
        )?.id ??
        ownTypes[0]?.id ??
        "");
    specialized.replaceChildren();
    if (renderer === "sequence")
      specialized.append(
        button("Message…", () => openMessage()),
        button("Fragment…", () => openFragment()),
        button("Order messages…", () => openMessageOrder()),
      );
    if (renderer === "er")
      specialized.append(
        button("Composite key…", () => openKey()),
        button("Foreign key…", () => openForeignKey()),
      );
    scene = buildModelingScene(snapshot.document, profile, {
      renderer,
      entityIds,
      relationshipIds,
      interactionId: scopeId,
    });
    if (rowMode) renderRows(entityIds, relationshipIds);
    else {
      const parsed = new DOMParser().parseFromString(modelingSceneSvg(scene), "image/svg+xml");
      content.replaceChildren(document.importNode(parsed.documentElement, true));
      const svg = content.querySelector("svg");
      if (svg) {
        svg.style.width = `${scene.width * zoom}px`;
        svg.style.height = `${scene.height * zoom}px`;
      }
    }
    diagramButton.setAttribute("aria-pressed", String(!rowMode));
    rowsButton.setAttribute("aria-pressed", String(rowMode));
    const issues = validateModeling(snapshot.document, profile).filter((issue) =>
      issue.elementIds.some((id) => entityIds.has(id) || relationshipIds.has(id)),
    );
    diagnosticTitle.textContent = issues.length
      ? `${issues.length} model diagnostics`
      : "Model checks passed";
    diagnosticBody.replaceChildren(
      ...issues.map((issue) => el("li", `modeling-${issue.severity}`, issue.message)),
    );
    status.textContent = scene.notes[0] ?? "";
    decorate();
    callbacks.rendered(
      snapshot.document.revision,
      snapshot.checksum,
      snapshot.projectionGeneration,
      snapshot.projectionEpoch,
    );
  }
  function restoreDialogFocus() {
    const prior = modalPriorFocus;
    modalPriorFocus = undefined;
    if ((prior instanceof HTMLElement || prior instanceof SVGElement) && prior.isConnected)
      prior.focus({ preventScroll: true });
  }
  function closeDialog() {
    const current = modal;
    modal = undefined;
    current?.close();
    current?.remove();
    restoreDialogFocus();
  }
  function openDialog(
    label: string,
    setup: (body: HTMLElement, base: ModelSnapshot) => () => Operation[],
  ) {
    if (modal) {
      modal.focus();
      return;
    }
    const base = snapshot,
      dialog = el("dialog", "modeling-dialog"),
      form = el("form"),
      body = el("div", "modeling-form-body"),
      error = el("p", "modeling-form-error");
    dialog.setAttribute("aria-label", label);
    const heading = el("h2", "", label),
      actions = el("div", "modeling-dialog-actions");
    const save = button("Save", () => {
        form.requestSubmit();
      }),
      cancel = button("Cancel", closeDialog);
    save.classList.add("primary");
    actions.append(cancel, save);
    form.append(heading, body, error, actions);
    dialog.append(form);
    host.append(dialog);
    modal = dialog;
    let collect: () => Operation[];
    const priorFocus = document.activeElement ?? undefined;
    try {
      collect = setup(body, base);
    } catch (failure) {
      modalPriorFocus = priorFocus;
      closeDialog();
      context.report(failure);
      return;
    }
    modalPriorFocus = priorFocus;
    dialog.addEventListener("close", restoreDialogFocus);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeDialog();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (save.disabled) return;
      void (async () => {
        try {
          save.disabled = true;
          error.textContent = "";
          const operations = collect();
          if (await submit(operations, base)) {
            const shown = new Set(
              Object.values(projectView(snapshot.document, profile, viewId).edges).map(
                (edge) => edge.relationshipId,
              ),
            );
            const hidden = new Set(
              operations
                .flatMap((operation) =>
                  operation.kind === "createRelationship"
                    ? [operation.relationship.id]
                    : operation.kind === "updateRelationship"
                      ? [operation.relationshipId]
                      : [],
                )
                .filter((id) => snapshot.document.relationships[id] && !shown.has(id)),
            );
            closeDialog();
            if (hidden.size)
              announce(
                `Saved. ${hidden.size} ${hidden.size === 1 ? "relationship is" : "relationships are"} retained in the model outside this view. Open All model to inspect them.`,
              );
          }
        } catch (failure) {
          error.textContent = failure instanceof Error ? failure.message : String(failure);
        } finally {
          save.disabled = false;
        }
      })();
    });
    dialog.showModal();
    form.querySelector<HTMLElement>("input,select,textarea")?.focus();
  }
  function propertyFields(
    body: HTMLElement,
    specs: Record<string, PropertySpec> | undefined,
    values: Readonly<Properties>,
    base: ModelSnapshot,
    skipped: readonly string[] = [],
  ) {
    const controls = new Map<string, HTMLInputElement | HTMLSelectElement>();
    const referenceTypes: Record<string, readonly string[]> = {
      subjectRef: [
        "archimate4:applicationComponent",
        "archimate4:node",
        "archimate4:product",
        "dot-local:project",
      ],
      referencedInteractionRef: ["sequence:interaction"],
      sendEventRef: ["sequence:event"],
      receiveEventRef: ["sequence:event"],
      payloadTypeRef: DATA_DEFINITION_IDS,
      signatureRef: ["class:operation"],
      replyToMessageRef: ["sequence:message"],
    };
    const ctx = createModelingContext(base.document, profile);
    for (const [key, spec] of Object.entries(specs ?? {})) {
      if (skipped.includes(key)) continue;
      const value = values[key] ?? spec.default;
      let control: HTMLInputElement | HTMLSelectElement;
      if (spec.type === "enum")
        control = picker(
          [
            ...(spec.required ? [] : [["", "Default"] as [string, string]]),
            ...(spec.options ?? []).map((option) => [option, prettify(option)] as [string, string]),
          ],
          value === undefined ? "" : String(value),
        );
      else if (spec.type === "boolean")
        control = picker(
          [
            ["", "Default"],
            ["true", "Yes"],
            ["false", "No"],
          ],
          value === undefined ? "" : String(value),
        );
      else if (spec.format === "object-reference" && referenceTypes[key]) {
        const edgeRef = key === "replyToMessageRef";
        const items = (edgeRef ? ctx.edges : ctx.nodes).filter((item) =>
          referenceTypes[key].includes(ctx.canonical(item)),
        );
        control = picker(
          [
            ["", "Choose a canonical reference"],
            ...items.map(
              (item) =>
                [modelingReference(profile, item, edgeRef), item.label || item.id] as [
                  string,
                  string,
                ],
            ),
          ],
          typeof value === "string" ? value : "",
        );
        if (
          typeof value === "string" &&
          value &&
          ![...control.options].some((option) => option.value === value)
        )
          control.append(new Option(`Unresolved: ${value}`, value, true, true));
      } else {
        const input = textInput(value === undefined || value === null ? "" : String(value));
        if (spec.type === "number") {
          input.type = "number";
          input.step = spec.integer ? "1" : "any";
          if (spec.minimum !== undefined) input.min = String(spec.minimum);
          if (spec.maximum !== undefined) input.max = String(spec.maximum);
        }
        if (spec.type === "string") {
          if (spec.minLength !== undefined) input.minLength = spec.minLength;
          input.maxLength = spec.maxLength ?? 4096;
        }
        control = input;
      }
      control.required = spec.required === true && spec.default === undefined;
      control.setAttribute("aria-label", spec.label);
      controls.set(key, control);
      body.append(field(spec.label, control));
    }
    return () => {
      const properties: Properties = {},
        unsetProperties: string[] = [];
      for (const [key, control] of controls) {
        const value = control.value,
          spec = specs![key];
        if (value === "") {
          if (Object.hasOwn(values, key)) unsetProperties.push(key);
          continue;
        }
        properties[key] =
          spec.type === "number"
            ? Number(value)
            : spec.type === "boolean"
              ? value === "true"
              : value;
      }
      return { properties, unsetProperties };
    };
  }
  function possibleOwners(typeId: string, canonical: string, base: ModelSnapshot) {
    const ownRelation = modelingOwnerEdges[canonical],
      inverse = canonical === "use-case:use-case";
    if (!ownRelation && !inverse) return [];
    const relation = profile.edgeTypes.find(
      (type) => typeIdentity(profile, type) === (ownRelation ?? "use-case:in-scope"),
    );
    return Object.values(base.document.entities).filter(
      (owner) =>
        relation &&
        (relation.connections
          ? relation.connections.some((pair) =>
              inverse
                ? pair.source === typeId && pair.target === owner.type
                : pair.source === owner.type && pair.target === typeId,
            )
          : inverse
            ? relation.targets.includes(owner.type)
            : relation.sources.includes(owner.type)),
    );
  }
  function openNode(typeId?: string, existingId?: string) {
    const existing = existingId ? snapshot.document.entities[existingId] : undefined;
    const type = profile.nodeTypes.find(
      (item) => item.id === (existing?.type ?? typeId ?? addKind.value),
    );
    if (!type) {
      announce("Select a modeling node kind.");
      return;
    }
    if (!existing && !allowsNodeType(profile, projection.viewTypeId, type.id)) {
      announce("This node type is outside this view. Use All model to create it.");
      return;
    }
    if (type.sourceKind === "dot-local") {
      announce("Edit this native object in Sources; this view retains its identity.");
      return;
    }
    const canonical = typeIdentity(profile, type),
      system = canonical.split(":")[0] as ModelingSystem,
      kind = canonical.slice(system.length + 1);
    if (!(MODELING_SYSTEMS as readonly string[]).includes(system)) {
      announce("Use All model to edit this context object's source.");
      return;
    }
    openDialog(existing ? `Edit ${type.label}` : `Add ${type.label}`, (body, base) => {
      const label = textInput(existing?.label ?? type.label);
      label.required = true;
      label.maxLength = 256;
      body.append(field("Name", label));
      const ctx = createModelingContext(base.document, profile),
        ownRelation = modelingOwnerEdges[canonical],
        parents = possibleOwners(type.id, canonical, base);
      const priorOwner =
        existing && ownRelation
          ? ctx.parent(existing.id, [ownRelation])
          : existing && canonical === "use-case:use-case"
            ? ctx.target(existing.id, "use-case:in-scope")
            : undefined;
      const defaultOwner =
        priorOwner?.id ??
        (selected && !selected.edge && parents.some((parent) => parent.id === selected!.id)
          ? selected.id
          : system === "sequence" && parents.some((parent) => parent.id === scopeId)
            ? scopeId
            : parents[0]?.id);
      const owner = picker(options(parents, "No owner yet"), defaultOwner ?? "");
      if (ownRelation || canonical === "use-case:use-case")
        body.append(field("Canonical owner / scope", owner));
      const slot = modelingTypeSlots[canonical],
        slotType = slot
          ? profile.edgeTypes.find((item) => typeIdentity(profile, item) === slot)
          : undefined;
      const choices = slotType
        ? Object.values(base.document.entities).filter((item) =>
            slotType.targets.includes(item.type),
          )
        : [];
      const typeTarget = picker(
        options(choices, "Type unset"),
        existing && slot ? (ctx.target(existing.id, slot)?.id ?? "") : "",
      );
      if (slot) {
        const notice = el("p", "modeling-help");
        const updateNotice = () => {
          const target = choices.find((item) => item.id === typeTarget.value);
          notice.textContent =
            target &&
            (!allowsNodeType(profile, projection.viewTypeId, target.type) ||
              !allowsEdgeType(profile, projection.viewTypeId, slotType!.id))
              ? "This type reference will be saved in the model. Open All model to see the relationship outside this view."
              : "";
          notice.hidden = !notice.textContent;
        };
        typeTarget.addEventListener("change", updateNotice);
        updateNotice();
        body.append(field("Shared type", typeTarget), notice);
      }
      const properties = propertyFields(
        body,
        type.properties,
        existing?.properties ?? {},
        base,
        existing ? [] : ["ordinal", ...(canonical === "sequence:lifeline" ? ["roleName"] : [])],
      );
      if (system === "sequence")
        body.append(
          el(
            "p",
            "modeling-help",
            "Display order and coordinates are presentation only. Use Order messages to author causality.",
          ),
        );
      return () => {
        const values = properties();
        if (!existing)
          return modelingAddNodeOperations(base.document, profile, {
            id: newId(),
            system,
            kind,
            label: label.value,
            properties: values.properties,
            ownerId: owner.value || undefined,
            typeTargetId: typeTarget.value || undefined,
            viewId,
          });
        const operations: Operation[] = [
          { kind: "updateEntity", entityId: existing.id, label: label.value, ...values },
        ];
        if (ownRelation && owner.value !== (priorOwner?.id ?? "")) {
          const current = ctx.incoming(existing.id, ownRelation)[0];
          if (current && !owner.value)
            operations.push({ kind: "deleteRelationship", relationshipId: current.id });
          else if (current)
            operations.push({
              kind: "updateRelationship",
              relationshipId: current.id,
              sourceId: owner.value,
            });
          else if (owner.value)
            operations.push(
              ...modelingLinkOperations(base.document, profile, {
                id: newEdgeId(),
                type: ownRelation,
                sourceId: owner.value,
                targetId: existing.id,
                viewId,
              }),
            );
          if (owner.value && type.properties?.ordinal)
            operations[0] = {
              ...(operations[0] as Extract<Operation, { kind: "updateEntity" }>),
              properties: {
                ...values.properties,
                ordinal:
                  Math.max(
                    -1,
                    ...ctx
                      .children(owner.value, ownRelation)
                      .filter((item) => item.id !== existing.id)
                      .map((item) => ctx.number(item, "ordinal")),
                  ) + 1,
              },
            };
        }
        if (canonical === "use-case:use-case" && owner.value !== (priorOwner?.id ?? ""))
          operations.push(
            ...modelingSetSlotOperations(base.document, profile, {
              sourceId: existing.id,
              type: "use-case:in-scope",
              targetId: owner.value || undefined,
              relationshipId: newEdgeId(),
              viewId,
            }),
          );
        if (slot)
          operations.push(
            ...modelingSetSlotOperations(base.document, profile, {
              sourceId: existing.id,
              type: slot,
              targetId: typeTarget.value || undefined,
              relationshipId: newEdgeId(),
              viewId,
            }),
          );
        return operations;
      };
    });
  }
  function openLink(typeId?: string, existingId?: string) {
    const existing = existingId ? snapshot.document.relationships[existingId] : undefined;
    const candidate = profile.edgeTypes.find((item) => item.id === (existing?.type ?? typeId));
    if (candidate && !allowsEdgeType(profile, projection.viewTypeId, candidate.id)) {
      announce("This relationship type is outside this view. Use All model to edit it.");
      return;
    }
    if (candidate && typeIdentity(profile, candidate) === "sequence:message") {
      openMessage(existing?.id);
      return;
    }
    const choices = profile.edgeTypes.filter(
      (item) =>
        allowsEdgeType(profile, projection.viewTypeId, item.id) &&
        typeIdentity(profile, item) !== "sequence:message" &&
        (!candidate
          ? item.systemId === renderer ||
            typeIdentity(profile, item).startsWith(`${renderer}:`) ||
            item.universalKind
          : true),
    );
    if (!choices.length) {
      announce(
        "This view has no available relationship types. Use All model to edit source relationships.",
      );
      return;
    }
    openDialog(existing ? "Edit relationship" : "Add relationship", (body, base) => {
      const pointers = projectRelationObjects({
        ...base.document,
        profile,
        requestedRelationshipIds: Object.keys(base.document.relationships),
      }).entities;
      const allNodes = [
        ...Object.values(base.document.entities),
        ...pointers.filter((item) => !base.document.entities[item.id]),
      ].filter((item) => allowsNodeType(profile, projection.viewTypeId, item.type));
      const types = picker(
        choices.map((type) => [type.id, type.label]),
        candidate?.id,
      );
      if (existing) types.disabled = true;
      const source = picker([]),
        target = picker([]),
        label = textInput(existing?.label ?? ""),
        propertyBody = el("div");
      body.append(
        field("Relation", types),
        field("Source", source),
        field("Target", target),
        field("Label", label),
        propertyBody,
      );
      let properties: ReturnType<typeof propertyFields>;
      function endpoints() {
        const type = profile.edgeTypes.find((type) => type.id === types.value)!;
        const previous = target.value;
        const sourceNode = allNodes.find((item) => item.id === source.value);
        const targets = allNodes.filter(
          (node) =>
            type.targets.includes(node.type) &&
            (!sourceNode ||
              !type.connections ||
              type.connections.some(
                (pair) => pair.source === sourceNode.type && pair.target === node.type,
              )) &&
            (type.allowSelf || node.id !== source.value),
        );
        target.replaceChildren(...options(targets).map(([id, label]) => new Option(label, id)));
        if (targets.some((item) => item.id === previous)) target.value = previous;
      }
      function change() {
        const type = profile.edgeTypes.find((type) => type.id === types.value);
        if (!type) return;
        const sources = allNodes.filter((node) => type.sources.includes(node.type));
        source.replaceChildren(...options(sources).map(([id, label]) => new Option(label, id)));
        source.value =
          existing?.sourceId ??
          (selected && !selected.edge && sources.some((item) => item.id === selected!.id)
            ? selected.id
            : (sources[0]?.id ?? ""));
        endpoints();
        if (existing) target.value = existing.targetId;
        propertyBody.replaceChildren();
        properties = propertyFields(
          propertyBody,
          type.properties,
          existing?.properties ?? {},
          base,
        );
      }
      types.addEventListener("change", change);
      source.addEventListener("change", endpoints);
      change();
      return () => {
        const type = profile.edgeTypes.find((type) => type.id === types.value);
        if (!type || !source.value || !target.value)
          throw new Error("Choose both valid endpoints.");
        const values = properties();
        return existing
          ? modelingUpdateLinkOperations(base.document, profile, {
              relationshipId: existing.id,
              sourceId: source.value,
              targetId: target.value,
              label: label.value || null,
              ...values,
              viewId,
            })
          : modelingLinkOperations(base.document, profile, {
              id: newEdgeId(),
              type: typeIdentity(profile, type),
              sourceId: source.value,
              targetId: target.value,
              label: label.value || undefined,
              properties: values.properties,
              viewId,
            });
      };
    });
  }
  function openMessage(existingId?: string) {
    const existing = existingId ? snapshot.document.relationships[existingId] : undefined;
    openDialog(existing ? "Edit message" : "Add message", (body, base) => {
      const ctx = createModelingContext(base.document, profile),
        lifelines = ctx
          .of("sequence", "lifeline")
          .filter((item) => !scopeId || sequenceScope(ctx, item.id).root?.id === scopeId);
      const source = picker(
        options(lifelines),
        existing?.sourceId ?? (selected && !selected.edge ? selected.id : lifelines[0]?.id),
      );
      const target = picker(
        options(lifelines),
        existing?.targetId ?? lifelines[1]?.id ?? lifelines[0]?.id,
      );
      const owners = ctx
        .of("sequence")
        .filter(
          (item) =>
            ["sequence:interaction", "sequence:operand"].includes(ctx.canonical(item)) &&
            (!scopeId || sequenceScope(ctx, item.id).root?.id === scopeId),
        );
      const owner = picker(options(owners), scopeId),
        label = textInput(existing?.label ?? "Message");
      label.required = true;
      body.append(
        field("Message", label),
        field("Sender role", source),
        field("Receiver role", target),
      );
      if (!existing) body.append(field("Interaction / operand scope", owner));
      const type = profile.edgeTypes.find(
        (item) => typeIdentity(profile, item) === "sequence:message",
      );
      const fields = propertyFields(body, type?.properties, existing?.properties ?? {}, base, [
        "sendEventRef",
        "receiveEventRef",
      ]);
      const messages = ctx
        .rels("sequence", "message")
        .filter((item) => !scopeId || sequenceScope(ctx, item.sourceId).root?.id === scopeId);
      const after = picker(options(messages, "No additional ordering"));
      if (!existing) body.append(field("After message (adds explicit causal order)", after));
      body.append(
        el(
          "p",
          "modeling-help",
          "One message edge owns its meaning. Send and receive events retain their own stable identities.",
        ),
      );
      return () => {
        const values = fields();
        if (!source.value || !target.value)
          throw new Error("Create lifeline roles in the interaction first.");
        if (!existing) {
          const refId = (key: string) => {
            const value = values.properties[key];
            const items = key === "replyToMessageRef" ? ctx.edges : ctx.nodes;
            return items.find(
              (item) => modelingReference(profile, item, key === "replyToMessageRef") === value,
            )?.id;
          };
          return sequenceCreateMessageOperations(base.document, profile, {
            id: newEdgeId(),
            label: label.value,
            sourceId: source.value,
            targetId: target.value,
            ownerId: owner.value,
            messageKind: values.properties.messageKind as
              | "sync-call"
              | "async-call"
              | "async-signal"
              | "reply"
              | undefined,
            payloadTypeId: refId("payloadTypeRef"),
            signatureId: refId("signatureRef"),
            replyToMessageId: refId("replyToMessageRef"),
            afterMessageId: after.value || undefined,
            viewId,
          });
        }
        const operations: Operation[] = [
          {
            kind: "updateRelationship",
            relationshipId: existing.id,
            sourceId: source.value,
            targetId: target.value,
            label: label.value,
            ...values,
          },
        ];
        for (const [key, roleId] of [
          ["sendEventRef", source.value],
          ["receiveEventRef", target.value],
        ]) {
          const event = ctx.reference(existing, key, ["sequence:event"]);
          if (!event)
            throw new Error("Repair the canonical event reference before editing endpoints.");
          operations.push(
            ...modelingSetSlotOperations(base.document, profile, {
              sourceId: event.id,
              type: "sequence:on-lifeline",
              targetId: roleId,
              relationshipId: newEdgeId(),
              viewId,
            }),
          );
        }
        return operations;
      };
    });
  }
  function openFragment() {
    openDialog("Add fragment with operands", (body, base) => {
      const ctx = createModelingContext(base.document, profile),
        owners = ctx
          .of("sequence")
          .filter(
            (item) =>
              ["sequence:interaction", "sequence:operand"].includes(ctx.canonical(item)) &&
              (!scopeId || sequenceScope(ctx, item.id).root?.id === scopeId),
          );
      const owner = picker(
        options(owners),
        selected && !selected.edge && owners.some((item) => item.id === selected!.id)
          ? selected.id
          : scopeId,
      );
      const label = textInput("Fragment"),
        operator = picker(["alt", "opt", "loop", "par", "critical", "ref"].map((id) => [id, id]));
      const reference = picker(options(ctx.of("sequence", "interaction"), "No reference"));
      body.append(
        field("Name", label),
        field("Owner", owner),
        field("Operator", operator),
        field("Referenced interaction (ref only)", reference),
      );
      return () =>
        sequenceCreateFragmentOperations(base.document, profile, {
          id: newId(),
          label: label.value,
          ownerId: owner.value,
          operator: operator.value as "alt" | "opt" | "loop" | "par" | "critical" | "ref",
          referencedInteractionId:
            operator.value === "ref" ? reference.value || undefined : undefined,
          viewId,
        });
    });
  }
  function openMessageOrder() {
    openDialog("Author message order", (body, base) => {
      const ctx = createModelingContext(base.document, profile),
        messages = ctx
          .rels("sequence", "message")
          .filter((item) => !scopeId || sequenceScope(ctx, item.sourceId).root?.id === scopeId);
      const before = picker(options(messages), selected?.edge ? selected.id : undefined),
        after = picker(options(messages), messages[1]?.id);
      body.append(
        field("Complete this message first", before),
        field("Then send this message", after),
        el(
          "p",
          "modeling-help",
          "Adds a source-owned precedes relation. Existing concurrency and unrelated constraints remain intact. Remove or edit a conflicting order relation in Rows first.",
        ),
      );
      return () =>
        sequenceOrderMessagesOperations(base.document, profile, {
          beforeId: before.value,
          afterId: after.value,
          relationshipId: newEdgeId(),
          viewId,
        });
    });
  }
  function openKey() {
    openDialog("Create ordered key", (body, base) => {
      const ctx = createModelingContext(base.document, profile),
        entities = ctx.of("er", "entity"),
        owner = picker(
          options(entities),
          selected && !selected.edge ? selected.id : entities[0]?.id,
        );
      const label = textInput("Key"),
        kind = picker([
          ["candidate", "Candidate"],
          ["primary", "Primary"],
          ["unique", "Unique"],
        ]);
      const rows = el("div"),
        members: HTMLSelectElement[] = [],
        positionRows: HTMLElement[] = [];
      const renumberPositions = () => {
        positionRows.forEach((row, index) => {
          const caption = row.querySelector("span");
          if (caption) caption.textContent = `Position ${index + 1}`;
          const remove = row.querySelector<HTMLButtonElement>(
            'button[aria-label^="Remove key position"]',
          );
          if (remove) {
            const text = `Remove key position ${index + 1}`;
            remove.setAttribute("aria-label", text);
            remove.title = text;
          }
        });
      };
      const addPosition = iconButton(
        button("Add key position", () => add()),
        "Add key position",
        plusIcon(),
      );
      function add() {
        const select = picker(options(ctx.children(owner.value, "er:owns-attribute")));
        members.push(select);
        const row = el("div", "modeling-key-position");
        row.append(
          field(`Position ${members.length}`, select),
          iconButton(
            button(`Remove key position ${members.length}`, () => {
              const index = members.indexOf(select);
              members.splice(index, 1);
              positionRows.splice(index, 1);
              row.remove();
              renumberPositions();
              (members[index] ?? members[index - 1] ?? addPosition)?.focus();
            }),
            `Remove key position ${members.length}`,
            trashIcon(),
          ),
        );
        positionRows.push(row);
        rows.append(row);
        renumberPositions();
        select.focus();
      }
      owner.addEventListener("change", () => {
        members.length = 0;
        positionRows.length = 0;
        rows.replaceChildren();
        add();
      });
      body.append(
        field("Entity", owner),
        field("Key name", label),
        field("Kind", kind),
        rows,
        addPosition,
      );
      add();
      return () =>
        erCreateKeyOperations(base.document, profile, {
          id: newId(),
          label: label.value,
          ownerId: owner.value,
          kind: kind.value as "candidate" | "primary" | "unique",
          attributeIds: members.map((input) => input.value),
          viewId,
        });
    });
  }
  function openForeignKey() {
    openDialog("Create ordered foreign key", (body, base) => {
      const ctx = createModelingContext(base.document, profile),
        entities = ctx.of("er", "entity"),
        keys = ctx.of("er", "key");
      const owner = picker(
          options(entities),
          selected && !selected.edge ? selected.id : entities[0]?.id,
        ),
        key = picker(options(keys)),
        label = textInput("Foreign key"),
        mappings = el("div");
      const sources: HTMLSelectElement[] = [];
      function rebuild() {
        sources.length = 0;
        mappings.replaceChildren();
        const members = ctx
          .children(key.value, "er:has-key-member")
          .sort((a, b) => ctx.number(a, "ordinal") - ctx.number(b, "ordinal"));
        for (const member of members) {
          const input = picker(options(ctx.children(owner.value, "er:owns-attribute")));
          sources.push(input);
          mappings.append(
            field(
              `Source → ${ctx.target(member.id, "er:key-member-attribute")?.label ?? member.label}`,
              input,
            ),
          );
        }
      }
      owner.addEventListener("change", rebuild);
      key.addEventListener("change", rebuild);
      body.append(
        field("Source entity", owner),
        field("Foreign-key name", label),
        field("Referenced key", key),
        mappings,
      );
      rebuild();
      return () =>
        erCreateForeignKeyOperations(base.document, profile, {
          id: newId(),
          label: label.value,
          ownerId: owner.value,
          targetKeyId: key.value,
          sourceAttributeIds: sources.map((input) => input.value),
          viewId,
        });
    });
  }
  function editSelected() {
    if (!selected) {
      announce("Select a node, compartment row, or relationship first.");
      return;
    }
    if (selected.edge) openLink(undefined, selected.id);
    else openNode(undefined, selected.id);
  }
  async function reorder(direction: number) {
    if (!selected || selected.edge || modal) return;
    try {
      const ctx = currentContext(),
        item = snapshot.document.entities[selected.id],
        kind = item && ctx.canonical(item),
        relation = kind && modelingOwnerEdges[kind];
      if (
        !item ||
        !relation ||
        !profile.nodeTypes.find((type) => type.id === item.type)?.properties?.ordinal
      ) {
        announce("Select an ordered member. Message causality uses Order messages.");
        return;
      }
      const owner = ctx.parent(item.id, [relation]);
      if (!owner) return;
      const siblings = ctx
        .children(owner.id, relation)
        .sort((a, b) => ctx.number(a, "ordinal") - ctx.number(b, "ordinal"))
        .map((item) => item.id);
      const index = siblings.indexOf(item.id),
        target = index + direction;
      if (target < 0 || target >= siblings.length) return;
      [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
      await submit(
        modelingReorderMembersOperations(snapshot.document, profile, {
          ownerId: owner.id,
          relation,
          memberIds: siblings,
        }),
      );
    } catch (error) {
      announce(error instanceof Error ? error.message : String(error));
    }
  }
  async function includeScope() {
    if (!selected || selected.edge || modal) {
      announce("Select the owner whose canonical members should be included.");
      return;
    }
    try {
      await submit(modelingIncludeScopeOperations(snapshot.document, profile, selected.id, viewId));
    } catch (error) {
      announce(String(error));
    }
  }
  async function removeSelection(keys?: string[]) {
    if (modal) return;
    const ids =
      keys ??
      (selected ? [(selected.edge ? edgeKeys : nodeKeys).get(selected.id)!].filter(Boolean) : []);
    try {
      await submit(
        planningRemoveViewObjectsOperations(snapshot.document, viewId, {
          occurrenceIds: ids.map((id) => id.replace(/^(node|edge):/, "")),
        }),
      );
      selected = undefined;
      callbacks.selection([]);
    } catch (error) {
      announce(error instanceof Error ? error.message : String(error));
    }
  }
  function fit() {
    if (!scene || rowMode) return;
    zoom = Math.max(0.15, Math.min(1.5, (viewport.clientWidth - 24) / scene.width));
    render();
    callbacks.zoom(zoom);
  }
  content.addEventListener("click", (event) => {
    const target = (event.target as Element).closest("[data-entity-id],[data-relationship-id]");
    if (target)
      choose(
        target.getAttribute("data-entity-id") ?? target.getAttribute("data-relationship-id")!,
        target.hasAttribute("data-relationship-id"),
      );
  });
  content.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const target = (event.target as Element).closest("[data-entity-id],[data-relationship-id]");
    if (target) {
      choose(
        target.getAttribute("data-entity-id") ?? target.getAttribute("data-relationship-id")!,
        target.hasAttribute("data-relationship-id"),
      );
      editSelected();
    }
  });
  viewport.addEventListener("keydown", (event) => {
    if (event.isComposing || (event.target as HTMLElement).closest("input,select,textarea")) return;
    const target = (event.target as Element).closest("[data-entity-id],[data-relationship-id]");
    if (event.key === "Enter" && target) {
      event.preventDefault();
      choose(
        target.getAttribute("data-entity-id") ?? target.getAttribute("data-relationship-id")!,
        target.hasAttribute("data-relationship-id"),
      );
      editSelected();
    } else if (event.key === "F2") {
      event.preventDefault();
      editSelected();
    } else if (event.key === "Delete") {
      event.preventDefault();
      void removeSelection();
    }
  });
  return {
    modeling: true,
    async load() {
      render();
    },
    update(next, nextProfile) {
      if (
        disposed ||
        next.document.id !== modelId ||
        isOlderSnapshot(next, snapshot) ||
        (initialized && next === snapshot && nextProfile === profile)
      )
        return;
      snapshot = next;
      profile = nextProfile;
      render();
    },
    setPendingEdits(state) {
      pending = state;
      decorate();
    },
    createNode: (typeId) => openNode(typeId),
    createRelationship: (typeId) => openLink(typeId),
    editSelected,
    async finishEditing() {
      if (!modal) return true;
      announce("Save or cancel the open editor before switching views.");
      modal.focus();
      return false;
    },
    async dispatch(action) {
      const value = action as unknown as { kind: string; elementIds?: string[] };
      if (value.kind === "deleteElement") await removeSelection(value.elementIds);
      else callbacks.toolReset();
    },
    async select(ids, options) {
      const key = ids[0],
        edge = key?.startsWith("edge:") === true;
      const occurrenceId = key?.slice(key.indexOf(":") + 1);
      const id = occurrenceId
        ? edge
          ? projection.edges[occurrenceId]?.relationshipId
          : projection.nodes[occurrenceId]?.entityId
        : undefined;
      if (!id) {
        selected = undefined;
        decorate();
        status.textContent = "";
        callbacks.selection([]);
        return;
      }
      if (renderer === "sequence") {
        const item = edge ? snapshot.document.relationships[id] : snapshot.document.entities[id];
        if (item) {
          scopeId =
            sequenceScope(currentContext(), edge ? (item as Relationship).sourceId : id).root?.id ??
            scopeId;
          render();
        }
      }
      choose(id, edge);
      if (options?.center)
        for (const element of content.querySelectorAll("[data-entity-id],[data-relationship-id]"))
          if (element.getAttribute(edge ? "data-relationship-id" : "data-entity-id") === id) {
            element.scrollIntoView({ block: "center", inline: "center" });
            break;
          }
    },
    setHighlights(ids) {
      highlights = new Set(ids);
      decorate();
    },
    async setVisibility(ids) {
      const next = ids ? new Set(ids) : undefined;
      if (
        next === visible ||
        (next && visible && next.size === visible.size && [...next].every((id) => visible!.has(id)))
      )
        return;
      visible = next;
      render();
    },
    zoom(multiplier) {
      zoom = Math.max(0.15, Math.min(3, zoom * multiplier));
      render();
      callbacks.zoom(zoom);
    },
    fit,
    center() {
      return {
        x: (viewport.scrollLeft + viewport.clientWidth / 2) / zoom,
        y: (viewport.scrollTop + viewport.clientHeight / 2) / zoom,
      };
    },
    position(event) {
      const box = viewport.getBoundingClientRect();
      return {
        x: (event.clientX - box.left + viewport.scrollLeft) / zoom,
        y: (event.clientY - box.top + viewport.scrollTop) / zoom,
      };
    },
    previewLink() {
      return [];
    },
    gestureState() {
      return "idle";
    },
    cancelGesture() {
      return false;
    },
    startAutoConnect() {
      openLink();
      return false;
    },
    refreshGrid() {},
    async refreshDetails() {
      render();
    },
    async refreshPresentation() {
      render();
    },
    deleteSelectedBend() {
      return false;
    },
    async previewLayout() {},
    async bufferLayout() {},
    async clearLayoutPreview() {},
    async flushGeometry() {
      return true;
    },
    geometryVersion(value) {
      return value.checksum === snapshot.checksum ? snapshotVersion(snapshot) : value;
    },
    async dispose() {
      disposed = true;
      closeDialog();
      context.idle?.dispose();
      host.replaceChildren();
      host.classList.remove("modeling-editor");
    },
  };
}
