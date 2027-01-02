import type { FrameworkConfig } from "./types.ts";
import type { ConfinedFilesystem } from "./vault/confined-filesystem.ts";
interface JournalSource {
    readonly directory: string;
    readonly filename: RegExp;
    readonly recordedAt: (path: string, raw: string) => string | undefined;
    readonly latest?: string;
}
/** One instance per journal. Call only under its writer lock, after settling publication. */
export declare class JournalRetention {
    private known;
    prune(files: ConfinedFilesystem, policy: FrameworkConfig["journalRetention"], source: JournalSource): Promise<void>;
}
export {};
