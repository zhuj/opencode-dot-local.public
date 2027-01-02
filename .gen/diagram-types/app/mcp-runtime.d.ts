import type { FrameworkConfig } from "../lib/types.ts";
import { type OwnerBoundVaultAdmission } from "../lib/vault/owner-admission.ts";
import { type WorkflowProfile } from "../subsystems/workflows/workflow-profiles.ts";
/** One native source runtime per host, shared by every protocol instance and its editor. */
interface McpRuntimeOptions {
    projectRoot: string;
    config: FrameworkConfig;
    profile?: WorkflowProfile;
}
export declare function createMcpRuntime(options: McpRuntimeOptions): Promise<{
    close(): Promise<void>;
    facade: import("../lib/source-access/types.ts").SourceAccess;
}>;
/** Internal staged composition. This route never creates or enrolls the source layout. */
export declare function createOwnerBoundMcpRuntime(options: McpRuntimeOptions, admission?: OwnerBoundVaultAdmission): Promise<{
    facade: import("../lib/source-access/types.ts").SourceAccess;
    close(): Promise<void>;
}>;
export {};
