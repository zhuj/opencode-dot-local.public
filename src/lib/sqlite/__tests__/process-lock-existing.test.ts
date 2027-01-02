import { describe, expect, test } from "bun:test";
import { constants } from "node:fs";
import { access, chmod, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { openDatabase } from "../driver.ts";
import { SqliteProcessLock } from "../process-lock.ts";

for (const driver of ["better-sqlite3", "bun"] as const) {
  describe(`${driver} existing process lock`, () => {
    test("does not create the parent or the database", async () => {
      await withTmpDir("sqlite-existing-missing-", async (dir) => {
        const parent = path.join(dir, "coordination");
        const options = {
          driver,
          path: path.join(parent, "lock.sqlite"),
          mode: "existing",
        } as const;
        const attempt = () => SqliteProcessLock.open(options).then((lock) => lock.close());
        // better-sqlite3 checks the parent before invoking the native open.
        await expect(attempt()).rejects.toThrow();
        expect(await readdir(dir)).toEqual([]);
        await mkdir(parent);
        await expect(attempt()).rejects.toMatchObject({ code: "SQLITE_CANTOPEN" });
        expect(await readdir(parent)).toEqual([]);
      });
    });

    test("does not accept a connection that SQLite silently opened read-only", async () => {
      await withTmpDir("sqlite-existing-readonly-", async (dir) => {
        const options = { driver, path: path.join(dir, "lock.sqlite") };
        const ordinary = await SqliteProcessLock.open(options);
        await ordinary.close();
        const original = await readFile(options.path);
        await chmod(options.path, 0o400);
        const writable = await access(options.path, constants.W_OK).then(
          () => true,
          (error: unknown) => {
            expect(error).toMatchObject({ code: "EACCES" });
            return false;
          },
        );
        const attempt = SqliteProcessLock.open({ ...options, mode: "existing" }).then((lock) =>
          lock.close(),
        );
        // A privileged test runner may still open mode-0400 files for writing.
        if (writable) await attempt;
        else await expect(attempt).rejects.toMatchObject({ code: "SQLITE_READONLY" });
        expect(await readFile(options.path)).toEqual(original);
        expect(await readdir(dir)).toEqual(["lock.sqlite"]);
      });
    });

    test.each([
      "CREATE TABLE unrelated (value TEXT);",
      "CREATE TABLE object_mcp_coordination (singleton INTEGER PRIMARY KEY);",
      "CREATE VIEW object_mcp_coordination AS SELECT 1 AS singleton;",
      "CREATE TABLE object_mcp_coordination (singleton INTEGER PRIMARY KEY CHECK(singleton = 1)); INSERT INTO object_mcp_coordination VALUES (1);",
    ])("rejects instead of initializing or accepting unexpected schema: %s", async (sql) => {
      await withTmpDir("sqlite-existing-schema-", async (dir) => {
        const config = { driver, path: path.join(dir, "lock.sqlite"), busyTimeoutMs: 0 };
        const fixture = openDatabase(config);
        try {
          fixture.exec(sql);
        } finally {
          fixture.close();
        }
        const original = await readFile(config.path);
        const attempt = SqliteProcessLock.open({ ...config, mode: "existing" }).then((lock) =>
          lock.close(),
        );
        await expect(attempt).rejects.toMatchObject({ code: "COORDINATION_SCHEMA" });
        expect(await readFile(config.path)).toEqual(original);
        expect(await readdir(dir)).toEqual(["lock.sqlite"]);
        const reopened = openDatabase(config);
        try {
          reopened.exec("BEGIN EXCLUSIVE; ROLLBACK;");
        } finally {
          reopened.close();
        }
      });
    });

    test("keeps its existing-only mode while the open is in flight", async () => {
      await withTmpDir("sqlite-existing-options-", async (dir) => {
        const filename = path.join(dir, "lock.sqlite");
        const fixture = openDatabase({ driver, path: filename, busyTimeoutMs: 0 });
        try {
          fixture.exec("CREATE TABLE unrelated (value TEXT);");
        } finally {
          fixture.close();
        }
        const original = await readFile(filename);
        const options: { driver: typeof driver; path: string; mode?: "existing" } = {
          driver,
          path: filename,
          mode: "existing",
        };
        const pending = SqliteProcessLock.open(options).then((lock) => lock.close());
        delete options.mode;
        await expect(pending).rejects.toMatchObject({ code: "COORDINATION_SCHEMA" });
        expect(await readFile(filename)).toEqual(original);
      });
    });

    test("takes the same immediate transaction as an ordinary lock without changing the database", async () => {
      await withTmpDir("sqlite-existing-ready-", async (dir) => {
        const options = { driver, path: path.join(dir, "coordination/lock.sqlite"), timeoutMs: 0 };
        const ordinary = await SqliteProcessLock.open(options);
        try {
          const original = await readFile(options.path);
          const existing = await SqliteProcessLock.open({ ...options, mode: "existing" });
          try {
            await existing.run(async () => {
              await expect(ordinary.run(() => "unreachable")).rejects.toMatchObject({
                code: "LOCK_TIMEOUT",
              });
            });
            expect(await ordinary.run(() => "released")).toBe("released");
          } finally {
            await existing.close();
          }
          expect(await readFile(options.path)).toEqual(original);
        } finally {
          await ordinary.close();
        }
      });
    });

    test("reuses an initialized WAL coordinator while its sidecars are live", async () => {
      await withTmpDir("sqlite-existing-wal-", async (dir) => {
        const config = { driver, path: path.join(dir, "lock.sqlite"), busyTimeoutMs: 0 };
        const ordinary = await SqliteProcessLock.open(config);
        await ordinary.close();
        const fixture = openDatabase(config);
        try {
          expect(fixture.prepare("PRAGMA journal_mode = WAL;").get()).toEqual({
            journal_mode: "wal",
          });
          fixture.exec("PRAGMA user_version = 1;");
          expect((await readdir(dir)).sort()).toEqual([
            "lock.sqlite",
            "lock.sqlite-shm",
            "lock.sqlite-wal",
          ]);
          const existing = await SqliteProcessLock.open({ ...config, mode: "existing" });
          try {
            expect(await existing.run(() => "acquired")).toBe("acquired");
          } finally {
            await existing.close();
          }
        } finally {
          fixture.close();
        }
      });
    });
  });
}
