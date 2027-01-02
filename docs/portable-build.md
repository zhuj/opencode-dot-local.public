# Portable Bun project

`bun run build:portable` creates a runnable Bun project in `dist/portable/`.
Copy that directory to the destination, install its dependencies there, and run
the CLI or editor without the source checkout:

```sh
cd /path/to/portable
bun install
bun cli.mjs --help
bun editor.mjs --project /path/to/project
```

The application code is optimized and shared by both entry points. Native and
platform-dependent packages are installed by Bun on the destination using the
generated package manifest. Keep the distribution's directory structure intact.

## Build from a checkout

Use Bun **1.5.0 or newer** and install the checkout's locked dependencies:

```sh
bun install --frozen-lockfile
bun run build:portable
```

### Full and lean variants

The default build retains the application's full feature paths, including local
ONNX embeddings. For a smaller project that intentionally excludes local ONNX,
use:

```sh
bun run build:portable --without-onnx
```

| Build | Runtime installation and feature scope |
| --- | --- |
| `bun run build:portable` | Full variant. Includes the Transformers/ONNX/Sharp stack in the generated dependency manifest; the default installation uses the shipped CPU runtime. |
| `bun run build:portable --without-onnx` | Lean variant. Omits the entire Transformers/ONNX/Sharp dependency stack and local ONNX support. Other application feature paths remain available according to their configured dependencies. |

Both variants retain native SQLite and sqlite-vec support. The lean flag removes
the local ONNX implementation; selecting an ONNX embedding configuration cannot
restore that feature without rebuilding the full variant. It does not remove
SQLite, vector storage, the editor, ACP agent integration or maintenance tools.
GPU provider installation is an explicit later step for the full variant;
neither build automatically downloads CUDA providers during destination setup.

### Directory contents

The resulting directory has these entry points and resource locations:

| Path relative to `dist/portable/` | Purpose |
| --- | --- |
| `package.json` | Generated Bun project manifest with pinned runtime dependencies and `trustedDependencies: []`. |
| `cli.mjs` | CLI entry point: stdio MCP, validation, materialization, graph commands, doctor, source repair and recovery. |
| `editor.mjs` | Browser editor entry point, including its HTTP/WebSocket server and optional MCP/agent integration. |
| `libs/common.js` | Minified application code shared by the CLI and editor, with function/class names retained for runtime behavior. |
| `libs/query-worker.js`, `libs/layout-worker.js`, `libs/cache-recovery-worker.js` | Query, layout and cache-recovery workers. |
| `libs/jq.wasm`, `libs/libavoid.wasm` | Platform-neutral WASM files kept separate from JavaScript and shared by the packaged resource paths. |
| `assets/index.html` | Editor page served by the portable editor. |
| `assets/assets/` | Browser scripts, styles and related resources, including `main.js` and `main.css`; preserves the editor’s `/assets/` URL tree. |
| `licenses/` | Bundled notices, license texts and corresponding-source material required for redistribution. |
| `skills/` | Bundled Agent Skills and references for the MCP Skills extension (SEP-2640). |
| `migration/` | Storage-layout migration programs used by `cli.mjs doctor migrate`. |

The build prepares the application and browser output. The generated project
does not depend on the checkout's `src/`, development tools or `node_modules/`.
It does depend on its own `libs/`, `assets/`, `licenses/`, `skills/` and installed runtime
packages. The generated output contains no source `.ts` files or host-copied
`.node`, `.so` or `.dll` binaries before installation. Build and smoke commands
operate on local files; they do not upload or publish the distribution.

## Install at the destination

Copy the entire `dist/portable/` directory. On the destination:

```sh
cd /path/to/portable
bun install
```

The generated `package.json` is the authoritative dependency list for that
build. It pins the external packages needed at runtime. Bun resolves their
transitive dependencies and selects native/platform packages for the destination.
The manifest sets `trustedDependencies` to an empty list, so dependency lifecycle
scripts are not enabled by this project. Both variants install the pinned SQLite
and sqlite-vec packages. In the full variant, the pinned Sharp package supplies
prebuilt native packages and the ONNX package supplies its CPU runtime. The
ONNX postinstall script is disabled because its default behavior can download
large CUDA provider payloads. CPU installation does not opt into GPU setup.
The lean variant does not install Transformers, ONNX or Sharp at all.

