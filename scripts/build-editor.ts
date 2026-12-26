import { chmod, copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { requireBunRuntime } from "#diagram/runtime.js";
import { buildBunServer } from "./build-server.ts";

const root = path.resolve(import.meta.dir, "..");
const diagram = path.join(root, "src/diagrams");
const client = path.join(diagram, "client");
const noticeSource = path.join(root, "docs/glsp");

/** Build editor assets and notices in an isolated output tree when requested. */
export async function buildEditor(
  options: { outdir?: string; server?: boolean; sourcemap?: "none" | "linked" } = {},
): Promise<void> {
  requireBunRuntime();
  const dist = path.resolve(options.outdir ?? path.join(root, "dist"));
  const editor = path.join(dist, "editor");
  const assets = path.join(editor, "assets");
  const licenses = path.join(dist, "licenses");

  await mkdir(assets, { recursive: true });
  const browser = await Bun.build({
    entrypoints: [
      "main.ts",
      "force-layout-worker.ts",
      "schematic-layout-worker.ts",
      "query-worker.ts",
    ].map((entry) => path.join(client, entry)),
    target: "browser",
    format: "esm",
    outdir: assets,
    naming: { entry: "[name].[ext]", asset: "[name]-[hash].[ext]" },
    minify: true,
    env: "disable",
    sourcemap: options.sourcemap ?? "linked",
    metafile: true,
    loader: { ".ttf": "file", ".woff": "file", ".woff2": "file", ".svg": "file" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "glsp-status-overlay-css",
        setup(build) {
          build.onLoad(
            { filter: /@eclipse-glsp[\\/]client[\\/]css[\\/]status-overlay\.css$/ },
            async ({ path: filename }) => ({
              // Eclipse GLSP 2.8.0 ships an invalid empty var() that browsers ignore.
              contents: (await readFile(filename, "utf8")).replace(/color:\s*var\(\);/, ""),
              loader: "css",
            }),
          );
        },
      },
    ],
  });
  if (!browser.success) throw new AggregateError(browser.logs, "GLSP editor browser build failed");
  // Fail if a client or worker reaches the application/service composition instead of its DTOs.
  for (const filename of Object.keys(browser.metafile?.inputs ?? {})) {
    const input = path.relative(root, path.resolve(root, filename)).split(path.sep).join("/");
    if (/^src\/(?:app\/|lib\/|registry\.ts$|mcp\.ts$|framework\.ts$)/u.test(input))
      throw new Error(`Browser bundle includes a host-only source: ${input}`);
  }

  // Keep Bun's inlined Codicon fonts on the same origin for the editor's font CSP.
  const stylesheetPath = path.join(assets, "main.css");
  const stylesheet = await readFile(stylesheetPath, "utf8");
  let servedStylesheet = stylesheet;
  for (const [url, base64] of stylesheet.matchAll(
    /url\(data:font\/ttf;base64,([A-Za-z0-9+/=]+)\)/g,
  )) {
    if (!url || !base64) continue;
    const bytes = Buffer.from(base64, "base64");
    const filename = `font-${Bun.hash(bytes).toString(16)}.ttf`;
    await writeFile(path.join(assets, filename), bytes);
    servedStylesheet = servedStylesheet.replace(url, `url(./${filename})`);
  }
  if (servedStylesheet !== stylesheet) await writeFile(stylesheetPath, servedStylesheet);

  // The browser worker loads this neighboring LGPL binary; do not embed it in JavaScript.
  const libavoid = path.dirname(Bun.resolveSync("libavoid-js", root));
  await Promise.all([
    copyFile(path.join(client, "index.html"), path.join(editor, "index.html")),
    copyFile(path.join(client, "favicon.svg"), path.join(assets, "favicon.svg")),
    copyFile(path.join(client, "modeling-guide.html"), path.join(assets, "modeling-guide.html")),
    copyFile(path.join(libavoid, "libavoid.wasm"), path.join(assets, "libavoid.wasm")),
    copyFile(Bun.resolveSync("jq-wasm/jq.wasm", root), path.join(assets, "jq.wasm")),
  ]);

  await mkdir(licenses, { recursive: true });
  await Promise.all([
    copyFile(
      path.join(noticeSource, "THIRD_PARTY_NOTICES.md"),
      path.join(licenses, "THIRD_PARTY_NOTICES.md"),
    ),
    copyFile(path.join(noticeSource, "provenance.md"), path.join(licenses, "provenance.md")),
    cp(path.join(noticeSource, "research"), path.join(licenses, "research"), { recursive: true }),
    cp(path.join(root, "vendor/libavoid-source"), path.join(licenses, "libavoid-source"), {
      recursive: true,
    }),
    cp(path.join(root, "docs/query-engine"), path.join(licenses, "query-engine"), {
      recursive: true,
    }),
    copyFile(path.join(root, "LICENSE"), path.join(licenses, "opencode-dot-local-LICENSE")),
    copyFile(path.join(diagram, "agent/adp-schemas/LICENSE"), path.join(licenses, "ADP-LICENSE")),
    copyFile(
      path.join(diagram, "agent/adp-schemas/provenance.json"),
      path.join(licenses, "ADP-schema-provenance.json"),
    ),
  ]);

  // Preserve licenses of the packages actually bundled into browser assets,
  // including transitive renderer dependencies. Nothing is downloaded at runtime.
  const bundledPackages = new Set<string>();
  for (const filename of Object.keys(browser.metafile?.inputs ?? {})) {
    const absolute = path.resolve(root, filename);
    const marker = `${path.sep}node_modules${path.sep}`;
    const index = absolute.lastIndexOf(marker);
    if (index < 0) continue;
    const parts = absolute.slice(index + marker.length).split(path.sep);
    const packageParts = parts[0]?.startsWith("@") ? parts.slice(0, 2) : parts.slice(0, 1);
    bundledPackages.add(path.join(absolute.slice(0, index + marker.length), ...packageParts));
  }
  const notices: string[] = ["Bundled dot-local GLSP editor dependencies and their licenses.\n"];
  for (const directory of [...bundledPackages].sort()) {
    const metadata: {
      name: string;
      version: string;
      license?: string;
      licenses?: unknown;
    } = await Bun.file(path.join(directory, "package.json")).json();
    const files = (await readdir(directory, { withFileTypes: true }))
      .filter(
        (entry) =>
          entry.isFile() && /^(?:licen[sc]e|copying|notice)(?:[._-].*)?$/i.test(entry.name),
      )
      .map((entry) => entry.name)
      .sort();
    const prefix = `${metadata.name.replaceAll("/", "__")}-${metadata.version}`;
    const copied: string[] = [];
    for (const filename of files) {
      const target = `${prefix}-${filename}`;
      await copyFile(path.join(directory, filename), path.join(licenses, target));
      copied.push(target);
    }
    // This pinned package includes its complete MIT notice in its README.
    if (copied.length === 0 && metadata.name === "autocompleter") {
      const readme = await readFile(path.join(directory, "readme.md"), "utf8");
      const license = readme.match(/^## License\r?\n([\s\S]*)$/m)?.[1]?.trim();
      if (!license) throw new Error("The autocompleter README license section is missing.");
      const target = `${prefix}-LICENSE.md`;
      await writeFile(path.join(licenses, target), `${license}\n`);
      copied.push(target);
    }
    notices.push(
      `${metadata.name}@${metadata.version}\nDeclared license: ${JSON.stringify(metadata.license ?? metadata.licenses ?? "See upstream package")}\nNotices: ${copied.join(", ") || "See upstream package"}\n`,
    );
  }
  await writeFile(path.join(licenses, "THIRD-PARTY.txt"), notices.join("\n"));

  if (options.server !== false) {
    // The CLI's inlined layout runner resolves this standalone worker next to the executable.
    await buildBunServer({
      entrypoints: [path.join(diagram, "server/layout-worker.ts")],
      outdir: dist,
      sourcemap: options.sourcemap ?? "linked",
    });
    await buildBunServer({
      entrypoints: [path.join(diagram, "query-worker.ts")],
      outdir: dist,
      sourcemap: options.sourcemap ?? "linked",
    });
    await buildBunServer({
      entrypoints: [path.join(root, "src/editor-cli.ts")],
      outdir: dist,
      sourcemap: options.sourcemap ?? "linked",
    });
    await chmod(path.join(dist, "editor-cli.js"), 0o755);
  }
  await Promise.all([
    ...[
      "editor.js",
      "editor.css",
      "layout-worker.js",
      "mermaid-frame.js",
      "THIRD-PARTY-NOTICES.txt",
    ].map((name) => rm(path.join(assets, name), { force: true })),
    rm(path.join(editor, "mermaid.html"), { force: true }),
  ]);
  const output = path.relative(root, dist).split(path.sep).join("/") || ".";
  process.stdout.write(
    options.server === false
      ? `Built ${output}/editor/ assets and ${output}/licenses/.\n`
      : `Built ${output}/editor-cli.js, ${output}/layout-worker.js and ${output}/editor/ assets.\n`,
  );
}

if (import.meta.main) await buildEditor();
