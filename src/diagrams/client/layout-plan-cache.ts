import type { ModelSnapshot, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";
import type { LayoutRunOptions } from "./schematic-layout-runner.js";

interface LayoutPlanInput {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
}
interface Entry {
  serialized: string;
  characters: number;
}

const cancelled = () => Object.assign(new Error("Layout was cancelled."), { name: "AbortError" });

/**
 * Reuses completed calculations, never authoritative model reads or writes.
 * A preview and Apply can share a result only for the same immutable working
 * document and identical versioned inputs.
 * Serializing the profile also detects in-place profile edits. Values cross a
 * JSON boundary so callers cannot mutate the retained plan.
 */
export class CompletedLayoutPlans {
  private readonly entries = new Map<string, Entry>();
  private readonly documentIds = new WeakMap<ModelSnapshot["document"], number>();
  private nextDocumentId = 0;
  private characters = 0;

  constructor(
    private readonly maxEntries = 4,
    private readonly maxCharacters = 4_000_000,
  ) {
    if (
      !Number.isInteger(maxEntries) ||
      maxEntries < 1 ||
      !Number.isInteger(maxCharacters) ||
      maxCharacters < 1
    )
      throw new RangeError("Layout cache limits must be positive integers.");
  }

  async plan(
    input: LayoutPlanInput,
    options: FiniteLayoutOptions,
    compute: () => Promise<LayoutPlan>,
    run: LayoutRunOptions = {},
  ): Promise<LayoutPlan> {
    if (run.signal?.aborted) throw cancelled();
    const { snapshot, profile, viewId } = input;
    // Working documents are immutable, but several local versions can share the
    // same last-confirmed revision/checksum while writes are queued. Identity
    // distinguishes them without serializing the entire graph on every preview.
    let documentId = this.documentIds.get(snapshot.document);
    if (documentId === undefined) {
      documentId = ++this.nextDocumentId;
      this.documentIds.set(snapshot.document, documentId);
    }
    const key = JSON.stringify([
      documentId,
      snapshot.document.id,
      snapshot.document.revision,
      snapshot.checksum,
      viewId,
      profile,
      options,
    ]);
    const cached = this.entries.get(key);
    if (cached) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      run.onProgress?.({ stage: "finalizing" });
      if (run.signal?.aborted) throw cancelled();
      return JSON.parse(cached.serialized) as LayoutPlan;
    }
    // Each caller retains its own worker and cancellation lifetime. In-flight
    // work is deliberately not shared with a preview that can be cancelled.
    const result = await compute();
    if (run.signal?.aborted) throw cancelled();
    const serialized = JSON.stringify(result);
    const characters = key.length + serialized.length;
    if (characters <= this.maxCharacters) {
      const previous = this.entries.get(key);
      if (previous) {
        this.characters -= previous.characters;
        this.entries.delete(key);
      }
      while (
        this.entries.size &&
        (this.entries.size >= this.maxEntries || this.characters + characters > this.maxCharacters)
      ) {
        const oldest = this.entries.keys().next().value!;
        this.characters -= this.entries.get(oldest)!.characters;
        this.entries.delete(oldest);
      }
      this.entries.set(key, { serialized, characters });
      this.characters += characters;
    }
    return result;
  }
}

export const completedLayoutPlans = new CompletedLayoutPlans();
