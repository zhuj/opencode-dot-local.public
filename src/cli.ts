#!/usr/bin/env bun
import { GRAPH_COMMAND_USAGE } from "./graph-tools-cli-usage.ts";
import { formatLogMessage } from "./logging.ts";

const usage = `Usage: bun src/cli.ts <serve|sync|status> [--config <file>] [--profile <name>]
       bun src/cli.ts <validate|materialize> [--config <file>] [--check] [--out <path>]
       bun src/cli.ts doctor [--check|--repair] [--project <directory>|--root <directory>]
       bun src/cli.ts doctor migrate [--project <directory>]
       bun src/cli.ts repair <plan|apply|rollback> --root <directory> [--approve]
       bun src/cli.ts recover <read|list|doctor> --root <directory> [options]

The same commands are available with bun dist/cli.js or bun dist/portable/cli.mjs.

serve: MCP over stdio (creates local state and the default objects root; custom roots must exist)
sync: reconcile files, report errors, exit
status: startup reconciliation and current index status
validate: read-only source validation
materialize: generate data-only artifacts [--check] [--out <path>]
doctor: discover the project and repair recoverable diagram storage with backups; --check is read-only
repair: plan source edits from JSON on stdin; apply and rollback require --approve
recover: independent, read-only byte access and inventory, even with broken project configuration

Use doctor --help, repair --help, or recover --help for maintenance options and exit codes.

Profiles: ordinary-capture, planning, strict-read-only. A selected capture/planning profile enforces checksums for this session. strict-read-only supports serve/status over existing sources without persistent writes or model setup; sync is incompatible. Profiles do not grant execution permission or modify config files.

Without --config the built-in defaults apply. The optional .local/.config.yaml is read from the working directory when it exists. Materialized output defaults to .local/.materialized under the working directory. --check reports drift without writing. If config or registry cannot be loaded, use recover with an explicit existing root for independent read/list access.

serve --tool-catalog <names>: fixed tool exposure, separate from authorization profiles.
Choose full (default) or comma-separated names: core, minimal, knowledge, development, modeling, management, maintenance.
diagram-recover --storage <existing model directory> [--config <matching JSON config>]: settle an interrupted diagram or native merge journal
`;

/** One executable entry; maintenance never initializes the application runtime. */
export async function runCli(args: readonly string[]): Promise<void> {
  const command = args[0] ?? "serve";
  const tail = args.slice(1);
  switch (command) {
    case "--help":
    case "-h":
    case "help":
      process.stdout.write(`${usage}\n${GRAPH_COMMAND_USAGE}\n`);
      return;
    case "doctor": {
      const { runDoctorCli } = await import("./doctor-cli.ts");
      process.exitCode = await runDoctorCli(tail);
      return;
    }
    case "repair": {
      const { runRepairCli } = await import("./repair-cli.ts");
      process.exitCode = await runRepairCli(tail);
      return;
    }
    case "recover": {
      const { runRecoveryCli } = await import("./recovery-cli.ts");
      process.exitCode = await runRecoveryCli(tail);
      return;
    }
    case "diagram-recover": {
      const { runDiagramRecovery } = await import("#diagram/dot-local/recover-cli.js");
      await runDiagramRecovery(tail);
      return;
    }
    case "lookup":
    case "impact":
    case "coverage":
    case "diagram":
    case "diff": {
      const { runGraphCommand } = await import("./graph-tools-cli.ts");
      process.exitCode = await runGraphCommand(command, tail);
      return;
    }
    case "serve":
    case "sync":
    case "status":
    case "validate":
    case "materialize": {
      const { runRuntimeCli } = await import("./runtime-cli.ts");
      await runRuntimeCli(args);
      return;
    }
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

if (import.meta.main) {
  await runCli(process.argv.slice(2)).catch((error) => {
    process.stderr.write(
      `${formatLogMessage(`[object-mcp] ${error instanceof Error ? error.message : String(error)}`)}\n`,
    );
    process.exitCode = 1;
  });
}
