import { homedir } from "node:os";
import path from "node:path";
import { readBoundedUtf8File } from "./bounded-file.ts";
import type { AgentMcpServerConfig, AgentProfile } from "./contracts.ts";

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const MAX_CONFIG_BYTES = 512 * 1024;
const allowedId = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;
export interface NativeMcpEntry {
  id: string;
  source: string;
  shape: "v1" | "v2";
  definition: Record<string, unknown>;
  delegated: boolean;
  managed: boolean;
}
export interface NativeMcpDiscovery {
  servers: AgentMcpServerConfig[];
  diagnostics: string[];
  complete: boolean;
  sources: string[];
  /** Host-only configuration: may contain credentials. Do not send this to the browser. */
  entries: NativeMcpEntry[];
}

/** JSONC parser preserving strings while removing comments and trailing commas. */
export function parseJsonc(source: string): unknown {
  if (Buffer.byteLength(source) > MAX_CONFIG_BYTES)
    throw new Error("Configuration exceeds the size limit.");
  const chars = [...source];
  let string = false;
  let escaped = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (string) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') string = false;
      continue;
    }
    if (c === '"') {
      string = true;
      continue;
    }
    if (c === "/" && chars[i + 1] === "/") {
      while (i < chars.length && chars[i] !== "\n") chars[i++] = " ";
    } else if (c === "/" && chars[i + 1] === "*") {
      chars[i++] = " ";
      chars[i++] = " ";
      while (i < chars.length && !(chars[i] === "*" && chars[i + 1] === "/")) {
        if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = " ";
        i++;
      }
      if (i >= chars.length) throw new Error("Unterminated configuration comment.");
      chars[i] = " ";
      chars[++i] = " ";
    }
  }
  string = false;
  escaped = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (string) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') string = false;
    } else if (c === '"') string = true;
    else if (c === ",") {
      let j = i + 1;
      while (j < chars.length && /\s/.test(chars[j])) j++;
      if (chars[j] === "}" || chars[j] === "]") chars[i] = " ";
    }
  }
  return JSON.parse(chars.join(""));
}

function substitute(value: string, env: NodeJS.ProcessEnv): string {
  if (value.length > 32_768 || value.includes("\0") || value.includes("{file:"))
    throw new Error("Unsupported native MCP file substitution or value size.");
  return value.replace(/\{env:([^}]+)\}/g, (_, name: string) => {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name) || env[name] === undefined)
      throw new Error("Native MCP environment reference is unavailable.");
    return env[name]!;
  });
}
function stringMap(
  value: unknown,
  env: NodeJS.ProcessEnv,
  headers = false,
): Record<string, string> {
  if (value === undefined) return {};
  if (!object(value) || Object.keys(value).length > 128)
    throw new Error("Unsupported native MCP environment or headers.");
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (
        typeof entry !== "string" ||
        (headers
          ? !/^[!#$%&'*+.^_`|~a-zA-Z0-9-]+$/.test(key)
          : !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key))
      )
        throw new Error("Unsupported native MCP environment or headers.");
      const resolved = substitute(entry, env);
      if (headers && /[\r\n]/.test(resolved)) throw new Error("Unsupported native MCP header.");
      return [key, resolved];
    }),
  );
}

