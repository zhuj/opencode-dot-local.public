import { type IncomingMessage, type ServerResponse } from "node:http";
import { type SourcePerformanceReporter } from "../dot-local/performance.js";
import { type DotLocalRepositoryOptions } from "../dot-local/repository.js";
import { ModelService } from "../service.js";
export interface ServerOptions {
    dataDirectory?: string;
    storagePaths?: string[];
    storageParent?: string;
    primarySource?: DotLocalRepositoryOptions["primarySource"];
    searchReranker?: DotLocalRepositoryOptions["searchReranker"];
    objectRoot?: DotLocalRepositoryOptions["objectRoot"];
    trustLegacyStorage?: boolean;
    host?: string;
    port?: number;
    profileDirectory?: string;
    publicDirectory?: string;
    /** Optional shared binaries; only jq.wasm and libavoid.wasm are exposed under /assets/. */
    publicWasmDirectory?: string;
    demo?: boolean;
    geometryFlushDelayMs?: number;
    /** Derived indexes are rebuildable; false is useful for controlled comparisons. */
    deferIndex?: boolean;
    indexIdleMs?: number;
    /** Structured phase events share the HTTP X-Request-ID; headers summarize inclusive timings. */
    onPerformance?: SourcePerformanceReporter;
    /** The application supplies its shared stdio registration factory through this adapter. */
    mcp?: (service: ModelService) => {
        handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
        close(): Promise<void>;
    };
    /**
     * CLI `--no-security-restrictions` opt-out: skip the agent loopback gates.
     * Auth/bootstrap/expiry are disabled by the agent host itself; this flag only
     * permits the server bind. Unset preserves the loopback requirement exactly.
     */
    agentSecurityRestrictionsDisabled?: boolean;
    /** Optional editor-only agent application. Disabled hosts create no queue or runtime. */
    agent?: (service: ModelService) => Promise<{
        handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean>;
        listening(url: string): void;
        close(): Promise<void>;
    }>;
}
export declare function startServer(options: ServerOptions): Promise<{
    server: import("node:http").Server<typeof IncomingMessage, typeof ServerResponse>;
    service: ModelService;
    host: string;
    port: number;
    url: string;
    mcpUrl?: string | undefined;
    close(): Promise<void>;
}>;
