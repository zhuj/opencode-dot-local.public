import type { ModelSnapshot, Operation } from "../contracts.js";
import {
  compareSnapshotVersions,
  type SnapshotVersion,
  snapshotVersion,
} from "../snapshot-order.js";
import {
  type CreationCounts,
  type CreationPreviewHandle,
  type CreationState,
  creationCounts,
  creationFailure,
} from "./creation-preview.js";
import { type DeletionTargets, deletionPresent, deletionTargets } from "./deletion-preview.js";

/** A reversible presentation layer. Cancelling a request never means undoing a write. */
export function createDeletionOverlay(
  mount: HTMLElement,
  viewId: string,
  context: {
    changed(counts: CreationCounts): void;
    check(): Promise<void>;
  },
) {
  type Entry = {
    targets: DeletionTargets;
    selectors: string[];
    state: CreationState;
    base: SnapshotVersion;
    observed?: SnapshotVersion;
    confirmed?: SnapshotVersion;
  };
  const entries = new Map<symbol, Entry>();
  const style = document.createElement("style");
  const token = `deletions-${Math.random().toString(36).slice(2)}`;
  mount.setAttribute("data-deletion-scope", token);
  const notice = document.createElement("div");
  notice.className = "creation-preview-notice";
  notice.hidden = true;
  const label = document.createElement("span");
  label.setAttribute("role", "status");
  const check = document.createElement("button");
  check.type = "button";
  check.className = "button secondary";
  check.textContent = "Check status";
  check.addEventListener("click", () => {
    check.disabled = true;
    void context
      .check()
      .catch(() => {
        label.textContent = "Status could not be checked. The pending deletion is retained.";
      })
      .finally(() => {
        check.disabled = false;
      });
  });
  notice.append(label, check);
  mount.append(style, notice);
  let disposed = false;
  const selector = (attribute: string, value: string) => `[${attribute}="${CSS.escape(value)}"]`;
  function selectors(targets: DeletionTargets): string[] {
    return [
      ...[...targets.nodeIds].map((id) => selector("data-node-id", `node:${id}`)),
      ...[...targets.edgeIds].map((id) => selector("data-edge-id", `edge:${id}`)),
      ...[...targets.entityIds].flatMap((id) => [
        selector("data-estimation-id", id),
        selector("data-planning-id", id),
        `.estimation-branch${selector("data-source-id", id)}`,
        `.estimation-branch${selector("data-target-id", id)}`,
      ]),
      ...[...targets.relationshipIds].flatMap((id) => [
        selector("data-relationship-id", id),
        `[data-planning-memberships*="${CSS.escape(JSON.stringify(id))}"]`,
      ]),
    ];
  }
  function changed() {
    if (disposed) return;
    const rules = [...entries.values()].flatMap((entry) => entry.selectors);
    const text = rules.length
      ? `${rules.map((rule) => `[data-deletion-scope="${token}"] ${rule}`).join(",")} {visibility:hidden!important;pointer-events:none!important;}`
      : "";
    if (style.textContent !== text) style.textContent = text;
    const counts = creationCounts([...entries.values()].map((entry) => entry.state));
    mount.dataset.deletionState = counts.uncertain
      ? "uncertain"
      : counts.saving
        ? "saving"
        : entries.size
          ? "confirmed"
          : "";
    notice.hidden = !counts.uncertain;
    label.textContent = "Deletion was not confirmed. Check the saved model before retrying.";
    context.changed(counts);
  }
  function refresh() {
    if (disposed) return;
    let removed = false;
    for (const [key, entry] of entries)
      if (
        entry.state === "confirmed" &&
        !entry.selectors.some((selector) => mount.querySelector(selector))
      ) {
        entries.delete(key);
        removed = true;
      }
    if (removed) changed();
  }
  function observe(next: ModelSnapshot) {
    if (disposed) return;
    const version = snapshotVersion(next);
    for (const [key, entry] of entries) {
      if (
        compareSnapshotVersions(version, entry.base) < 0 ||
        (entry.observed && compareSnapshotVersions(version, entry.observed) < 0)
      )
        continue;
      entry.observed = version;
      if (!deletionPresent(entry.targets, next, viewId)) {
        entry.state = "confirmed";
        entry.confirmed = version;
      }
      // A newer undo/restoration is authoritative and must become visible.
      else if (entry.confirmed && compareSnapshotVersions(version, entry.confirmed) > 0)
        entries.delete(key);
    }
    refresh();
    changed();
  }
  return {
    refresh,
    observe,
    begin(
      operations: readonly Operation[],
      base: ModelSnapshot,
    ): CreationPreviewHandle | undefined {
      if (disposed) return;
      const targets = deletionTargets(operations, base, viewId),
        selected = selectors(targets);
      if (!selected.length) return;
      const key = Symbol("deletion");
      const entry: Entry = {
        targets,
        selectors: selected,
        state: "saving",
        base: snapshotVersion(base),
      };
      entries.set(key, entry);
      changed();
      return {
        confirm(next) {
          if (entries.has(key)) observe(next);
        },
        fail(error, sent) {
          if (entries.get(key) !== entry || entry.state === "confirmed") return;
          const state = creationFailure(error, sent);
          if (state === "failed") entries.delete(key);
          else entry.state = state;
          changed();
        },
        cancel() {
          if (entries.delete(key)) changed();
        },
      };
    },
    disconnect() {
      for (const entry of entries.values()) if (entry.state === "saving") entry.state = "uncertain";
      changed();
    },
    dispose() {
      disposed = true;
      entries.clear();
      style.remove();
      notice.remove();
      mount.removeAttribute("data-deletion-scope");
      delete mount.dataset.deletionState;
    },
  };
}
