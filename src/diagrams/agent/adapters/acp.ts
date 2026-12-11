import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { TextDecoder } from "node:util";

export class AcpError extends Error {
  constructor(
    message: string,
    readonly code = "ACP_ERROR",
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "AcpError";
  }
}

export class AcpRemoteError extends AcpError {
  constructor(
    readonly rpcCode: number,
    message: string,
    data?: unknown,
  ) {
    super(message, "ACP_REMOTE_ERROR", data);
    this.name = "AcpRemoteError";
  }
}

export interface AcpProcessOptions {
  command: string;
  args: readonly string[];
  cwd: string;
  env?: NodeJS.ProcessEnv;
  requestTimeoutMs?: number;
  incomingRequestTimeoutMs?: number;
  closeGraceMs?: number;
  maxFrameBytes?: number;
  maxPendingRequests?: number;
  onNotification?: (method: string, params: unknown) => void;
  onRequest?: (method: string, params: unknown, requestId: string | number) => Promise<unknown>;
  onExit?: (error?: Error) => void;
}

interface PendingRequest {
  method: string;
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const rpcId = (value: unknown): value is string | number =>
  typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
const idKey = (id: string | number) => `${typeof id}:${id}`;

/** A bounded, shell-free JSON-RPC connection. It knows no editor or provider state. */
export class AcpConnection {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly incoming = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly maxFrameBytes: number;
  private readonly maxPendingRequests: number;
  private readonly decoder = new TextDecoder("utf-8", { fatal: true });
  private readonly requestTimeoutMs: number;
  private buffer = Buffer.alloc(0);
  private nextId = 0;
  private ended = false;
  private processClosed = false;
  private closing?: Promise<void>;
  private closedResolve!: () => void;
  private readonly closed = new Promise<void>((resolve) => {
    this.closedResolve = resolve;
  });

