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
  /** Raw file syntax, not the executable's product version. */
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
const directMcp = (value: unknown): value is Record<string, unknown> =>
  object(value) && (value.type === "local" || value.type === "remote");
const enabledOnlyMcp = (value: unknown) =>
  object(value) && !Object.hasOwn(value, "type") && typeof value.enabled === "boolean";
const truthy = (value?: string) => value === "1" || value?.toLowerCase() === "true";
const positiveInt = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const textMap = (value: unknown) =>
  value === undefined ||
  (object(value) && Object.values(value).every((item) => typeof item === "string"));

// Check the recognized V2/compatible fields that decide which entry wins. Keep
// the raw snapshot for fingerprints; only supported fields reach the broker.
function validMcpDefinition(
  value: unknown,
  shape: NativeMcpEntry["shape"],
): value is Record<string, unknown> {
  if (!directMcp(value)) return false;
  const bools = shape === "v2" ? ["disabled", "codemode", "pool"] : ["enabled", "codemode"];
  if (bools.some((key) => value[key] !== undefined && typeof value[key] !== "boolean"))
    return false;
  if (
    shape === "v2" &&
    value.protocol !== undefined &&
    !["legacy", "auto", "2026-07-28"].some((kind) => value.protocol === kind)
  )
    return false;
  const timeout = value.timeout;
  if (
    timeout !== undefined &&
    !positiveInt(timeout) &&
    !(
      shape === "v2" &&
      object(timeout) &&
      ["startup", "catalog", "execution"].every(
        (key) => timeout[key] === undefined || positiveInt(timeout[key]),
      )
    )
  )
    return false;
  if (value.type === "local")
    return (
      Array.isArray(value.command) &&
      value.command.every((part) => typeof part === "string") &&
      (value.cwd === undefined || typeof value.cwd === "string") &&
      textMap(value.environment)
    );
  const oauth = value.oauth;
  if (typeof value.url !== "string" || !textMap(value.headers)) return false;
  if (oauth === undefined || oauth === false) return true;
  if (!object(oauth)) return false;
  const keys =
    shape === "v2"
      ? ["client_id", "client_secret", "scope", "redirect_uri", "auth_server_metadata_url"]
      : [
          "clientId",
          "clientSecret",
          "scope",
          "redirectUri",
          "client_id",
          "client_secret",
          "redirect_uri",
        ];
  const port = shape === "v2" ? oauth.callback_port : (oauth.callbackPort ?? oauth.callback_port);
  return (
    keys.every((key) => oauth[key] === undefined || typeof oauth[key] === "string") &&
    (port === undefined ||
      (typeof port === "number" && Number.isSafeInteger(port) && port >= 1 && port <= 65535))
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
  const enabled = entry.shape === "v2" ? config.disabled !== true : config.enabled !== false;
  const brokerable =
    !entry.managed &&
    config.codemode !== false &&
    (entry.shape === "v1" || config.protocol === undefined || config.protocol === "auto") &&
    config.pool !== true;
  if (config.type === "local") {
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
    entry.delegated = brokerable;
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
      env: { ...profile.env, ...stringMap(config.environment, env) },
    };
  }
  if (config.type === "remote") {
    if (typeof config.url !== "string") throw new Error("Native MCP remote URL is missing.");
    const url = substitute(config.url, env);
    const parsed = URL.parse(url);
    if (!parsed) throw new Error("Unsupported native MCP URL.");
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
    entry.delegated = brokerable && config.oauth === false;
    return { id: entry.id, type: "http", url, headers, enabled };
  }
  throw new Error("Unsupported native MCP transport.");
}