Install dependencies on each target machine. When moving the distribution to a
different OS or CPU architecture, install there instead of carrying an installed
`node_modules/` directory from another platform. Retain the lockfile produced by
that installation when maintaining that installed project.

### Platform support

**Linux is the primary target for the full feature set.** The tested environment
is Linux x64 with glibc. The full variant retains local ONNX, query/layout
workers, SQLite/vector storage, editor and agent feature paths. This does not
establish support for every Linux architecture or libc: Bun and the pinned
native packages must support the specific destination.

**macOS is best effort and untested here.** The pinned ONNX Runtime 1.30.0 package
ships a Darwin arm64 binary but no Darwin x64 binary. A packaged binary's presence
alone is not a successful macOS validation. If that ONNX runtime is unsupported
on the destination, use the lean `--without-onnx` build when local ONNX is not
needed, subject to Bun and the remaining native dependencies working there.

Both variants require usable SQLite and sqlite-vec native packages for the target.
A target without the required prebuilt/native support needs a separately
supported dependency and build setup. GPU execution has additional provider,
driver and system-library requirements and is not covered by the CPU smoke.

### Optional GPU provider installation

The **full variant's** pinned ONNX package lists extra provider downloads for
**Linux x64**. If you are configuring a compatible target for GPU execution,
invoke its installer explicitly from the installed portable project:

```sh
bun node_modules/onnxruntime-node/script/install.js --onnxruntime-node-install
```

This is a separate, optional download step. It does not enable an execution
provider in project configuration or supply model weights. The downloaded
provider libraries still require compatible drivers and system CUDA, cuDNN or
TensorRT libraries as applicable. Check the requirements of the installed
package/provider; the packaging target does not select a universal GPU stack.
The portable smoke exercises the default CPU installation. Verification of the
installer's command-line flag does not establish GPU execution compatibility.

### Distribution and environment responsibilities

| Provided by the build | Supplied or installed at the destination |
| --- | --- |
| Optimized application entry points and shared code. | Bun 1.5.0 or newer. |
| Required application workers and resource files. | Runtime packages installed by `bun install`. |
| Editor browser assets/fonts/workers and separate `libs/jq.wasm` and `libs/libavoid.wasm`. | A browser for the editor; native and system libraries supported by the installed packages. |
| Dependency metadata and redistribution notices. | Project data, configuration and filesystem permissions. |
| Existing interfaces for embeddings, agents and MCP services. | Model weights, agent executables, provider credentials and configured external services. |

The lean build intentionally has no local ONNX provider. For the full build,
installing runtime packages does not configure an embedding model, authenticate
a provider or install an OpenCode agent. Those remain explicit project/host
configuration. An offline destination needs the appropriate package cache or
registry access strategy and any configured model assets prepared separately.

## Run the CLI and editor

After installing inside the portable directory:

```sh
bun cli.mjs --help
bun cli.mjs serve --config /path/to/project/object-mcp.config.json
bun editor.mjs --project /path/to/project --port 3210
```

The editor defaults to `127.0.0.1:3210`. Use `--port 0` to choose an available
port, and `--mcp` to enable its MCP HTTP endpoint. The normal CLI/editor options
remain available through these entry points.

Project-relative behavior still follows the selected project, explicit root or
configuration, or process working directory. For a command that discovers the
current project, launch the portable entry from that project's directory:

```sh
cd /path/to/project
bun /path/to/portable/cli.mjs doctor --check
```

Alternatively, use the command's explicit `--project`, `--root` or `--config`
option. Copying the distribution does not move project data or rewrite source
paths. Keep configuration files pointing to the intended project.

### Agent integration

```sh
bun editor.mjs \
  --project /path/to/project \
  --agent-config /path/to/editor-agent.config.json
```

