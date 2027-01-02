import type { McpServer } from "@modelcontextprotocol/server";
import { createSourceRepairSession } from "./lib/source-repair/index.ts";
import type { FrameworkConfig, ObjectFacade } from "./lib/types.ts";
import type { OwnerBoundVaultAdmission } from "./lib/vault/owner-admission.ts";
import { type ObjectToolsOptions } from "./mcp.ts";
/** Keep the library's existing server opt-in; only CLI serve installs these tools by default. */
export declare function createMaterializationServer(facade: ObjectFacade, config: FrameworkConfig, createRepairSession?: typeof createSourceRepairSession, diagram?: ObjectToolsOptions["diagram"], hostOptions?: Pick<ObjectToolsOptions, "projectRoot" | "toolCatalog">): McpServer;
/** Trusted factory for a host that has independently fenced every other reachable tool. */
export declare function createAdmittedMaterializationRepairFactory(facade: ObjectFacade, config: FrameworkConfig, admission: OwnerBoundVaultAdmission): typeof createSourceRepairSession;
/** Register only the admitted repair surface; never registers independent file or diagram tools. */
export declare function registerAdmittedMaterializationRepair(server: McpServer, facade: ObjectFacade, config: FrameworkConfig, admission: OwnerBoundVaultAdmission): void;
