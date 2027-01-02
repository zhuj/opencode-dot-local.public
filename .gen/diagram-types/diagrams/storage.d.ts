import { type Diagnostic, type ModelDocument, type ModelRepository, type ModelSnapshot, type ModelSourceScope, type ModelSummary } from "./contracts.js";
export declare function assertSafeId(id: string): void;
export declare const serializeDocument: (document: ModelDocument) => string;
export declare const checksumBytes: (bytes: string | Buffer) => string;
export declare const checksumDocument: (document: ModelDocument) => string;
/** JSON source of truth. Cooperating processes share lock directories; commits replace one complete snapshot. */
export declare class FileModelRepository implements ModelRepository {
    readonly directory: string;
    private readonly ready;
    private issues;
    constructor(directory: string);
    private initialize;
    private file;
    private readBytes;
    get(id: string): Promise<ModelSnapshot>;
    list(): Promise<ModelSummary[]>;
    getIssues(): Diagnostic[];
    private lock;
    private replace;
    create(input: ModelDocument, sourceScope?: ModelSourceScope): Promise<ModelSnapshot>;
    transact(id: string, expectedRevision: number, expectedChecksum: string, transform: (document: ModelDocument) => ModelDocument): Promise<ModelSnapshot>;
    watchChanges(callback: (id: string) => void): Promise<() => void>;
}
