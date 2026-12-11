import { poolMemberships } from "../../subsystems/bpmn/membership.ts";
import { type ContainerEditPlan, planContainerEdit } from "../container-editing.js";
import { containerFacts, isContainerType } from "../container-presentation.js";
import type { DiagramView, ModelSnapshot, Profile } from "../contracts.js";
import { createUuid } from "./id.js";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};
export function chooseContainerEdit(
  snapshot: ModelSnapshot,
  profile: Profile,
  view: DiagramView,
  options: { containerOccurrenceId?: string; memberOccurrenceIds?: string[]; remove?: boolean },
): Promise<ContainerEditPlan | undefined> {
  const dialog = element("dialog"),
    title = element(
      "h2",
      options.remove
        ? "Remove membership…"
        : options.containerOccurrenceId
          ? "Add members…"
          : "Move to group or pool…",
    );
  const targetLabel = element("label", "Group / Pool"),
    target = element("select");
  target.setAttribute("aria-label", "Group / Pool");
  const memberLabel = element("label", "Members in this view"),
    members = element("select");
  members.multiple = true;
  members.size = 8;
  members.setAttribute("aria-label", "Members in this view");
  const help = element(
    "p",
    "BPMN members use their source scope. Other objects use explicit context membership. Overlap alone changes neither.",
  );
  help.className = "form-help";
  const preview = element("p");
  preview.setAttribute("role", "status");
  preview.style.whiteSpace = "pre-wrap";
  const actions = element("div");
  actions.className = "dialog-actions";
  const cancel = element("button", "Cancel");
  cancel.type = "button";
  cancel.className = "button secondary";
  const apply = element("button", "Apply membership");
  apply.type = "button";
  apply.className = "button primary";
  for (const node of Object.values(view.nodes)) {
    const object = snapshot.document.entities[node.entityId],
      type = profile.nodeTypes.find((type) => type.id === object?.type);
    if (object && isContainerType(type, profile.id)) {
      const option = element("option", object.label);
      option.value = node.id;
      target.append(option);
    }
  }
  if (options.containerOccurrenceId) {
    target.value = options.containerOccurrenceId;
    target.disabled = true;
  }
  const facts = containerFacts(snapshot.document, profile);
  for (const node of Object.values(view.nodes)) {
    const object = snapshot.document.entities[node.entityId];
    if (!object || node.id === options.containerOccurrenceId) continue;
    if (
      options.remove &&
      options.containerOccurrenceId &&
      !facts.members.get(view.nodes[options.containerOccurrenceId].entityId)?.has(node.entityId)
    )
      continue;
    const option = element("option", `${object.label} · ${object.type}`);
    option.value = node.id;
    option.selected = options.memberOccurrenceIds?.includes(node.id) ?? false;
    members.append(option);
  }
  if (options.memberOccurrenceIds?.length) members.disabled = true;
  let plan: ContainerEditPlan | undefined;
  const update = () => {
    try {
      plan = planContainerEdit(
        snapshot.document,
        profile,
        view,
        {
          containerOccurrenceId: target.value,
          memberOccurrenceIds: [...members.selectedOptions].map((option) => option.value),
          remove: options.remove,
          move: !options.remove && !options.containerOccurrenceId,
        },
        createUuid,
      );
      preview.textContent =
        plan.summary +
        "\nAffected: " +
        plan.affectedIds.map((id) => snapshot.document.entities[id]?.label ?? id).join(", ");
      apply.disabled = false;
    } catch (error) {
      plan = undefined;
      preview.textContent =
        error instanceof Error ? error.message : "Membership cannot be changed.";
      apply.disabled = true;
    }
  };
  target.addEventListener("change", update);
  members.addEventListener("change", update);
  actions.append(cancel, apply);
  dialog.append(title, help, targetLabel, target, memberLabel, members, preview, actions);
  document.body.append(dialog);
  update();
  return new Promise((resolve) => {
    let accepted = false;
    apply.addEventListener("click", () => {
      if (plan) {
        accepted = true;
        dialog.close();
      }
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener(
      "close",
      () => {
        const result = accepted ? plan : undefined;
        dialog.remove();
        resolve(result);
      },
      { once: true },
    );
    dialog.showModal();
  });
}

export function showContainerMembers(
  snapshot: ModelSnapshot,
  profile: Profile,
  view: DiagramView,
  containerOccurrenceId: string,
): void {
  const container = view.nodes[containerOccurrenceId];
  if (!container) return;
  const facts = containerFacts(snapshot.document, profile),
    rows = new Map(poolMemberships(snapshot.document, profile).map((row) => [row.memberId, row]));
  const dialog = element("dialog");
  dialog.style.width = "min(720px, calc(100% - 36px))";
  dialog.append(
    element("h2", `Membership · ${snapshot.document.entities[container.entityId].label}`),
  );
  const list = element("ul");
  for (const id of facts.members.get(container.entityId) ?? []) {
    const row = rows.get(id),
      object = snapshot.document.entities[id];
    const source =
      row?.poolId === container.entityId
        ? "BPMN " +
          row.basis +
          " · " +
          row.sourceFields
            .map((field) => `${field.entityId}.${field.field} → ${field.targetId}`)
            .join("; ")
        : "Explicit grouping / context relation";
    list.append(
      element(
        "li",
        (object?.label ?? id) +
          " → " +
          snapshot.document.entities[container.entityId].label +
          " · " +
          source,
      ),
    );
  }
  if (!list.children.length)
    dialog.append(
      element(
        "p",
        "No recorded source memberships in this model observation. Visual overlap is not membership.",
      ),
    );
  else dialog.append(list);
  const close = element("button", "Close");
  close.className = "button secondary";
  close.addEventListener("click", () => dialog.close());
  dialog.append(close);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
