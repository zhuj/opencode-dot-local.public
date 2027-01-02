import { FrameworkError } from "../errors.ts";
import { SqliteProcessLock, type SqliteProcessLockOptions } from "../sqlite/process-lock.ts";
import { assertDatabaseSourcesDisjoint } from "../storage-source-boundary.ts";
import type { ConfinedDirectory } from "./confined-directory.ts";
import { type OwnerBoundVaultAdmission, reopenAdmittedVaultBinding } from "./owner-admission.ts";
import {
  VaultOwnerBinding,
  type VaultOwnerBindingOptions,
  type VaultPublicationTarget,
} from "./owner-binding.ts";
import { type RepairBackups, withRepairBackupAction } from "./repair-backups.ts";

export interface VaultCoordinatorOptions
  extends VaultOwnerBindingOptions,
    Omit<SqliteProcessLockOptions, "path" | "mode"> {}

interface OwnerStorageAdmission {
  readonly cachePath: string;
  readonly withSourceRoot: (verify: (root: ConfinedDirectory) => Promise<void>) => Promise<void>;
}

/** Internal store accessor, not an authority marker. */
export const ATTEST_VAULT_WRITER = Symbol("attest vault writer");

const coordinatorKey = Symbol("admitted vault coordinator");
const leaseBrand = Symbol("vault publication lease");
export type VaultPublicationLease = { readonly [leaseBrand]: true };

const leases = new WeakMap<
  VaultPublicationLease,
  { readonly binding: VaultOwnerBinding; readonly signal: AbortSignal | undefined }
>();

function expiredLease(): FrameworkError {
  return new FrameworkError(
    "VAULT_PUBLICATION_REFUSED",
    "A live vault publication lease is required.",
  );
}

/** Verify the descriptor and leaf that the caller will actually use at the publication syscall. */
export async function verifyVaultPublication(
  lease: VaultPublicationLease,
  target: VaultPublicationTarget,
): Promise<void> {
  const held = leases.get(lease);
  if (!held) throw expiredLease();
  held.signal?.throwIfAborted();
  await held.binding.verifyPublicationTarget({ ...target });
  if (leases.get(lease) !== held) throw expiredLease();
  held.signal?.throwIfAborted();
}

/** Held auxiliary recovery only; the ordinary publication verifier does not accept these targets. */
export async function withVaultRepairBackups<A>(
  lease: VaultPublicationLease,
  recoveryRoot: string,
  actionId: string,
  maxBytes: number,
  notePublication: () => void,
  work: (backups: RepairBackups) => Promise<A>,
): Promise<A> {
  const held = leases.get(lease);
  if (!held) throw expiredLease();
  const assertHeld = () => {
    if (leases.get(lease) !== held) throw expiredLease();
    held.signal?.throwIfAborted();
  };
  assertHeld();
  return held.binding.withRepairRecoveryBase(recoveryRoot, (base) => {
    assertHeld();
    return withRepairBackupAction(base, actionId, maxBytes, assertHeld, notePublication, work);
  });
}

function attachCloseError(primary: unknown, error: unknown): void {
  try {
    Object.defineProperty(primary, "closeError", { value: error, configurable: true });
  } catch {
    // Preserve the primary error even if it is not extensible.
  }
}

/** The only writer-facing entry point: admission and native lock share one lifetime. */
export class VaultCoordinator {
  #binding: VaultOwnerBinding;
  #lock: SqliteProcessLock;
  #verifyStorage: () => Promise<void>;
  #closing: Promise<void> | undefined;

  private constructor(
    key: typeof coordinatorKey,
    binding: VaultOwnerBinding,
    lock: SqliteProcessLock,
    verifyStorage: () => Promise<void>,
  ) {
    if (key !== coordinatorKey)
      throw new FrameworkError(
        "CONFIG",
        "A vault coordinator must be opened through owner admission.",
      );
    this.#binding = binding;
    this.#lock = lock;
    this.#verifyStorage = verifyStorage;
  }

  static async open(
    options: VaultCoordinatorOptions,
    storage?: OwnerStorageAdmission,
    admission?: OwnerBoundVaultAdmission,
  ): Promise<VaultCoordinator> {
    const configured = { ...options };
    const binding =
      admission === undefined
        ? await VaultOwnerBinding.admit(configured)
        : await reopenAdmittedVaultBinding(admission, configured);
    let lock: SqliteProcessLock | undefined;
    try {
      const verifyStorage = async () => {
        if (!storage) return;
        await storage.withSourceRoot(async (root) => {
          await binding.verifySourceRoot(root);
          await binding.verifyCacheDisjoint(storage.cachePath);
          await assertDatabaseSourcesDisjoint(
            root.absolute,
            [storage.cachePath, binding.coordinatorPath],
            configured.allowedSymlinkRoots ?? [root.absolute],
          );
          await binding.verifySourceRoot(root);
        });
      };
      await verifyStorage();
      lock = await SqliteProcessLock.open(
        { ...configured, path: binding.coordinatorPath, mode: "existing" },
        () => binding.verify(),
      );
      await binding.verify();
      return new VaultCoordinator(coordinatorKey, binding, lock, verifyStorage);
    } catch (error) {
      try {
        if (lock) await lock.close();
      } catch (closeError) {
        attachCloseError(error, closeError);
      }
      await binding.close().catch((closeError: unknown) => attachCloseError(error, closeError));
      throw error;
    }
  }

  async attestWriter(request: VaultOwnerBindingOptions): Promise<() => void> {
    const verify = await this.#binding.attestSameOwner(request);
    return () => {
      if (this.#closing) throw expiredLease();
      verify();
    };
  }

  verifyStorage(): Promise<void> {
    return this.#verifyStorage();
  }

  /** Work must await every publication it issues; the lease cannot escape the callback. */
  run<A>(work: (lease: VaultPublicationLease) => A | Promise<A>, signal?: AbortSignal): Promise<A> {
    return this.#lock.run(async () => {
      const lease: VaultPublicationLease = Object.freeze({ [leaseBrand]: true });
      leases.set(lease, { binding: this.#binding, signal });
      let result: A;
      try {
        result = await work(lease);
      } finally {
        leases.delete(lease);
      }
      await this.#binding.verify();
      return result;
    }, signal);
  }

  close(): Promise<void> {
    this.#closing ??= this.#close();
    return this.#closing;
  }

  async #close(): Promise<void> {
    try {
      await this.#lock.close();
    } catch (error) {
      await this.#binding
        .close()
        .catch((closeError: unknown) => attachCloseError(error, closeError));
      throw error;
    }
    await this.#binding.close();
  }
}
