import type { ModelSnapshot } from "../contracts.js";
import type { OptimisticEdit, OptimisticWorkingState } from "./optimistic-edits.js";

interface SyncStatusContext {
  state(): OptimisticWorkingState | undefined;
  confirmed(): ModelSnapshot | undefined;
  cancel(id: string): void;
  dismiss(id: string): void;
  applyToLatest(id: string): void;
  refresh(): Promise<void>;
  report(error: unknown): void;
}

/** A nonmodal status panel: inspecting a failed save must not block editing. */
export function createSyncStatus(trigger: HTMLElement, context: SyncStatusContext) {
  const panel = document.createElement("section");
  panel.className = "sync-status-panel";
  panel.hidden = true;
  panel.id = "sync-status-panel";
  panel.setAttribute("aria-label", "Changes waiting for sync");
  trigger.setAttribute("role", "button");
  trigger.tabIndex = 0;
  trigger.setAttribute("aria-controls", panel.id);
  trigger.setAttribute("aria-expanded", "false");
  trigger.title = "Show pending changes";
  document.body.append(panel);
  const close = () => {
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  };
  const action = (label: string, run: () => void) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = "button secondary";
    button.addEventListener("click", run);
    return button;
  };
  const render = () => {
    if (panel.hidden) return;
    const state = context.state();
    const heading = document.createElement("header");
    const title = document.createElement("strong");
    title.textContent = "Sync status";
    heading.append(title, action("Close", close));
    const hint = document.createElement("p");
    hint.textContent = "You can keep editing while these changes are saved.";
    const list = document.createElement("ol");
    for (const edit of state?.pending ?? []) {
      const item = document.createElement("li");
      item.dataset.mutationId = edit.id;
      item.dataset.syncState = edit.status;
      const label = document.createElement("strong");
      label.textContent = editLabel(edit, state!.snapshot, context.confirmed());
      const status = document.createElement("span");
      status.textContent = statusLabels[edit.status];
      item.append(label, status);
      if (edit.error) {
        const detail = document.createElement("p");
        detail.textContent = edit.error;
        item.append(detail);
      }
      const buttons = document.createElement("div");
      buttons.className = "sync-status-actions";
      if (["queued", "blocked", "conflict"].includes(edit.status))
        buttons.append(action("Cancel change", () => context.cancel(edit.id)));
      if (edit.status === "conflict")
        buttons.append(action("Apply to latest values", () => context.applyToLatest(edit.id)));
      if (edit.status === "failed")
        buttons.append(action("Dismiss", () => context.dismiss(edit.id)));
      if (buttons.childElementCount) item.append(buttons);
      list.append(item);
    }
    const check = action("Check saved state", () => {
      check.disabled = true;
      void context
        .refresh()
        .catch(context.report)
        .finally(() => {
          check.disabled = false;
          render();
        });
    });
    panel.replaceChildren(heading, hint);
    if (list.childElementCount) panel.append(list);
    else {
      const saved = document.createElement("p");
      saved.textContent = "All changes are synced.";
      panel.append(saved);
    }
    panel.append(check);
  };
  const toggle = () => {
    panel.hidden = !panel.hidden;
    trigger.setAttribute("aria-expanded", String(!panel.hidden));
    render();
  };
  trigger.addEventListener("click", toggle);
  trigger.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle();
    }
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      trigger.focus();
    }
  });
  return { render };
}

const statusLabels: Record<OptimisticEdit["status"], string> = {
  queued: "Waiting to sync",
  sending: "Saving",
  uncertain: "Save not confirmed",
  failed: "Not saved",
  blocked: "Waiting for a related change",
  conflict: "Review changed values",
};
function editLabel(
  edit: OptimisticEdit,
  working: ModelSnapshot,
  confirmed?: ModelSnapshot,
): string {
  const id = edit.affected.entityIds[0];
  const entity = id
    ? (working.document.entities[id] ?? confirmed?.document.entities[id])
    : undefined;
  const created = edit.operations.find((operation) => operation.kind === "createEntity");
  const objectLabel =
    entity?.label ?? (created?.kind === "createEntity" ? created.entity.label : undefined);
  const verb = edit.operations[0]?.kind.replace(/([A-Z])/g, " $1").toLowerCase() ?? "Diagram edit";
  return `${verb.charAt(0).toUpperCase()}${verb.slice(1)}${objectLabel ? ` · ${objectLabel}` : ""}`;
}
