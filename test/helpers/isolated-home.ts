import { expect, test } from "bun:test";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { withChildTimeout } from "./timing.ts";

export async function withTestHome(run: (home: string) => Promise<void>): Promise<void> {
  const home = await mkdtemp(path.join(await realpath(tmpdir()), "dot-local-test-home-"));
  try {
    await run(home);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

const childTimeoutMs = 15_000;

/** Keep HOME-dependent assertions in Bun's test runner without mutating the suite's environment. */
export function isolatedHomeTest(
  file: string,
  testCase: string | { readonly suite: string; readonly name: string },
  run: () => Promise<void>,
): void {
  const name = typeof testCase === "string" ? testCase : testCase.name;
  const scopedName = typeof testCase === "string" ? testCase : `${testCase.suite} ${name}`;
  const id = `${file}:${scopedName}`;
  const completed = `Completed isolated HOME test: ${id}`;
  test(
    name,
    async () => {
      if (process.env.DOT_LOCAL_ISOLATED_HOME_TEST === id) {
        expect(homedir()).toBe(process.env.HOME ?? "");
        await run();
        process.stdout.write(`${completed}\n`);
        return;
      }

      await withTestHome(async (home) => {
        const suffix = `${scopedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
        const child = Bun.spawn(
          [process.execPath, "test", "--no-orphans", "--test-name-pattern", suffix, file],
          {
            env: { ...process.env, HOME: home, DOT_LOCAL_ISOLATED_HOME_TEST: id },
            stdin: "ignore",
            stdout: "pipe",
            stderr: "pipe",
          },
        );
        const guard = withChildTimeout(child, childTimeoutMs);
        try {
          const [code, stdout, stderr] = await Promise.all([
            child.exited,
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
          ]);
          const output = `${stdout}\n${stderr}`;
          expect(code, output).toBe(0);
          expect(stdout.split("\n"), output).toContain(completed);
        } finally {
          guard.clear();
          child.kill("SIGKILL");
          await child.exited;
        }
      });
    },
    childTimeoutMs + 5_000,
  );
}
