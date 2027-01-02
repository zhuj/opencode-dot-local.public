import {
  MAX_EDGE_DISTANCE,
  MAX_NODE_DISTANCE,
  MAX_NODE_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  MIN_NODE_DISTANCE,
  MIN_NODE_EDGE_DISTANCE,
  resolveConnectionPreferences,
} from "../connection-preferences.js";
import type {
  EdgeOverlap,
  ModelSnapshot,
  ViewLayoutSettings,
  ViewProjection,
} from "../contracts.js";
import { captionPositionNames } from "../edge-labels.js";
import {
  edgeOverlapForRoutingStrategy,
  ROUTING_STRATEGIES,
  type RoutingStrategy,
  routingStrategyFor,
} from "../layout-routing-strategy.js";
import { ROUTING_STRATEGY_OPTIONS } from "./routing-strategy-options.js";

const captionNames = {
  hidden: "None",
  label: "Label",
  type: "Type",
  both: "Label and type",
} satisfies Record<NonNullable<ViewLayoutSettings["caption"]>, string>;
const automaticCaption = "Label or type";

export function edgeCaptionOptions(viewCaption: ViewLayoutSettings["caption"]) {
  const inherited = viewCaption ? captionNames[viewCaption] : automaticCaption;
  return [
    new Option(`View default (${inherited})`, ""),
    new Option(captionNames.hidden, "hidden"),
    new Option(captionNames.label, "label"),
    new Option(captionNames.type, "type"),
  ];
}

const fields = [
  "connectionRouting",
  "caption",
  "labelPosition",
  "structreeMarkdown",
  "edgeOverlap",
  "minimumNodeDistance",
  "minimumNodeEdgeDistance",
  "minimumEdgeDistance",
] as const;
type Field = (typeof fields)[number];
type Values = Record<Field, string>;
export type ConnectionSettingsDraft = Pick<ViewLayoutSettings, Field>;
export interface ConnectionSettingsTarget {
  modelId: string;
  viewId: string;
}
export type ConnectionSettingsAction = "all" | "reset" | "clear" | "labels";
interface ConnectionSettingsContext {
  state(): { snapshot: ModelSnapshot; view: ViewProjection } | undefined;
  ready(): boolean;
  filtered(): boolean;
  canRetry?(target: ConnectionSettingsTarget): boolean;
  /** True means the mutation has been confirmed, not just projected optimistically. */
  apply(
    settings: ConnectionSettingsDraft,
    target: ConnectionSettingsTarget,
    action?: ConnectionSettingsAction,
  ): Promise<boolean>;
  previewBalanced?(
    target: ConnectionSettingsTarget,
    isCurrent: () => boolean,
  ): Promise<void> | void;
  report(error: unknown): void;
}
interface Entry {
  target: ConnectionSettingsTarget;
  values: Values;
  dirty: Set<Field>;
  task?: Promise<boolean>;
  timer?: ReturnType<typeof setTimeout>;
  error?: { message: string; retryable: boolean };
  retryAction?: ConnectionSettingsAction;
  saved: boolean;
}
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const keyOf = (target: ConnectionSettingsTarget) => JSON.stringify([target.modelId, target.viewId]);
const ranges = {
  minimumNodeDistance: [MIN_NODE_DISTANCE, MAX_NODE_DISTANCE, "Node–node distance"],
  minimumNodeEdgeDistance: [MIN_NODE_EDGE_DISTANCE, MAX_NODE_EDGE_DISTANCE, "Node–edge distance"],
  minimumEdgeDistance: [MIN_EDGE_DISTANCE, MAX_EDGE_DISTANCE, "Edge–edge distance"],
} as const;
const valuesOf = (layout?: ViewLayoutSettings): Values => {
  const preferences = {
    ...resolveConnectionPreferences(layout),
    caption: layout?.caption ?? "",
    labelPosition: layout?.labelPosition ?? "",
    structreeMarkdown: layout?.structreeMarkdown ?? "per-node",
  };
  return Object.fromEntries(fields.map((field) => [field, String(preferences[field])])) as Values;
};
const invalid = (values: Values): string | undefined => {
  for (const field of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const [min, max, label] = ranges[field],
      value = Number(values[field]);
    if (!values[field].trim() || !Number.isFinite(value) || value < min || value > max)
      return `${label} must be between ${min} and ${max} diagram units.`;
  }
  return undefined;
};

