/** Host-only runtime entry points. Executables, environment values, and MCP leases stay here. */

export type { AcpMcpServer, OpenCodeRuntimeOptions } from "./adapters/opencode.ts";
export { createOpenCodeRuntime, probeOpenCodeProfile } from "./adapters/opencode.ts";
export { ADP_SCHEMA_COMMIT, importAdpDefinition, loadProfileDefinition } from "./adp-import.ts";
export { discoverOpenCodeMcp, prepareNativeMcpOverride } from "./native-mcp.ts";
export {
  loadAgentConfig,
  parseAgentConfig,
  parseAgentProfile,
  resolveAgentExecutable,
} from "./profile-config.ts";
export { discoverProjectSkills, loadProjectSkill, scanProjectSkills } from "./skills.ts";
