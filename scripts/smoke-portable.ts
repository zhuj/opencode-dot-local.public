import assert from "node:assert/strict";
import { cp, lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

const root = path.resolve(import.meta.dir, "..");
const snapshotSchema = z.object({
  checksum: z.string().regex(/^[a-f0-9]{64}$/u),
  document: z.object({
    id: z.string(),
    revision: z.number().int(),
    views: z.record(z.string(), z.object({ name: z.string() })),
  }),
});
type Snapshot = z.infer<typeof snapshotSchema>;

const packageSchema = z.object({
  name: z.string().min(1),
  type: z.literal("module"),
  dependencies: z.record(z.string(), z.string()),
  devDependencies: z.record(z.string(), z.string()).optional(),
  trustedDependencies: z.array(z.string()),
  dotLocal: z.object({ portable: z.literal(true), localEmbeddings: z.boolean() }).optional(),
});
const onnxDependencies = [
  "@huggingface/transformers",
  "onnxruntime-common",
  "onnxruntime-node",
  "sharp",
] as const;
type PortableFeatures = { readonly onnx: boolean };

function environment(runtimeTemp: string): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = { ...process.env, TMPDIR: runtimeTemp };
  // Neither automatic package installation nor the caller's module search path may rescue a bundle.
  delete result.NODE_PATH;
  return result;
}

async function run(
  entry: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  input?: string,
) {
  const child = Bun.spawn([process.execPath, "--no-install", entry, ...args], {
    cwd,
    env,
    stdin: input === undefined ? "ignore" : "pipe",
    stdout: "pipe",
    stderr: "pipe",
    timeout: 45_000,
  });
  if (input !== undefined) {
    assert(child.stdin, "Expected piped command input");
    child.stdin.write(input);
    child.stdin.end();
  }
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, stdout, stderr };
}

async function command(
  entry: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  input?: string,
) {
  const result = await run(entry, args, cwd, env, input);
  assert.equal(result.code, 0, `${path.basename(entry)} ${args.join(" ")}: ${result.stderr}`);
  return result;
}

