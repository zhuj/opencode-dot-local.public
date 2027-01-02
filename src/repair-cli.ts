import path from "node:path";
import { describeRepairError } from "./lib/source-repair/apply.ts";
import {
  parseRepairCliOptions,
  parseRepairRequest,
  type RepairCliOptions,
  type RepairCliRequest,
  readRepairInput,
  validateRepairPayloads,
} from "./lib/source-repair/cli-input.ts";
import { decodeRepairBase64 } from "./lib/source-repair/edits.ts";
import type { AnySourceRepairPlan, SourceRepairSession } from "./lib/source-repair/index.ts";
import { SourceRepairError } from "./lib/source-repair/index.ts";
import {
  createOwnerBoundSourceRepairSession,
  createRoutedSourceRepairSession,
} from "./lib/source-repair/session.ts";
import { isProjectPath, storageSymlinkRoots } from "./storage-paths.ts";

const usage = `dot-local source repair

Usage: bun src/cli.ts repair plan --root <existing source directory> < request.json
       bun src/cli.ts repair apply --root <existing source directory> --approve < plan.json
       bun src/cli.ts repair rollback --root <existing source directory> --approve < plan.json

The same commands are available with bun dist/cli.js or bun dist/portable/cli.mjs.
plan reads one JSON request from stdin and returns a reviewable plan without writing sources.
Supported operations: replace, draft, patch, salvage. Payloads and patch inserts use base64.
apply and rollback read the exact plan from stdin and require explicit --approve.
Checksums, confinement, transaction locks, and backups are enforced by the repair session.
rollback restores a replaced source from its backup; it does not rebuild indexes.
An optional --driver bun|better-sqlite3 selects the SQLite implementation.
Missing source roots are never initialized. Each operation emits one JSON response.
Exit codes: 0 complete, 1 invalid request or missing approval, 2 blocked, cancelled, or incomplete.
`;

async function planRequest(
  session: SourceRepairSession,
  input: RepairCliRequest,
): Promise<AnySourceRepairPlan> {
  if (input.operation === "salvage") return session.planSalvage(input);
  if (input.operation === "replace" || input.operation === "draft") {
    const payload = decodeRepairBase64(input.payloadBase64);
    return input.operation === "draft"
      ? session.planDraft({ sourcePath: input.sourcePath, payload })
      : session.planReplacement({
          sourcePath: input.sourcePath,
          payload,
          ...(input.expectedChecksum === undefined
            ? {}
            : { expectedChecksum: input.expectedChecksum }),
        });
  }
  const edits = input.edits.map((edit) => ({
    offset: edit.offset,
    deleteBytes: edit.deleteBytes,
    insert: decodeRepairBase64(edit.insertBase64),
  }));
  if (edits.reduce((total, edit) => total + edit.insert.byteLength, 0) > 5_000_000)
    throw new RangeError("Patch data is too large.");
  return session.planPatch({
    sourcePath: input.sourcePath,
    edits,
    ...(input.expectedChecksum === undefined ? {} : { expectedChecksum: input.expectedChecksum }),
  });
}

function operationCode(error: unknown): number {
  if (error instanceof SourceRepairError && ["INVALID_PLAN", "UNSUPPORTED"].includes(error.code))
    return 1;
  return 2;
}

interface RepairCliIo {
  readonly projectRoot: string;
  readonly readInput: (signal: AbortSignal) => Promise<Uint8Array>;
  readonly writeOutput: (line: string) => void;
}

function processIo(): RepairCliIo {
  return {
    projectRoot: process.cwd(),
    readInput: readRepairInput,
    writeOutput: (line) => {
      process.stdout.write(line);
    },
  };
}

export function runRepairCli(args: readonly string[], io = processIo()): Promise<number> {
  return executeRepairCli(args, io, false);
}

/** Internal composition for fixtures and the eventual coordinated cutover. */
export function runOwnerBoundRepairCli(args: readonly string[], io = processIo()): Promise<number> {
  return executeRepairCli(args, io, true);
}

