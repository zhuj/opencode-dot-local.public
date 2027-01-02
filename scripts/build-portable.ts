import {
  chmod,
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { isBuiltin } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { requireBunRuntime } from "#diagram/runtime.js";
import { buildEditor } from "./build-editor.ts";

requireBunRuntime();
const { values } = parseArgs({
  options: {
    "without-onnx": { type: "boolean", default: false },
    help: { type: "boolean", short: "h" },
  },
});
if (values.help) {
  process.stdout.write(
    "Usage: bun run build:portable [--without-onnx]\n\nBuild dist/portable for destination-side bun install. The default includes CPU ONNX support; CUDA providers are a separate optional installation. --without-onnx removes Transformers, ONNX and Sharp entirely while retaining disabled/remote embeddings and the CLI/editor.\n",
  );
  process.exit(0);
}
const withOnnx = !values["without-onnx"];
const root = path.resolve(import.meta.dir, "..");
const output = path.join(root, "dist", "portable");
await mkdir(path.join(root, ".tmp"), { recursive: true });
const temporary = await mkdtemp(path.join(root, ".tmp", "build-portable-"));
const staging = path.join(temporary, "portable");
const libs = path.join(staging, "libs");

// Native addons and createRequire consumers retain
// their package boundaries. Bun installs their target-platform files at destination.
const external = [
  "@cfworker/json-schema",
  "better-sqlite3",
  "sqlite-vec",
  ...(withOnnx
    ? ["@huggingface/transformers", "onnxruntime-common", "onnxruntime-node", "sharp"]
    : []),
].sort();
interface PackageMetadata {
  name: string;
  version: string;
  license?: unknown;
  engines?: Record<string, string>;
}
const bundledPackages = new Set<string>();

async function packageDirectory(name: string): Promise<string> {
  let resolved: string;
  try {
    resolved = Bun.resolveSync(`${name}/package.json`, root);
  } catch {
    resolved = Bun.resolveSync(name, root);
  }
  let directory = path.dirname(await realpath(resolved));
  for (;;) {
    try {
      const metadata = await Bun.file(path.join(directory, "package.json")).json();
      if (metadata.name === name) return directory;
    } catch {
      // An exported entry may be several directories below its owning package.
    }
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error(`Cannot locate installed package ${name}.`);
    directory = parent;
  }
}

async function bundle(entrypoints: string[], naming: string, outdir = libs): Promise<void> {
  const result = await Bun.build({
    entrypoints,
    outdir,
    naming: { entry: naming },
    target: "bun",
    format: "esm",
    packages: "bundle",
    external,
    minify: { whitespace: true, syntax: true, identifiers: true, keepNames: true },
    sourcemap: "none",
    splitting: false,
    env: "disable",
    metafile: true,
    plugins: [
      {
        name: "portable-diagram-sources",
        setup(build) {
          if (!withOnnx)
            build.onResolve({ filter: /(?:^|\/)onnx\.ts$/ }, ({ path: specifier, importer }) => {
              const resolved = Bun.resolveSync(specifier, path.dirname(importer));
              if (resolved === path.join(root, "src/lib/embeddings/onnx.ts"))
                return { path: path.join(root, "scripts/portable-no-onnx.ts") };
            });
          build.onResolve({ filter: /^#diagram\/.+\.js$/ }, ({ path: specifier, importer }) => ({
            path: Bun.resolveSync(specifier, path.dirname(importer)),
          }));
        },
      },
    ],
  });
  if (!result.success) throw new AggregateError(result.logs, "Portable server build failed");
  for (const filename of Object.keys(result.metafile?.inputs ?? {})) {
    const absolute = path.resolve(root, filename);
    if (!withOnnx && absolute === path.join(root, "src/lib/embeddings/onnx.ts"))
      throw new Error("The no-ONNX build unexpectedly includes the ONNX implementation.");
    const marker = `${path.sep}node_modules${path.sep}`;
    const index = absolute.lastIndexOf(marker);
    if (index < 0) continue;
    const parts = absolute.slice(index + marker.length).split(path.sep);
    bundledPackages.add(
      path.join(
        absolute.slice(0, index + marker.length),
        ...(parts[0]?.startsWith("@") ? parts.slice(0, 2) : parts.slice(0, 1)),
      ),
    );
  }
  for (const file of Object.values(result.metafile?.outputs ?? {})) {
    for (const dependency of file.imports) {
      if (
        /^(?:node:|bun:)/.test(dependency.path) ||
        dependency.path === "bun" ||
        dependency.path.startsWith(".") ||
        isBuiltin(dependency.path)
      )
        continue;
      const name = dependency.path.startsWith("@")
        ? dependency.path.split("/").slice(0, 2).join("/")
        : dependency.path.split("/")[0];
      if (!name || !external.includes(name))
        throw new Error(`Undeclared portable runtime import: ${dependency.path}`);
    }
  }
}

