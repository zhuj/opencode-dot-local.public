import type { ModelSnapshot, SafeCopyRequest, SafeCopyResult } from "../contracts.js";
import "./safe-copy-ui.css";
interface SafeCopyContext {
    snapshot: ModelSnapshot;
    isCurrent(): boolean;
    submit(request: SafeCopyRequest): Promise<SafeCopyResult>;
    open(result: SafeCopyResult): Promise<void>;
}
export declare function openSafeCopyDialog(ctx: SafeCopyContext): void;
export {};
