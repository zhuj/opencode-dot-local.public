import type { DiagramDisplayOptions, ModelSnapshot, Profile } from "../contracts.js";
import { ALL_VIEW_ID, getObjectUsage, projectView } from "../projections.js";
import { propertyHelp, typeHelp } from "../type-help.js";
import { nodePreview, viewPreview } from "./diagram-preview.js";
import {
  closeTransientInformation,
  disposeInformation,
  hasPinnedInformation,
  informationButton,
} from "./information-ui.js";
import "./node-action-ui.css";
import { relationObjectSourceId } from "../relation-object-identity.js";
import { viewReferenceAddress } from "../view-references.js";
import { getDisplayOptions } from "./presentation-state.js";
import {
  dynamicViewMarker,
  isDynamicView,
  isDynamicViewReference,
  viewAccessibleLabel,
} from "./view-presentation.js";
import "./view-presentation.css";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
import { isMarkdownProperty, markdownElement } from "./markdown-ui.js";
import { isConceptType } from "./object-conversion-state.js";

export interface NodeActionContext {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  viewId(): string;
  filtered?(): boolean;
  ready(): boolean;
  sourceAction?(objectId: string): (() => Promise<void>) | undefined;
  openObjectMerge?(entityIds: string[]): Promise<void>;
  openObjectConversion?(entityIds: string[], mode: ObjectConversionMode): Promise<void>;
  generateView?(entityIds: string[]): Promise<void>;
  expandView?(entityIds: string[]): Promise<void>;
  readMarkdownBody?(objectId: string, signal: AbortSignal): Promise<string | undefined>;
  editProperties?(objectId: string): Promise<void>;
  editLabel(key: string): void;
  select(key: string): Promise<void>;
  remove(fromModel: boolean): Promise<void>;
  revealUsage?(objectId: string, viewId: string): Promise<void>;
  openView(viewId: string, modelId?: string): Promise<void>;
  openViewInNewWindow?(viewId: string, modelId?: string): void;
  report(error: unknown): void;
}

const text = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  value: string,
  className = "",
): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
};
const displayValue = (value: unknown): string =>
  value === undefined
    ? "Not set"
    : value === null
      ? "None"
      : typeof value === "string"
        ? value || "Empty"
        : typeof value === "object"
          ? JSON.stringify(value, null, 2)
          : String(value);

/** A persistent, read-current-data action surface. Editing stays in the existing draft-aware editors. */
export class NodeActionUI {
  private readonly dialog = document.createElement("dialog");
  private readonly content = document.createElement("div");
  private target?: { modelId: string; viewId: string; key: string; objectId: string };
  private signature = "";
  private display?: DiagramDisplayOptions;
  private previewObserver?: IntersectionObserver;
  private readonly previewedViews = new Set<string>();
  private usageLimit = 12;
  private returnFocus?: Element | null;
  private bodyRequest?: AbortController;

  constructor(private readonly context: NodeActionContext) {
    this.dialog.className = "node-action-dialog";
    this.dialog.id = "node-action-dialog";
    this.dialog.setAttribute("aria-label", "Node actions");
    this.dialog.addEventListener("cancel", (event) => {
      if (hasPinnedInformation(this.dialog)) event.preventDefault();
    });
    this.dialog.addEventListener("close", () => {
      this.bodyRequest?.abort();
      this.bodyRequest = undefined;
      disposeInformation(this.dialog);
      this.previewObserver?.disconnect();
      this.previewObserver = undefined;
      this.target = undefined;
      this.signature = "";
      if (this.returnFocus instanceof HTMLElement && this.returnFocus.isConnected)
        this.returnFocus.focus({ preventScroll: true });
    });
    this.dialog.append(this.content);
    document.body.append(this.dialog);
  }

  open(key: string): void {
    const snapshot = this.context.snapshot();
    const profile = this.context.profile();
    if (!snapshot || !profile || !key.startsWith("node:")) return;
    const view = projectView(snapshot.document, profile, this.context.viewId());
    const occurrence = view.nodes[key.slice(5)];
    if (!occurrence || !snapshot.document.entities[occurrence.entityId]) return;
    this.target = {
      modelId: snapshot.document.id,
      viewId: view.id,
      key,
      objectId: occurrence.entityId,
    };
    this.signature = "";
    this.usageLimit = 12;
    this.previewedViews.clear();
    this.returnFocus = document.activeElement;
    this.refresh();
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog
      .querySelector<HTMLButtonElement>('[data-node-action="close"]')
      ?.focus({ preventScroll: true });
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
    else {
      this.target = undefined;
      this.signature = "";
    }
  }

