import { type ConfinedDirectory } from "./confined-directory.ts";
export interface OwnedStagePublishOutcome {
    /** The destination was published and stage cleanup + parent sync confirmed. */
    durable: boolean;
    /** Post-publication failure (cleanup/sync) when durable is false. */
    error?: unknown;
}
export declare class OwnedStage {
    readonly path: string;
    private readonly name;
    private readonly handle;
    private readonly parent;
    private readonly release;
    private readonly destinationName?;
    private readonly verifyDestination?;
    private readonly verifyMutation?;
    private readonly notePublication?;
    private readonly runPublication?;
    private readonly verifyStageEntry?;
    readonly checksum: string;
    private published;
    private attempted;
    private publicationResult;
    private cleanupResult;
    private constructor();
    private readonly byteLength;
    static create(destination: string, payload: string | Uint8Array, parent: ConfinedDirectory, release: () => void, target?: {
        readonly name: string;
        readonly verify: () => Promise<void>;
        readonly verifyMutation?: () => Promise<void>;
        readonly verifyStageEntry?: (name: string) => Promise<void>;
        readonly notePublication?: () => void;
        readonly runPublication?: (work: () => Promise<OwnedStagePublishOutcome>) => Promise<OwnedStagePublishOutcome>;
    }): Promise<OwnedStage>;
    private assertOpen;
    private verifyPayload;
    publish(createOnly: boolean, mode?: number): Promise<OwnedStagePublishOutcome>;
    /** Identity of the installed inode, while the original stage descriptor is still held. */
    publishedIdentity(): Promise<{
        readonly dev: bigint;
        readonly ino: bigint;
    }>;
    /** Reject a changed logical destination before reading its checksum or publishing. */
    verifyTarget(): Promise<void>;
    private publishOnce;
    private removeOwnedName;
    cleanup(): Promise<void>;
    private dispose;
}