The agent workspace requires a loopback host and trusted agent configuration.
Runtime diagnostics are in **Agent → Settings**. **Load models** discovers the
configured agent's model choices without sending the draft. See the
[agent workspace guide](editor-agent-workspace.md) and
[ACP model-selection contract](editor-agent-workspace-protocol.md#llm-model-and-variant-selection).

## Maintenance through the same CLI

The portable entry uses the same maintenance handlers as the source and ordinary
compiled CLI. Diagnosis and diagram-storage repair are available directly:

```sh
bun cli.mjs doctor --project /path/to/project --check
bun cli.mjs doctor --project /path/to/project --repair
```

An unqualified `doctor` discovers the current project and repairs recoverable
diagram storage by default. Explicit `--root` or `--checks` invocations retain
diagnostic-only behavior unless `--repair` is supplied. `--check` and `--repair`
are mutually exclusive. See [storage doctor](storage-doctor.md) for repair
boundaries, backups and exit statuses.

Source repair takes an explicit JSON request and produces a reviewable plan:

```sh
bun cli.mjs repair plan --root /path/to/sources < request.json > plan.json
bun cli.mjs repair apply --root /path/to/sources --approve < plan.json
bun cli.mjs repair rollback --root /path/to/sources --approve < plan.json
```

Apply and rollback require `--approve` and the exact plan. Source checksums,
backups and writer coordination remain enforced. Read-only recovery works
independently of application configuration and indexes:

```sh
bun cli.mjs recover list --root /path/to/sources
bun cli.mjs recover read --root /path/to/sources --path broken.md --limit 4096
bun cli.mjs recover doctor --root /path/to/sources
```

Recovery reads existing bytes and inventory without creating missing roots.
Use `doctor --help`, `repair --help` or `recover --help` for command-specific
options.

## Inspect, replace and verify

The thin `cli.mjs` and `editor.mjs` wrappers load the appropriate entry from
`libs/common.js`. Shared application code is minified with names retained; the
workers and external packages keep the file boundaries needed at runtime.
The generated JavaScript, resources, package manifest and notices are regular
files. Inspect them directly. Deploy updates as a complete generated directory
so entry points, shared code, workers and browser assets remain from the same
build. Run `bun install` after replacing the package manifest.

### WASM resources and editor asset overrides

The generated project keeps `libs/jq.wasm` and `libs/libavoid.wasm` as separate,
platform-neutral files. They are not embedded into `libs/common.js` or duplicated
under the generated `assets/` tree. The editor retains its browser URLs
`/assets/jq.wasm` and `/assets/libavoid.wasm`; by default its HTTP handler serves
those two resources from the packaged `libs/` directory.

For an explicitly maintained replacement editor asset tree, use the existing
`--assets` option with the complete asset layout expected by that editor version:

```sh
bun editor.mjs --project /path/to/project --assets /path/to/replacement-editor-assets
```

An explicit asset override supplies **all browser resources**, including WASM,
from its own tree. For `--assets /path/to/replacement-editor-assets`, provide
`index.html` at that root and the browser files under its `assets/` subdirectory,
including `assets/main.js`, `assets/main.css`, `assets/jq.wasm` and
`assets/libavoid.wasm`. There is no fallback to the packaged `libs/` WASM when an
explicit override is selected. This keeps replacement browser code and its WASM
versions under the same deployment's control.

### Smoke commands

From the source checkout, build and run the portable smoke harness:

```sh
bun run smoke:portable
```

To check already-built output without rebuilding:

```sh
bun scripts/smoke-portable.ts
```

To build and verify the lean variant, keep the two steps separate so the smoke
command checks that output instead of rebuilding the default full variant:

```sh
bun run build:portable --without-onnx
bun scripts/smoke-portable.ts
```

The portable harness exercises a copied project and its installed dependencies,
including CLI maintenance, editor HTTP/assets, query/layout workers, guarded
edits and persisted state. Its output records what passed for the tested Bun,
dependency set and platform. It does not establish compatibility with other
platforms, live model providers or untested GPU libraries.
