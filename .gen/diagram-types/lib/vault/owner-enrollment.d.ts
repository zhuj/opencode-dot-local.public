import type { VaultCoordinatorOptions } from "./owner-coordinator.ts";
/** An exclusive, create-only enrollment. Parents must already exist and be trusted. */
export declare function enrollFreshVault(options: VaultCoordinatorOptions): Promise<void>;