async function validateDistribution(directory: string): Promise<PortableFeatures> {
  const metadata = packageSchema.parse(
    JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")),
  );
  assert(
    Object.keys(metadata.dependencies).length > 0,
    "Portable manifest omits runtime dependencies",
  );
  assert.equal(
    Object.keys(metadata.devDependencies ?? {}).length,
    0,
    "Portable install must not require development tools",
  );
  assert.deepEqual(
    metadata.trustedDependencies,
    [],
    "Portable installation must not automatically download GPU providers through lifecycle scripts",
  );
  const features = { onnx: Object.hasOwn(metadata.dependencies, "@huggingface/transformers") };
  for (const name of onnxDependencies)
    assert.equal(
      Object.hasOwn(metadata.dependencies, name),
      features.onnx,
      `Inconsistent local embedding dependencies: ${name}`,
    );
  if (metadata.dotLocal)
    assert.equal(metadata.dotLocal.localEmbeddings, features.onnx, "Feature metadata mismatch");
  for (const [name, version] of Object.entries(metadata.dependencies)) {
    assert(
      !/^(?:file:|link:|workspace:|\/|[A-Za-z]:[\\/])/.test(version),
      `Local dependency reference: ${name}`,
    );
  }
  const transpiler = new Bun.Transpiler({ loader: "js" });
  const wasmFiles: string[] = [];
  async function inspect(relative = ""): Promise<void> {
    for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
      const filename = path.join(relative, entry.name);
      assert(
        !entry.isSymbolicLink(),
        `Portable output contains a source-dependent symlink: ${filename}`,
      );
      assert.notEqual(
        entry.name,
        "node_modules",
        "Distribution must install dependencies on its destination",
      );
      assert(
        !/\.(?:node|dll|dylib|exe|so(?:\.[0-9.]+)?)$/i.test(entry.name),
        `Host-native binary in portable output: ${filename}`,
      );
      if (entry.isDirectory()) await inspect(filename);
      else if (!filename.split(path.sep).includes("licenses")) {
        if (entry.name.endsWith(".wasm")) wasmFiles.push(filename);
        assert(
          !/\.(?:ts|tsx|map)$/i.test(entry.name),
          `Unbuilt application source or map: ${filename}`,
        );
        if (/\.(?:js|mjs)$/i.test(entry.name)) {
          const source = await readFile(path.join(directory, filename), "utf8");
          for (const imported of transpiler.scanImports(source.replace(/^#![^\n]*(?:\n|$)/u, ""))) {
            if (!features.onnx)
              assert(
                !onnxDependencies.some(
                  (name) => imported.path === name || imported.path.startsWith(`${name}/`),
                ),
                `Excluded local embedding dependency remains in ${filename}: ${imported.path}`,
              );
            assert(!imported.path.startsWith("#diagram/"), `Source alias remains in ${filename}`);
            assert(
              !path.isAbsolute(imported.path) && !imported.path.startsWith("file:"),
              `Absolute source import in ${filename}: ${imported.path}`,
            );
            if (imported.path.startsWith(".")) {
              const resolved = path.resolve(directory, path.dirname(filename), imported.path);
              assert(
                resolved.startsWith(`${directory}${path.sep}`),
                `Import escapes portable tree: ${filename}`,
              );
              assert(!/\.(?:ts|tsx)$/i.test(resolved), `Uncompiled source import in ${filename}`);
              assert(
                (await lstat(resolved)).isFile(),
                `Missing relative import in ${filename}: ${imported.path}`,
              );
            }
          }
        }
      }
    }
  }
  await inspect();
  for (const filename of [
    "cli.mjs",
    "editor.mjs",
    "libs/common.js",
    "libs/query-worker.js",
    "libs/layout-worker.js",
    "libs/cache-recovery-worker.js",
    "libs/jq.wasm",
    "libs/libavoid.wasm",
    "assets/index.html",
    "assets/assets/main.js",
    "assets/assets/main.css",
  ])
    assert(
      (await lstat(path.join(directory, filename))).isFile(),
      `Missing portable resource: ${filename}`,
    );
  assert.deepEqual(
    wasmFiles.sort(),
    [path.join("libs", "jq.wasm"), path.join("libs", "libavoid.wasm")],
    "WASM resources must be shared from libs without duplicated browser assets",
  );
  const common = await readFile(path.join(directory, "libs/common.js"), "utf8");
  assert(common.length > 1_024, "Expected bundled application code in libs/common.js");
  assert(!common.includes(root), "Shared bundle embeds a checkout path");
  for (const name of ["jq.wasm", "libavoid.wasm"])
    assert(
      !common.includes((await readFile(path.join(directory, "libs", name))).toString("base64")),
      `Shared application code embeds ${name} instead of loading the separate file`,
    );
  for (const filename of ["cli.mjs", "editor.mjs"]) {
    const source = await readFile(path.join(directory, filename), "utf8");
    assert(
      source.includes("./libs/common.js"),
      `${filename} must use the shared application bundle`,
    );
    assert(source.length < common.length, `${filename} duplicates the application bundle`);
    assert(!source.includes(root), `${filename} embeds a checkout path`);
  }
  return features;
}

async function installDependencies(
  directory: string,
  env: NodeJS.ProcessEnv,
  features: PortableFeatures,
): Promise<void> {
  // Use exactly the portable package's install policy; no source-tree dependencies or hidden GPU flags.
  const child = Bun.spawn([process.execPath, "install"], {
    cwd: directory,
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout: 180_000,
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  assert.equal(code, 0, `Portable bun install failed:\n${stdout}\n${stderr}`);
  assert(
    (await lstat(path.join(directory, "node_modules"))).isDirectory(),
    "Install did not create local dependencies",
  );
  const metadata = packageSchema.parse(
    JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")),
  );
  const versions: Record<string, string> = {};
  for (const name of Object.keys(metadata.dependencies).sort()) {
    const installed = JSON.parse(
      await readFile(path.join(directory, "node_modules", name, "package.json"), "utf8"),
    ) as { version: string };
    assert.equal(
      installed.version,
      metadata.dependencies[name],
      `Installed dependency drift: ${name}`,
    );
    versions[name] = installed.version;
  }
  if (features.onnx) {
    const runtime = path.join(directory, "node_modules", "onnxruntime-node");
    async function inspectRuntime(relative = ""): Promise<void> {
      for (const entry of await readdir(path.join(runtime, relative), { withFileTypes: true })) {
        const filename = path.join(relative, entry.name);
        assert(
          !/onnxruntime_providers_(?:cuda|tensorrt)\./u.test(entry.name),
          `Default installation downloaded an optional GPU provider: ${filename}`,
        );
        if (entry.isDirectory()) await inspectRuntime(filename);
      }
    }
    await inspectRuntime();
  } else {
    for (const name of onnxDependencies)
      assert(
        !(await Bun.file(path.join(directory, "node_modules", name, "package.json")).exists()),
        `Excluded dependency was installed: ${name}`,
      );
  }
  console.log(`Installed portable dependencies: ${JSON.stringify(versions)}`);
  console.log(
    "PASS portable installation: generated package.json, ordinary bun install, local platform dependencies",
  );
}

async function smokeNativeDependencies(
  directory: string,
  project: string,
  env: NodeJS.ProcessEnv,
  features: PortableFeatures,
): Promise<void> {
  const names = ["better-sqlite3", "sqlite-vec", ...(features.onnx ? onnxDependencies : [])];
  const probe = path.join(directory, "smoke-native-dependencies.mjs");
  await writeFile(
    probe,
    `
    import assert from "node:assert/strict";
    import path from "node:path";
    import { fileURLToPath } from "node:url";
    ${
      features.onnx
        ? `import { env, pipeline } from "@huggingface/transformers";
    import { InferenceSession } from "onnxruntime-node";
    import sharp from "sharp";
    env.allowRemoteModels = false;
    assert.equal(typeof pipeline, "function");
    assert.equal(typeof InferenceSession.create, "function");
    const png = await sharp({create: {width: 1, height: 1, channels: 4, background: "#ffffff"}}).png().toBuffer();
    assert.equal(png[0], 137);
    assert(png.length > 8);`
        : `for (const name of ${JSON.stringify(onnxDependencies)}) {
      assert.throws(() => import.meta.resolve(name), undefined, name + " unexpectedly resolves in a build without ONNX");
    }`
    }
    import Database from "better-sqlite3";
    import { load as loadVectorExtension } from "sqlite-vec";
    import { runCli, runEditor } from "./libs/common.js";
    assert.equal(typeof runCli, "function");
    assert.equal(typeof runEditor, "function");
    const localModules = path.join(fileURLToPath(new URL(".", import.meta.url)), "node_modules") + path.sep;
    for (const name of ${JSON.stringify(names)}) {
      assert(fileURLToPath(import.meta.resolve(name)).startsWith(localModules), name + " resolved outside portable dependencies");
    }
    const database = new Database(":memory:");
    try {
      loadVectorExtension(database);
      assert.equal(typeof database.prepare("select vec_version() as version").get().version, "string");
    } finally { database.close(); }
    process.stdout.write("Shared application and native dependencies loaded without model downloads.\\n");
  `,
  );
  try {
    const result = await command(probe, [], project, env);
    assert.match(result.stdout, /Shared application and native dependencies loaded/u);
    assert.deepEqual(
      await readdir(project),
      [],
      "Importing shared application code initialized a project",
    );
  } finally {
    await rm(probe, { force: true });
  }
  console.log(
    features.onnx
      ? "PASS portable shared bundle and native SQLite/vec, Transformers/ONNX, and Sharp dependencies"
      : "PASS portable shared bundle and native SQLite/vec; ONNX, Transformers, and Sharp excluded",
  );
}

async function smokeMigration(
  entry: string,
  project: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const local = path.join(project, ".local");
  const records = path.join(local, ".tasks/work-items");
  const plugin = path.join(local, "plugin");
  await mkdir(records, { recursive: true });
  await mkdir(plugin);
  await writeFile(path.join(records, "sample.md"), "legacy record\n");
  await writeFile(path.join(plugin, "settings.txt"), "plugin bytes");
  await writeFile(path.join(plugin, ".placeholder"), "");
  const result = await command(entry, ["doctor", "migrate"], project, env);
  assert.equal(JSON.parse(result.stdout).currentVersion, 3);
  assert.equal(JSON.parse(result.stdout).applied.length, 1);
  assert.equal(
    await readFile(path.join(local, "objects/work-items/sample.md"), "utf8"),
    "legacy record\n",
  );
  assert.equal(await readFile(path.join(local, "plugin/settings.txt"), "utf8"), "plugin bytes");
  assert.deepEqual(await readdir(path.join(local, "plugin")), ["settings.txt"]);
  assert.equal(
    await readFile(path.join(project, ".local.old/.tasks/work-items/sample.md"), "utf8"),
    "legacy record\n",
  );
  const manifest = await readFile(path.join(local, ".migration.yaml"), "utf8");
  assert.match(manifest, /currentVersion: 3/u);
  assert.equal(await readFile(path.join(local, ".config.yaml"), "utf8"), manifest);
  const retry = await command(entry, ["doctor", "migrate"], project, env);
  assert.deepEqual(JSON.parse(retry.stdout).applied, []);
  assert.equal(await readFile(path.join(local, ".migration.yaml"), "utf8"), manifest);
  console.log("PASS relocated portable migration: backup, plugin data, mirrors, and no-op retry");
}

async function smokeEditorMaintenance(
  entry: string,
  project: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const local = path.join(project, ".local");
  const model = path.join(local, "models/primary");
  const view = path.join(model, "views/main.json");
  await mkdir(path.dirname(view), { recursive: true });
  await mkdir(path.join(local, "objects"));
  await writeFile(
    path.join(project, "smoke.json"),
    JSON.stringify({ embeddings: { provider: "disabled" }, sqlite: { driver: "bun" } }),
  );
  await writeFile(
    path.join(model, "model.yaml"),
    "root: objects\nmodeler: { id: primary, name: Model, revision: 1, managedBy: glsp-modeler }\n",
  );
  const original = JSON.stringify({
    id: "main",
    name: "Main",
    nodes: { ghost: { id: "ghost", entityId: "missing", x: 10, y: 20, width: 120, height: 60 } },
    edges: {},
  });
  await writeFile(view, original);
  await withEditor(
    entry,
    project,
    env,
    async () => {
      assert.deepEqual(JSON.parse(await readFile(view, "utf8")).nodes, {});
      const backups = path.join(model, ".doctor-backups");
      const [backup] = await readdir(backups);
      assert(backup);
      assert.equal(await readFile(path.join(backups, backup, "views/main.json"), "utf8"), original);
      assert.match(
        await readFile(path.join(local, ".migration.yaml"), "utf8"),
        /currentVersion: 3/u,
      );
    },
    ["--mcp"],
  );
  console.log("PASS relocated portable editor startup: version stamp and backed-up view repair");
}

async function smokeCli(entry: string, project: string, env: NodeJS.ProcessEnv): Promise<void> {
  const help = await command(entry, ["--help"], project, env);
  assert.match(help.stdout, /repair <plan\|apply\|rollback>/u);
  assert.match(help.stdout, /recover <read\|list\|doctor>/u);
  for (const name of ["doctor", "repair", "recover"]) {
    const result = await command(entry, [name, "--help"], project, env);
    assert.match(result.stdout, /Usage:/u);
  }
  const sources = path.join(project, "sources");
  await mkdir(sources);
  const original = Buffer.from([0x61, 0xff, 0x62]);
  await writeFile(path.join(sources, "source.bin"), original);
  // Maintenance must remain usable when the application configuration is broken.
  await writeFile(path.join(project, "object-mcp.config.json"), "not JSON");
  const doctor = await command(entry, ["doctor", "--root", sources], project, env);
  assert.equal(JSON.parse(doctor.stdout).status, "complete");
  const inventory = await command(entry, ["recover", "list", "--root", sources], project, env);
  assert.equal(JSON.parse(inventory.stdout).entries[0]?.name, "source.bin");
  const recovered = await command(
    entry,
    ["recover", "read", "--root", sources, "--path", "source.bin"],
    project,
    env,
  );
  assert.equal(JSON.parse(recovered.stdout).bytesBase64, original.toString("base64"));
  const request = JSON.stringify({
    operation: "replace",
    sourcePath: "source.bin",
    payloadBase64: "Zml4ZWQ=",
  });
  const planned = await command(
    entry,
    ["repair", "plan", "--root", sources],
    project,
    env,
    request,
  );
  assert.equal(JSON.parse(planned.stdout).operation, "replace");
  assert.deepEqual(await readFile(path.join(sources, "source.bin")), original);
  const denied = await run(
    entry,
    ["repair", "apply", "--root", sources],
    project,
    env,
    planned.stdout,
  );
  assert.equal(denied.code, 1, denied.stderr);
  assert.deepEqual(await readFile(path.join(sources, "source.bin")), original);
  const applied = await command(
    entry,
    ["repair", "apply", "--root", sources, "--approve", "--driver", "bun"],
    project,
    env,
    planned.stdout,
  );
  assert.equal(JSON.parse(applied.stdout).sourceCommitted, true);
  assert.equal(await readFile(path.join(sources, "source.bin"), "utf8"), "fixed");
  const rolledBack = await command(
    entry,
    ["repair", "rollback", "--root", sources, "--approve", "--driver", "bun"],
    project,
    env,
    planned.stdout,
  );
  assert.equal(JSON.parse(rolledBack.stdout).sourceCommitted, true);
  assert.deepEqual(await readFile(path.join(sources, "source.bin")), original);
  const configured = path.join(project, "native.json");
  await writeFile(
    configured,
    JSON.stringify({
      root: "sources",
      sqlite: { path: "native-cache.sqlite" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    }),
  );
  const nativeStatus = await command(entry, ["status", "--config", configured], project, env);
  assert.equal(JSON.parse(nativeStatus.stdout).driver, "better-sqlite3");
  console.log(
    "PASS portable CLI: help, doctor, byte recovery, repair preview, approval, apply, rollback, native SQLite",
  );
}

async function smokeExcludedOnnx(
  directory: string,
  project: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const config = path.join(project, "onnx.json");
  const modelCache = path.join(project, "model-cache");
  await mkdir(path.join(project, "sources"));
  await mkdir(modelCache);
  await writeFile(
    config,
    JSON.stringify({
      root: "sources",
      sqlite: { path: "cache.sqlite", driver: "bun" },
      embeddings: { provider: "onnx", cacheDir: modelCache },
      sync: { watch: false, rescanIntervalMs: 0 },
    }),
  );
  const probe = path.join(directory, "smoke-excluded-onnx.mjs");
  await writeFile(
    probe,
    `globalThis.fetch = () => { throw new Error("Excluded ONNX provider attempted a network request"); };
await import("./cli.mjs");
`,
  );
  try {
    const result = await run(probe, ["status", "--config", config], project, env);
    assert.equal(result.code, 1, `Excluded ONNX configuration did not fail: ${result.stdout}`);
    assert(
      result.stderr.includes(
        "This portable build excludes local ONNX embeddings (--without-onnx). Rebuild without --without-onnx, or configure embeddings.provider as disabled or openai.",
      ),
      `Excluded ONNX configuration did not explain the available providers: ${result.stderr}`,
    );
    assert.deepEqual(await readdir(modelCache), [], "Excluded provider downloaded model files");
  } finally {
    await rm(probe, { force: true });
  }
  console.log("PASS portable ONNX exclusion: explicit diagnostic, no fetch or model download");
}

async function smokeMcp(entry: string, project: string, env: NodeJS.ProcessEnv): Promise<void> {
  await mkdir(path.join(project, "sources"));
  const config = path.join(project, "mcp.json");
  await writeFile(
    config,
    JSON.stringify({
      root: "sources",
      sqlite: { path: "cache.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    }),
  );
  const child = Bun.spawn([process.execPath, "--no-install", entry, "serve", "--config", config], {
    cwd: project,
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    timeout: 45_000,
  });
  const reader = child.stdout.getReader();
  const errors = new Response(child.stderr).text();
  const decoder = new TextDecoder();
  let buffered = "";
  async function request(id: number, method: string, params: object): Promise<unknown> {
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    await child.stdin.flush();
    for (;;) {
      const newline = buffered.indexOf("\n");
      if (newline < 0) {
        const chunk = await reader.read();
        if (chunk.done)
          throw new Error(`Portable MCP ended before answering ${method}: ${await errors}`);
        buffered += decoder.decode(chunk.value, { stream: true });
        continue;
      }
      const response = JSON.parse(buffered.slice(0, newline)) as {
        id?: number;
        error?: unknown;
        result?: unknown;
      };
      buffered = buffered.slice(newline + 1);
      if (response.id !== id) continue;
      assert.equal(response.error, undefined, `MCP ${method}: ${JSON.stringify(response.error)}`);
      return response.result;
    }
  }
  try {
    const initialized = z.object({ protocolVersion: z.string() }).parse(
      await request(1, "initialize", {
        protocolVersion: "2025-11-25",
        clientInfo: { name: "portable-smoke", version: "1.0.0" },
        capabilities: {},
      }),
    );
    assert.equal(initialized.protocolVersion, "2025-11-25");
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
    );
    const listed = z
      .object({ tools: z.array(z.object({ name: z.string() })) })
      .parse(await request(2, "tools/list", {}));
    const names = new Set(listed.tools.map((tool) => tool.name));
    assert.equal(names.size, listed.tools.length, "MCP tool names must be unique");
    for (const name of [
      "project_create",
      "objects_status",
      "objects_doctor",
      "objects_repair_plan",
      "diagram_export_mermaid",
      "semantic_catalog",
    ])
      assert(names.has(name), `Missing portable MCP tool: ${name}`);
    assert.deepEqual(await request(3, "ping", {}), {});
  } finally {
    child.stdin.end();
    const remaining = (async () => {
      try {
        while (!(await reader.read()).done) {
          // Drain notifications after the final response until the transport handles EOF.
        }
      } finally {
        reader.releaseLock();
      }
    })();
    const stop = setTimeout(() => child.kill("SIGKILL"), 10_000);
    try {
      const [code, , stderr] = await Promise.all([child.exited, remaining, errors]);
      assert.equal(code, 0, `Portable MCP did not close cleanly after EOF: ${stderr}`);
    } finally {
      clearTimeout(stop);
    }
  }
  console.log("PASS portable MCP: initialize, tool registration, ping, clean stdio EOF");
}

async function smokeRemoteEmbeddings(
  entry: string,
  project: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const requestSchema = z.object({
    model: z.literal("portable-loopback"),
    input: z.array(z.string()).min(1),
    encoding_format: z.literal("float"),
  });
  const requests: z.infer<typeof requestSchema>[] = [];
  const remote = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      assert.equal(new URL(request.url).pathname, "/v1/embeddings");
      assert.equal(request.method, "POST");
      assert.equal(request.headers.get("authorization"), null);
      const body = requestSchema.parse(await request.json());
      requests.push(body);
      return Response.json({
        data: body.input.map((_, index) => ({ index, embedding: [1, 0] })),
      });
    },
  });
  try {
    const config = path.join(project, "remote.json");
    await writeFile(
      config,
      JSON.stringify({
        root: "sources",
        sqlite: { path: "cache.sqlite", driver: "bun" },
        embeddings: {
          provider: "openai",
          baseUrl: new URL("/v1", remote.url).toString(),
          model: "portable-loopback",
          dimensions: 2,
          apiKeyEnv: "",
          timeoutMs: 2_000,
          retries: 0,
        },
        sync: { watch: false, rescanIntervalMs: 0 },
      }),
    );
    const projects = path.join(project, "sources", "projects");
    await mkdir(projects, { recursive: true });
    const document = {
      id: "remote-embedding-smoke",
      name: "remote-embedding-smoke",
      title: "Portable embedding verification",
      description: "Loopback endpoint smoke test",
      createdAt: "2026-10-15T12:00:00.000Z",
      updatedAt: "2026-10-15T12:00:00.000Z",
      retiredAt: null,
      tags: {},
      metadata: {},
      relations: { partOf: null },
    };
    await writeFile(
      path.join(projects, "remote-embedding-smoke.md"),
      `---\n${JSON.stringify(document, null, 2)}\n---\nportable embedding probe\n`,
    );
    const result = await command(entry, ["status", "--config", config], project, env);
    const status = z
      .object({
        embeddedObjects: z.number().int().positive(),
        embeddingRows: z.number().int().positive(),
        pendingEmbeddings: z.literal(0),
        embeddings: z.object({ provider: z.literal("openai"), dimensions: z.literal(2) }),
        lastError: z.null(),
      })
      .parse(JSON.parse(result.stdout));
    assert.equal(status.embeddedObjects, 1);
    assert(
      requests.some((request) =>
        request.input.some((text) => text.includes("portable embedding probe")),
      ),
      "The remote embedding provider did not send document content to the loopback endpoint",
    );
  } finally {
    await remote.stop(true);
  }
  console.log("PASS portable remote embeddings: loopback HTTP provider and stored SQLite vectors");
}

async function withEditor(
  entry: string,
  project: string,
  env: NodeJS.ProcessEnv,
  work: (base: URL) => Promise<void>,
  args: readonly string[] = [],
): Promise<void> {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-install",
      entry,
      "--project",
      project,
      "--config",
      "smoke.json",
      "--port",
      "0",
      ...args,
    ],
    { cwd: project, env, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 60_000 },
  );
  let output = "";
  let resolveAddress: (url: URL) => void = () => {};
  let rejectAddress: (error: Error) => void = () => {};
  const address = new Promise<URL>((resolve, reject) => {
    resolveAddress = resolve;
    rejectAddress = reject;
  });
  const stdout = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of child.stdout) {
      output = (output + decoder.decode(chunk, { stream: true })).slice(-65_536);
      const match = /dot-local GLSP editor: (http:\/\/127\.0\.0\.1:\d+)/u.exec(output);
      if (match?.[1]) resolveAddress(new URL(match[1]));
    }
  })();
  const stderr = new Response(child.stderr).text();
  void child.exited.then(async (code) => {
    rejectAddress(new Error(`Portable editor exited before listening (${code}): ${await stderr}`));
  });
  const started = setTimeout(
    () => rejectAddress(new Error("Portable editor did not start in 30 seconds")),
    30_000,
  );
  try {
    const url = await address;
    clearTimeout(started);
    await work(url);
  } finally {
    clearTimeout(started);
    if (child.exitCode === null) child.kill("SIGTERM");
    const stop = setTimeout(() => child.kill("SIGKILL"), 10_000);
    try {
      const [code, , errors] = await Promise.all([child.exited, stdout, stderr]);
      assert.equal(code, 0, `Portable editor failed to stop cleanly: ${errors}`);
    } finally {
      clearTimeout(stop);
    }
  }
}