/** A bounded snapshot of known native configuration files; never executes them. */
export async function discoverOpenCodeMcp(
  cwd: string,
  profile: AgentProfile,
): Promise<NativeMcpDiscovery> {
  const root = path.resolve(cwd);
  const env = { ...process.env, ...profile.env };
  const home = env.HOME ?? env.USERPROFILE ?? homedir();
  const globalDir = env.OPENCODE_CONFIG_DIR
    ? path.resolve(root, env.OPENCODE_CONFIG_DIR)
    : path.join(env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "opencode");
  const diagnostics: string[] = [];
  const sources: string[] = [];
  const entries = new Map<string, NativeMcpEntry>();
  const unproved = new Set<string>();
  const candidates: Array<{ file: string; managed: boolean }> = [];
  let inspectable = true;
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
  if (parents.length === 32 && path.dirname(parents[0]) !== parents[0]) {
    inspectable = false;
    diagnostics.push("Native MCP ancestor search reached its directory limit.");
  }
  const projectDisabled =
    env.OPENCODE_CONFIG_PROJECT_DISABLE ?? env.OPENCODE_DISABLE_PROJECT_CONFIG;
  if (!truthy(projectDisabled)) {
    for (const dir of parents) addDir(dir);
    for (const dir of parents) addDir(path.join(dir, ".opencode"));
  }
  const merge = (document: unknown, source: string, managed: boolean) => {
    if (!object(document) || !object(document.mcp)) return;
    const flat: Array<[string, unknown]> = [];
    let native: Array<[string, unknown]> = [];
    for (const [id, value] of Object.entries(document.mcp)) {
      if (enabledOnlyMcp(value)) continue;
      if (id === "servers" && !directMcp(value)) {
        if (object(value)) native = Object.entries(value);
      } else if (id !== "timeout" || directMcp(value)) {
        flat.push([id, value]);
      }
    }
    if (flat.length + native.length > 128) {
      inspectable = false;
      diagnostics.push(`Native MCP server limit exceeded in ${source}.`);
      return;
    }
    const add = (items: Array<[string, unknown]>, shape: NativeMcpEntry["shape"]) => {
      for (const [id, value] of items) {
        if (!validMcpDefinition(value, shape)) {
          const encoded = JSON.stringify(value) ?? "";
          if (
            (object(value) && Object.hasOwn(value, "type") && !directMcp(value)) ||
            /\{(?:env|file):/.test(encoded)
          )
            unproved.add(id);
          diagnostics.push(
            `Native MCP ${id.slice(0, 96)} in ${source} was not recognized; left to OpenCode.`,
          );
          continue;
        }
        unproved.delete(id);
        entries.set(id, { id, definition: { ...value }, shape, source, delegated: false, managed });
      }
    };
    // V2 normalizes each document first; valid native settings win within it.
    // Across documents each later valid definition replaces the server as a whole.
    add(flat, "v1");
    add(native, "v2");
  };
  for (const { file, managed } of candidates) {
    if (sources.includes(file)) continue;
    try {
      const text = await readBoundedUtf8File(file, MAX_CONFIG_BYTES);
      merge(parseJsonc(text), file, managed);
      sources.push(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        inspectable = false;
        diagnostics.push(`Native configuration could not be read: ${file}.`);
      }
    }
  }
  if (env.OPENCODE_CONFIG_CONTENT) {
    try {
      merge(parseJsonc(env.OPENCODE_CONFIG_CONTENT), "OPENCODE_CONFIG_CONTENT", false);
      sources.push("OPENCODE_CONFIG_CONTENT");
    } catch {
      inspectable = false;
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
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        inspectable = false;
        diagnostics.push(`Managed native configuration could not be inspected: ${file}.`);
      }
    }
  }
  const servers: AgentMcpServerConfig[] = [];
  for (const entry of entries.values()) {
    try {
      const server = serverFromEntry(entry, root, profile);
      if (unproved.has(entry.id)) entry.delegated = false;
      servers.push(server);
      if (server.type === "http" && server.enabled !== false && entry.definition.oauth !== false)
        diagnostics.push(
          `Native MCP ${entry.id} may require OpenCode-owned OAuth; editor authentication is separate.`,
        );
      if (entry.managed)
        diagnostics.push(
          `Native MCP ${entry.id} is managed and cannot be suppressed by the editor overlay.`,
        );
      if (
        !entry.delegated &&
        !entry.managed &&
        (server.type !== "http" || entry.definition.oauth === false)
      )
        diagnostics.push(
          `Native MCP ${entry.id} uses runtime-owned settings; it was not brokered.`,
        );
    } catch (error) {
      entry.delegated = false;
      diagnostics.push(
        `Native MCP ${entry.id}: ${error instanceof Error ? error.message : "unsupported configuration"}`,
      );
    }
  }
  diagnostics.push(
    "File discovery does not cover runtime plugins, organization-provided configuration, or managed preferences; the effective runtime catalog is not verified.",
  );
  const discovery = {
    servers,
    entries: [...entries.values()],
    sources,
    diagnostics,
    complete: false,
  };
  if (discovery.entries.some((entry) => entry.delegated)) {
    const override = inspectable ? prepareNativeMcpOverride(discovery, env) : undefined;
    if (!override?.applied) {
      for (const entry of discovery.entries) entry.delegated = false;
      diagnostics.push(
        "Native MCP suppression could not be established; discovered servers remain runtime-owned.",
      );
    }
  }
  return discovery;
}

/** V2 inline overlay. Original files and credentials are never modified. */
export function prepareNativeMcpOverride(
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
  const oldMcp = object(original.mcp) ? original.mcp : {};
  // A flat compatibility server literally named "servers" cannot coexist
  // with a native map here without changing otherwise unrelated settings.
  if (
    (object(oldMcp.servers) && typeof oldMcp.servers.type === "string") ||
    enabledOnlyMcp(oldMcp.servers) ||
    (Object.hasOwn(oldMcp, "servers") && !object(oldMcp.servers))
  )
    return { env: {}, applied: false, diagnostics };
  const replacements: Record<string, unknown> = Object.create(null);
  for (const entry of discovery.entries) {
    if (!entry.delegated || entry.managed || !allowedId.test(entry.id)) continue;
    // A valid disabled V2 record needs a transport shape. Use an inert local
    // definition so no lower-layer environment, URL or headers are copied.
    replacements[entry.id] = { type: "local", command: [], disabled: true };
  }
  if (!Object.keys(replacements).length) return { env: {}, applied: false, diagnostics };
  const mcp = {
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
    "A V2 inline disable overlay was applied; effective runtime connection suppression was not verified.",
  );
  return { env: { OPENCODE_CONFIG_CONTENT: content }, applied: true, diagnostics };
}
