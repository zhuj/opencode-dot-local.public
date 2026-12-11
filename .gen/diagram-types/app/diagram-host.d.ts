import type { ModelService } from "#diagram/service.js";
import type { FrameworkConfig, ObjectFacade } from "../lib/types.ts";
interface DiagramHostOptions {
    readonly projectRoot: string;
    readonly config: FrameworkConfig;
    readonly facade?: ObjectFacade;
}
/** Legacy writers use a different manifest, journal, cache and lock. Never adopt them. */
export declare function assertNoLegacyDiagramMount(projectRoot: string): Promise<void>;
/** The project owns the primary diagram; additional models stay under its diagrams directory. */
export declare function prepareDiagramHost(options: DiagramHostOptions): Promise<{
    storagePaths: string[];
    storageParent: string;
    objectRoot: string;
    primarySource: {
        projectRoot: string;
        facade?: ObjectFacade;
        config: FrameworkConfig;
    };
}>;
/** MCP discovers tools without opening a model, watcher, or Studio database. */
export declare function lazyDiagramService(options: DiagramHostOptions): {
    get(): Promise<ModelService>;
    close(): Promise<void>;
};
export {};