/** Save only the view defaults edited by the user, retaining drafts across navigation. */
export class ConnectionSettingsUI {
  private readonly form = element<HTMLFormElement>("connection-settings-form");
  private readonly controls = {
    connectionRouting: element<HTMLSelectElement>("connection-routing"),
    caption: element<HTMLSelectElement>("connection-caption"),
    labelPosition: element<HTMLSelectElement>("connection-label-position"),
    structreeMarkdown: element<HTMLSelectElement>("structree-markdown"),
    edgeOverlap: element<HTMLSelectElement>("view-routing-strategy"),
    minimumNodeDistance: element<HTMLInputElement>("minimum-node-distance"),
    minimumNodeEdgeDistance: element<HTMLInputElement>("minimum-node-edge-distance"),
    minimumEdgeDistance: element<HTMLInputElement>("minimum-edge-distance"),
  };
  private readonly status = element<HTMLElement>("connection-settings-status");
  private readonly retry = element<HTMLButtonElement>("retry-connection-settings");
  private readonly resetAll = element<HTMLButtonElement>("reset-all-edge-defaults");
  private readonly reset = element<HTMLButtonElement>("reset-view-edges");
  private readonly resetLabels = element<HTMLButtonElement>("reset-view-edge-labels");
  private readonly clear = element<HTMLButtonElement>("clear-view-edges");
  private readonly resetToggle = element<HTMLButtonElement>("toggle-connection-reset");
  private readonly resetMenu = element<HTMLElement>("connection-reset-menu");
  private readonly entries = new Map<string, Entry>();
  private active?: Entry;
  private preview?: { entry: Entry };

