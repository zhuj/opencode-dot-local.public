import { expect, test } from "bun:test";
import {
  chmod,
  link,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { withTmpDir } from "../../../../test/helpers/write-receipt-fixture.ts";
import { VAULT_OWNER_FILENAME, VaultOwnerBinding } from "../owner-binding.ts";

const unavailable = { code: "VAULT_OWNER_UNVERIFIABLE" };
const conflict = { code: "VAULT_COORDINATOR_CONFLICT" };

async function identity(filename: string) {
  const { dev, ino } = await lstat(filename, { bigint: true });
  return { dev: dev.toString(), ino: ino.toString() };
}

async function fixture(dir: string) {
  const physical = await realpath(dir);
  const vault = path.join(physical, "vault");
  const lockParent = path.join(physical, "coordination");
  const coordinator = path.join(lockParent, "lock.sqlite");
  const owner = path.join(vault, VAULT_OWNER_FILENAME);
  await mkdir(vault, { mode: 0o700 });
  await mkdir(lockParent, { mode: 0o700 });
  await writeFile(coordinator, "original lock fixture", { mode: 0o600 });
  const record = {
    schema: "object-mcp-vault-owner/v1",
    vault: await identity(vault),
    coordinator: { path: coordinator, ...(await identity(coordinator)) },
  };
  const bytes = `${JSON.stringify(record, undefined, 2)}\n`;
  return { vault, lockParent, coordinator, owner, record, bytes };
}

test("missing owner cannot enroll a vault or create an alternate coordinator", async () => {
  await withTmpDir("vault-owner-missing-", async (dir) => {
    const { vault, coordinator, lockParent } = await fixture(dir);
    await expect(VaultOwnerBinding.admit({ vaultPath: vault })).rejects.toMatchObject(unavailable);
    expect(await readdir(vault)).toEqual([]);
    expect(await readdir(lockParent)).toEqual([path.basename(coordinator)]);
  });
});

test.each([
  "malformed",
  "oversized",
  "invalid UTF-8",
  "duplicate key",
  "extra field",
  "wrong schema",
  "numeric identity",
  "wrong vault",
  "wrong lock",
  "nonnormalized path",
] as const)("rejects %s without rewriting authority", async (kind) => {
  await withTmpDir("vault-owner-invalid-", async (dir) => {
    const { bytes, coordinator, owner, record, vault } = await fixture(dir);
    const invalid = {
      malformed: "{",
      oversized: bytes + " ".repeat(16_384),
      "invalid UTF-8": Buffer.from([0x7b, 0xff, 0x7d]),
      "duplicate key": bytes.replace('"schema":', '"sch\\u0065ma":"discarded", "schema":'),
      "extra field": JSON.stringify({ ...record, extra: true }),
      "wrong schema": JSON.stringify({ ...record, schema: "object-mcp-vault-owner/v2" }),
      "numeric identity": JSON.stringify({ ...record, vault: { ...record.vault, dev: 1 } }),
      "wrong vault": JSON.stringify({
        ...record,
        vault: { ...record.vault, ino: "9007199254740993" },
      }),
      "wrong lock": JSON.stringify({
        ...record,
        coordinator: { ...record.coordinator, ino: "9007199254740993" },
      }),
      "nonnormalized path": JSON.stringify({
        ...record,
        coordinator: { ...record.coordinator, path: `${coordinator}/../lock.sqlite` },
      }),
    }[kind];
    await writeFile(owner, invalid, { mode: 0o600 });
    const original = await readFile(owner);
    await expect(VaultOwnerBinding.admit({ vaultPath: vault })).rejects.toMatchObject(unavailable);
    expect(await readFile(owner)).toEqual(original);
    expect(await readFile(coordinator, "utf8")).toBe("original lock fixture");
    expect(await readdir(vault)).toEqual([VAULT_OWNER_FILENAME]);
  });
});

test.each(["symlink", "directory", "hard link", "writable by others"])(
  "rejects an unsafe owner record: %s",
  async (kind) => {
    await withTmpDir("vault-owner-custody-", async (dir) => {
      const { bytes, owner, vault } = await fixture(dir);
      const source = path.join(dir, "reference.json");
      await writeFile(source, bytes, { mode: 0o600 });
      if (kind === "symlink") await symlink(source, owner);
      else if (kind === "directory") await mkdir(owner);
      else if (kind === "hard link") await link(source, owner);
      else {
        await writeFile(owner, bytes);
        await chmod(owner, 0o622);
      }
      await expect(VaultOwnerBinding.admit({ vaultPath: vault })).rejects.toMatchObject(
        unavailable,
      );
      expect(await readFile(source, "utf8")).toBe(bytes);
    });
  },
);

test("only an authorized alias to the same custom coordinator matches the record", async () => {
  await withTmpDir("vault-owner-alias-", async (dir) => {
    const { bytes, coordinator, owner, vault } = await fixture(dir);
    await writeFile(owner, bytes, { mode: 0o600 });
    const vaultAlias = path.join(dir, "vault-alias");
    const lockAlias = path.join(dir, "lock-alias.sqlite");
    const alternate = path.join(await realpath(dir), "different.sqlite");
    await symlink(vault, vaultAlias);
    await symlink(coordinator, lockAlias);
    await writeFile(alternate, "different lock fixture");
    await expect(
      VaultOwnerBinding.admit({ vaultPath: vault, assertedCoordinatorPath: lockAlias }),
    ).rejects.toMatchObject(unavailable);
    const binding = await VaultOwnerBinding.admit({
      vaultPath: vaultAlias,
      allowedSymlinkRoots: [dir],
      assertedCoordinatorPath: lockAlias,
    });
    try {
      expect(binding.coordinatorPath).toBe(coordinator);
      await binding.verify();
      await expect(
        VaultOwnerBinding.admit({ vaultPath: vault, assertedCoordinatorPath: alternate }),
      ).rejects.toMatchObject({ ...conflict, details: {} });
      expect(await readFile(owner, "utf8")).toBe(bytes);
      await rename(lockAlias, path.join(dir, "old-alias"));
      await symlink(alternate, lockAlias);
      await expect(binding.verify()).rejects.toMatchObject(conflict);
      await rename(lockAlias, path.join(dir, "conflicting-alias"));
      await rename(path.join(dir, "old-alias"), lockAlias);
      await expect(binding.verify()).rejects.toMatchObject(conflict);
    } finally {
      await binding.close();
    }
    expect(await readFile(alternate, "utf8")).toBe("different lock fixture");
    expect(await readdir(vault)).toEqual([VAULT_OWNER_FILENAME]);
  });
});

test.each(["owner bytes", "owner identity", "vault route", "lock identity", "lock parent"])(
  "verify rejects a change to %s after admission",
  async (kind) => {
    await withTmpDir("vault-owner-replaced-", async (dir) => {
      const { bytes, coordinator, lockParent, owner, vault } = await fixture(dir);
      await writeFile(owner, bytes, { mode: 0o600 });
      const vaultAlias = path.join(dir, "vault-alias");
      await symlink(vault, vaultAlias);
      const binding = await VaultOwnerBinding.admit({
        vaultPath: vaultAlias,
        allowedSymlinkRoots: [dir],
      });
      try {
        await binding.verify();
        if (kind === "owner bytes") await writeFile(owner, `${bytes} `);
        else if (kind === "owner identity") {
          await rename(owner, path.join(vault, "previous-owner"));
          await writeFile(owner, bytes, { mode: 0o600 });
        } else if (kind === "vault route") {
          const otherVault = path.join(dir, "other-vault");
          await mkdir(otherVault);
          await rename(vaultAlias, path.join(dir, "previous-vault-alias"));
          await symlink(otherVault, vaultAlias);
        } else if (kind === "lock identity") {
          await rename(coordinator, path.join(lockParent, "previous-lock"));
          await writeFile(coordinator, "replacement lock");
        } else {
          const previousParent = path.join(dir, "previous-parent");
          await rename(lockParent, previousParent);
          await mkdir(lockParent);
          await rename(path.join(previousParent, path.basename(coordinator)), coordinator);
        }
        await expect(binding.verify()).rejects.toMatchObject(unavailable);
      } finally {
        await binding.close();
      }
    });
  },
);

test.each(["-journal", "-wal", "-shm"])(
  "checks current SQLite %s without pinning its lifetime",
  async (suffix) => {
    await withTmpDir("vault-owner-sidecar-", async (dir) => {
      const { bytes, coordinator, owner, vault } = await fixture(dir);
      await writeFile(owner, bytes, { mode: 0o600 });
      const sidecar = coordinator + suffix;
      const source = path.join(dir, "unrelated-sidecar-source");
      await writeFile(source, "untouched");
      await writeFile(sidecar, "first trusted sidecar", { mode: 0o600 });
      const binding = await VaultOwnerBinding.admit({ vaultPath: vault });
      try {
        await rename(sidecar, path.join(dir, "previous-sidecar"));
        await binding.verify();
        await writeFile(sidecar, "new trusted sidecar", { mode: 0o600 });
        await binding.verify();
        await rename(sidecar, path.join(dir, "new-previous-sidecar"));
        await link(source, sidecar);
        await expect(binding.verify()).rejects.toMatchObject(unavailable);
      } finally {
        await binding.close();
      }
    });
  },
);

test("physical lock and sidecars must not be links even under allowed roots", async () => {
  await withTmpDir("vault-owner-lock-links-", async (dir) => {
    const { bytes, coordinator, owner, vault } = await fixture(dir);
    await writeFile(owner, bytes, { mode: 0o600 });
    const source = path.join(dir, "source");
    const options = { vaultPath: vault, allowedSymlinkRoots: [dir] };
    await writeFile(source, "untouched");
    const sidecar = `${coordinator}-wal`;
    await symlink(source, sidecar);
    await expect(VaultOwnerBinding.admit(options)).rejects.toMatchObject(unavailable);
    await rename(sidecar, path.join(dir, "previous-wal"));
    await rename(coordinator, path.join(dir, "previous-lock"));
    await symlink(source, coordinator);
    await expect(VaultOwnerBinding.admit(options)).rejects.toMatchObject(unavailable);
    expect(await readFile(source, "utf8")).toBe("untouched");
    expect(await readFile(owner, "utf8")).toBe(bytes);
  });
});

test.each(["missing", "hard-linked", "writable parent"] as const)(
  "will not replace an unsafe coordinator: %s",
  async (kind) => {
    await withTmpDir("vault-owner-unsafe-coordinator-", async (dir) => {
      const { bytes, coordinator, lockParent, owner, vault } = await fixture(dir);
      await writeFile(owner, bytes, { mode: 0o600 });
      const extraName = path.join(dir, "outside.sqlite");
      if (kind === "missing") await rename(coordinator, extraName);
      else if (kind === "hard-linked") await link(coordinator, extraName);
      else await chmod(lockParent, 0o770);
      const before = await readdir(lockParent);
      await expect(VaultOwnerBinding.admit({ vaultPath: vault })).rejects.toMatchObject(
        unavailable,
      );
      expect(await readdir(lockParent)).toEqual(before);
      expect(await readFile(owner, "utf8")).toBe(bytes);
    });
  },
);