function serverFromEntry(
  entry: NativeMcpEntry,
  cwd: string,
  profile: AgentProfile,
): AgentMcpServerConfig {
  if (!allowedId.test(entry.id))
    throw new Error("The native MCP name is not a supported editor server identity.");
  const config = entry.definition;
  const env = { ...process.env, ...profile.env };
  const enabled = config.disabled !== true && config.enabled !== false;
  if (config.type === "local" || config.transport === "stdio") {
    const command = config.command;
    if (
      !Array.isArray(command) ||
      !command.length ||
      command.length > 65 ||
      command.some((value) => typeof value !== "string")
    )
      throw new Error("Native MCP local command must be an argument array.");
    const parts = (command as string[]).map((value) => substitute(value, env));
    if (!parts[0]) throw new Error("Native MCP local command is empty.");
    if (config.cwd !== undefined && typeof config.cwd !== "string")
      throw new Error("Unsupported native MCP working directory.");
    entry.delegated = !entry.managed;
    return {
      id: entry.id,
      type: "stdio",
      command: parts[0],
      args: parts.slice(1),
      enabled,
      cwd: path.resolve(
        cwd,
        config.cwd === undefined ? "." : substitute(config.cwd as string, env),
      ),
      env: { ...profile.env, ...stringMap(config.environment ?? config.env, env) },
    };
  }
  if (config.type === "remote" || config.transport === "http") {
    if (typeof config.url !== "string") throw new Error("Native MCP remote URL is missing.");
    const url = substitute(config.url, env);
    const parsed = new URL(url);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.hash
    )
      throw new Error("Unsupported native MCP URL.");
    const headers = stringMap(config.headers, env, true);
    // OpenCode's OAuth store belongs to OpenCode. Static header credentials can
    // be delegated; OAuth/default auth remains in the runtime until connected.
    entry.delegated = !entry.managed && config.oauth === false;
    return { id: entry.id, type: "http", url, headers, enabled };
  }
  throw new Error("Unsupported native MCP transport.");
}