async function executeRepairCli(
  args: readonly string[],
  io: RepairCliIo,
  ownerBound: boolean,
): Promise<number> {
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    io.writeOutput(usage);
    return 0;
  }
  let options: RepairCliOptions;
  try {
    options = parseRepairCliOptions(args);
  } catch {
    io.writeOutput('{"status":"failed","message":"Invalid repair CLI arguments."}\n');
    return 1;
  }
  let session: SourceRepairSession | undefined;
  const storagePolicy = isProjectPath(io.projectRoot, options.root)
    ? { allowedSymlinkRoots: storageSymlinkRoots(io.projectRoot) }
    : {};
  const sourceRoot = path.resolve(options.root);
  const sourceParent = path.dirname(sourceRoot);
  // A project-root repair keeps its coordination and backups in that project.
  // Nested stores retain their existing parent-based recovery layout.
  const recoveryRoot =
    isProjectPath(io.projectRoot, sourceRoot) && !isProjectPath(io.projectRoot, sourceParent)
      ? sourceRoot
      : sourceParent;
  const sessionOptions = {
    ...storagePolicy,
    root: options.root,
    recoveryRoot,
    ...(options.driver ? { driver: options.driver } : {}),
  };
  const createSession = ownerBound
    ? createOwnerBoundSourceRepairSession
    : (options: Parameters<typeof createRoutedSourceRepairSession>[0]) =>
        createRoutedSourceRepairSession(
          options,
          path.join(recoveryRoot, ".object-mcp-lock.sqlite"),
        );
  let sessionClose: Promise<void> | undefined;
  let cleanupFailed = false;
  let response: unknown = { status: "failed", message: "Repair operation was blocked." };
  let exitCode = 0;
  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  const closeSession = (): Promise<void> => {
    sessionClose ??= session ? session.close() : Promise.resolve();
    return sessionClose;
  };
  const abortSession = () => {
    void closeSession().catch(() => {
      cleanupFailed = true;
    });
  };
  const signalClose = () =>
    controller.signal.addEventListener("abort", abortSession, { once: true });
  try {
    let input: unknown;
    try {
      const bytes = await io.readInput(controller.signal);
      input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      response = controller.signal.aborted
        ? { status: "failed", message: "Repair operation was cancelled." }
        : { status: "failed", message: "Invalid or oversized JSON request." };
      exitCode = controller.signal.aborted ? 2 : 1;
    }
    if (exitCode === 0 && controller.signal.aborted) {
      response = { status: "failed", message: "Repair operation was cancelled." };
      exitCode = 2;
    } else if (exitCode === 0 && options.command === "plan") {
      let request: RepairCliRequest | undefined;
      try {
        request = parseRepairRequest(input);
      } catch {
        response = { status: "failed", message: "Invalid repair request." };
        exitCode = 1;
      }
      if (request !== undefined && exitCode === 0) {
        try {
          validateRepairPayloads(request);
        } catch {
          response = { status: "failed", message: "Invalid repair payload." };
          exitCode = 1;
        }
      }
      if (request !== undefined && exitCode === 0) {
        try {
          if (controller.signal.aborted) throw new Error("Repair operation was cancelled.");
          session = await createSession(sessionOptions);
          signalClose();
          if (controller.signal.aborted) abortSession();
          if (!controller.signal.aborted) {
            response = await planRequest(session, request);
            exitCode = 0;
          } else {
            response = { status: "failed", message: "Repair operation was cancelled." };
            exitCode = 2;
          }
        } catch (error) {
          response =
            ownerBound || error instanceof SourceRepairError
              ? { status: "failed", ...describeRepairError(error) }
              : {
                  status: "failed",
                  message: controller.signal.aborted
                    ? "Repair operation was cancelled."
                    : "Repair planning was blocked.",
                };
          exitCode = operationCode(error);
        }
      }
    } else if (exitCode === 0 && options.command !== "plan") {
      try {
        if (controller.signal.aborted) throw new Error("Repair operation was cancelled.");
        session = await createSession(sessionOptions);
        signalClose();
        if (controller.signal.aborted) abortSession();
        if (!controller.signal.aborted) {
          response =
            options.command === "apply"
              ? await session.apply(input, {
                  approved: options.approved,
                  signal: controller.signal,
                })
              : await session.rollbackReplace(input, {
                  approved: options.approved,
                  signal: controller.signal,
                });
          exitCode = 0;
        } else {
          response = { status: "failed", message: "Repair operation was cancelled." };
          exitCode = 2;
        }
      } catch (error) {
        response =
          ownerBound || error instanceof SourceRepairError
            ? { status: "failed", ...describeRepairError(error) }
            : {
                status: "failed",
                message: controller.signal.aborted
                  ? "Repair operation was cancelled."
                  : "Approved repair operation was blocked.",
              };
        exitCode = operationCode(error);
      }
    }
  } finally {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
    controller.signal.removeEventListener("abort", abortSession);
    try {
      await closeSession();
    } catch {
      cleanupFailed = true;
    }
  }
  if (cleanupFailed) {
    response = {
      status: "failed",
      message: "Repair cleanup was incomplete.",
      ...(typeof response === "object" && response !== null && "status" in response
        ? { priorOutcome: response }
        : { result: response }),
    };
    exitCode = 2;
  }
  io.writeOutput(`${JSON.stringify(response)}\n`);
  return exitCode;
}
