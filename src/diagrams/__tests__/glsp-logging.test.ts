import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { Logger, LoggerFactory, LogLevel } from "@eclipse-glsp/server";
import { createAppModule } from "@eclipse-glsp/server/node.js";
import { Container } from "inversify";
import { glspLoggingModule } from "../glsp/logging.js";

function loggingContainer(): Container {
  const container = new Container();
  container.load(
    createAppModule({ consoleLog: false, fileLog: false, logLevel: LogLevel.warn }),
    glspLoggingModule(),
  );
  return container;
}

test("GLSP logger and factory use timestamped stderr without contaminating stdout", () => {
  const stderr: string[] = [];
  const stdout: string[] = [];
  const originalErrorWrite = process.stderr.write;
  const originalOutputWrite = process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    stderr.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    stdout.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  const started = Date.now();
  try {
    const container = loggingContainer();
    const logger = container.get(Logger);
    logger.info("Startup is below the configured severity.");
    logger.debug("Debug is below the configured severity.");
    logger.warn("A diagnostic with %s retained literally.", { code: "GLSP_WARNING" });

    const factory = container.createChild().get<LoggerFactory>(LoggerFactory);
    const first = factory("FirstSession");
    const second = factory("SecondSession");
    const error = new Error("GLSP notification fixture failure");
    const circular: { self?: unknown } = {};
    circular.self = circular;
    first.error("Notification delivery failed.", error, circular);
    second.warn("Another session warning.");
  } finally {
    process.stderr.write = originalErrorWrite;
    process.stdout.write = originalOutputWrite;
  }
  const finished = Date.now();
  const logs = stderr.map((line) => JSON.parse(line));
  assert.deepEqual(stdout, []);
  assert.equal(logs.length, 3);
  for (const log of logs) {
    assert(Number.isSafeInteger(log.timestamp));
    assert(log.timestamp >= started && log.timestamp <= finished);
    assert.equal(log.component, "model-studio");
    assert.equal(log.context, "GLSP");
  }
  assert.equal(logs[0].level, "warning");
  assert.equal(logs[0].message, "A diagnostic with %s retained literally.");
  assert.match(logs[0].details, /GLSP_WARNING/);
  assert.equal(logs[1].level, "error");
  assert.equal(logs[1].caller, "FirstSession");
  assert.match(logs[1].details, /Error: GLSP notification fixture failure/);
  assert.match(logs[1].details, /glsp-logging\.test\.ts/);
  assert.match(logs[1].details, /Circular/);
  assert.equal(logs[2].caller, "SecondSession");
});

test("GLSP log level changes keep the framework severity thresholds", () => {
  const output: string[] = [];
  const original = process.stderr.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    output.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  try {
    const logger = loggingContainer().get(Logger);
    logger.logLevel = LogLevel.error;
    logger.warn("Suppressed warning.");
    logger.error("Visible error.");
    logger.logLevel = LogLevel.none;
    logger.error("Suppressed error.");
    logger.logLevel = LogLevel.debug;
    logger.info("Visible info.");
    logger.debug("Visible debug.");
  } finally {
    process.stderr.write = original;
  }
  assert.deepEqual(
    output.map((line) => JSON.parse(line).level),
    ["error", "info", "debug"],
  );
});
