import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { FrameworkError } from "../../errors.ts";
import {
  ConfinedFilesystem,
  checksum,
  resolveAllowedPath,
  resolveAllowedPathSync,
} from "../index.ts";
import {
  resolveProspectiveAllowedPath,
  resolveProspectiveAllowedPathSync,
} from "../prospective-path.ts";

const directories: string[] = [];
const filesystems: ConfinedFilesystem[] = [];

async function fixture() {
  const directory = await fs.mkdtemp(
    path.join(await fs.realpath(os.tmpdir()), "vault-allowed-links-"),
  );
  directories.push(directory);
  const project = path.join(directory, "project");
  const trusted = path.join(directory, "trusted");
  const outside = path.join(directory, "outside");
  await Promise.all([project, trusted, outside].map((name) => fs.mkdir(name)));
  const roots = [project, trusted];
  return { directory, project, trusted, outside, roots };
}

function filesystem(
  root: string,
  roots: readonly string[],
  options: ConstructorParameters<typeof ConfinedFilesystem>[1] = {},
) {
  const files = new ConfinedFilesystem(root, { ...options, allowedSymlinkRoots: roots });
  filesystems.push(files);
  return files;
}

afterEach(async () => {
  await Promise.all(filesystems.splice(0).map((files) => files.close()));
  await Promise.all(
    directories.splice(0).map((directory) => fs.rm(directory, { recursive: true })),
  );
});

