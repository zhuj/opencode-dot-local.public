import type { EdgeLabelPlacement, EdgeRouting, Point } from "../contracts.js";
import { type CaptionRouteOptions, routeCaption } from "../edge-labels.js";
import { draggedLabelPlacement } from "./label-gesture.js";
import { equalDraftValue } from "./live-draft.js";

interface CaptionPositionFields {
  readonly segment: number;
  readonly percent: number;
  readonly offset: number;
}

export interface CaptionPositionPreview {
  readonly seed: EdgeLabelPlacement | undefined;
}

export function seedCaptionPosition(
  caption: string,
  points: readonly Point[],
  options: CaptionRouteOptions,
): EdgeLabelPlacement | undefined {
  const rendered = routeCaption(caption, points, options);
  if (!rendered) return;
  const origin =
    options.routing === "smooth"
      ? rendered.center
      : { x: rendered.x, y: rendered.y + (rendered.lines.length - 1) * 14 };
  return draggedLabelPlacement(points, origin, options.routing);
}

const displayPercent = (ratio: number) => Number((ratio * 100).toFixed(6));

/** Keep a local seed distinct from the values sent through guarded autosave. */
export class CaptionPositionDraft {
  private reference: EdgeLabelPlacement | undefined;
  private original: EdgeLabelPlacement | null;
  private value: EdgeLabelPlacement | null;
  private expanded: boolean;

  constructor(saved?: EdgeLabelPlacement | null, preview?: CaptionPositionPreview) {
    this.reference = saved ?? preview?.seed;
    this.original = saved ?? null;
    this.value = this.original;
    this.expanded = !!(saved || preview);
  }

  get custom(): boolean {
    return this.expanded;
  }

  get placement(): EdgeLabelPlacement | null {
    return this.value;
  }

  get basis(): EdgeLabelPlacement["basis"] {
    return (this.value ?? this.reference)?.basis;
  }

  get fields(): CaptionPositionFields | undefined {
    const position = this.value ?? this.reference;
    return (
      position && {
        segment: position.segment,
        percent: displayPercent(position.ratio),
        offset: position.offset,
      }
    );
  }

  open(seed: EdgeLabelPlacement | undefined): void {
    if (this.expanded) return;
    this.expanded = true;
    this.reference = seed;
  }

  auto(): boolean {
    const changed = this.value !== null;
    this.expanded = false;
    this.original = this.value = null;
    this.reference = undefined;
    return changed;
  }

  edit({ segment, percent, offset }: CaptionPositionFields, routing: EdgeRouting): boolean {
    if (
      !this.expanded ||
      !Number.isInteger(segment) ||
      segment < 0 ||
      segment > 128 ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent > 100 ||
      !Number.isFinite(offset) ||
      Math.abs(offset) > 1_000_000
    )
      return false;
    const reference = this.reference;
    // An offset or segment edit must not rewrite the exact ratio behind the percentage display.
    const ratio =
      reference && percent === displayPercent(reference.ratio) ? reference.ratio : percent / 100;
    const next =
      reference &&
      segment === reference.segment &&
      ratio === reference.ratio &&
      offset === reference.offset
        ? this.original
        : {
            segment,
            ratio,
            offset,
            ...(routing === "smooth" || this.basis === "curve" ? { basis: "curve" as const } : {}),
          };
    if (equalDraftValue(this.value, next)) return false;
    this.value = next;
    return true;
  }
}

/** Mode input fires before change; let only a real clear reach the form's autosave handler. */
export function bindCaptionPositionMode(
  control: EventTarget & { readonly value: string },
  actions: { open(): void; reset(): boolean },
): void {
  control.addEventListener("input", (event) => event.stopPropagation());
  control.addEventListener("change", (event) => {
    if (control.value === "auto" && actions.reset()) return;
    event.stopPropagation();
    if (control.value === "custom") actions.open();
  });
}

type PositionInput = EventTarget & {
  required: boolean;
  readonly validity: Pick<ValidityState, "valid">;
  readonly valueAsNumber: number;
};

export function bindCaptionPositionFields(
  { segment, percent, offset }: Record<keyof CaptionPositionFields, PositionInput>,
  edit: (fields: CaptionPositionFields) => void,
): void {
  const inputs = [segment, percent, offset];
  const read = () => {
    for (const input of inputs) input.required = true;
    if (inputs.some((input) => !input.validity.valid)) return;
    edit({
      segment: segment.valueAsNumber,
      percent: percent.valueAsNumber,
      offset: offset.valueAsNumber,
    });
  };
  for (const input of inputs) {
    input.addEventListener("input", read);
    input.addEventListener("change", read);
  }
}
