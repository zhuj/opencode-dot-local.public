import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eventually } from "../../../../test/helpers/timing.ts";
import { authorizedWatchTargets } from "../watch-targets.ts";
import { type FileChange, FileWatcher } from "../watcher.ts";

const directories: string[] = [];
const watchers: FileWatcher[] = [];
afterEach(async () => {
  await Promise.allSettled(watchers.splice(0).map((watcher) => watcher.close()));
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function fixture() {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), "vault-watch-links-")));
  directories.push(base);
  const root = path.join(base, "project");
  const allowed = path.join(base, "allowed");
  const outside = path.join(base, "outside");
  await Promise.all([root, allowed, outside].map((directory) => mkdir(directory)));
  return { root, allowed, outside, roots: [root, allowed] };
}

describe("confined symlink watch targets", () => {
  test("discovers safe nested targets, excludes outside links and stops directory cycles", async () => {
    const { root, allowed, outside, roots } = await fixture();
    const nested = path.join(allowed, "nested");
    await mkdir(nested);
    await symlink(allowed, path.join(root, "documents"));
    await symlink(outside, path.join(root, "outside"));
    await symlink(root, path.join(nested, "loop"));
    await writeFile(path.join(allowed, "target.md"), "content");
    await symlink(path.join(allowed, "target.md"), path.join(root, "linked.md"));
    const issues: unknown[] = [];
    const targets = await authorizedWatchTargets(
      root,
      roots,
      () => false,
      (error) => issues.push(error),
    );
    expect(targets).toContainEqual({ physical: allowed, logical: "documents", directory: true });
    expect(targets).toContainEqual({
      physical: path.join(allowed, "target.md"),
      logical: "linked.md",
      directory: false,
    });
    expect(targets.some((target) => target.physical === outside)).toBe(false);
    expect(targets.some((target) => target.logical.endsWith("/loop"))).toBe(false);
    expect(issues).toHaveLength(2);
  });

  test("external target edits publish logical events and newly added links are discovered", async () => {
    const { root, allowed, roots } = await fixture();
    await symlink(allowed, path.join(root, "documents"));
    const events: FileChange[] = [];
    const errors: unknown[] = [];
    const watcher = new FileWatcher({
      root,
      allowedSymlinkRoots: roots,
      stabilityThresholdMs: 20,
      pollIntervalMs: 5,
    });
    watchers.push(watcher);
    await watcher.start({
      onChange: (event) => events.push(event),
      onError: (error) => errors.push(error),
    });
    await writeFile(path.join(allowed, "first.md"), "First");
    await eventually(() => events.some((event) => event.path === "documents/first.md"));
    const additional = path.join(allowed, "more");
    await mkdir(additional);
    await symlink(additional, path.join(root, "linked"));
    await eventually(() => events.some((event) => event.path === "linked"));
    await writeFile(path.join(additional, "second.md"), "Second");
    await eventually(() => events.some((event) => event.path === "linked/second.md"));
    expect(events.every((event) => !path.isAbsolute(event.path))).toBe(true);
    expect(errors).toEqual([]);
  });

  test("matches a linked file's logical extension when its physical target uses another suffix", async () => {
    const { root, allowed, roots } = await fixture();
    const target = path.join(allowed, "record.data");
    await writeFile(target, "Initial");
    await symlink(target, path.join(root, "alias.md"));
    const events: FileChange[] = [];
    const errors: unknown[] = [];
    const watcher = new FileWatcher({
      root,
      allowedSymlinkRoots: roots,
      stabilityThresholdMs: 20,
      pollIntervalMs: 5,
    });
    watchers.push(watcher);
    await watcher.start({
      onChange: (event) => events.push(event),
      onError: (error) => errors.push(error),
    });
    await writeFile(target, "Updated content");
    await eventually(() => events.some((event) => event.path === "alias.md"));
    expect(events.some((event) => event.path.endsWith("record.data"))).toBe(false);
    expect(errors).toEqual([]);
  });

  test("retargeting an accepted link cannot publish events from the newly disallowed directory", async () => {
    const { root, allowed, outside, roots } = await fixture();
    const link = path.join(root, "documents");
    await symlink(allowed, link);
    const events: FileChange[] = [];
    const errors: unknown[] = [];
    const watcher = new FileWatcher({
      root,
      allowedSymlinkRoots: roots,
      stabilityThresholdMs: 20,
      pollIntervalMs: 5,
    });
    watchers.push(watcher);
    await watcher.start({
      onChange: (event) => events.push(event),
      onError: (error) => errors.push(error),
    });
    await unlink(link);
    await symlink(outside, link);
    await eventually(() => errors.length > 0);
    await writeFile(path.join(outside, "disallowed.md"), "Outside");
    await writeFile(path.join(root, "barrier.md"), "Inside");
    await eventually(() => events.some((event) => event.path === "barrier.md"));
    expect(events.some((event) => event.path.endsWith("disallowed.md"))).toBe(false);
  });
});