function call(base: URL, route: string, body?: object): Promise<Response> {
  return fetch(new URL(route, base), {
    signal: AbortSignal.timeout(15_000),
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
          body: JSON.stringify(body),
        }),
  });
}

async function json(
  base: URL,
  route: string,
  expectedStatus: number,
  body?: object,
): Promise<unknown> {
  const response = await call(base, route, body);
  const value = await response.text();
  assert.equal(response.status, expectedStatus, `${route}: ${value}`);
  return JSON.parse(value);
}

async function smokeEditor(entry: string, project: string, env: NodeJS.ProcessEnv): Promise<void> {
  await writeFile(
    path.join(project, "smoke.json"),
    JSON.stringify({ embeddings: { provider: "disabled" }, sqlite: { driver: "bun" } }),
  );
  const route = "/api/models/portable-smoke";
  let saved: Snapshot | undefined;
  await withEditor(entry, project, env, async (url) => {
    const page = await call(url, "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /assets\/main\.js/u);
    for (const asset of [
      "favicon.svg",
      "main.js",
      "main.css",
      "query-worker.js",
      "schematic-layout-worker.js",
      "force-layout-worker.js",
      "jq.wasm",
      "libavoid.wasm",
    ]) {
      const response = await call(url, `/assets/${asset}`);
      assert.equal(response.status, 200, `Missing packaged browser asset: ${asset}`);
      const content = new Uint8Array(await response.arrayBuffer());
      assert(content.byteLength > 0, `Empty browser asset: ${asset}`);
      if (asset.endsWith(".wasm")) {
        assert.deepEqual([...content.slice(0, 4)], [0, 97, 115, 109]);
        assert.deepEqual(
          content,
          new Uint8Array(await readFile(path.join(path.dirname(entry), "libs", asset))),
          `Browser WASM response differs from its shared libs resource: ${asset}`,
        );
      }
    }
    const before = snapshotSchema.parse(
      await json(url, "/api/models", 201, {
        id: "portable-smoke",
        name: "Portable smoke",
        profileId: "mindmap",
      }),
    );
    const query = z.object({ values: z.array(z.unknown()), formatted: z.string() }).parse(
      await json(url, `${route}/query`, 200, {
        expression: "{total: (reduce range(1;5) as $n (0; . + $n)), environment: env}",
        resultKind: "json",
        outputFormat: "yaml",
      }),
    );
    assert.deepEqual(query.values, [{ total: 10, environment: {} }]);
    assert.match(query.formatted, /total: 10/u);
    const operations: object[] = [
      { kind: "renameView", viewId: "main", name: "Saved portable view" },
    ];
    for (const [index, id] of ["a", "b"].entries())
      operations.push(
        { kind: "createEntity", entity: { id, type: "topic", label: id, properties: {} } },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          occurrence: { id, entityId: id, x: index * 400, y: index * 300, width: 160, height: 80 },
        },
      );
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "ab",
          relationshipId: "ab",
          sourceOccurrenceId: "a",
          targetOccurrenceId: "b",
        },
      },
    );
    const edit = {
      expectedRevision: before.document.revision,
      expectedChecksum: before.checksum,
      operations,
    };
    saved = snapshotSchema.parse(await json(url, `${route}/changes`, 200, edit));
    assert.equal(saved.document.revision, before.document.revision + 1);
    assert.equal((await call(url, `${route}/changes`, edit)).status, 409);
    const layout = z
      .object({
        readOnly: z.literal(true),
        revision: z.number(),
        checksum: z.string(),
        plan: z.object({ operations: z.array(z.unknown()) }),
      })
      .parse(
        await json(url, `${route}/layout-plan`, 200, {
          viewId: "main",
          options: {
            algorithm: "schematic",
            relationDirection: "forward",
            connectionRouting: "perpendicular",
            direction: "right",
            arrangement: "banded",
            caption: "hidden",
          },
        }),
      );
    assert.equal(layout.revision, saved.document.revision);
    assert.equal(layout.checksum, saved.checksum);
    assert(layout.plan.operations.length > 0, "Server layout worker returned no plan");
    assert.deepEqual(snapshotSchema.parse(await json(url, route, 200)), saved);
  });
  await withEditor(entry, project, env, async (url) => {
    const reopened = snapshotSchema.parse(await json(url, route, 200));
    assert.deepEqual(reopened, saved);
    assert.equal(reopened.document.views.main?.name, "Saved portable view");
  });
  const override = path.join(project, "custom-assets");
  await mkdir(path.join(override, "assets"), { recursive: true });
  await writeFile(path.join(override, "index.html"), "<h1>Portable custom assets</h1>");
  for (const name of ["jq.wasm", "libavoid.wasm"])
    await writeFile(path.join(override, "assets", name), `custom ${name} response`);
  await withEditor(
    entry,
    project,
    env,
    async (url) => {
      assert.equal(await (await call(url, "/")).text(), "<h1>Portable custom assets</h1>");
      for (const name of ["jq.wasm", "libavoid.wasm"]) {
        const response = await call(url, `/assets/${name}`);
        assert.equal(response.status, 200);
        assert.equal(await response.text(), `custom ${name} response`);
      }
      assert.equal((await call(url, "/assets/main.js")).status, 404);
    },
    ["--assets", override],
  );
  console.log(
    "PASS portable editor: HTTP/assets, shared WASM, jq/layout workers, guarded edit, persisted restart, assets override, graceful shutdown",
  );
}

