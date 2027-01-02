import "./creation-preview.css";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { ALL_VIEW_ID } from "../packs/view-types.js";
import {
  compareSnapshotVersions,
  type SnapshotVersion,
  snapshotVersion,
} from "../snapshot-order.js";
import {
  type CreationCounts,
  type CreationNode,
  type CreationPreviewHandle,
  type CreationState,
  creationCounts,
  creationFailure,
  creationMessage,
} from "./creation-preview.js";

const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
};

/** Small transient layer, deliberately outside GLSP's authoritative model/index. */
export function createCreationOverlay(
  mount: HTMLElement,
  viewId: string,
  profile: Profile,
  context: {
    viewport(): { zoom: number; scroll: { x: number; y: number } } | undefined;
    rendered(occurrenceId: string, entityId: string): boolean;
    changed(counts: CreationCounts): void;
    check(): Promise<void>;
  },
) {
  type Entry = CreationNode & {
    state: CreationState;
    element: SVGGElement;
    observed?: { version: SnapshotVersion; present: boolean };
  };
  const entries = new Map<string, Entry>();
  const overlay = svg("svg", {
      class: "creation-preview-layer",
      "aria-label": "Nodes awaiting confirmation",
    }),
    world = svg("g");
  overlay.append(world);
  mount.append(overlay);
  const notice = document.createElement("div");
  notice.className = "creation-preview-notice";
  notice.hidden = true;
  const message = document.createElement("span");
  message.setAttribute("role", "status");
  const check = document.createElement("button");
  check.type = "button";
  check.textContent = "Check status";
  check.className = "button secondary";
  check.addEventListener("click", () => {
    check.disabled = true;
    void context
      .check()
      .catch((error) => {
        message.textContent =
          error instanceof Error
            ? error.message
            : "Status could not be checked. The preview is retained.";
      })
      .finally(() => {
        check.disabled = false;
      });
  });
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.textContent = "Dismiss preview";
  dismiss.className = "button secondary";
  dismiss.title =
    "Hide failed or unconfirmed previews. This does not delete a saved node or cancel a request.";
  dismiss.addEventListener("click", () => {
    for (const [id, entry] of entries)
      if (entry.state === "failed" || entry.state === "uncertain") {
        entry.element.remove();
        entries.delete(id);
      }
    changed();
  });
  notice.append(message, check, dismiss);
  mount.append(notice);
  let disposed = false;
  function changed() {
    if (disposed) return;
    const counts = creationCounts([...entries.values()].map((entry) => entry.state));
    notice.hidden = !counts.failed && !counts.uncertain;
    message.textContent = counts.uncertain
      ? "Creation was not confirmed. Check the saved model before creating it again."
      : "Creation was rejected. The dashed node is an unsaved preview.";
    context.changed(counts);
  }
  function paint(entry: Entry) {
    const {
      bounds: { width, height, x, y },
      entity,
      element,
    } = entry;
    const type = profile.nodeTypes.find((type) => type.id === entity.type)!;
    element.setAttribute("transform", `translate(${x} ${y})`);
    element.dataset.creationId = entity.id;
    element.dataset.creationState = entry.state;
    element.setAttribute("role", "graphics-symbol");
    element.setAttribute("aria-label", `${entity.label}. ${creationMessage(entry.state)}`);
    const body =
      type.shape === "ellipse" || type.shape === "junction"
        ? svg("ellipse", { cx: width / 2, cy: height / 2, rx: width / 2, ry: height / 2 })
        : type.shape === "diamond"
          ? svg("polygon", {
              points: `${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`,
            })
          : svg("rect", { width, height, rx: type.shape === "rect" ? 3 : 10 });
    body.setAttribute("class", "creation-preview-body");
    body.setAttribute("fill", type.fill ?? "#fff");
    body.setAttribute("stroke", type.color);
    const label = svg("text", {
      x: width / 2,
      y: height / 2,
      class: "creation-preview-label",
      "text-anchor": "middle",
    });
    label.textContent = entity.label.length > 26 ? `${entity.label.slice(0, 25)}…` : entity.label;
    const status = svg("text", {
      x: width / 2,
      y: height + 16,
      class: "creation-preview-status",
      "text-anchor": "middle",
    });
    status.textContent = creationMessage(entry.state);
    element.replaceChildren(body, label, status);
  }
  function refresh() {
    if (disposed) return;
    const viewport = context.viewport();
    if (viewport)
      world.setAttribute(
        "transform",
        `translate(${-viewport.scroll.x * viewport.zoom} ${-viewport.scroll.y * viewport.zoom}) scale(${viewport.zoom})`,
      );
    let removed = false;
    for (const [id, entry] of entries)
      if (context.rendered(entry.occurrenceId, entry.entity.id)) {
        entry.element.remove();
        entries.delete(id);
        removed = true;
      }
    if (removed) changed();
  }
  function observe(snapshot: ModelSnapshot) {
    const version = snapshotVersion(snapshot);
    for (const [id, entry] of entries) {
      if (entry.observed && compareSnapshotVersions(version, entry.observed.version) < 0) continue;
      const entity = snapshot.document.entities[entry.entity.id];
      const occurrence =
        viewId === ALL_VIEW_ID ||
        snapshot.document.views[viewId]?.nodes[entry.occurrenceId]?.entityId === entity?.id;
      const present = entity?.type === entry.entity.type && occurrence;
      entry.observed = { version, present };
      if (present) {
        entry.state = "confirmed";
        paint(entry);
      } else if (entry.state === "confirmed") {
        entry.element.remove();
        entries.delete(id);
      }
    }
    refresh();
    changed();
  }
  return {
    refresh,
    observe,
    begin(nodes: readonly CreationNode[]): CreationPreviewHandle | undefined {
      if (!nodes.length || disposed) return;
      const batch = nodes.map((node) => {
        const previous = entries.get(node.occurrenceId);
        previous?.element.remove();
        const entry: Entry = {
          ...node,
          state: "saving",
          element: svg("g", { class: "creation-preview-node" }),
        };
        entries.set(node.occurrenceId, entry);
        world.append(entry.element);
        paint(entry);
        return entry;
      });
      refresh();
      changed();
      return {
        confirm(snapshot) {
          if (disposed) return;
          const version = snapshotVersion(snapshot);
          // A delayed receipt must not resurrect a preview already removed by
          // a newer authoritative edit, undo, or publication repair.
          for (const entry of batch)
            if (
              entries.get(entry.occurrenceId) === entry &&
              entry.observed &&
              !entry.observed.present &&
              compareSnapshotVersions(entry.observed.version, version) > 0
            ) {
              entry.element.remove();
              entries.delete(entry.occurrenceId);
            }
          observe(snapshot);
        },
        fail(error, sent) {
          for (const entry of batch)
            if (entries.get(entry.occurrenceId) === entry && entry.state !== "confirmed") {
              entry.state = creationFailure(error, sent);
              paint(entry);
            }
          changed();
        },
        cancel() {
          for (const entry of batch)
            if (entries.get(entry.occurrenceId) === entry) {
              entry.element.remove();
              entries.delete(entry.occurrenceId);
            }
          changed();
        },
      };
    },
    disconnect() {
      for (const entry of entries.values())
        if (entry.state === "saving") {
          entry.state = "uncertain";
          paint(entry);
        }
      changed();
    },
    dispose() {
      disposed = true;
      entries.clear();
      overlay.remove();
      notice.remove();
    },
  };
}
