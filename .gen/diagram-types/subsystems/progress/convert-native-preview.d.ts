import type { ObjectFacade } from "../../lib/types.ts";
import { type ProgressDependencyConversionPlan } from "./convert-native-core.ts";
export declare function previewProgressDependencyConversions(facade: ObjectFacade, signal?: AbortSignal): Promise<ProgressDependencyConversionPlan>;
/**
 * NE5-evidence: writeStorageFileAtomic's namespace assertion rejects any
 * absolute route containing a semantic-owner segment (e.g. ".local/objects"),
 * which is exactly the vault layout of current projects
 * (.local/objects/work-items/...). The conversion write therefore uses
 * the same confined stage/publish primitive directly: confinement to the
 * record directory, checksum-guarded publish, and the caller guard
 * (directory-binding verify) run as verifyMutation. Claim fencing (NC2)
 * happens before this point per candidate.
 */
