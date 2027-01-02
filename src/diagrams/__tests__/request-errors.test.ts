import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiError,
  describeError,
  isVersionConflict,
  logClientError,
  readApiResponse,
} from "../client/request-errors.js";
import { DomainError } from "../contracts.js";
import { logServerError, logServerMessage, publicError } from "../server/errors.js";

const request = { method: "GET", path: "/api/models/example/profile" };

test("API failures retain the reason, owner diagnostics and request context instead of treating all 409s as edit conflicts", async () => {
  const details = [
    {
      code: "SOURCE_LOCK_OWNER",
      message: "Recorded lock owner: process 42 on host local.",
      severity: "info",
      elementIds: [],
    },
  ];
  const response = Response.json(
    {
      error: {
        code: "SOURCE_BUSY",
        message: "Storage is still busy after automatic retries.",
        details,
      },
    },
    { status: 409 },
  );
  const failure = await readApiResponse(response, request).catch((error) => error);
  assert(failure instanceof ApiError);
  assert.equal(failure.code, "SOURCE_BUSY");
  assert.equal(failure.status, 409);
  assert.deepEqual(failure.details, details);
  assert.deepEqual(failure.request, request);
  assert.match(describeError(failure), /^\[SOURCE_BUSY\] Storage is still busy/);
  assert.equal(isVersionConflict(failure), false);
  assert.equal(
    isVersionConflict(new ApiError("Conflicting property.", [], 409, "CONFLICT", request)),
    true,
  );
  assert.equal(
    isVersionConflict(
      new ApiError("Journal requires recovery.", [], 409, "SOURCE_RECOVERY_REQUIRED", request),
    ),
    false,
  );

  const messages: unknown[][] = [];
  const started = Date.now();
  const original = console.error;
  console.error = (...args) => {
    messages.push(args);
  };
  try {
    logClientError(failure);
    logClientError(failure, "Opening diagram");
  } finally {
    console.error = original;
  }
  assert.equal(
    messages.length,
    1,
    "The same failure is logged once even when its caller shows a banner.",
  );
  const timestamp = Number(String(messages[0][0]).match(/^\[(\d+)\] /)?.[1]);
  assert(Number.isSafeInteger(timestamp) && timestamp >= started && timestamp <= Date.now());
  assert.match(
    String(messages[0][0]),
    /GET \/api\/models\/example\/profile.*HTTP 409.*SOURCE_BUSY/,
  );
  assert.deepEqual((messages[0][1] as { details: unknown }).details, details);
});

test("unreadable error responses preserve HTTP status and a useful client diagnostic", async () => {
  const failure = await readApiResponse(
    new Response("not JSON", { status: 503, headers: { "X-Request-ID": "trace-test-503" } }),
    request,
  ).catch((error) => error);
  assert(failure instanceof ApiError);
  assert.equal(failure.status, 503);
  assert.equal(failure.code, "INVALID_RESPONSE");
  assert.match(failure.message, /HTTP 503/);
  assert.deepEqual(failure.request, { ...request, requestId: "trace-test-503" });
});

test("server error logs use stderr, preserve diagnostics and keep unexpected stacks out of HTTP responses", () => {
  const started = Date.now();
  const output: string[] = [];
  const original = process.stderr.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    output.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  const busy = new DomainError(
    "SOURCE_BUSY",
    "Automatic retry deadline expired.",
    [
      {
        code: "SOURCE_LOCK_OWNER",
        message: "Recorded lock owner: process 42 on host local.",
        severity: "info",
        elementIds: [],
      },
    ],
    409,
  );
  const unexpected = new Error("Fixture disk failure");
  try {
    logServerError(busy, "GET /api/models/example/profile", undefined, {
      requestId: "trace-test-busy",
    });
    logServerError(unexpected, "Background index example");
    logServerMessage("Invalid target.", "WARNING", "GLSP client example");
    logServerMessage("Retry succeeded.", "INFO", "GLSP client example");
  } finally {
    process.stderr.write = original;
  }
  const logs = output.map((line) => JSON.parse(line));
  assert.equal(logs.length, 3);
  const finished = Date.now();
  assert(
    logs.every(
      (log) =>
        Number.isSafeInteger(log.timestamp) &&
        log.timestamp >= started &&
        log.timestamp <= finished,
    ),
  );
  assert.equal(logs[0].level, "warning");
  assert.equal(logs[0].code, "SOURCE_BUSY");
  assert.equal(logs[0].status, 409);
  assert.equal(logs[0].context, "GET /api/models/example/profile");
  assert.equal(logs[0].requestId, "trace-test-busy");
  assert.deepEqual(logs[0].details, busy.details);
  assert.equal(logs[1].level, "error");
  assert.match(logs[1].stack, /Fixture disk failure/);
  assert.equal(logs[2].level, "warning");
  assert.equal(logs[2].message, "Invalid target.");
  assert.equal(publicError(unexpected).error.message, "The operation could not be completed.");
  assert.equal("stack" in publicError(unexpected).error, false);
  assert.match(String(busy), /DomainError \[SOURCE_BUSY\]: Automatic retry deadline expired/);
});
