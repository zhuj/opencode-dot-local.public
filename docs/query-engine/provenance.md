# Query runtime provenance

The application uses `jq-wasm@3.0.0-jq-1.8.2`, the MIT-licensed Emscripten wrapper
from <https://github.com/owenthereal/jq-wasm>, and the jq 1.8.2 binary included in
that exact package. Package integrity is pinned in `bun.lock`.

The binary SHA-256 is
`27d493c06601e9cbc7112ef4198ee71a0dc3e9c9a4a1754e73888841da6c450a`.
The browser and Bun workers verify it before instantiation. The browser build
copies this binary to its own assets; it never downloads an engine from a CDN.

`query-runtime.ts` uses the package's documented `instantiateWasm` hook. It
intercepts the exact pinned module's output imports before the package's growing
stdout/stderr buffers, restricts virtual file reads, fixes the evaluation clock,
uses an empty environment, and maps local date operations to UTC. The import-name
mapping is specific to this checked binary. An engine update must update and
verify the adapter and run browser/Bun parity tests.

The wrapper has not been forked. Its license is copied by the existing bundled
dependency license collector. `jq-COPYING.txt` is the complete upstream license
file from <https://github.com/jqlang/jq/blob/jq-1.8.2/COPYING>.
`oniguruma-COPYING.txt` records the regex engine's BSD license from
<https://github.com/kkos/oniguruma/blob/master/COPYING>.

The output interception addresses the buffering concern reported at
<https://github.com/owenthereal/jq-wasm/issues/17>. Output is stopped at collection,
not truncated after it has already been allocated. Cancelled or interrupted
runtimes are disposed rather than reused.