  refresh(): void {
    const target = this.target;
    if (!target) return;
    const snapshot = this.context.snapshot();
    const profile = this.context.profile();
    if (
      !snapshot ||
      !profile ||
      snapshot.document.id !== target.modelId ||
      this.context.viewId() !== target.viewId
    ) {
      this.close();
      return;
    }
    const view = projectView(snapshot.document, profile, target.viewId);
    const entity = snapshot.document.entities[target.objectId];
    if (!entity || view.nodes[target.key.slice(5)]?.entityId !== target.objectId) {
      this.close();
      return;
    }
    const filtered = this.context.filtered?.() === true;
    const signature = `${snapshot.checksum}:${this.context.ready()}:${this.usageLimit}:${filtered}`;
    const display = getDisplayOptions(snapshot.document.id);
    if (signature === this.signature && display === this.display) return;
    this.signature = signature;
    this.display = display;
    this.bodyRequest?.abort();
    this.bodyRequest = undefined;
    const scroll = this.dialog.scrollTop;
    const usageScroll =
      this.content.querySelector<HTMLElement>(".node-action-usage-list")?.scrollTop ?? 0;
    const active =
      document.activeElement instanceof HTMLElement && this.dialog.contains(document.activeElement)
        ? document.activeElement.dataset.nodeAction
        : undefined;
    // Pinned help is owned by the dialog, outside the refreshed content. Live
    // snapshots update values without dismissing a user's open information pane.
    closeTransientInformation();
    this.previewObserver?.disconnect();
    this.previewObserver = undefined;
    this.content.replaceChildren();
    const type = profile.nodeTypes.find((type) => type.id === entity.type);
    const sourceAction = this.context.sourceAction?.(entity.id);
    const usage = getObjectUsage(snapshot.document, profile, entity.id);
    const run = (action: () => void | Promise<void>, close = true) => {
      if (!this.context.ready()) return;
      if (close) this.close();
      try {
        void Promise.resolve(action()).catch(this.context.report);
      } catch (error) {
        this.context.report(error);
      }
    };
    const action = (
      name: string,
      label: string,
      callback: () => void | Promise<void>,
      className = "button secondary",
      disabled = false,
      close = true,
    ): HTMLButtonElement => {
      const button = text("button", label, className);
      button.type = "button";
      button.dataset.nodeAction = name;
      button.disabled = disabled || !this.context.ready();
      button.addEventListener("click", () => run(callback, close));
      return button;
    };
    const header = text("header", "", "node-action-header");
    const title = text("div", "", "node-action-heading");
    const heading = text("h2", entity.label || "Unnamed object");
    if (isDynamicViewReference(snapshot.document, entity, type))
      heading.append(dynamicViewMarker());
    title.append(text("p", "Node actions", "node-action-kicker"), heading);
    const close = text("button", "×", "icon-button");
    close.type = "button";
    close.dataset.nodeAction = "close";
    close.setAttribute("aria-label", "Close node actions");
    close.addEventListener("click", () => this.close());
    header.append(title, close);
    this.content.append(header);

    const identity = text("div", "", "node-action-identity");
    const typeLine = text(
      "span",
      `${type?.systemLabel ?? "Model"} · ${type?.label ?? entity.type}`,
      "node-action-type",
    );
    if (type)
      typeLine.append(
        informationButton(typeHelp(type, "node"), {
          label: "About node type",
          preview: () => nodePreview(type),
        }),
      );
    identity.append(
      typeLine,
      text(
        "code",
        String(
          relationObjectSourceId(entity) ??
            (sourceAction ? (entity.properties.sourceId ?? entity.id) : entity.id),
        ),
        "object-id",
      ),
    );
    this.content.append(identity);
    if (type)
      this.content.append(text("p", typeHelp(type, "node").summary, "node-action-description"));

    const toolbar = text("div", "", "node-action-toolbar");
    toolbar.append(
      action(
        "properties",
        sourceAction ? "Edit source properties" : "Edit properties",
        async () => {
          await this.context.select(target.key);
          if (sourceAction) await sourceAction();
          else await this.context.editProperties?.(entity.id);
        },
        "button primary",
        !sourceAction && !this.context.editProperties,
      ),
    );
    if (!sourceAction)
      toolbar.append(
        action("label", "Edit label · F2", async () => {
          await this.context.select(target.key);
          this.context.editLabel(target.key);
        }),
      );
    if (this.context.expandView && !view.all)
      toolbar.append(
        action("expand-view", "Expand view…", () => this.context.expandView!([entity.id])),
      );
    if (this.context.generateView)
      toolbar.append(
        action("generate-view", "Generate view from selection…", () =>
          this.context.generateView!([entity.id]),
        ),
      );
    if (this.context.openObjectConversion) {
      toolbar.append(
        action("generate-concept", "Generate equivalent concept…", () =>
          this.context.openObjectConversion!([entity.id], "equivalent-concept"),
        ),
      );
      if (isConceptType(profile, entity.type))
        toolbar.append(
          action("convert-concepts", "Convert concepts / create specialized copies…", () =>
            this.context.openObjectConversion!([entity.id], "in-place"),
          ),
        );
    }
    if (this.context.openObjectMerge)
      toolbar.append(
        action("merge", "Equivalence & merge…", () => this.context.openObjectMerge!([entity.id])),
      );
    const referenced =
      type?.special === "view" ? viewReferenceAddress(entity, snapshot.document.id) : undefined;
    this.content.append(toolbar);
    if (referenced) {
      const section = text("section", "", "node-action-referenced-view");
      section.dataset.testid = "referenced-view";
      section.dataset.modelId = referenced.modelId;
      section.dataset.viewId = referenced.viewId;
      const header = text("div", "", "node-action-referenced-header");
      header.append(text("h3", "Referenced view"));
      if (this.context.openViewInNewWindow)
        header.append(
          action(
            "referenced-view-new-window",
            "Open in new window",
            () => this.context.openViewInNewWindow!(referenced.viewId, referenced.modelId),
            "button secondary compact",
            false,
            false,
          ),
        );
      const local = referenced.modelId === snapshot.document.id;
      const available =
        local &&
        (referenced.viewId === ALL_VIEW_ID ||
          Object.hasOwn(snapshot.document.views, referenced.viewId));
      const dynamic = available && isDynamicView(snapshot.document, referenced.viewId);
      const name = available
        ? referenced.viewId === ALL_VIEW_ID
          ? "All model"
          : snapshot.document.views[referenced.viewId].name
        : entity.label || referenced.viewId;
      const card = action(
        "referenced-view",
        "",
        () => this.context.openView(referenced.viewId, referenced.modelId),
        "node-action-usage-card node-action-target-card",
      );
      card.setAttribute("aria-label", `Open referenced view ${viewAccessibleLabel(name, dynamic)}`);
      const title = text("strong", name);
      if (dynamic) title.append(dynamicViewMarker());
      card.append(
        title,
        text(
          "small",
          `${local ? snapshot.document.name : referenced.modelId} · ${referenced.viewId}`,
        ),
      );
      if (available) card.append(viewPreview(snapshot.document, profile, referenced.viewId));
      else if (local)
        card.append(
          text("span", "The referenced view is unavailable.", "view-preview view-preview-empty"),
        );
      else {
        const preview = document.createElement("img");
        preview.className = "view-preview node-action-target-image";
        preview.alt = `${name} diagram preview from model ${referenced.modelId}`;
        preview.src = `/api/models/${encodeURIComponent(referenced.modelId)}/view-preview?viewId=${encodeURIComponent(referenced.viewId)}`;
        preview.addEventListener(
          "error",
          () =>
            preview.replaceWith(
              text(
                "span",
                "The preview could not be loaded. Open the referenced view to inspect it.",
                "view-preview view-preview-empty",
              ),
            ),
          { once: true },
        );
        card.append(preview);
      }
      section.append(header, card);
      this.content.append(section);
    }
    if (sourceAction && this.context.readMarkdownBody) {
      const section = text("section", "", "node-action-markdown");
      section.dataset.testid = "node-markdown-body";
      section.append(
        text("h3", "Markdown body"),
        text("p", "Loading source content…", "studio-markdown-note"),
      );
      this.content.append(section);
      const controller = new AbortController();
      this.bodyRequest = controller;
      void this.context
        .readMarkdownBody(entity.id, controller.signal)
        .then((body) => {
          if (controller.signal.aborted || !section.isConnected) return;
          if (!body?.trim()) {
            section.remove();
            return;
          }
          section.replaceChildren(
            text("h3", "Markdown body"),
            markdownElement(body, "Object Markdown body"),
          );
        })
        .catch((error) => {
          if (!controller.signal.aborted && section.isConnected)
            section.replaceChildren(
              text(
                "p",
                error instanceof Error ? error.message : "The source body could not be read.",
                "studio-markdown-note",
              ),
            );
        });
    }

    const columns = text("div", "", "node-action-columns");
    const properties = text("section", "", "node-action-properties");
    properties.append(text("h3", "Properties"));
    const values = text("dl", "", "node-action-property-list");
    const addValue = (label: string, value: unknown, key: string, hint?: HTMLElement) => {
      const term = text("dt", label);
      if (hint) term.append(hint);
      const description = text("dd", displayValue(value));
      description.dataset.nodeProperty = key;
      if (isMarkdownProperty(key, value)) {
        description.textContent = "";
        description.append(markdownElement(value, label));
        description.style.whiteSpace = "normal";
      }
      values.append(term, description);
    };
    addValue("Label", entity.label, "label");
    const keys = [
      ...new Set([...Object.keys(type?.properties ?? {}), ...Object.keys(entity.properties)]),
    ];
    for (const key of keys) {
      if (sourceAction && /^source(?:Type|Id|Path|Checksum|Partial)$/.test(key)) continue;
      const spec = type?.properties?.[key];
      addValue(
        `${spec?.label ?? key}${spec?.required ? " · required" : ""}`,
        entity.properties[key],
        key,
        spec
          ? informationButton(propertyHelp(key, spec, type), { label: `About ${spec.label}` })
          : undefined,
      );
    }
    if (sourceAction && typeof entity.properties.sourcePath === "string")
      addValue("Source file", entity.properties.sourcePath, "sourcePath");
    properties.append(values);
    if (entity.ports?.length) {
      const slots = text("details", "", "node-action-slots");
      slots.append(text("summary", `Named slots (${entity.ports.length})`));
      const list = text("ul", "");
      for (const port of entity.ports)
        list.append(
          text(
            "li",
            `${port.label} · ${port.direction === "in" ? "incoming" : port.direction === "out" ? "outgoing" : "both directions"}${port.property ? ` · ${port.property}` : ""}`,
          ),
        );
      slots.append(list);
      properties.append(slots);
    }
    properties.append(
      text(
        "p",
        sourceAction
          ? "Source fields are edited in the schema-aware source editor."
          : "Edit properties opens the inspector with this object selected. Values here update when the model changes.",
        "form-help",
      ),
    );
    columns.append(properties);

    const usages = text("section", "", "node-action-usages");
    usages.append(
      text("h3", `Used in ${usage.views.length} ${usage.views.length === 1 ? "view" : "views"}`),
      text(
        "p",
        "One shared object. Each preview shows this node and its directly linked neighbors.",
        "form-help",
      ),
    );
    const list = text("div", "", "node-action-usage-list");
    list.tabIndex = 0;
    list.setAttribute("role", "region");
    list.setAttribute("aria-label", "Views using this node");
    for (const used of usage.views.slice(0, this.usageLimit)) {
      const dynamic = isDynamicView(snapshot.document, used.viewId);
      const card = text("button", "", "node-action-usage-card");
      card.type = "button";
      card.dataset.nodeAction = `view:${used.viewId}`;
      card.dataset.dynamicView = String(dynamic);
      card.setAttribute("aria-label", `Open ${viewAccessibleLabel(used.name, dynamic)}`);
      if (used.viewId === view.id) card.setAttribute("aria-current", "true");
      const filteredUsage = filtered && used.viewId === view.id;
      const membership =
        filteredUsage || dynamic
          ? used.visibleOccurrenceIds.length
            ? "Shown in this view"
            : "Retained · hidden by view type"
          : `${used.visibleOccurrenceIds.length} shown · ${used.related.filter((item) => item.visible).length} linked relationships`;
      const name = text("strong", used.name);
      if (dynamic) name.append(dynamicViewMarker());
      card.append(
        name,
        text(
          "small",
          `${used.viewId === view.id ? "Current view · " : ""}${used.all ? "All model · " : ""}${membership}`,
        ),
      );
      const draw = () => {
        this.previewedViews.add(used.viewId);
        return viewPreview(
          snapshot.document,
          profile,
          used.viewId,
          { kind: "node", objectId: entity.id },
          undefined,
          filteredUsage,
        );
      };
      // Keep already-viewed cards at their rendered height during live refresh;
      // replacing them with short placeholders would clamp the retained scroll.
      if (usage.views.length <= 6 || this.previewedViews.has(used.viewId)) card.append(draw());
      else {
        const placeholder = text(
          "span",
          "Loading neighborhood…",
          "view-preview view-preview-empty",
        );
        card.append(placeholder);
        if (!this.previewObserver)
          this.previewObserver = new IntersectionObserver(
            (entries) => {
              for (const entry of entries)
                if (entry.isIntersecting) {
                  this.previewObserver?.unobserve(entry.target);
                  const render = (entry.target as HTMLElement & { renderPreview?: () => void })
                    .renderPreview;
                  render?.();
                }
            },
            { root: this.dialog, rootMargin: "100px" },
          );
        (placeholder as HTMLElement & { renderPreview?: () => void }).renderPreview = () =>
          placeholder.replaceWith(draw());
        this.previewObserver.observe(placeholder);
      }
      card.addEventListener("click", () =>
        run(async () => {
          if (this.context.revealUsage) await this.context.revealUsage(entity.id, used.viewId);
          else await this.context.openView(used.viewId);
        }),
      );
      if (this.context.openViewInNewWindow) {
        const item = text("div", "", "node-action-usage-item");
        const openWindow = action(
          `view-new-window:${used.viewId}`,
          "Open in new window",
          () => this.context.openViewInNewWindow!(used.viewId, snapshot.document.id),
          "button secondary compact",
          false,
          false,
        );
        openWindow.setAttribute("aria-label", `Open ${used.name} in new window`);
        item.append(card, openWindow);
        list.append(item);
      } else list.append(card);
    }
    if (usage.views.length > this.usageLimit) {
      const more = text("button", "Show more views", "button secondary full-width");
      more.type = "button";
      more.dataset.nodeAction = "more-views";
      more.addEventListener("click", () => {
        this.usageLimit += 12;
        this.refresh();
      });
      list.append(more);
    }
    usages.append(list);
    columns.append(usages);
    this.content.append(columns);

    const footer = text("footer", "", "node-action-removal");
    const local = text("div", "", "node-action-removal-scope");
    const remove = action(
      "remove-view",
      "Remove from this view",
      async () => {
        await this.context.select(target.key);
        await this.context.remove(false);
      },
      "button secondary",
      view.all,
    );
    remove.title = "Delete · remove only from the current view";
    if (view.all) remove.title = "All model always includes every model object.";
    local.append(
      remove,
      text(
        "small",
        view.all
          ? "All model always contains this object."
          : "Keeps the object and its relationships in the model and other views.",
      ),
    );
    const global = text("div", "", "node-action-removal-scope");
    const erase = action(
      "delete-model",
      "Delete everywhere…",
      async () => {
        await this.context.select(target.key);
        await this.context.remove(true);
      },
      "button secondary destructive",
      Boolean(sourceAction),
    );
    erase.title = "Shift+Delete · delete from the model and every view, with confirmation";
    if (sourceAction) erase.title = "Delete this record through its source editor.";
    global.append(
      erase,
      text(
        "small",
        sourceAction
          ? "Source-owned records must be changed or deleted through their source editor."
          : "Removes this object and connected relationships everywhere. Confirmation follows.",
      ),
    );
    footer.append(local, global);
    this.content.append(footer);
    list.scrollTop = usageScroll;
    this.dialog.scrollTop = scroll;
    if (active)
      this.dialog
        .querySelector<HTMLButtonElement>(`[data-node-action="${CSS.escape(active)}"]`)
        ?.focus({ preventScroll: true });
  }
}
