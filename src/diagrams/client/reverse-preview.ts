import type { ModelDocument, Profile } from "../contracts.js";
import { relationshipHelp } from "../type-help.js";
import "./identity-picker.css";

export function confirmRelationshipReversal(
  model: ModelDocument,
  profile: Profile,
  ids: string[],
): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "identity-picker reversal-preview";
    dialog.setAttribute("aria-labelledby", "reversal-title");
    const title = document.createElement("h2");
    title.id = "reversal-title";
    title.textContent = "Reverse shared relationships";
    const description = document.createElement("p");
    description.className = "identity-picker-help";
    const views = Object.values(model.views).filter((view) =>
      Object.values(view.edges).some((edge) => ids.includes(edge.relationshipId)),
    );
    description.textContent = `This changes the meaning and endpoints of ${ids.length} shared relationship${ids.length === 1 ? "" : "s"} in the model and ${views.length} saved view${views.length === 1 ? "" : "s"}. Local endpoint placements and routes will be reversed to match. It does not choose an inverse predicate.`;
    const list = document.createElement("div");
    list.className = "identity-picker-results";
    for (const id of ids) {
      const relation = model.relationships[id],
        type = profile.edgeTypes.find((item) => item.id === relation?.type);
      if (!relation || !type) continue;
      const source = model.entities[relation.sourceId]?.label ?? relation.sourceId;
      const target = model.entities[relation.targetId]?.label ?? relation.targetId;
      const row = document.createElement("section");
      row.className = "identity-picker-row";
      const body = document.createElement("div");
      const identity = document.createElement("small");
      identity.textContent = `${type.label} · ${id}`;
      const before = document.createElement("p");
      before.textContent = `Before: ${relationshipHelp(type, source, target, relation.properties).summary}`;
      const after = document.createElement("p");
      after.textContent = `After: ${relationshipHelp(type, target, source, relation.properties).summary}`;
      body.append(identity, before, after);
      row.append(body);
      list.append(row);
    }
    const footer = document.createElement("div");
    footer.className = "identity-picker-footer";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "button secondary";
    cancel.textContent = "Cancel";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "button primary";
    apply.textContent = "Reverse shared relationships";
    footer.append(cancel, apply);
    dialog.append(title, description, list, footer);
    const prior = document.activeElement;
    let finished = false;
    const end = (accepted = false) => {
      if (finished) return;
      finished = true;
      dialog.close();
      dialog.remove();
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus();
      resolve(accepted);
    };
    cancel.addEventListener("click", () => end());
    apply.addEventListener("click", () => end(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end();
    });
    dialog.addEventListener("close", () => end());
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
