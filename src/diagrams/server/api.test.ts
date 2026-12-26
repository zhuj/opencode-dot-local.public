import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startServer } from "./api.js";

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "diagram-server-loopback-"));
  const publicDirectory = join(directory, "public");
  await mkdir(publicDirectory, { recursive: true });
  await writeFile(join(publicDirectory, "index.html"), "editor index");
  return { directory, publicDirectory };
}

const agent = async () => ({
  async handle() {
    return false;
  },
  listening() {},
  async close() {},
});

test("the agent loopback gate rejects a non-loopback bind by default", async () => {
  const { directory, publicDirectory } = await fixture();
  try {
    await assert.rejects(
      startServer({
        dataDirectory: join(directory, "data"),
        publicDirectory,
        host: "0.0.0.0",
        port: 0,
        agent,
      }),
      (error: unknown) =>
        error instanceof Error && (error as { code?: unknown }).code === "AGENT_LOOPBACK_REQUIRED",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("agentSecurityRestrictionsDisabled permits a non-loopback bind and serves", async () => {
  const { directory, publicDirectory } = await fixture();
  const app = await startServer({
    dataDirectory: join(directory, "data"),
    publicDirectory,
    host: "0.0.0.0",
    port: 0,
    agentSecurityRestrictionsDisabled: true,
    agent,
  });
  try {
    assert.equal(app.host, "0.0.0.0");
    assert.equal(await (await fetch(`${app.url}/`)).text(), "editor index");
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