/** A bounded snapshot of known native configuration files; never executes them. */
export async function discoverOpenCodeMcp(
  cwd: string,
  profile: AgentProfile,
  options: { major?: 1 | 2 } = {},
): Promise<NativeMcpDiscovery> {
  const root = path.resolve(cwd);
  const env = { ...process.env, ...profile.env };
  const home = env.HOME ?? env.USERPROFILE ?? homedir();
  const globalDir = path.join(env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "opencode");
  const diagnostics: string[] = [];
  const sources: string[] = [];
  const entries = new Map<string, NativeMcpEntry>();
  const candidates: Array<{ file: string; managed: boolean }> = [];
  const addDir = (dir: string, managed = false) => {
    for (const name of ["opencode.json", "opencode.jsonc"])
      candidates.push({ file: path.join(dir, name), managed });
  };
  addDir(globalDir);
  if (env.OPENCODE_CONFIG)
    candidates.push({ file: path.resolve(root, env.OPENCODE_CONFIG), managed: false });
  const parents = [root];
  while (path.dirname(parents[0]) !== parents[0] && parents.length < 32)
    parents.unshift(path.dirname(parents[0]));
  if (parents.length === 32 && path.dirname(parents[0]) !== parents[0])
    diagnostics.push("Native MCP ancestor search reached its directory limit.");
  const projectDisabled =
    options.major === 1
      ? env.OPENCODE_DISABLE_PROJECT_CONFIG
      : (env.OPENCODE_CONFIG_PROJECT_DISABLE ?? env.OPENCODE_DISABLE_PROJECT_CONFIG);
  if (!["true", "1"].includes(projectDisabled ?? "")) {
    for (const dir of parents) addDir(dir);
    for (const dir of parents) addDir(path.join(dir, ".opencode"));
  }
  if (env.OPENCODE_CONFIG_DIR) addDir(path.resolve(root, env.OPENCODE_CONFIG_DIR));
  const merge = (document: unknown, source: string, managed: boolean) => {
    if (!object(document) || !object(document.mcp)) return;
    const shape = object(document.mcp.servers) ? "v2" : "v1";
    if (options.major && shape !== `v${options.major}`)
      diagnostics.push(
        `Native MCP configuration in ${source} uses ${shape} shape; runtime compatibility must be checked.`,
      );
    const configured =
      shape === "v2" ? (document.mcp.servers as Record<string, unknown>) : document.mcp;
    if (Object.keys(configured).length > 128) {
      diagnostics.push(`Native MCP server limit exceeded in ${source}.`);
      return;
    }
    for (const [id, value] of Object.entries(configured)) {
      if (!object(value)) {
        diagnostics.push(`Native MCP entry ${id} in ${source} is not a supported object.`);
        continue;
      }
      const previous = entries.get(id);
      const definition =
        shape === "v1" && previous?.shape === "v1"
          ? { ...previous.definition, ...value }
          : { ...value };
      entries.set(id, { id, definition, shape, source, delegated: false, managed });
    }
  };
  for (const { file, managed } of candidates) {
    if (sources.includes(file)) continue;
    try {
      const text = await readBoundedUtf8File(file, MAX_CONFIG_BYTES);
      merge(parseJsonc(text), file, managed);
      sources.push(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        diagnostics.push(`Native configuration could not be read: ${file}.`);
    }
  }
  if (env.OPENCODE_CONFIG_CONTENT) {
    try {
      merge(parseJsonc(env.OPENCODE_CONFIG_CONTENT), "OPENCODE_CONFIG_CONTENT", false);
      sources.push("OPENCODE_CONFIG_CONTENT");
    } catch {
      diagnostics.push("Inline native configuration could not be inspected.");
    }
  }
  // Managed sources have the highest precedence and cannot be suppressed by an inline override.
  const managedDir =
    process.platform === "darwin"
      ? "/Library/Application Support/opencode"
      : process.platform === "win32"
        ? path.join(env.ProgramData ?? "C:\\ProgramData", "opencode")
        : "/etc/opencode";
  for (const name of ["opencode.json", "opencode.jsonc"]) {
    const file = path.join(managedDir, name);
    try {
      merge(parseJsonc(await readBoundedUtf8File(file, MAX_CONFIG_BYTES)), file, true);
      sources.push(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        diagnostics.push(`Managed native configuration could not be inspected: ${file}.`);
    }
  }
  const servers: AgentMcpServerConfig[] = [];
  for (const entry of entries.values()) {
    try {
      const server = serverFromEntry(entry, root, profile);
      servers.push(server);
      if (server.type === "http" && server.enabled !== false && entry.definition.oauth !== false)
        diagnostics.push(
          `Native MCP ${entry.id} may require OpenCode-owned OAuth; editor authentication is separate.`,
        );
      if (entry.managed)
        diagnostics.push(
          `Native MCP ${entry.id} is managed and cannot be suppressed by the editor overlay.`,
        );
    } catch (error) {
      diagnostics.push(
        `Native MCP ${entry.id}: ${error instanceof Error ? error.message : "unsupported configuration"}`,
      );
    }
  }
  diagnostics.push(
    "File discovery does not cover runtime plugins, organization-provided configuration, or managed preferences; the effective runtime catalog is not verified.",
  );
  return { servers, entries: [...entries.values()], sources, diagnostics, complete: false };
}

/** Version-specific inline overlay. Original files and credentials are never modified. */
export function prepareNativeMcpOverride(
  major: 1 | 2,
  discovery: NativeMcpDiscovery,
  env: NodeJS.ProcessEnv,
): {
  env: Record<string, string>;
  applied: boolean;
  diagnostics: string[];
} {
  const diagnostics = [...discovery.diagnostics];
  let original: Record<string, unknown> = {};
  if (env.OPENCODE_CONFIG_CONTENT) {
    try {
      const parsed = parseJsonc(env.OPENCODE_CONFIG_CONTENT);
      if (!object(parsed)) throw new Error();
      original = parsed;
    } catch {
      return {
        env: {},
        applied: false,
        diagnostics: [
          ...diagnostics,
          "Invalid inline configuration prevents a safe native MCP overlay.",
        ],
      };
    }
  }
  const replacements: Record<string, unknown> = Object.create(null);
  for (const entry of discovery.entries) {
    if (!entry.delegated || entry.managed || entry.shape !== `v${major}`) continue;
    replacements[entry.id] =
      major === 1
        ? { ...entry.definition, enabled: false }
        : { ...entry.definition, disabled: true };
  }
  if (!Object.keys(replacements).length) return { env: {}, applied: false, diagnostics };
  const oldMcp = object(original.mcp) ? original.mcp : {};
  const mcp =
    major === 1
      ? { ...oldMcp, ...replacements }
      : {
          ...oldMcp,
          servers: { ...(object(oldMcp.servers) ? oldMcp.servers : {}), ...replacements },
        };
  const content = JSON.stringify({ ...original, mcp });
  if (Buffer.byteLength(content) > MAX_CONFIG_BYTES)
    return {
      env: {},
      applied: false,
      diagnostics: [...diagnostics, "Native MCP overlay exceeded its size budget."],
    };
  diagnostics.push(
    "A version-specific inline disable overlay was applied; actual native connection suppression still requires a real-runtime probe.",
  );
  return { env: { OPENCODE_CONFIG_CONTENT: content }, applied: true, diagnostics };
}
