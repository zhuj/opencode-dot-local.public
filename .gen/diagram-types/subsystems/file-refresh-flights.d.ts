import { FrameworkError } from "../lib/errors.ts";
export type FileRefreshMode = "lexical" | "embedding";
export interface FileRefreshOptions {
    readonly withEmbeddings?: boolean;
    readonly signal?: AbortSignal;
}
export type FileRefreshReceipt<Receipt> = Receipt & {
    readonly mode: FileRefreshMode;
};
export declare function fileRefreshProviderUnavailable(): FrameworkError;
/** Serialize refreshes of one cache, sharing only work that can satisfy a caller's mode. */
export declare class FileRefreshFlights<Receipt extends object> {
    private readonly refresh;
    private active;
    private pending;
    constructor(refresh: (mode: FileRefreshMode, signal: AbortSignal) => Promise<Receipt>);
    run(mode: FileRefreshMode, signal?: AbortSignal): Promise<FileRefreshReceipt<Receipt>>;
    private advance;
    private perform;
}
