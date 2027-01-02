import type { McpServer } from "@modelcontextprotocol/server";
import { createSourceRepairSession, type SourceRepairOptions } from "./source-repair/index.ts";
export interface SourceRepairToolHostOptions extends Omit<SourceRepairOptions, "root"> {
    readonly root: string;
}
export declare function registerSourceRepairTools(server: McpServer, host: SourceRepairToolHostOptions): void;
/** Internal staged host registration. The public library registration is unchanged. */
export declare function registerOwnerBoundSourceRepairTools(server: McpServer, host: SourceRepairToolHostOptions): void;
/** Trusted host-only injection point for lifecycle tests and the default server factory. */
export declare function registerSourceRepairToolsWithSessionFactory(server: McpServer, host: SourceRepairToolHostOptions, createSession: typeof createSourceRepairSession, ownerAware?: boolean): void;
