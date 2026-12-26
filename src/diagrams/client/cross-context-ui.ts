import { canonicalObjectType } from "../../subsystems/domain-objects/storage.ts";
import type { ModelSnapshot, Operation, Profile, Properties } from "../contracts.js";
import type { SourceMutationResult, SourceObject } from "../dot-local/storage-contracts.js";
import { relationObjectSourceId } from "../relation-object-identity.js";
import { viewReferenceAddress } from "../view-references.js";
import { createUuid } from "./id.js";
import { enhanceSearchableSelect } from "./searchable-select.js";

export interface CrossContextUI {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  selected(): string[];
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  api<T>(url: string, method?: "GET" | "PUT", body?: unknown): Promise<T>;
  changed(snapshot: ModelSnapshot): Promise<void>;
  report(error: unknown): void;
}
/** Same-source intent authoring and explicit bridges share one identity-aware picker. */
export function openCrossContext(context: CrossContextUI): void {
  const base = context.snapshot(),
    profile = context.profile();
  if (!base || !profile) return;
  const trigger = document.activeElement;
  const selected = context.selected(),
    all = Object.values(base.document.entities),
    large = all.length > 2000;
  const dialog = document.createElement("dialog");
  dialog.className = "cross-context-dialog";
  dialog.setAttribute("aria-label", "Link design context");
  dialog.style.cssText =
    "width:min(680px,calc(100vw - 32px));max-width:calc(100vw - 32px);max-height:90vh;padding:0;overflow:auto";
  const form = document.createElement("form");
  form.method = "dialog";
  form.style.cssText =
    "display:grid;gap:12px;min-width:0;width:100%;box-sizing:border-box;padding:24px";
  const heading = document.createElement("h2");
  heading.textContent = "Link design context";
  const description = document.createElement("p");
  description.textContent =
    "Choose canonical objects and an explicit meaning. Work intent is saved on the native work item. Context links do not complete work, expand task scope, or change schedules.";
  const source = document.createElement("select"),
    target = document.createElement("select"),
    relation = document.createElement("select");
  const label = (title: string, input: HTMLElement) => {
    const label = document.createElement("label");
    label.textContent = title;
    label.style.display = "grid";
    label.style.gap = "6px";
    label.style.minWidth = "0";
    input.setAttribute("aria-label", title);
    input.style.minWidth = "0";
    input.style.width = "100%";
    label.append(input);
    return label;
  };
  const option = (id: string, text: string) => new Option(text, id);
  const typeLabel = (typeId: string) =>
    profile.nodeTypes.find((type) => type.id === typeId)?.label ?? typeId;
  let matchLimit = 200;
  const matchesFor = (query: string) => {
    const needle = query.trim().toLowerCase();
    const matched =
      !large || !needle
        ? all
        : all.filter((node) =>
            `${node.label} ${node.id} ${typeLabel(node.type)}`.toLowerCase().includes(needle),
          );
    const bounded = matched.slice(0, large ? matchLimit : matched.length);
    const pinned = all.filter((node) => selected.includes(node.id));
    const seen = new Set(bounded.map((node) => node.id));
    return {
      nodes: [...pinned.filter((node) => !seen.has(node.id)), ...bounded],
      total: matched.length,
    };
  };
  const moreMatches = document.createElement("button");
  moreMatches.type = "button";
  moreMatches.textContent = "Show more matches";
  moreMatches.className = "button secondary compact";
  const filterInput = document.createElement("input");
  filterInput.type = "search";
  filterInput.placeholder = "Filter objects by label, ID, or type…";
  filterInput.autocomplete = "off";
  const fillOptions = (query: string) => {
    const { nodes: matched, total } = matchesFor(query);
    const sourceValue = source.value,
      targetValue = target.value;
    source.replaceChildren();
    target.replaceChildren();
    for (const node of matched) {
      const text = `${node.label} · ${typeLabel(node.type)}`;
      source.add(option(node.id, text));
      target.add(option(node.id, text));
    }
    if (sourceValue && [...source.options].some((entry) => entry.value === sourceValue))
      source.value = sourceValue;
    if (targetValue && [...target.options].some((entry) => entry.value === targetValue))
      target.value = targetValue;
    moreMatches.hidden = !large || total <= matchLimit;
    if (!moreMatches.hidden)
      moreMatches.textContent = `Show more matches (${matched.length} of ${total})`;
  };
  moreMatches.onclick = () => {
    matchLimit += 200;
    fillOptions(filterInput.value);
  };
  filterInput.addEventListener("input", () => {
    matchLimit = 200;
    fillOptions(filterInput.value);
    refresh();
  });
  fillOptions("");
  if (selected[0]) source.value = selected[0];
  if (selected[1]) target.value = selected[1];
  const rationale = document.createElement("textarea");
  rationale.maxLength = 4096;
  rationale.rows = 3;
  const rationaleLabel = label("Rationale", rationale);
  const mode = document.createElement("select");
  mode.add(option("live", "Live context"));
  mode.add(option("pinned", "Pin the current target revision"));
  const bindingNote = document.createElement("p");
  bindingNote.id = `binding-note-${createUuid()}`;
  bindingNote.hidden = true;
  bindingNote.textContent =
    "All model is automatic and always uses live context. Save a named view to pin a stable view revision.";
  mode.setAttribute("aria-describedby", bindingNote.id);
  const expected = document.createElement("input");
  expected.placeholder = "Optional qualified view type, e.g. bpmn:process";
  const share = document.createElement("input");
  share.type = "number";
  share.min = "0";
  share.max = "1";
  share.step = "any";
  share.value = "1";
  const shareLabel = label("Allocation share (0 to 1)", share);
  shareLabel.hidden = true;
  const error = document.createElement("p");
  error.setAttribute("role", "alert");
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "button primary";
  save.textContent = "Save link";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "button secondary";
  cancel.textContent = "Cancel";
  cancel.onclick = () => dialog.close();
  const refresh = () => {
    const from = base.document.entities[source.value],
      to = base.document.entities[target.value];
    relation.replaceChildren();
    if (!from || !to) return;
    const nativeWork = from.properties.sourceType === "work_item",
      view = profile.nodeTypes.find((type) => type.id === to.type)?.special === "view";
    for (const type of profile.edgeTypes.filter(
      (type) =>
        type.systemId === "integration" &&
        type.sources.includes(from.type) &&
        type.targets.includes(to.type),
    )) {
      if (
        type.sourceKind === "dot-local" &&
        !["implements", "investigates", "verifies", "constrains"].includes(type.localTypeId ?? "")
      )
        continue;
      if (type.sourceKind === "dot-local" && !nativeWork) continue;
      if (
        type.sourceKind === "dot-local" &&
        view &&
        !["investigates", "constrains"].includes(type.localTypeId ?? "")
      )
        continue;
      relation.add(
        option(type.id, `${type.label}${type.sourceKind === "dot-local" ? " · work intent" : ""}`),
      );
    }
    mode.disabled = !view;
    expected.disabled = !view;
    save.disabled = from.id === to.id || !relation.options.length;
    refreshMeaning();
  };
  const refreshMeaning = () => {
    const type = profile.edgeTypes.find((type) => type.id === relation.value),
      allocation = type?.localTypeId === "allocated-to";
    shareLabel.hidden = !allocation;
    share.required = allocation;
    const native = type?.sourceKind === "dot-local",
      to = base.document.entities[target.value];
    rationale.disabled = native;
    rationaleLabel.hidden = native;
    const bindsView =
      profile.nodeTypes.find((type) => type.id === to?.type)?.special === "view" &&
      (native || ["uses-design-view", "documented-by"].includes(type?.localTypeId ?? ""));
    const automatic = !!to && viewReferenceAddress(to, base.document.id)?.viewId === "@all";
    if (bindsView && automatic) mode.value = "live";
    mode.options[1]!.disabled = automatic;
    mode.disabled = !bindsView || automatic;
    expected.disabled = !bindsView;
    bindingNote.hidden = !bindsView || !automatic;
  };
  relation.onchange = refreshMeaning;
  source.onchange = refresh;
  target.onchange = refresh;
  refresh();
  form.append(
    heading,
    description,
    ...(large ? [label("Filter objects", filterInput), moreMatches] : []),
    label("From", source),
    label("Meaning", relation),
    label("To", target),
    rationaleLabel,
    shareLabel,
    label("View binding", mode),
    bindingNote,
    label("Expected view type", expected),
    error,
    save,
    cancel,
  );
  if (large) {
    const note = document.createElement("p");
    note.textContent =
      "This model is large. Use the filter to narrow the object lists; your selected objects stay available.";
    form.prepend(note);
  }
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener(
    "close",
    () => {
      dialog.remove();
      if ((trigger instanceof HTMLElement || trigger instanceof SVGElement) && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    },
    { once: true },
  );
  dialog.showModal();
  enhanceSearchableSelect(source);
  enhanceSearchableSelect(target);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      save.disabled = true;
      error.textContent = "";
      try {
        if (context.snapshot()?.checksum !== base.checksum)
          throw new Error("The model changed. Reopen this dialog against the current sources.");
        const from = base.document.entities[source.value],
          to = base.document.entities[target.value],
          type = profile.edgeTypes.find((type) => type.id === relation.value);
        if (!from || !to || !type) throw new Error("Choose both endpoints and a meaning.");
        const address = viewReferenceAddress(to, base.document.id),
          isView = profile.nodeTypes.find((type) => type.id === to.type)?.special === "view";
        let targetAddress: { type: string; id: string; modelId?: string };
        const backing = relationObjectSourceId(to),
          edge = backing ? base.document.relationships[backing] : undefined;
        if (isView && address)
          targetAddress = { type: "view", id: address.viewId, modelId: address.modelId };
        else if (edge)
          targetAddress = {
            type: `edge:${canonicalObjectType("relationship", edge, profile)}`,
            id: edge.id,
            modelId: base.document.id,
          };
        else if (
          typeof to.properties.sourceType === "string" &&
          typeof to.properties.sourceId === "string"
        )
          targetAddress = { type: to.properties.sourceType, id: to.properties.sourceId };
        else
          targetAddress = {
            type: `node:${canonicalObjectType("entity", to, profile)}`,
            id: to.id,
            modelId: base.document.id,
          };
        let targetChecksum: string | undefined;
        const bindsView =
          isView &&
          (type.sourceKind === "dot-local" ||
            ["uses-design-view", "documented-by"].includes(type.localTypeId ?? ""));
        const bindingMode = targetAddress.id === "@all" ? "live" : mode.value;
        if (bindsView && bindingMode === "pinned") {
          const observed = await context.api<SourceObject>(
            `/api/storages/${encodeURIComponent(targetAddress.modelId!)}/sources/view/${encodeURIComponent(targetAddress.id)}`,
          );
          if (observed.partial)
            throw new Error(
              "The target view is incomplete. Repair it before pinning this binding.",
            );
          targetChecksum = observed.checksum;
        }
        if (type.sourceKind === "dot-local") {
          if (
            from.properties.sourceType !== "work_item" ||
            typeof from.properties.sourceId !== "string"
          )
            throw new Error("Use a canonical work item for work intent.");
          const path = `/api/storages/${encodeURIComponent(base.document.id)}/sources/work_item/${encodeURIComponent(from.properties.sourceId)}`;
          const source = await context.api<SourceObject>(path);
          if (source.partial || source.checksum !== from.properties.sourceChecksum)
            throw new Error("The work source changed or is partial. Reload before linking.");
          const refs = Array.isArray(source.object.intentRefs) ? source.object.intentRefs : [];
          const ref = {
            id: `intent-${createUuid()}`,
            role: type.localTypeId,
            target: targetAddress,
            ...(targetChecksum ? { expectedChecksum: targetChecksum } : {}),
            ...(isView
              ? {
                  binding: {
                    mode: bindingMode,
                    ...(expected.value.trim() ? { expectedViewTypeId: expected.value.trim() } : {}),
                  },
                }
              : {}),
          };
          const result = await context.api<SourceMutationResult>(path, "PUT", {
            object: { ...source.object, intentRefs: [...refs, ref] },
            body: source.body,
            expectedChecksum: source.checksum,
          });
          if (!result.snapshot)
            throw new Error(
              "The work source was saved, but its projection needs repair. Reload source diagnostics before retrying.",
            );
          await context.changed(result.snapshot);
        } else {
          const properties: Properties = {
            reviewState: "proposed",
            ...(rationale.value.trim() ? { rationale: rationale.value.trim() } : {}),
          };
          if (type.localTypeId === "allocated-to") {
            const fraction = Number(share.value);
            if (!share.value.trim() || !Number.isFinite(fraction) || fraction < 0 || fraction > 1)
              throw new Error("Supply an allocation share from 0 to 1.");
            properties.share = fraction;
          }
          if (isView && ["uses-design-view", "documented-by"].includes(type.localTypeId ?? ""))
            Object.assign(properties, {
              bindingMode,
              ...(targetChecksum ? { expectedChecksum: targetChecksum } : {}),
              ...(expected.value.trim() ? { expectedViewTypeId: expected.value.trim() } : {}),
            });
          const next = await context.submit(
            [
              {
                kind: "createRelationship",
                relationship: {
                  id: `link-${createUuid()}`,
                  type: type.id,
                  sourceId: from.id,
                  targetId: to.id,
                  properties,
                },
              },
            ],
            base,
          );
          if (!next)
            throw new Error(
              "The link was not saved. Resolve the reported source or validation error.",
            );
        }
        dialog.close();
      } catch (reason) {
        error.textContent = reason instanceof Error ? reason.message : String(reason);
        context.report(reason);
        save.disabled = false;
      }
    })();
  });
}