  constructor(private readonly ctx: ConnectionSettingsContext) {
    this.controls.caption.replaceChildren(
      new Option(automaticCaption, ""),
      ...Object.entries(captionNames).map(([value, label]) => new Option(label, value)),
    );
    this.controls.labelPosition.replaceChildren(
      ...Object.entries(captionPositionNames).map(([value, label]) => new Option(label, value)),
    );
    this.controls.edgeOverlap.replaceChildren(
      ...ROUTING_STRATEGY_OPTIONS.map(([value, label]) => {
        const option = new Option(value === "balanced" ? `${label}…` : label, value);
        option.disabled = value === "balanced" && !ctx.previewBalanced;
        return option;
      }),
    );
    for (const field of Object.keys(ranges) as (keyof typeof ranges)[]) {
      const control = this.controls[field],
        [min, max] = ranges[field];
      control.min = String(min);
      control.max = String(max);
    }
    for (const field of fields) {
      const control = this.controls[field];
      if (control instanceof HTMLInputElement)
        control.addEventListener("input", () => this.capture(field, false));
      control.addEventListener("change", () => this.capture(field, true));
    }
    const inSettingsForm = (target: EventTarget | null) =>
      target instanceof Node &&
      (this.form.contains(target) ||
        Array.from(this.form.elements).some((control) => control === target));
    this.form.closest<HTMLElement>(".view-menu-content")?.addEventListener("focusout", (event) => {
      if (inSettingsForm(event.target) && !inSettingsForm(event.relatedTarget)) void this.flush();
    });
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.flush();
    });
    this.retry.addEventListener("click", () => {
      const entry = this.active;
      if (!entry?.error?.retryable || entry.task) return;
      const action = entry.retryAction;
      entry.error = undefined;
      entry.retryAction = undefined;
      if (action) void this.resetEdges(action);
      else if (!entry.dirty.size) void this.run(entry, {});
      else void this.flush();
    });
    this.resetAll.addEventListener("click", () => {
      void this.resetEdges("all");
    });
    this.reset.addEventListener("click", () => {
      void this.resetEdges("reset");
    });
    this.resetLabels.addEventListener("click", () => {
      void this.resetEdges("labels");
    });
    this.clear.addEventListener("click", () => {
      void this.resetEdges("clear");
    });
    this.resetToggle.addEventListener("click", () => {
      this.resetMenu.hidden = !this.resetMenu.hidden;
      this.resetToggle.setAttribute("aria-expanded", String(!this.resetMenu.hidden));
    });
  }

  hasUnsettled(): boolean {
    return [...this.entries.values()].some(
      (entry) => entry.dirty.size || entry.task || entry.error || entry.retryAction,
    );
  }

  render(): void {
    const previous = this.active;
    const state = this.ctx.state();
    if (state) {
      const target = { modelId: state.snapshot.document.id, viewId: state.view.id };
      const saved = valuesOf(state.view.layout),
        key = keyOf(target);
      let entry = this.entries.get(key);
      if (!entry) {
        entry = { target, values: saved, dirty: new Set(), saved: false };
        this.entries.set(key, entry);
      }
      // Incoming snapshots update untouched fields; raw invalid or newer input stays intact.
      for (const field of fields) if (!entry.dirty.has(field)) entry.values[field] = saved[field];
      this.active = entry;
    } else this.active = undefined;
    if (this.active !== previous) this.preview = undefined;
    const entry = this.active,
      issue = entry && invalid(entry.values);
    if (entry?.error?.retryable === false && this.ctx.canRetry?.(entry.target)) {
      entry.error = {
        message: "Save status resolved. Review retained settings and retry.",
        retryable: true,
      };
    }
    const disabled = !state || (!this.ctx.ready() && !entry?.task && !entry?.error);
    const displayed = entry && {
      ...entry.values,
      labelPosition: entry.values.labelPosition || "auto",
    };
    for (const field of fields) {
      const control = this.controls[field];
      const value =
        displayed &&
        (field === "edgeOverlap"
          ? routingStrategyFor({ edgeOverlap: displayed.edgeOverlap as EdgeOverlap })
          : displayed[field]);
      if (value !== undefined && control.value !== value) control.value = value;
      control.disabled = disabled;
      if (control instanceof HTMLInputElement) {
        const fieldIssue =
          entry && Object.hasOwn(ranges, field)
            ? invalid({ ...valuesOf(state?.view.layout), [field]: entry.values[field] })
            : undefined;
        control.setAttribute("aria-invalid", String(!!fieldIssue));
      }
    }
    const resetDisabled = !state || !this.ctx.ready() || !!entry?.task || !!issue || !!entry?.error;
    for (const button of [this.resetAll, this.reset, this.resetLabels, this.clear])
      button.disabled = resetDisabled;
    this.form.setAttribute("aria-busy", String(!!entry?.task));
    const status = entry?.task
      ? "saving"
      : issue
        ? "invalid"
        : entry?.error
          ? "error"
          : entry?.dirty.size
            ? "pending"
            : entry?.saved
              ? "saved"
              : "idle";
    this.status.dataset.state = status;
    this.status.textContent = entry?.task
      ? "Saving view settings…"
      : issue
        ? `${issue} Changes are not saved.`
        : entry?.error
          ? entry.error.message
          : entry?.dirty.size
            ? "Changes are waiting to save."
            : entry?.saved
              ? "View settings saved."
              : "Changes save automatically to this view.";
    this.retry.hidden = !entry?.error?.retryable;
    this.retry.disabled = !!entry?.task || !!issue || !this.ctx.ready();
    element<HTMLElement>("connection-settings-scope").textContent = this.ctx.filtered()
      ? "Defaults apply to the entire view, including filtered-out edges. Individual overrides and manual bends stay protected."
      : "Edges set to View default follow these settings. Individual overrides and manual bends stay protected.";
    if (entry?.dirty.size && !entry.task && !entry.error && !issue && this.ctx.ready())
      this.schedule(entry, 0);
  }

  /** Navigation can await valid edits; invalid/error drafts stay attached to their original view. */
  async flush(): Promise<boolean> {
    const entry = this.active;
    return entry ? this.flushEntry(entry) : true;
  }

  async resetEdges(action: ConnectionSettingsAction): Promise<boolean> {
    const entry = this.active;
    if (!entry || !(await this.flushEntry(entry)) || this.active !== entry || !this.ctx.ready())
      return false;
    if (this.resetMenu.contains(document.activeElement))
      this.resetToggle.focus({ preventScroll: true });
    this.resetMenu.hidden = true;
    this.resetToggle.setAttribute("aria-expanded", "false");
    return this.run(entry, {}, action);
  }

  private capture(field: Field, immediate: boolean): void {
    const entry = this.active;
    if (!entry) return;
    let value = this.controls[field].value;
    if (field === "edgeOverlap") {
      const strategy = value as RoutingStrategy;
      if (strategy === "balanced") {
        // This is a reviewed action, never an autosaved edgeOverlap value.
        this.render();
        void this.previewBalanced(entry);
        return;
      }
      this.preview = undefined;
      if (!ROUTING_STRATEGIES.includes(strategy)) {
        this.render();
        return;
      }
      value = edgeOverlapForRoutingStrategy(strategy);
    }
    if (field === "labelPosition" && value === "auto") value = "";
    const previous = entry.values[field],
      state = this.ctx.state();
    const current =
      state?.snapshot.document.id === entry.target.modelId && state.view.id === entry.target.viewId
        ? valuesOf(state.view.layout)[field]
        : undefined;
    entry.values[field] = value;
    // Undo or a remote snapshot can arrive before deferred form rendering. An
    // explicit change still wins even when it matches the stale displayed value.
    if (!entry.task && current === value) entry.dirty.delete(field);
    else if (value !== previous || (current !== undefined && current !== value)) {
      entry.dirty.add(field);
      entry.saved = false;
    }
    this.clearTimer(entry);
    if (entry.dirty.size && !entry.task && !entry.error && !invalid(entry.values))
      this.schedule(entry, immediate ? 0 : 350);
    this.render();
  }

  private async previewBalanced(entry: Entry): Promise<void> {
    if (!this.ctx.previewBalanced || this.preview?.entry === entry) return;
    const request = { entry };
    this.preview = request;
    const current = () => {
      const state = this.ctx.state();
      return (
        this.preview === request &&
        this.active === entry &&
        state?.snapshot.document.id === entry.target.modelId &&
        state.view.id === entry.target.viewId
      );
    };
    try {
      // The layout launcher flushes settings. Keeping this separate from
      // Entry.task avoids waiting on the dialog from its own save preparation.
      await this.ctx.previewBalanced(entry.target, current);
    } catch (error) {
      this.ctx.report(error);
    } finally {
      if (this.preview === request) this.preview = undefined;
      this.render();
    }
  }

  private schedule(entry: Entry, delay: number): void {
    if (entry.timer !== undefined) return;
    entry.timer = setTimeout(() => {
      entry.timer = undefined;
      void this.flushEntry(entry);
    }, delay);
  }

  private clearTimer(entry: Entry): void {
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    entry.timer = undefined;
  }

  private async flushEntry(entry: Entry): Promise<boolean> {
    this.clearTimer(entry);
    if (entry.task) {
      const saved = await entry.task;
      return saved && entry.dirty.size ? this.flushEntry(entry) : saved;
    }
    if (entry.error || invalid(entry.values)) {
      this.render();
      return false;
    }
    if (!entry.dirty.size) return true;
    if (this.active !== entry || !this.ctx.ready()) return false;
    const draft: ConnectionSettingsDraft = {};
    for (const field of entry.dirty)
      Object.assign(draft, {
        [field]: Object.hasOwn(ranges, field)
          ? Number(entry.values[field])
          : entry.values[field] || undefined,
      });
    return this.run(entry, draft);
  }

  private run(
    entry: Entry,
    draft: ConnectionSettingsDraft,
    action?: ConnectionSettingsAction,
  ): Promise<boolean> {
    const submitted = new Map(
      (Object.keys(draft) as Field[]).map((field) => [field, entry.values[field]]),
    );
    // Publish the task before application code can synchronously render an optimistic snapshot.
    const task = Promise.resolve()
      .then(() => this.ctx.apply(draft, entry.target, action))
      .then((applied) => {
        if (!applied) throw new Error("Changes were not saved. Review the issue, then retry.");
        for (const [field, value] of submitted)
          if (entry.values[field] === value) entry.dirty.delete(field);
        entry.saved = true;
        entry.error = undefined;
        entry.retryAction = undefined;
        return true;
      })
      .catch((error) => {
        const retryable = !(
          error &&
          typeof error === "object" &&
          "retryable" in error &&
          error.retryable === false
        );
        entry.error = {
          message: error instanceof Error ? error.message : String(error),
          retryable,
        };
        if (!retryable)
          entry.error.message +=
            " Review Sync status before continuing; this change will not be replayed automatically.";
        entry.retryAction = action;
        this.ctx.report(error);
        return false;
      })
      .then((saved) => {
        entry.task = undefined;
        // Newer input is retained during a request. Errors never cause an automatic retry.
        if (saved && entry.dirty.size && this.active === entry && !invalid(entry.values))
          this.schedule(entry, 0);
        this.render();
        return saved;
      });
    entry.task = task;
    this.render();
    return task;
  }
}