  constructor(private readonly options: AcpProcessOptions) {
    this.maxFrameBytes = options.maxFrameBytes ?? 1024 * 1024;
    this.maxPendingRequests = options.maxPendingRequests ?? 64;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000;
    this.child = spawn(options.command, [...options.args], {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    this.child.stdout.on("data", (data: Buffer) => this.receive(data));
    // Drain diagnostics so a noisy runtime cannot deadlock. Raw stderr may contain
    // credentials or prompt content, so it is not included in public errors.
    this.child.stderr.on("data", () => undefined);
    this.child.stdin.on("error", () =>
      this.fail(new AcpError("Agent input stream failed.", "ACP_IO")),
    );
    this.child.stdout.on("error", () =>
      this.fail(new AcpError("Agent output stream failed.", "ACP_IO")),
    );
    this.child.on("error", () =>
      this.fail(new AcpError("The configured agent could not be started.", "ACP_START_FAILED")),
    );
    this.child.on("close", (code, signal) => {
      // Do not keep a stale PID eligible for later signals after the close event.
      // Descendants outside this owned process group are not claimed as stopped.
      if (!this.closing) this.kill("SIGKILL");
      this.processClosed = true;
      if (!this.ended) {
        const error = this.closing
          ? undefined
          : new AcpError(
              `Agent exited before the connection was closed (${signal ?? code ?? "unknown"}).`,
              "ACP_EXITED",
            );
        this.finish(error);
      }
      this.closedResolve();
    });
  }

  get isClosed(): boolean {
    return this.ended;
  }

  request<T = unknown>(
    method: string,
    params: unknown,
    options: { timeoutMs?: number } = {},
  ): Promise<T> {
    if (this.ended || this.closing)
      return Promise.reject(new AcpError("Agent connection is closed.", "ACP_CLOSED"));
    if (this.pending.size >= this.maxPendingRequests)
      return Promise.reject(new AcpError("Too many pending agent requests.", "ACP_BUSY"));
    const id = `editor-${++this.nextId}`;
    const timeoutMs = options.timeoutMs ?? this.requestTimeoutMs;
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 24 * 60 * 60 * 1000)
      return Promise.reject(new AcpError("Invalid agent request timeout.", "ACP_INVALID_TIMEOUT"));
    return new Promise<T>((resolve, reject) => {
      const key = idKey(id);
      const timer = setTimeout(() => {
        this.pending.delete(key);
        reject(new AcpError(`Agent request timed out: ${method}.`, "ACP_TIMEOUT"));
      }, timeoutMs);
      this.pending.set(key, { method, resolve: (value) => resolve(value as T), reject, timer });
      try {
        this.send({ jsonrpc: "2.0", id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(key);
        reject(error instanceof Error ? error : new AcpError("Cannot send agent request."));
      }
    });
  }

  notify(method: string, params: unknown): void {
    if (this.ended || this.closing) throw new AcpError("Agent connection is closed.", "ACP_CLOSED");
    this.send({ jsonrpc: "2.0", method, params });
  }

  /** Closing stdin asks ACP to exit; bounded escalation affects this owned group only. */
  close(): Promise<void> {
    return (this.closing ??= this.closeOwnedProcess());
  }

  private async closeOwnedProcess(): Promise<void> {
    if (this.ended) {
      this.kill("SIGKILL");
      await this.waitClosed(250);
      return;
    }
    this.child.stdin.end();
    if (await this.waitClosed(this.options.closeGraceMs ?? 1500)) return;
    this.kill("SIGTERM");
    if (await this.waitClosed(500)) return;
    this.kill("SIGKILL");
    await this.waitClosed(500);
    this.finish(
      new AcpError(
        "Agent required forced termination; effects may be incomplete.",
        "ACP_FORCED_STOP",
      ),
    );
  }

  private async waitClosed(ms: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.closed.then(() => true),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private kill(signal: NodeJS.Signals): void {
    if (!this.child.pid || this.processClosed) return;
    try {
      if (process.platform !== "win32") process.kill(-this.child.pid, signal);
      else this.child.kill(signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") this.child.kill(signal);
    }
  }

  private send(message: unknown): void {
    const frame = JSON.stringify(message);
    const size = Buffer.byteLength(frame);
    if (size > this.maxFrameBytes)
      throw new AcpError("Agent message exceeds the frame budget.", "ACP_FRAME_TOO_LARGE");
    // Bound queued writes as well as individual frames; readline/backpressure alone
    // would otherwise allow an unresponsive subprocess to consume unlimited memory.
    if (this.child.stdin.writableLength + size > this.maxFrameBytes * 4)
      throw new AcpError("Agent input is not draining.", "ACP_BACKPRESSURE");
    this.child.stdin.write(`${frame}\n`);
  }

  private receive(chunk: Buffer): void {
    if (this.ended) return;
    let offset = 0;
    while (offset < chunk.length) {
      const newline = chunk.indexOf(10, offset);
      const end = newline === -1 ? chunk.length : newline;
      const part = chunk.subarray(offset, end);
      if (this.buffer.length + part.length > this.maxFrameBytes) {
        this.fail(new AcpError("Agent output exceeds the frame budget.", "ACP_FRAME_TOO_LARGE"));
        return;
      }
      this.buffer = this.buffer.length ? Buffer.concat([this.buffer, part]) : Buffer.from(part);
      if (newline === -1) return;
      const frame = this.buffer;
      this.buffer = Buffer.alloc(0);
      offset = newline + 1;
      if (!frame.length || (frame.length === 1 && frame[0] === 13)) continue;
      try {
        this.message(JSON.parse(this.decoder.decode(frame)));
      } catch (error) {
        this.fail(
          error instanceof AcpError
            ? error
            : new AcpError("Agent emitted invalid JSON-RPC.", "ACP_INVALID_FRAME"),
        );
        return;
      }
    }
  }

  private message(message: unknown): void {
    if (!record(message) || message.jsonrpc !== "2.0")
      throw new AcpError("Invalid agent JSON-RPC envelope.", "ACP_INVALID_FRAME");
    if (typeof message.method === "string") {
      if (message.id === undefined) {
        try {
          this.options.onNotification?.(message.method, message.params);
        } catch (error) {
          throw error instanceof AcpError
            ? error
            : new AcpError("Agent notification handler failed.", "ACP_HANDLER_FAILED");
        }
        return;
      }
      if (!rpcId(message.id))
        throw new AcpError("Invalid agent request identity.", "ACP_INVALID_FRAME");
      this.incomingRequest(message.id, message.method, message.params);
      return;
    }
    if (!rpcId(message.id))
      throw new AcpError("Invalid agent response identity.", "ACP_INVALID_FRAME");
    const key = idKey(message.id);
    const pending = this.pending.get(key);
    if (!pending) return; // A late response to an expired request is not a new action.
    if (Object.hasOwn(message, "result") === Object.hasOwn(message, "error"))
      throw new AcpError("Agent response must contain one result or error.", "ACP_INVALID_FRAME");
    this.pending.delete(key);
    clearTimeout(pending.timer);
    if (Object.hasOwn(message, "error")) {
      const error = message.error;
      if (!record(error) || typeof error.code !== "number" || typeof error.message !== "string") {
        pending.reject(new AcpError("Invalid agent error response.", "ACP_INVALID_FRAME"));
        return;
      }
      pending.reject(
        new AcpRemoteError(
          error.code,
          `${pending.method} (RPC ${error.code}): ${error.message.slice(0, 1800)}`,
          error.data,
        ),
      );
    } else pending.resolve(message.result);
  }

  private incomingRequest(id: string | number, method: string, params: unknown): void {
    const key = idKey(id);
    if (this.incoming.has(key))
      throw new AcpError("Agent reused a live request identity.", "ACP_INVALID_FRAME");
    if (this.incoming.size >= this.maxPendingRequests) {
      this.send({
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: "Too many pending client interactions." },
      });
      return;
    }
    const respond = (response: Record<string, unknown>) => {
      const timer = this.incoming.get(key);
      if (!timer || this.ended || this.closing) return;
      clearTimeout(timer);
      this.incoming.delete(key);
      try {
        this.send({ jsonrpc: "2.0", id, ...response });
      } catch (error) {
        this.fail(error instanceof Error ? error : new AcpError("Client response failed."));
      }
    };
    const timer = setTimeout(
      () => respond({ error: { code: -32000, message: "Client interaction expired." } }),
      this.options.incomingRequestTimeoutMs ?? 60 * 60 * 1000,
    );
    this.incoming.set(key, timer);
    if (!this.options.onRequest) {
      respond({ error: { code: -32601, message: "Client method is not supported." } });
      return;
    }
    void Promise.resolve()
      .then(() => this.options.onRequest!(method, params, id))
      .then(
        (result) => respond({ result: result ?? null }),
        (error) =>
          respond({
            error: {
              code: error instanceof AcpRemoteError ? error.rpcCode : -32603,
              message:
                error instanceof AcpRemoteError
                  ? error.message
                  : "Client could not complete this interaction.",
            },
          }),
      );
  }

  private fail(error: Error): void {
    if (this.ended) return;
    this.finish(error);
    this.kill("SIGKILL");
  }

  private finish(error?: Error): void {
    if (this.ended) return;
    this.ended = true;
    this.buffer = Buffer.alloc(0);
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(error ?? new AcpError("Agent connection closed.", "ACP_CLOSED"));
    }
    this.pending.clear();
    for (const timer of this.incoming.values()) clearTimeout(timer);
    this.incoming.clear();
    try {
      this.options.onExit?.(error);
    } catch {
      /* Consumer diagnostics cannot prevent cleanup. */
    }
  }
}
