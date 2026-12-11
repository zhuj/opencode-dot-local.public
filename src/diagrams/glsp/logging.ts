import { formatWithOptions } from "node:util";
import { getRequestParentName, Logger, LogLevel } from "@eclipse-glsp/server";
import { ContainerModule } from "inversify";
import { withLogTimestamp } from "../../logging.ts";

/** Keep framework diagnostics on stderr, including loggers created for child sessions. */
class GlspDiagnosticLogger extends Logger {
  logLevel = LogLevel.warn;

  constructor(public caller?: string) {
    super();
  }

  info(message: string, ...params: unknown[]): void {
    this.write(LogLevel.info, message, params);
  }

  warn(message: string, ...params: unknown[]): void {
    this.write(LogLevel.warn, message, params);
  }

  error(message: string, ...params: unknown[]): void {
    this.write(LogLevel.error, message, params);
  }

  debug(message: string, ...params: unknown[]): void {
    this.write(LogLevel.debug, message, params);
  }

  private write(level: LogLevel, message: string, params: unknown[]): void {
    if (this.logLevel < level) return;
    process.stderr.write(
      `${JSON.stringify(
        withLogTimestamp({
          component: "model-studio",
          level: level === LogLevel.warn ? "warning" : LogLevel[level],
          context: "GLSP",
          ...(this.caller ? { caller: this.caller } : {}),
          message,
          // Formatting preserves Error stacks and supports circular parameters without changing the log envelope.
          ...(params.length ? { details: formatWithOptions({ colors: false }, ...params) } : {}),
        }),
      )}\n`,
    );
  }
}

/** Load after createAppModule; its LoggerFactory resolves this binding dynamically. */
export function glspLoggingModule(): ContainerModule {
  return new ContainerModule((_bind, _unbind, _isBound, rebind) => {
    rebind(Logger).toDynamicValue(
      (context) => new GlspDiagnosticLogger(getRequestParentName(context)),
    );
  });
}
