import { chmod, rm } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");

export async function buildBunServer(
  options: Pick<Bun.BuildConfig, "entrypoints" | "outdir" | "sourcemap">,
): Promise<void> {
  const result = await Bun.build({
    ...options,
    target: "bun",
    format: "esm",
    packages: "external",
    env: "disable",
    plugins: [
      {
        name: "diagram-sources",
        setup(build) {
          // Bun's external-package policy also matches # imports. Bundle these local sources.
          build.onResolve({ filter: /^#diagram\/.+\.js$/ }, ({ path: specifier, importer }) => ({
            path: Bun.resolveSync(specifier, path.dirname(importer)),
          }));
        },
      },
    ],
  });
  if (!result.success) throw new AggregateError(result.logs, "Bun server build failed");
}

if (import.meta.main) {
  const cliEntries = ["cli"];
  const dist = path.join(root, "dist");
  await buildBunServer({
    entrypoints: [...cliEntries, "cache-recovery-worker"].map((entry) =>
      path.join(root, "src", `${entry}.ts`),
    ),
    outdir: dist,
  });
  await buildBunServer({
    entrypoints: [path.join(root, "src/diagrams/query-worker.ts")],
    outdir: dist,
  });
  await Promise.all(cliEntries.map((entry) => chmod(path.join(dist, `${entry}.js`), 0o755)));
  // Maintenance is part of cli.js; remove obsolete launchers left by an older build.
  await Promise.all(
    ["recovery-cli.js", "repair-cli.js"].map((entry) =>
      rm(path.join(dist, entry), { force: true }),
    ),
  );
}
