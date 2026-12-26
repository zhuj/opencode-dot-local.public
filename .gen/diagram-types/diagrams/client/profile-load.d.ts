import type { ModelDocument, ModelSnapshot, Operation, Profile } from "../contracts.js";
export interface ModelObservation {
    snapshot: ModelSnapshot;
    profile?: Profile;
}
interface VersionedProfile {
    revision: number;
    checksum: string;
    profile: Profile;
}
export declare function loadModelProfile(readSnapshot: () => Promise<ModelSnapshot>, readProfile: () => Promise<VersionedProfile>, initialSnapshot?: ModelSnapshot): Promise<{
    snapshot: ModelSnapshot;
    profile: Profile;
}>;
export declare function rebaseModelConflict({ current, readLatest, accept, rebase, }: {
    current: () => {
        snapshot: ModelSnapshot;
        sequence: number;
    } | undefined;
    readLatest: () => Promise<ModelObservation>;
    accept: (observation: ModelObservation) => void;
    rebase: (snapshot: ModelSnapshot) => Operation[] | undefined;
}): Promise<{
    snapshot: ModelSnapshot;
    operations: Operation[];
} | undefined>;
/** A guarded diagram commit preserves native sources. Its profile can still
 * change when pins or the authored type references used by composition change. */
export declare function sameDiagramProfileInputs(left: ModelDocument, right: ModelDocument, mounted?: Profile): boolean;
export {};
