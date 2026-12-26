import type { ObjectFacade } from "../../lib/types.ts";
/** Probe only the redundant prefix. A negative result never certifies overall source coverage. */
export declare function sourceVisibility(facade: ObjectFacade): Promise<{
    state: string;
    probeComplete: boolean;
    revision: null;
    scope?: undefined;
    count?: undefined;
    entryLimit?: undefined;
    locations?: undefined;
    locationsOmitted?: undefined;
    nextAction?: undefined;
} | {
    state: string;
    scope: string;
    probeComplete: boolean;
    count: number;
    entryLimit: number;
    locations: {
        directory: string;
        count: number;
    }[];
    locationsOmitted: boolean;
    revision: string;
    nextAction: string;
}>;