describe("explicitly allowed storage symlinks", () => {
  for (const confinement of ["auto", "portable"] as const) {
    test(`${confinement}: relocated root and nested directories preserve logical paths and guarded writes`, async () => {
      const { project, trusted, roots } = await fixture();
      const logical = path.join(project, "local");
      const storage = path.join(trusted, "storage");
      const notes = path.join(trusted, "notes");
      await Promise.all([storage, notes].map((name) => fs.mkdir(name)));
      await fs.symlink(storage, logical);
      const files = filesystem(path.join(logical, "vault"), roots, { confinement });
      await files.initialize();
      expect(await fs.realpath(path.join(logical, "vault"))).toBe(path.join(storage, "vault"));
      await fs.symlink(notes, path.join(storage, "vault", "notes"));
      await files.write("notes/a.md", "first", { expectedChecksum: null });
      expect(await files.readText("notes/a.md")).toBe("first");
      await files.write("notes/a.md", "second", { expectedChecksum: checksum("first") });
      await expect(
        files.write("notes/a.md", "stale", { expectedChecksum: checksum("first") }),
      ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });
      expect(await fs.readFile(path.join(notes, "a.md"), "utf8")).toBe("second");
      expect(await files.walk()).toMatchObject({
        complete: true,
        issues: [],
        files: [{ path: "notes/a.md", raw: "second" }],
      });
      expect((await files.readDirectory("notes")).map((entry) => entry.name)).toEqual(["a.md"]);
      expect((await files.readDirectory("notes", { encoding: "buffer" }))[0]).toEqual(
        Buffer.from("a.md"),
      );
      expect(await files.renameBasename("notes/a.md", "b.md", checksum("second"))).toBe("renamed");
      await files.delete("notes/b.md", checksum("second"));
      expect(await fs.readdir(notes)).toEqual([]);
      expect((await fs.lstat(logical)).isSymbolicLink()).toBe(true);
    });

    test(`${confinement}: file updates preserve the link; rename and delete act on its logical entry`, async () => {
      const { project, trusted, roots } = await fixture();
      const target = path.join(trusted, "actual-name.md");
      await fs.writeFile(target, "original", { mode: 0o640 });
      const root = path.join(project, "vault");
      await fs.mkdir(root);
      await fs.symlink(target, path.join(root, "alias.md"));
      const files = filesystem(root, roots, { confinement });
      expect(await files.readText("alias.md")).toBe("original");
      await files.write("alias.md", "updated", { expectedChecksum: checksum("original") });
      expect(await fs.readlink(path.join(root, "alias.md"))).toBe(target);
      expect(await fs.readFile(target, "utf8")).toBe("updated");
      expect((await fs.stat(target)).mode & 0o777).toBe(0o640);
      expect(await files.walk()).toMatchObject({
        complete: true,
        files: [{ path: "alias.md", raw: "updated" }],
      });
      await expect(
        files.write("alias.md", "create", { expectedChecksum: null }),
      ).rejects.toMatchObject({ code: "ALREADY_EXISTS" });
      expect(await files.renameBasename("alias.md", "renamed.md", checksum("updated"))).toBe(
        "renamed",
      );
      expect(await fs.readlink(path.join(root, "renamed.md"))).toBe(target);
      await files.delete("renamed.md", checksum("updated"));
      expect(await fs.readdir(root)).toEqual([]);
      expect(await fs.readFile(target, "utf8")).toBe("updated");
    });

    test(`${confinement}: a staged directory link cannot be retargeted even to another allowed root`, async () => {
      const { project, trusted, roots } = await fixture();
      const first = path.join(trusted, "first");
      const second = path.join(trusted, "second");
      await Promise.all([first, second].map((name) => fs.mkdir(name)));
      const link = path.join(project, "notes");
      await fs.symlink(first, link);
      const files = filesystem(project, roots, { confinement });
      const stage = await files.stage("notes/new.md", "staged");
      await fs.unlink(link);
      await fs.symlink(second, link);
      try {
        await expect(files.publish(stage, { expectedChecksum: null })).rejects.toMatchObject({
          code: "PATH",
        });
      } finally {
        await stage.cleanup();
      }
      expect(await fs.readdir(second)).toEqual([]);
      expect(await fs.stat(path.join(first, "new.md")).catch(() => null)).toBeNull();
    });

    test(`${confinement}: file link retargeting cannot redirect an existing stage`, async () => {
      const { project, trusted, roots } = await fixture();
      const first = path.join(trusted, "first.md");
      const second = path.join(trusted, "second.md");
      await Promise.all([first, second].map((name) => fs.writeFile(name, "same")));
      const link = path.join(project, "alias.md");
      await fs.symlink(first, link);
      const files = filesystem(project, roots, { confinement });
      const stage = await files.stage("alias.md", "changed");
      await fs.unlink(link);
      await fs.symlink(second, link);
      try {
        await expect(
          files.publish(stage, { expectedChecksum: checksum("same") }),
        ).rejects.toMatchObject({ code: "PATH" });
      } finally {
        await stage.cleanup();
      }
      expect(await fs.readlink(link)).toBe(second);
      expect(await fs.readFile(first, "utf8")).toBe("same");
      expect(await fs.readFile(second, "utf8")).toBe("same");
    });

    test(`${confinement}: introducing a file link after staging never replaces that link`, async () => {
      const { project, trusted, roots } = await fixture();
      const source = path.join(project, "a.md");
      const target = path.join(trusted, "a.md");
      await Promise.all([source, target].map((name) => fs.writeFile(name, "same")));
      const files = filesystem(project, roots, { confinement });
      const stage = await files.stage("a.md", "changed");
      await fs.unlink(source);
      await fs.symlink(target, source);
      try {
        await expect(
          files.publish(stage, { expectedChecksum: checksum("same") }),
        ).rejects.toMatchObject({ code: "PATH" });
      } finally {
        await stage.cleanup();
      }
      expect(await fs.readlink(source)).toBe(target);
      expect(await fs.readFile(target, "utf8")).toBe("same");
    });
  }

  test("rejects outside roots and outward chains before creation or source reads", async () => {
    const { project, trusted, outside, roots } = await fixture();
    await fs.writeFile(path.join(outside, "private.md"), "outside");
    await fs.symlink(outside, path.join(trusted, "outward"));
    await fs.symlink(path.join(trusted, "outward"), path.join(project, "local"));
    const files = filesystem(path.join(project, "local", "missing", "vault"), roots);
    await expect(files.initialize()).rejects.toMatchObject({ code: "PATH" });
    expect(await fs.readdir(outside)).toEqual(["private.md"]);
    const projectFiles = filesystem(project, roots);
    await expect(projectFiles.readText("local/private.md")).rejects.toMatchObject({ code: "PATH" });
    await expect(
      projectFiles.write("local/new.md", "new", { expectedChecksum: null }),
    ).rejects.toMatchObject({ code: "PATH" });
    const scan = await projectFiles.walk();
    expect(scan.complete).toBe(false);
    expect(scan.files).toEqual([]);
    expect(scan.issues).toMatchObject([{ path: "local", code: "PATH" }]);
  });

  test("does not confuse sibling prefixes, missing paths, and dangling links", async () => {
    const { project, trusted, directory, roots } = await fixture();
    const sibling = path.join(directory, "trusted-sibling");
    await fs.mkdir(sibling);
    await fs.symlink(sibling, path.join(project, "sibling"));
    await expect(
      resolveAllowedPath(path.join(project, "sibling", "new"), roots, { allowMissing: true }),
    ).rejects.toMatchObject({ code: "PATH" });
    expect(() =>
      resolveAllowedPathSync(path.join(project, "sibling", "new"), roots, { allowMissing: true }),
    ).toThrow("outside the allowed roots");
    const missing = path.join(trusted, "missing", "child");
    expect(await resolveAllowedPath(missing, roots, { allowMissing: true })).toBe(missing);
    expect(resolveAllowedPathSync(missing, roots, { allowMissing: true })).toBe(missing);
    await expect(resolveAllowedPath(missing, roots)).rejects.toMatchObject({ code: "ENOENT" });
    await fs.symlink(path.join(trusted, "absent"), path.join(project, "dangling"));
    await expect(
      resolveAllowedPath(path.join(project, "dangling", "child"), roots, { allowMissing: true }),
    ).rejects.toMatchObject({ code: "PATH" });
    expect(() =>
      resolveAllowedPathSync(path.join(project, "dangling"), roots, { allowMissing: true }),
    ).toThrow("dangling or cyclic");
    expect(await fs.readdir(trusted)).toEqual([]);
  });

  test("read-only access through a link does not create a missing source root", async () => {
    const { project, trusted, roots } = await fixture();
    await fs.symlink(trusted, path.join(project, "local"));
    const files = filesystem(path.join(project, "local", "missing"), roots, { readOnly: true });
    await expect(files.initialize()).rejects.toMatchObject({ code: "ENOENT" });
    expect(await fs.readdir(trusted)).toEqual([]);
  });

  test("walk reports directory cycles without dropping unrelated logical documents", async () => {
    const { project, trusted, roots } = await fixture();
    await fs.symlink(trusted, path.join(project, "notes"));
    await fs.symlink(project, path.join(trusted, "back"));
    await fs.writeFile(path.join(trusted, "a.md"), "retained");
    const scan = await filesystem(project, roots).walk();
    expect(scan.complete).toBe(false);
    expect(scan.files.map((file) => file.path)).toEqual(["notes/a.md"]);
    expect(scan.issues).toMatchObject([{ path: "notes/back", code: "SYMLINK_CYCLE" }]);
  });

  test("root and nested link changes during a positional read invalidate its result", async () => {
    const { project, trusted, roots } = await fixture();
    const first = path.join(trusted, "first");
    const second = path.join(trusted, "second");
    await Promise.all([first, second].map((name) => fs.mkdir(name)));
    await Promise.all([first, second].map((name) => fs.writeFile(path.join(name, "a.md"), "same")));
    const logical = path.join(project, "notes");
    await fs.symlink(first, logical);
    let changed = false;
    const files = filesystem(project, roots, {
      readOnly: true,
      readBuffer: async (handle, buffer, offset, length, position) => {
        if (!changed) {
          changed = true;
          await fs.unlink(logical);
          await fs.symlink(second, logical);
        }
        return handle.read(buffer, offset, length, position);
      },
    });
    await expect(files.readText("notes/a.md")).rejects.toMatchObject({ code: "PATH" });
  });

  test("strict descendants retain the configured root binding through staged publication", async () => {
    const { project, trusted, roots } = await fixture();
    const first = path.join(trusted, "first");
    const second = path.join(trusted, "second");
    await Promise.all([first, second].map((name) => fs.mkdir(name)));
    const logical = path.join(project, "output");
    await fs.symlink(first, logical);
    await fs.writeFile(path.join(first, "original.md"), "original");
    await fs.symlink(path.join(first, "original.md"), path.join(first, "alias.md"));
    await fs.symlink(second, path.join(first, "subdirectory"));
    const files = filesystem(logical, roots, { followSymlinks: false });
    await expect(files.readText("alias.md")).rejects.toMatchObject({ code: "PATH" });
    await expect(
      files.write("subdirectory/new.md", "new", { expectedChecksum: null }),
    ).rejects.toMatchObject({ code: "PATH" });
    await files.write("ordinary.md", "ordinary", { expectedChecksum: null });
    expect(await fs.readFile(path.join(first, "ordinary.md"), "utf8")).toBe("ordinary");
    const stage = await files.stage("new.md", "staged");
    await fs.unlink(logical);
    await fs.symlink(second, logical);
    try {
      await expect(files.publish(stage, { expectedChecksum: null })).rejects.toMatchObject({
        code: "PATH",
      });
    } finally {
      await stage.cleanup();
    }
    expect(await fs.readdir(second)).toEqual([]);
    expect(await fs.stat(path.join(first, "new.md")).catch(() => null)).toBeNull();
  });

  test("host coordination validation rejects publication, deletion and rename after a lock route changes", async () => {
    const { project, trusted, roots } = await fixture();
    const first = path.join(trusted, "first.lock");
    const second = path.join(trusted, "second.lock");
    const lock = path.join(project, ".coordination");
    await Promise.all([first, second].map((name) => fs.writeFile(name, "lock")));
    await fs.symlink(first, lock);
    await fs.writeFile(path.join(project, "a.md"), "original");
    const files = filesystem(project, roots, {
      verifyMutation: async () => {
        if ((await fs.realpath(lock)) !== first)
          throw new FrameworkError("PATH", "Coordination route changed.");
      },
    });
    const stage = await files.stage("a.md", "replacement");
    await fs.unlink(lock);
    await fs.symlink(second, lock);
    try {
      await expect(
        files.publish(stage, { expectedChecksum: checksum("original") }),
      ).rejects.toThrow("Coordination route changed");
    } finally {
      await stage.cleanup();
    }
    await expect(files.delete("a.md", checksum("original"))).rejects.toThrow(
      "Coordination route changed",
    );
    await expect(files.renameBasename("a.md", "b.md", checksum("original"))).rejects.toThrow(
      "Coordination route changed",
    );
    await expect(files.write("new.md", "new", { expectedChecksum: null })).rejects.toThrow(
      "Coordination route changed",
    );
    expect((await fs.readdir(project)).sort()).toEqual([".coordination", "a.md"]);
    expect(await fs.readFile(path.join(project, "a.md"), "utf8")).toBe("original");
  });

  for (const operation of ["publish", "rename"] as const) {
    test(`host guard is rechecked when coordination changes during ${operation}`, async () => {
      const { project, trusted, roots } = await fixture();
      const first = path.join(trusted, "first.lock");
      const second = path.join(trusted, "second.lock");
      const lock = path.join(project, ".coordination");
      await Promise.all([first, second].map((name) => fs.writeFile(name, "lock")));
      await fs.symlink(first, lock);
      await fs.writeFile(path.join(project, "a.md"), "original");
      let changed = false;
      const files = filesystem(project, roots, {
        verifyMutation: async () => {
          if ((await fs.realpath(lock)) !== first)
            throw new FrameworkError("PATH", "Coordination route changed.");
          if (!changed) {
            // The first verification succeeds, then another actor retargets the
            // lock before the operation reaches its final publication step.
            changed = true;
            await fs.unlink(lock);
            await fs.symlink(second, lock);
          }
        },
      });
      if (operation === "publish") {
        const stage = await files.stage("a.md", "replacement");
        try {
          await expect(
            files.publish(stage, { expectedChecksum: checksum("original") }),
          ).rejects.toThrow("Coordination route changed");
        } finally {
          await stage.cleanup();
        }
      } else {
        await expect(files.renameBasename("a.md", "b.md", checksum("original"))).rejects.toThrow(
          "Coordination route changed",
        );
      }
      expect(changed).toBe(true);
      expect((await fs.readdir(project)).sort()).toEqual([".coordination", "a.md"]);
      expect(await fs.readFile(path.join(project, "a.md"), "utf8")).toBe("original");
    });
  }

  for (const [kind, resolve] of [
    ["async", resolveProspectiveAllowedPath],
    ["sync", resolveProspectiveAllowedPathSync],
  ] as const) {
    test(`${kind} prospective inspection resolves dangling directory aliases without creating targets`, async () => {
      const { project, trusted, outside, roots } = await fixture();
      const future = path.join(trusted, "future-cache");
      const alias = path.join(trusted, "alias");
      const record = path.join(project, "a.md");
      await fs.symlink(future, alias);
      await fs.symlink(path.join(alias, "cache.sqlite"), record);
      expect(await resolve(record, roots)).toBe(path.join(future, "cache.sqlite"));
      expect(await fs.stat(future).catch(() => null)).toBeNull();

      // `..` is evaluated after a preceding symlink, as it is by the filesystem.
      await fs.mkdir(path.join(trusted, "deep", "child"), { recursive: true });
      await fs.symlink(path.join(trusted, "deep", "child"), path.join(trusted, "route"));
      const relative = path.join(project, "relative.md");
      await fs.symlink(`${trusted}/route/../future.sqlite`, relative);
      expect(await resolve(relative, roots)).toBe(path.join(trusted, "deep", "future.sqlite"));

      await fs.symlink(path.join(outside, "absent"), path.join(trusted, "escape"));
      const escaping = path.join(project, "outside.md");
      await fs.symlink(path.join(trusted, "escape", "cache.sqlite"), escaping);
      await expect(Promise.resolve().then(() => resolve(escaping, roots))).rejects.toMatchObject({
        code: "PATH",
      });
      await fs.symlink("cycle-b", path.join(trusted, "cycle-a"));
      await fs.symlink("cycle-a", path.join(trusted, "cycle-b"));
      await expect(
        Promise.resolve().then(() => resolve(path.join(trusted, "cycle-a"), roots)),
      ).rejects.toMatchObject({ code: "PATH" });
      expect(await fs.readdir(outside)).toEqual([]);
    });
  }
});
