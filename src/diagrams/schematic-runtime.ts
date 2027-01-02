import { type Avoid, AvoidLib } from "libavoid-js";

export interface SchematicRuntimeOptions {
  /** Explicit browser/worker URL. Bun otherwise uses a sibling binary or the installed package asset. */
  wasmUrl?: string;
}

let runtimeOptions: SchematicRuntimeOptions = {};
let loading: Promise<Avoid> | undefined;

export function configureSchematicRuntime(options: SchematicRuntimeOptions): void {
  if (loading && options.wasmUrl !== runtimeOptions.wasmUrl)
    throw new Error("Configure the Schematic WASM URL before starting the first layout.");
  runtimeOptions = { ...options };
}

export function schematicAvoidRuntime(): Promise<Avoid> {
  return (loading ??= (async () => {
    let wasmUrl = runtimeOptions.wasmUrl;
    if (wasmUrl === undefined && typeof Bun !== "undefined") {
      const sibling = new URL("./libavoid.wasm", import.meta.url);
      if (await Bun.file(sibling).exists()) wasmUrl = sibling.href;
      else {
        try {
          const installed = new URL(
            "./libavoid.wasm",
            Bun.pathToFileURL(Bun.resolveSync("libavoid-js", import.meta.dir)),
          );
          if (await Bun.file(installed).exists()) wasmUrl = installed.href;
        } catch {
          /* The portable build may contain only the bundled JavaScript glue. */
        }
        if (wasmUrl === undefined)
          throw new Error(
            "Cannot load libavoid.wasm beside the layout runtime or from the installed libavoid-js package. Restore the distribution files or reinstall dependencies and rebuild.",
          );
      }
    }
    await AvoidLib.load(wasmUrl);
    return AvoidLib.getInstance();
  })().catch((error) => {
    loading = undefined;
    throw error;
  }));
}
