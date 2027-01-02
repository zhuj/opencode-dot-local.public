import { describe, expect, test } from "bun:test";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { withTestHome } from "../../test/helpers/isolated-home.ts";
import { parseRpcResponse } from "../../test/helpers/resilient-cli-helpers.ts";
import { withChildTimeout } from "../../test/helpers/timing.ts";
import { defaultConfig, LOCAL_STATE_RELATIVE_DIRECTORY } from "../lib/config.ts";

const cli = path.resolve(import.meta.dir, "../cli.ts");

async function workspace(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), "mcp-startup-")));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function configuration(directory: string, root: string, cache = ":memory:"): Promise<string> {
  const filename = path.join(directory, "config.json");
  await writeFile(
    filename,
    JSON.stringify({
      root,
      sqlite: { path: cache, driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    }),
  );
  return filename;
}

async function initialize(directory: string, config: string, check: () => Promise<void>) {
  const child = Bun.spawn([process.execPath, cli, "serve", "--config", config], {
    cwd: directory,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  const stderr = new Response(child.stderr).text();
  const reader = child.stdout.getReader();
  const guard = withChildTimeout(child, 8_000);
  try {
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "startup-test", version: "1" },
        },
      })}\n`,
    );
    await child.stdin.flush();
    const decoder = new TextDecoder();
    let output = "";
    while (!output.includes("\n")) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error(`CLI closed before initialization: ${await stderr}`);
      output += decoder.decode(chunk.value, { stream: true });
    }
    const response = parseRpcResponse(JSON.parse(output.slice(0, output.indexOf("\n"))));
    expect(response.id).toBe(1);
    expect(response.error).toBeUndefined();
    expect(response.result).toBeDefined();
    // parseRpcResponse drops server metadata; the strongest oracle available
    // through the helper is absence of error plus defined object result.
    expect(response).not.toHaveProperty("error");
    await check();
    await child.stdin.end();
    expect(await child.exited).toBe(0);
  } finally {
    guard.clear();
    child.kill("SIGKILL");
    await child.exited;
    reader.releaseLock();
    await stderr;
  }
}

async function runCli(directory: string, args: readonly string[], home?: string) {
  const child = Bun.spawn([process.execPath, cli, ...args], {
    cwd: directory,
    ...(home === undefined ? {} : { env: { ...process.env, HOME: home } }),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const guard = withChildTimeout(child, 8_000);
  try {
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code, stdout, stderr };
  } finally {
    guard.clear();
    child.kill("SIGKILL");
    await child.exited;
  }
}

describe("MCP startup directory bootstrap", () => {
  test("bootstraps local state through a symlink inside the current user's home", async () => {
    await workspace(async (directory) => {
      const storage = await mkdtemp(path.join(homedir(), "mcp-local-storage-"));
      try {
        await symlink(storage, path.join(directory, ".local"));
        const config = await configuration(directory, defaultConfig.root);
        await initialize(directory, config, async () => {
          expect((await stat(path.join(storage, "objects"))).isDirectory()).toBe(true);
          expect(await readFile(path.join(storage, ".gitignore"), "utf8")).toContain("/.cache/");
          expect((await lstat(path.join(directory, ".local"))).isSymbolicLink()).toBe(true);
        });
      } finally {
        await rm(storage, { recursive: true, force: true });
      }
    });
  });

  test("rejects local state outside project and home before bootstrap writes", async () => {
    await withTestHome(async (home) => {
      await workspace(async (directory) => {
        await workspace(async (outside) => {
          await symlink(outside, path.join(directory, ".local"));
          const config = await configuration(directory, defaultConfig.root);
          const result = await runCli(directory, ["serve", "--config", config], home);
          expect(result.code).toBe(1);
          expect(result.stderr).toContain("outside the allowed roots");
          expect(await readdir(outside)).toEqual([]);
        });
      });
    });
  });

  test("initializes a fresh default root and preserves existing state on restart", async () => {
    await workspace(async (directory) => {
      const config = await configuration(directory, defaultConfig.root);
      const state = path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY);
      const objects = path.join(directory, defaultConfig.root);
      await expect(stat(path.join(directory, ".local"))).rejects.toThrow();
      await initialize(directory, config, async () => {
        expect((await stat(state)).isDirectory()).toBe(true);
        expect((await stat(objects)).isDirectory()).toBe(true);
        expect(await Bun.file(path.join(state, "config.yaml")).exists()).toBe(false);
        const rules = await readFile(path.join(state, ".gitignore"), "utf8");
        expect(rules.split("\n")).toContain("**/.object-mcp-operations/");
        expect(rules.endsWith("\n")).toBe(true);
      });
      const preserved = path.join(state, "preserved.bin");
      const bytes = new Uint8Array([0, 10, 255, 13, 42]);
      await writeFile(preserved, bytes);
      await initialize(directory, config, async () => {
        expect(new Uint8Array(await readFile(preserved))).toEqual(bytes);
      });
    });
  });

  test("generated rules ignore caches and lock sidecars but preserve source objects", async () => {
    await workspace(async (directory) => {
      const config = await configuration(directory, defaultConfig.root);
      await initialize(directory, config, async () => {});
      const git = async (args: string[]) => {
        const child = Bun.spawn(["git", ...args], {
          cwd: directory,
          env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
          stdout: "pipe",
          stderr: "pipe",
        });
        const [code, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]);
        expect(stderr).toBe("");
        expect(code).toBe(0);
        return stdout;
      };
      await git(["init", "--quiet"]);
      const state = LOCAL_STATE_RELATIVE_DIRECTORY;
      const ignored = [
        ".cache/nested/data.sqlite",
        ".materialized/out.ts",
        ".config.yaml",
        ".object-mcp-lock.sqlite",
        ".object-mcp-lock.sqlite-wal",
        ".object-mcp-lock.sqlite-shm",
        ".object-mcp-lock.sqlite-journal",
        ".object-mcp-recovery/backups/a.bak",
        ".object-mcp-operations/requests/a.json",
        ".transactions/write.lock",
        "models/primary/.transactions/prepared.json",
        "objects/.object-mcp-operations/requests/request.json",
        "objects/.object-mcp-operations/pending/target.md",
        "objects/.object-mcp-recovery/backups/action.bak",
        "objects/.object-mcp-lock.sqlite-wal",
        "models/model/.transactions/receipt-id.json",
        "models/primary/.transactions/preview-id.json",
        "models/primary/.doctor-backups/repair/manifest.json",
        "models/primary/.cache/git-sync.json",
        ".progress/.locks/mutation.lock/owner.json",
        ".memory/.locks/memory-refresh.lock/owner.json",
        "nested/.object-mcp-cache-recovery/receipts/repair.json",
        "nested/.vault-stage-random.tmp",
        "nested/index.sqlite-shm",
        "nested/index.sqlite-wal",
        "nested/index.sqlite-journal",
        "nested/requests.log",
        "models/primary/.model-evolution/object-merges/receipt-id.json",
        "models/primary/.model-evolution/view-updates/intent-id.json",
        ".logs/request.jsonl",
        "state.sqlite",
        "nested/index.sqlite",
        "locks/write.lock",
      ].map((filename) => `${state}/${filename}`);
      const result = await git([
        "-c",
        "core.excludesFile=/dev/null",
        "check-ignore",
        "--no-index",
        "--",
        ...ignored,
        `${state}/objects/foo.md`,
        `${state}/objects/projects/project.md`,
        `${state}/models/primary/model.yaml`,
        `${state}/models/primary/views/view.yaml`,
        `${state}/.memory/requests/notes.md`,
        `${state}/.progress/evidence.json`,
      ]);
      expect(result.trim().split("\n")).toEqual(ignored);
    });
  });

  test("refreshes an unchanged generated gitignore on restart", async () => {
    await workspace(async (directory) => {
      const state = path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY);
      await mkdir(state);
      const filename = path.join(state, ".gitignore");
      await writeFile(
        filename,
        "/.cache/\n/.materialized/\n/.config.yaml\n/.object-mcp-lock.sqlite*\n/.object-mcp-recovery/\n/.object-mcp-operations/\n**/.transactions/\n*.sqlite\n*.lock\n",
      );
      const config = await configuration(directory, defaultConfig.root);
      await initialize(directory, config, async () => {
        expect(await readFile(filename, "utf8")).toContain("**/.object-mcp-operations/");
      });
    });
  });

  for (const content of ["custom rule\r\n!keep\n", ""]) {
    test(`preserves an existing ${content ? "custom" : "empty"} gitignore on restart`, async () => {
      await workspace(async (directory) => {
        const state = path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY);
        await mkdir(state, { recursive: true });
        const filename = path.join(state, ".gitignore");
        const bytes = new TextEncoder().encode(content);
        await writeFile(filename, bytes);
        const config = await configuration(directory, defaultConfig.root);
        for (let attempt = 0; attempt < 2; attempt++) {
          await initialize(directory, config, async () => {
            expect(new Uint8Array(await readFile(filename))).toEqual(bytes);
          });
        }
      });
    });
  }

  for (const kind of ["symlink", "directory"]) {
    test(`preserves an existing gitignore ${kind}`, async () => {
      await workspace(async (directory) => {
        const state = path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY);
        await mkdir(state, { recursive: true });
        const filename = path.join(state, ".gitignore");
        if (kind === "symlink") await symlink("missing-target", filename);
        else await mkdir(filename);
        const config = await configuration(directory, defaultConfig.root);
        await initialize(directory, config, async () => {
          if (kind === "symlink") {
            expect((await lstat(filename)).isSymbolicLink()).toBe(true);
            expect(await readlink(filename)).toBe("missing-target");
          } else expect((await stat(filename)).isDirectory()).toBe(true);
        });
      });
    });
  }

  test("creates state with a custom existing root even when optional cache startup fails", async () => {
    await workspace(async (directory) => {
      const root = path.join(directory, "custom-objects");
      await mkdir(root);
      const source = path.join(root, "preserved.txt");
      await writeFile(source, "exact source bytes\n");
      await writeFile(path.join(directory, "broken.sqlite"), "not a sqlite database");
      const config = await configuration(directory, root, "broken.sqlite");
      await initialize(directory, config, async () => {
        expect(
          (await stat(path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY))).isDirectory(),
        ).toBe(true);
        expect(await readFile(source, "utf8")).toBe("exact source bytes\n");
        await expect(stat(path.join(directory, defaultConfig.root))).rejects.toThrow();
      });
    });
  });

  test("creates state before config loading but never creates a missing custom root", async () => {
    await workspace(async (directory) => {
      const result = await runCli(directory, ["serve", "--config", "missing.json"]);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain("Cannot load JSON configuration");
      expect((await stat(path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY))).isDirectory()).toBe(
        true,
      );
      const root = path.join(directory, "missing-custom-root");
      const config = await configuration(directory, root);
      const missingRoot = await runCli(directory, ["serve", "--config", config]);
      expect(missingRoot.code).toBe(1);
      await expect(stat(root)).rejects.toThrow();
      await expect(stat(path.join(directory, defaultConfig.root))).rejects.toThrow();
    });
  });

  for (const command of ["status", "sync", "validate"]) {
    test(`${command} does not create a gitignore`, async () => {
      await workspace(async (directory) => {
        const config = await configuration(directory, defaultConfig.root);
        const result = await runCli(directory, [command, "--config", config]);
        expect(result.code).toBe(command === "validate" ? 2 : 0);
        await expect(
          stat(path.join(directory, LOCAL_STATE_RELATIVE_DIRECTORY, ".gitignore")),
        ).rejects.toThrow();
      });
    });
  }

  for (const args of [["help"], ["serve", "--config"], ["unknown"], ["doctor", "--help"]]) {
    test(`${args.join(" ")} does not create local state`, async () => {
      await workspace(async (directory) => {
        const result = await runCli(directory, args);
        expect(result.code).toBe(args[0] === "help" || args[0] === "doctor" ? 0 : 1);
        await expect(stat(path.join(directory, ".local"))).rejects.toThrow();
      });
    });
  }
});
