import { type ModelRepository, type ModelSnapshot, type Profile } from "./contracts.js";
export declare const MAX_STRUCTREE_CARD_DIMENSION = 1000000;
type Fit = "overflow" | "fits" | "indeterminate";
type UnavailableReason = "unsupported-view" | "occurrence-not-visible" | "unsupported-source" | "markdown-hidden" | "unsupported-storage" | "unsupported-geometry" | "candidate-too-narrow" | "source-not-found" | "source-denied" | "source-read-unavailable" | "source-identity-mismatch" | "source-version-unverified" | "source-stale" | "source-partial";
/** Estimate only the authored Content section against a single node's embed box. */
export declare function measureStructreeCard(repository: ModelRepository, modelId: string, snapshot: ModelSnapshot, profile: Profile, viewId: string, { occurrenceId, width }: {
    occurrenceId: string;
    width: number;
}, signal?: AbortSignal): Promise<{
    status: "unavailable";
    reason: UnavailableReason;
    occurrenceId: string;
    current?: {
        width: number;
        height: number;
    } | undefined;
    candidate: {
        width: number;
    };
    source?: {
        checksum: string;
        projectedChecksum: string;
    } | undefined;
} | {
    status: "estimated";
    occurrenceId: string;
    source: {
        checksum: string;
        projectedChecksum: string;
        basis: string;
    };
    current: {
        bodyWidth: number;
        availableBodyHeight: number;
        estimatedBodyHeight: number;
        estimatedHorizontalOverflow: boolean;
        width: number;
        height: number;
        fit: Fit;
    };
    candidate: {
        bodyWidth: number;
        availableBodyHeight: number;
        estimatedBodyHeight: number;
        estimatedHorizontalOverflow: boolean;
        width: number;
        preferredHeight: number;
        fit: Fit;
    };
    basis: {
        units: string;
        geometry: string;
        text: string;
        truncated: boolean;
        maxBodyCodeUnits: number;
        minPreferredHeight: number;
        maxDimension: number;
        limitation?: string | undefined;
        excluded: string[];
    };
}>;
export {};
