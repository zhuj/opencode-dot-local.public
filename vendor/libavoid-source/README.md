# libavoid source, provenance, and replacement

This directory accompanies the separately distributed `libavoid.wasm` used by the Schematic layout feature. It contains source archives and notices. Keep this entire directory with the application distribution; the release build copies it to `dist/licenses/libavoid-source/`.

## Source identities

| Component | Source identity | Contents |
| --- | --- | --- |
| `libavoid-js` 0.5.0 | [Aksem/libavoid-js](https://github.com/Aksem/libavoid-js/tree/463f313458eecc7da6ba6cb703049832573edda8), commit `463f313458eecc7da6ba6cb703049832573edda8` (tag `v0.5.0`) | Complete Git tree, including the embind C++ bindings (`embind/bindings.cpp`), the JS/TS API layer (`src/`), released `dist/` artifacts, docs, and `tools/generate.py`. |
| Adaptagrams/libavoid | [Aksem/adaptagrams](https://github.com/Aksem/adaptagrams/tree/4e6a54e11b9c5b8c6dc0226b404e29bb21eb20f7), tag `v1.0.9`, commit `4e6a54e11b9c5b8c6dc0226b404e29bb21eb20f7` | Complete Git tree, including the C++ library, headers, build files, tests, and original notices. This is the version named by the wrapper's `tools/generate.py` (`ADAPTAGRAMS_VERSION = "1.0.9"`). |

Each `.tar.gz` is an unmodified `git archive` of its recorded commit, with a directory prefix and a gzip header whose timestamp is zero. `provenance.json` records the commits, Git tree IDs, archive hashes, license-file origins, and verification results. `SHA256SUMS` covers the files shipped in this directory.

The `libavoid-js` package declares `LGPL-2.1-or-later`; libavoid's C++ source headers specify LGPL 2.1 or later. Original notices remain inside the archives. Read `libavoid-js-LICENSE`, `libavoid-LICENSE.LGPL`, and `adaptagrams-COPYING`. The bundled Emscripten license text accompanies the compiler runtime.

libavoid-js 0.5 replaced the 0.4.x WebIDL bindings with embind and a JS-native API (emsdk 7.0.0); no WebIDL generator or Adaptagrams patch is involved in this version, so the earlier WebIDL-generator snapshot, PLY/MPL notices, and hyperedge patch from the 0.4.5 bundle are no longer included.

## What has been verified

The installed `libavoid-js@0.5.0` release WASM and both packaged JavaScript adapters match the files in the recorded wrapper commit byte for byte. The WASM is 476,036 bytes, with SHA-256:

```text
d4ec423db7a38fa75ec4f415aa22d9f5db161a254cfa576077b75551da75ea38
```

Archive extraction and commit identity were checked from these supplied archives. The C++/Docker build was not run as part of this application update, and byte-for-byte reproducibility of the released WASM has not been established. Upstream's generator clones Adaptagrams at the pinned `v1.0.9` tag and compiles with the Docker image `emscripten/emsdk:7.0.0` (not pinned by digest), as recorded in `provenance.json`.

## Prepare the supplied sources

Use a fresh working directory. These commands start in this source-bundle directory and verify the bundle before extracting it:

```sh
sha256sum -c SHA256SUMS
source_bundle="$PWD"
source_work="$(mktemp -d)"
tar -xzf "$source_bundle/libavoid-js-0.5.0-463f313458eecc7da6ba6cb703049832573edda8.tar.gz" -C "$source_work"
tar -xzf "$source_bundle/adaptagrams-v1.0.9-4e6a54e11b9c5b8c6dc0226b404e29bb21eb20f7.tar.gz" -C "$source_work"
mkdir -p "$source_work/libavoid-js-0.5.0/build"
mv "$source_work/adaptagrams-v1.0.9" "$source_work/libavoid-js-0.5.0/build/adaptagrams"
```

No source patch is applied: the archives are pristine upstream trees, and the 0.5 generator consumes Adaptagrams as-is from `build/adaptagrams` (it clones `v1.0.9` there itself when absent).

## Rebuild a release library

Upstream's complete procedure is `npm run full-rebuild` in the extracted `libavoid-js-0.5.0` tree: `python3 tools/generate.py` (clones Adaptagrams `v1.0.9` if `build/adaptagrams` is missing, then compiles web and node variants with Docker image `emscripten/emsdk:7.0.0`) followed by `npm run build` (`node build.cjs`, which bundles the adapters into `dist/`). Requirements per upstream `CONTRIBUTING.md`: Git, Docker for emcc, and Python 3.5+ for tooling; the JavaScript packaging uses Node/Bun.

These C++/Docker commands were not executed during this application's update checks. Inspect and retain the resulting tool versions, source modifications, build output, and hashes when producing your replacement. The original archive's `dist/` files remain available for comparison.

## Use a modified library in the application

The WASM remains a separate file. For a replacement compatible with the existing JavaScript bindings:

1. Replace `node_modules/libavoid-js/dist/libavoid.wasm` in the application installation with your replacement. This is the asset used by Bun's default package resolution and the input copied by the application build.
2. Run `bun run build` in the application. The browser asset is written to `dist/editor/assets/libavoid.wasm`.
3. Restart the Bun server and reload open editor pages so existing WebAssembly instances are replaced. Run the schematic/layout test suites and `bun run smoke:editor` to check routing and the editor workflow with the replacement.

An existing browser distribution can also use a compatible replacement placed directly at `dist/editor/assets/libavoid.wasm`. Its editor worker loads that neighboring asset. For a library embedding, call `configureSchematicRuntime({wasmUrl: ...})` before the first layout; the browser value is an asset URL and Bun can use a filesystem path. The library exports this configuration function through its public entry point.

If the replacement changes the binding interface, replace the corresponding `dist/index.js` and `dist/index-node.mjs` adapters in the installed `libavoid-js` package as well, then rebuild the application. Preserve any required package companions and source maps. Updating only WASM across an incompatible binding change can prevent instantiation or produce incorrect routing. Dependency reinstalls may restore package files, so keep your replacement package or patch with your deployment sources.

## Distribution checks

The application build must copy all files in this directory to `dist/licenses/libavoid-source/`, including the source archives, hashes, and this guide. Keep `THIRD_PARTY_NOTICES.md` and the ordinary package license notices alongside them. Check that the browser WASM matches the intended library and that the source directory is present in the final archive or package:

```sh
sha256sum node_modules/libavoid-js/dist/libavoid.wasm dist/editor/assets/libavoid.wasm
cd dist/licenses/libavoid-source
sha256sum -c SHA256SUMS
```

For a modified distribution, record the replacement's source, changes, toolchain, and hashes rather than presenting the original binary-match result as a statement about the replacement.
