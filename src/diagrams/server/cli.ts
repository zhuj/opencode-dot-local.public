#!/usr/bin/env bun
import { formatLogMessage } from "../../logging.js";
import "reflect-metadata";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { requireBunRuntime } from "../runtime.js";
import { startServer } from "./api.js";

requireBunRuntime();

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    storage: { type: "string", multiple: true },
    "storage-parent": { type: "string" },
    profiles: { type: "string" },
    host: { type: "string", default: "127.0.0.1" },
    port: { type: "string", default: "3216" },
    demo: { type: "boolean", default: false },
    help: { type: "boolean", short: "h" },
  },
});
if (values.help) {
  console.log(
    "Usage: dot-local-editor [--storage ~/.local] [--storage /path/project/.local] [--storage-parent /path/projects] [--host 127.0.0.1] [--port 3216] [--profiles ./profiles] [--demo]\nBun GLSP editor. Default storage: ./.local. Repeat --storage to open several filesystem storages. Each has .local.yaml, source files, views, and a disposable .cache. --storage-parent chooses where new storages are created. Use --data ./data explicitly for legacy JSON snapshot repositories. --host 0.0.0.0 listens on all IPv4 interfaces; default is 127.0.0.1. Git automation is configured per storage and disabled by default.",
  );
} else {
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("--port must be an integer between 0 and 65535");
  const publicDirectory = fileURLToPath(
    new URL(
      import.meta.url.endsWith(".ts") ? "../../../../dist/editor/" : "./editor/",
      import.meta.url,
    ),
  );
  const app = await startServer({
    dataDirectory: values.data ? resolve(values.data) : undefined,
    storagePaths: values.storage,
    trustLegacyStorage: values.storage !== undefined,
    storageParent: values["storage-parent"],
    profileDirectory: values.profiles,
    host: values.host,
    port,
    demo: values.demo,
    publicDirectory,
  });
  console.log(formatLogMessage(`Local Diagrams ready at ${app.url}`));
  console.log(
    formatLogMessage(
      `Listening on ${app.host.includes(":") ? `[${app.host}]` : app.host}:${app.port}`,
    ),
  );
  if (app.host === "0.0.0.0" || app.host === "::")
    console.log(
      formatLogMessage(
        "For another machine, open this server’s network IP address on the same port.",
      ),
    );
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    void app
      .close()
      .then(() => {
        process.exitCode = 0;
      })
      .catch((error) => {
        console.error(
          formatLogMessage("Shutdown failed:"),
          error instanceof Error ? error.message : "unknown error",
        );
        process.exitCode = 1;
      });
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
