import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { FrameworkError } from "./errors.ts";

export interface SnapshotMetadata {
  readonly id: string;
  readonly observedAt: string;
  readonly expiresAt: string;
}

export interface SnapshotLimits {
  readonly ttlMs: number;
  readonly maxSnapshots: number;
  /** Aggregate UTF-8 serialized payload accounting, not a JavaScript heap limit. */
  readonly maxSerializedBytes: number;
  readonly maxItems: number;
}

interface Retained<T> {
  readonly value: T;
  readonly metadata: SnapshotMetadata;
  readonly scope: string;
  readonly items: number;
  readonly bytes: number;
  readonly expires: number;
}

export type SnapshotRetention =
  | { readonly retained: true; readonly metadata: SnapshotMetadata }
  | { readonly retained: false; readonly reason: "item-limit" | "byte-limit" };

/** Short-lived, process-local immutable observations with authenticated continuation offsets. */
export class BoundedSnapshotStore<T> {
  readonly limits: SnapshotLimits;
  private readonly entries = new Map<string, Retained<T>>();
  private readonly secret = randomBytes(32);
  private bytes = 0;

  constructor(
    limits: SnapshotLimits,
    private readonly now: () => number = Date.now,
  ) {
    this.limits = Object.freeze({ ...limits });
    for (const value of Object.values(limits))
      if (!Number.isSafeInteger(value) || value < 1)
        throw new FrameworkError("CONFIG", "Snapshot limits must be positive safe integers.");
  }

  retain(
    scope: string,
    value: T,
    accounting: {
      readonly items: number;
      readonly serializedBytes: number;
      readonly observedAt: string;
    },
    signal?: AbortSignal,
  ): SnapshotRetention {
    signal?.throwIfAborted();
    if (
      !Number.isSafeInteger(accounting.items) ||
      accounting.items < 0 ||
      !Number.isSafeInteger(accounting.serializedBytes) ||
      accounting.serializedBytes < 0
    )
      throw new FrameworkError(
        "VALIDATION",
        "Snapshot accounting must be nonnegative safe integers.",
      );
    this.prune();
    if (accounting.items > this.limits.maxItems) return { retained: false, reason: "item-limit" };
    if (accounting.serializedBytes > this.limits.maxSerializedBytes)
      return { retained: false, reason: "byte-limit" };
    const stored = structuredClone(value);
    signal?.throwIfAborted();
    while (
      this.entries.size >= this.limits.maxSnapshots ||
      this.bytes + accounting.serializedBytes > this.limits.maxSerializedBytes
    ) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.remove(oldest);
    }
    const id = randomBytes(16).toString("hex");
    const expires = this.now() + this.limits.ttlMs;
    const metadata = {
      id,
      observedAt: accounting.observedAt,
      expiresAt: new Date(expires).toISOString(),
    };
    this.entries.set(id, {
      value: stored,
      metadata,
      scope,
      items: accounting.items,
      bytes: accounting.serializedBytes,
      expires,
    });
    this.bytes += accounting.serializedBytes;
    return { retained: true, metadata: { ...metadata } };
  }

  cursor(metadata: SnapshotMetadata, offset: number): string {
    this.prune();
    const entry = this.entries.get(metadata.id);
    if (!entry) throw this.unavailable();
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > entry.items)
      throw new FrameworkError("VALIDATION", "Snapshot offset is outside the observed collection.");
    const payload = `sp1.${metadata.id}.${offset}`;
    return `${payload}.${this.signature(payload, entry.scope).toString("base64url")}`;
  }

  /** Only the selected projection is cloned; a page never copies the entire retained collection. */
  read<R>(
    cursor: string,
    scope: string,
    project: (value: Readonly<T>, offset: number, metadata: SnapshotMetadata) => R,
    signal?: AbortSignal,
  ): R {
    signal?.throwIfAborted();
    const match = /^sp1\.([a-f0-9]{32})\.(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(cursor);
    const id = match?.[1];
    const position = match?.[2];
    const signatureText = match?.[3];
    if (id === undefined || position === undefined || signatureText === undefined)
      throw new FrameworkError("INVALID_CURSOR", "The continuation cursor is malformed.");
    this.prune();
    const entry = this.entries.get(id);
    if (!entry) throw this.unavailable();
    const payload = `sp1.${id}.${position}`;
    const signature = Buffer.from(signatureText, "base64url");
    const expected = this.signature(payload, entry.scope);
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected))
      throw new FrameworkError("INVALID_CURSOR", "The continuation cursor is invalid.");
    if (scope !== entry.scope)
      throw new FrameworkError(
        "CURSOR_MISMATCH",
        "The continuation cursor belongs to a different query.",
      );
    const offset = Number(position);
    if (!Number.isSafeInteger(offset) || offset > entry.items)
      throw new FrameworkError("INVALID_CURSOR", "The continuation cursor offset is invalid.");
    this.entries.delete(entry.metadata.id);
    this.entries.set(entry.metadata.id, entry);
    const result = structuredClone(project(entry.value, offset, { ...entry.metadata }));
    signal?.throwIfAborted();
    return result;
  }

  clear(): void {
    this.entries.clear();
    this.bytes = 0;
  }

  private signature(payload: string, scope: string): Buffer {
    return createHmac("sha256", this.secret)
      .update(JSON.stringify([payload, scope]))
      .digest();
  }

  private remove(id: string): void {
    const entry = this.entries.get(id);
    if (entry) this.bytes -= entry.bytes;
    this.entries.delete(id);
  }

  private prune(): void {
    const now = this.now();
    for (const [id, entry] of this.entries) if (entry.expires <= now) this.remove(id);
  }

  private unavailable(): FrameworkError {
    return new FrameworkError(
      "SNAPSHOT_UNAVAILABLE",
      "The continuation snapshot expired or was evicted. Start a fresh list without a cursor.",
      { restartRequired: true },
    );
  }
}