async function preserveServerLicenses(): Promise<void> {
  const licenses = path.join(staging, "licenses", "server");
  await mkdir(licenses, { recursive: true });
  const notices: string[] = [];
  for (const directory of [...bundledPackages].sort()) {
    const metadata = (await Bun.file(
      path.join(directory, "package.json"),
    ).json()) as PackageMetadata;
    const prefix = `${metadata.name.replaceAll("/", "__")}-${metadata.version}`;
    const names = (await readdir(directory)).filter((name) =>
      /^(?:licen[sc]e|copying|notice)(?:[._-].*)?$/i.test(name),
    );
    for (const name of names)
      await cp(path.join(directory, name), path.join(licenses, `${prefix}-${name}`), {
        recursive: true,
      });
    notices.push(
      `${metadata.name}@${metadata.version}\nDeclared license: ${JSON.stringify(metadata.license ?? "See package README")}\nNotices: ${names.join(", ") || "See package README"}\n`,
    );
    if (!names.length) {
      const readme = (await readdir(directory)).find((name) => /^readme(?:\.|$)/i.test(name));
      if (readme)
        await copyFile(path.join(directory, readme), path.join(licenses, `${prefix}-${readme}`));
    }
  }
  await writeFile(path.join(licenses, "THIRD-PARTY.txt"), notices.join("\n"));
}

