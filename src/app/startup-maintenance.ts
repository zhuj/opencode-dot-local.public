import { lstat } from "node:fs/promises";
import path from "node:path";
import type { FrameworkConfig } from "../lib/types.ts";
import { errorCode } from "../lib/vault/confined-directory.ts";
import { formatLogMessage } from "../logging.ts";
import { ensureSubsystemLayout } from "../subsystems/layout.ts";
import { runStorageMigrations } from "./storage-migrations.ts";

/** Run guarded repairs before the new host opens runtime or model writers. */
export async function finishStorageStartup(
  projectRoot: string,
  config: FrameworkConfig,
  wasUninitialized: boolean,
): Promise<void> {
  await ensureSubsystemLayout(projectRoot, config);
  if (wasUninitialized) await runStorageMigrations(projectRoot, "startup", config);
  try {
    await lstat(path.join(projectRoot, ".local", "models"));
  } catch (error) {
    if (errorCode(error) === "ENOENT") return;
    throw error;
  }
  // Native record conversion is explicit; only the guarded diagram repairs run at startup.
  const { runDiagramDoctor } = await import("#diagram/dot-local/doctor.js");
  const diagram = await runDiagramDoctor({
    projectRoot,
    config,
    repair: true,
    recoverInterrupted: false,
  });
  const unresolved = [...new Set(diagram.findings.map(({ code }) => code))];
  const nativeLock = diagram.findings.find(({ code }) => code === "NATIVE_REPAIR_LOCK_UNAVAILABLE");
  if (unresolved.length)
    process.stderr.write(
      `${formatLogMessage(`[storage doctor] Unresolved findings: ${unresolved.join(", ")}. ${nativeLock?.message ?? "Run doctor --check for details."}`)}\n`,
    );
}
