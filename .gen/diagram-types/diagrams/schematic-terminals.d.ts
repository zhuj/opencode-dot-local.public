import type { EdgeOverlap, Point } from "./contracts.js";
import type { SchematicEndpointWork } from "./schematic-endpoints.js";
/** Reserve every endpoint once; the current edge keeps its own short departure open. */
export declare class SchematicTerminalReservations {
    private readonly commonNodeFans;
    private readonly paths;
    private readonly pathOwners;
    private readonly offsets;
    private readonly index;
    private readonly keys;
    constructor(work: readonly SchematicEndpointWork[], sharedKey?: (item: SchematicEndpointWork, end: "source" | "target") => string, commonNodeFans?: EdgeOverlap);
    private shared;
    pathsFor(current: SchematicEndpointWork): Point[][];
    overlaps(core: readonly Point[], current: SchematicEndpointWork): boolean;
}
