import { expect } from "bun:test";
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const cli = resolve(import.meta.dir, "../cli.ts");
export const defaultConfig =
  "# keep this comment\nembeddings:\n  provider: disabled\nsqlite:\n  driver: bun\n";

export function fixture() {
  const temp = mkdtempDisposableSync(join(tmpdir(), "storage-maintenance-"));
  const at = (path: string) => join(temp.path, ".local", path);
  function put(path: string, contents: string) {
    mkdirSync(dirname(at(path)), { recursive: true });
    writeFileSync(at(path), contents);
  }
  function run(...args: string[]) {
    const child = Bun.spawnSync([process.execPath, "--no-install", cli, ...args], {
      cwd: temp.path,
      stdin: "ignore",
      timeout: 15_000,
    });
    return {
      code: child.exitCode,
      stdout: child.stdout.toString(),
      stderr: child.stderr.toString(),
    };
  }
  const read = (path: string) => readFileSync(at(path), "utf8");
  return { root: temp.path, at, put, run, read, [Symbol.dispose]: () => temp.remove() };
}

export async function initializeStdio(projectRoot: string): Promise<void> {
  const child = Bun.spawn([process.execPath, "--no-install", cli, "serve"], {
    cwd: projectRoot,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    timeout: 10_000,
  });
  const reader = child.stdout.getReader();
  try {
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "storage-maintenance-test", version: "1" },
        },
      })}\n`,
    );
    await child.stdin.flush();
    const decoder = new TextDecoder();
    let output = "";
    while (!output.includes("\n")) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("MCP exited before initialization");
      output += decoder.decode(chunk.value, { stream: true });
    }
    expect(JSON.parse(output.slice(0, output.indexOf("\n")))).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: { serverInfo: { name: expect.any(String) } },
    });
    child.stdin.end();
    expect(await child.exited).toBe(0);
  } finally {
    child.kill();
    reader.releaseLock();
    await child.exited;
  }
}
