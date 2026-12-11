import type { McpServer, RegisteredTool } from "@modelcontextprotocol/server";

/** File adapters report their contract; the application owns capability composition. */
export interface FileBackend {
  readonly root: string;
  readonly cachePath: string;
  readonly strictReadOnly: boolean;
  readonly statuses: readonly string[];
  /** Explicit source read for a typed reference; never opens a derived cache. */
  readonly read?: (id: string) => Promise<unknown>;
}

/** File search depends on a writable derived cache; source readers do not. */
export function fileToolRegistrar(server: McpServer, strict: boolean): McpServer["registerTool"] {
  return new Proxy(server.registerTool, {
    apply(target, _receiver, args) {
      const tool = Reflect.apply(target, server, args) as RegisteredTool;
      if (
        strict &&
        (tool.annotations?.readOnlyHint !== true || String(args[0]).endsWith("_search"))
      )
        tool.disable();
      return tool;
    },
  });
}