async function publish(): Promise<void> {
  const previous = path.join(temporary, "previous-portable");
  let replaced = false;
  await mkdir(path.dirname(output), { recursive: true });
  try {
    await rename(output, previous);
    replaced = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  try {
    await rename(staging, output);
  } catch (error) {
    if (replaced) await rename(previous, output);
    throw error;
  }
}

try {
  await mkdir(libs, { recursive: true });
  const metadata = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  ) as PackageMetadata;
  const dependencies: Record<string, string> = {};
  for (const name of external) {
    const directory = await packageDirectory(name);
    const dependency = (await Bun.file(
      path.join(directory, "package.json"),
    ).json()) as PackageMetadata;
    dependencies[name] = dependency.version;
  }
  await writeFile(
    path.join(staging, "package.json"),
    `${JSON.stringify(
      {
        name: "@local/dot-local-portable",
        version: metadata.version,
        private: true,
        type: "module",
        description: "Portable dot-local CLI and diagram editor for Bun",
        license: metadata.license,
        engines: metadata.engines,
        bin: { "dot-local": "./cli.mjs", "dot-local-editor": "./editor.mjs" },
        scripts: {
          start: "bun ./editor.mjs",
          cli: "bun ./cli.mjs",
          editor: "bun ./editor.mjs",
          doctor: "bun ./cli.mjs doctor",
          repair: "bun ./cli.mjs repair",
          recover: "bun ./cli.mjs recover",
        },
        dependencies,
        // These pinned packages ship CPU/native prebuilds and need no lifecycle scripts.
        // In particular, ONNX's postinstall downloads optional GPU libraries by default.
        trustedDependencies: [],
      },
      null,
      2,
    )}\n`,
  );
  await bundle([path.join(root, "scripts/portable-common.ts")], "common.js");
  await bundle(
    [
      path.join(root, "src/cache-recovery-worker.ts"),
      path.join(root, "src/diagrams/query-worker.ts"),
      path.join(root, "src/diagrams/server/layout-worker.ts"),
    ],
    "[name].js",
  );
  for (const [name, entry] of Object.entries({ cli: "runCli", editor: "runEditor" })) {
    const filename = path.join(staging, `${name}.mjs`);
    await writeFile(
      filename,
      `#!/usr/bin/env bun\nimport { ${entry}, reportError } from "./libs/common.js";\nawait ${entry}(process.argv.slice(2)).catch(reportError);\n`,
    );
    await chmod(filename, 0o755);
  }
  // Build into an empty stage so prior dist assets or installed binaries cannot leak in.
  const browser = path.join(temporary, "browser");
  await buildEditor({ outdir: browser, server: false, sourcemap: "none" });
  // Shared, platform-neutral binaries stay replaceable and are used by both runtimes.
  for (const filename of ["jq.wasm", "libavoid.wasm"])
    await rename(path.join(browser, "editor", "assets", filename), path.join(libs, filename));
  await cp(path.join(browser, "editor"), path.join(staging, "assets"), { recursive: true });
  await cp(path.join(browser, "licenses"), path.join(staging, "licenses"), { recursive: true });
  await cp(path.join(root, "skills"), path.join(staging, "skills"), { recursive: true });
  const migrationSource = path.join(root, "dist", "migration");
  const migrations = (await readdir(migrationSource, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".mjs"))
    .map((entry) => path.join(migrationSource, entry.name));
  if (migrations.length > 0)
    await bundle(migrations, "[name].mjs", path.join(staging, "migration"));
  await preserveServerLicenses();
  await copyFile(path.join(root, "LICENSE"), path.join(staging, "LICENSE"));
  await writeFile(
    path.join(staging, "README.md"),
    [
      "# dot-local portable",
      "",
      `Requires Bun ${metadata.engines?.bun ?? ">=1.5.0"}. Copy this entire directory to the destination, then run:`,
      "",
      "```sh",
      "bun install",
      "bun cli.mjs --help",
      "bun editor.mjs --project /path/to/project",
      "```",
      "",
      withOnnx
        ? "This build includes CPU ONNX embeddings. Dependency installation does not download CUDA providers."
        : "This build was made with --without-onnx. It excludes Transformers, ONNX Runtime and Sharp; local ONNX embeddings are unavailable. Disabled and OpenAI-compatible remote embeddings remain supported.",
      "",
      "The launchers share optimized application code in `libs/common.js`. Keep `libs/`, `assets/`, `licenses/`, `skills/` and the generated `node_modules/` beside them. No source checkout or build is needed on the destination.",
      "",
      "`libs/jq.wasm` and `libs/libavoid.wasm` are platform-neutral files shared by the CLI and editor. They are not embedded in JavaScript or duplicated under `assets/`. The editor serves its browser WASM requests from those files.",
      "",
      "Explicit `--assets` replaces the complete browser asset tree, including its own `assets/jq.wasm` and `assets/libavoid.wasm`.",
      "",
      "Linux is the primary target. macOS is best effort where Bun and native dependencies are supported; a --without-onnx build avoids the local-inference dependencies. Native system-library requirements still apply.",
      "",
      "Native dependencies are installed for the destination platform. Move the distribution without `node_modules/` when changing OS or architecture, then run `bun install` there. Direct dependencies are pinned; the first install creates `bun.lock` for subsequent installs.",
      "",
      "Dependency lifecycle scripts are disabled; the pinned packages already include their CPU/native prebuilds. Model weights, agent executables and provider credentials require separate configuration.",
      ...(withOnnx
        ? [
            "",
            "Optional Linux x64 ONNX GPU providers can be installed with `bun node_modules/onnxruntime-node/script/install.js --onnxruntime-node-install`. This separate download still requires compatible system GPU drivers/libraries and explicit project configuration.",
          ]
        : []),
      "",
      "Maintenance uses the same CLI:",
      "",
      "```sh",
      "bun cli.mjs doctor --check --project /path/to/project",
      "bun cli.mjs repair --help",
      "bun cli.mjs recover --help",
      "```",
      "",
      "Dependency notices and libavoid corresponding source archives are in `licenses/`.",
      "",
    ].join("\n"),
  );
  await publish();
  const commonBytes = (await stat(path.join(output, "libs/common.js"))).size;
  process.stdout.write(
    `Built dist/portable/ with cli.mjs, editor.mjs, libs/common.js (${(commonBytes / 1_048_576).toFixed(1)} MiB), workers and assets.\nRun bun install in that directory on the destination platform.\n`,
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
