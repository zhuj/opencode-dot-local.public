import { type SourceTypeProfile } from "../../subsystems/domain-objects/storage.ts";
import { type ModelDocument } from "../contracts.js";
import { type StorageConfig } from "./config.js";
import type { ParsedFile } from "./transaction-preparation.js";
export declare const modelSourceDirectories: readonly [...(readonly [string, import("../../subsystems/domain-objects/storage.ts").ObjectSourceKind])[], readonly [".relations/annotations", "annotation"], readonly ["diagram/annotations", "annotation"], readonly ["views", "view"]];
interface InitialSource {
    readonly kind: Exclude<ParsedFile["kind"], "config">;
    readonly path: string;
    readonly contents: string;
    readonly expectedChecksum: null;
}
/** Share exact startup bytes between prospective projection and source commit. */
export declare function bootstrapModelSources(config: StorageConfig, document?: ModelDocument, sourceProfile?: SourceTypeProfile): {
    readonly config: StorageConfig;
    readonly manifest: {
        readonly path: ".local.yaml";
        readonly contents: string;
        readonly expectedChecksum: null;
    };
    readonly layout: InitialSource;
    readonly alternateLayoutPath: string;
    readonly sources: InitialSource[];
};
export {};