async function smoke(): Promise<void> {
  const args = process.argv.slice(2);
  assert(
    args.length === 0 || (args.length === 2 && args[0] === "--directory" && args[1]),
    "Usage: bun scripts/smoke-portable.ts [--directory <portable-distribution>]",
  );
  const source = path.resolve(args[1] ?? path.join(root, "dist/portable"));
  const isolated = await mkdtemp(path.join(tmpdir(), "dot-local-portable-smoke-"));
  try {
    const features = await validateDistribution(source);
    const portable = path.join(isolated, "portable");
    await cp(source, portable, { recursive: true });
    const runtimeTemp = path.join(isolated, "runtime-tmp");
    const cliProject = path.join(isolated, "cli-project");
    const editorProject = path.join(isolated, "editor-project");
    const nativeProject = path.join(isolated, "native-project");
    const mcpProject = path.join(isolated, "mcp-project");
    const excludedProject = path.join(isolated, "excluded-onnx-project");
    const remoteProject = path.join(isolated, "remote-embedding-project");
    await Promise.all(
      [
        runtimeTemp,
        cliProject,
        editorProject,
        nativeProject,
        mcpProject,
        excludedProject,
        remoteProject,
      ].map((directory) => mkdir(directory)),
    );
    console.log(
      `Copied portable ${features.onnx ? "default" : "without-ONNX"} distribution into isolation`,
    );
    const env = environment(runtimeTemp);
    const converter = path.join(portable, "migration/261217-v2-to-v3.mjs");
    assert.match(
      (await command(converter, ["--help"], cliProject, env)).stdout,
      /Preview by default/u,
    );
    await installDependencies(portable, env, features);
    await smokeMigration(path.join(portable, "cli.mjs"), path.join(cliProject, "migration"), env);
    await smokeEditorMaintenance(
      path.join(portable, "editor.mjs"),
      path.join(editorProject, "maintenance"),
      env,
    );
    await smokeNativeDependencies(portable, nativeProject, env, features);
    await smokeCli(path.join(portable, "cli.mjs"), cliProject, env);
    await smokeMcp(path.join(portable, "cli.mjs"), mcpProject, env);
    if (!features.onnx) await smokeExcludedOnnx(portable, excludedProject, env);
    await smokeRemoteEmbeddings(path.join(portable, "cli.mjs"), remoteProject, env);
    await smokeEditor(path.join(portable, "editor.mjs"), editorProject, env);
    assert(
      !(await readdir(runtimeTemp)).some((name) => name.startsWith("dot-local-standalone-")),
      "Portable execution extracted an obsolete standalone runtime",
    );
    console.log(
      "Portable smoke passed from an isolated installed project with automatic runtime installation disabled and no external module path.",
    );
  } finally {
    await rm(isolated, { recursive: true, force: true });
  }
}

if (import.meta.main) await smoke();
