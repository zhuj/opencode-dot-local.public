import { fileURLToPath } from "node:url";
import { requireBunRuntime } from "#diagram/runtime.js";
import { formatLogMessage } from "../src/logging.ts";

// Bundle both application entrypoints once, retaining their lazy initialization.
// In the generated package this module is libs/common.js and workers are siblings.
export async function runCli(args: readonly string[]): Promise<void> {
  requireBunRuntime();
  const { runCli } = await import("../src/cli.ts");
  await runCli(args);
}

export async function runEditor(args: readonly string[]): Promise<void> {
  requireBunRuntime();
  const { runEditor } = await import("../src/editor-cli.ts");
  await runEditor(args, {
    publicDirectory: fileURLToPath(new URL("../assets/", import.meta.url)),
    publicWasmDirectory: fileURLToPath(new URL("./", import.meta.url)),
  });
}

export function reportError(error: unknown): void {
  process.stderr.write(
    `${formatLogMessage(`[dot-local] ${error instanceof Error ? error.message : String(error)}`)}\n`,
  );
  process.exitCode = 1;
}
